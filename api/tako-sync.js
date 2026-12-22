/**
 * api/tako-sync.js — Vercel Serverless Function
 * Server-side verifier & auto-sync for pending Tako.id donations.
 *
 * Why this exists:
 *  - Even if Tako's `payment.success` webhook is delayed, redirected, or blocked by proxy/WAF,
 *    this endpoint queries Tako's official API (`GET /api/v1/transactions/{id}`) using the
 *    server-side `TAKO_API_KEY`, confirms `status === "success"`, and records the verified
 *    donation into Supabase `public.donations` (idempotent, zero client spoofing possible!).
 */

const MUANI_PRICE_IDR = 5000;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const ALLOWED_ORIGINS = new Set([
  'https://www.tesimok.my.id',
  'https://tesimok.my.id',
  'https://te-si-mok.vercel.app',
]);

const ipBuckets = new Map();
function isRateLimited(ip, maxHits = 20, windowMs = 60_000) {
  const now = Date.now();
  const key = String(ip || 'unknown').slice(0, 64);
  const hits = (ipBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxHits) return true;
  hits.push(now);
  ipBuckets.set(key, hits);
  if (ipBuckets.size > 2000) ipBuckets.clear();
  return false;
}

function isAllowedOrigin(req) {
  const origin = String(req.headers?.origin || '').trim();
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function getSupabaseHeaders(serviceRoleKey) {
  const headers = {
    apikey: serviceRoleKey,
    'Content-Type': 'application/json',
  };
  if (!serviceRoleKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${serviceRoleKey}`;
  }
  return headers;
}

function derivePowerUps(amountIdr, existing = []) {
  const set = new Set(Array.isArray(existing) ? existing : []);
  if (amountIdr >= 50_000) set.add('sparkle');
  if (amountIdr >= 100_000) set.add('priority_pin');
  if (amountIdr >= 250_000) set.add('floating_coins');
  if (amountIdr >= 1_000_000) set.add('fire');
  return [...set];
}

function isPaidStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'success' || s === 'paid' || s === 'completed' || s === 'settled' || s === 'settlement';
}

function isTerminalFailedStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'failed' || s === 'expired' || s === 'cancelled' || s === 'canceled' || s === 'refunded';
}

async function fetchTakoStatus(takoApiKey, paymentId, giftId) {
  const headers = {
    Authorization: `Bearer ${takoApiKey}`,
    'User-Agent': 'TeSiMok/1.0 (https://www.tesimok.my.id)',
    Accept: 'application/json',
  };

  // 1. Primary official endpoint: GET /api/v1/transactions/{transactionId}
  if (paymentId && SAFE_ID_RE.test(paymentId)) {
    for (const path of [`/api/v1/transactions/${encodeURIComponent(paymentId)}`, `/api/v1/transaction/${encodeURIComponent(paymentId)}`]) {
      try {
        const res = await fetch(`https://tako.id${path}`, { headers });
        if (res.ok) {
          const json = await res.json().catch(() => null);
          const tx = json?.result || json?.data || json;
          if (tx && (tx.status || tx.id)) {
            return {
              status: tx.status || '',
              amount: Number(tx.amount ?? tx.price ?? 0) || 0,
              raw: tx,
            };
          }
        }
      } catch {}
    }
  }

  // 2. Fallback: GET /api/v1/gift/{giftId}
  if (giftId && SAFE_ID_RE.test(giftId)) {
    try {
      const res = await fetch(`https://tako.id/api/v1/gift/${encodeURIComponent(giftId)}`, { headers });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const gift = json?.result || json?.data || json;
        const st = gift?.status || gift?.paymentStatus || gift?.transaction?.status || '';
        return {
          status: st,
          amount: Number(gift?.amount ?? gift?.price ?? gift?.transaction?.amount ?? 0) || 0,
          raw: gift,
        };
      }
    } catch {}
  }

  return null;
}

async function recordDonationIfMissing(supabaseUrl, sbHeaders, row) {
  const key = row.tako_payment_id || row.tako_gift_id;
  if (!key || !SAFE_ID_RE.test(key)) return false;

  // Check if already recorded (avoids Postgres 42P10 error on partial unique index!)
  const checkRes = await fetch(
    `${supabaseUrl}/rest/v1/donations?tako_payment_id=eq.${encodeURIComponent(key)}&select=id&limit=1`,
    { headers: sbHeaders },
  );
  if (checkRes.ok) {
    const existing = await checkRes.json().catch(() => []);
    if (Array.isArray(existing) && existing.length > 0) {
      return true;
    }
  }

  const insertRes = await fetch(`${supabaseUrl}/rest/v1/donations`, {
    method: 'POST',
    headers: {
      ...sbHeaders,
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  });

  if (insertRes.ok || insertRes.status === 409) {
    return true;
  }

  const errTxt = await insertRes.text().catch(() => '');
  console.error('[tako-sync] donations insert failed:', insertRes.status, errTxt);
  return false;
}

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'POST, GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: 'Forbidden origin' });
  }

  const clientIp = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress;
  if (isRateLimited(clientIp, 20, 60_000)) {
    return res.status(429).json({ error: 'Rate limit exceeded' });
  }

  const takoApiKey = process.env.TAKO_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!takoApiKey || !supabaseUrl || !serviceRoleKey) {
    return res.status(200).json({ ok: true, synced: 0, configured: false });
  }

  const sbHeaders = getSupabaseHeaders(serviceRoleKey);

  let targetPaymentId = '';
  try {
    const body = req.method === 'POST'
      ? (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}))
      : {};
    const rawId = String(body.paymentId || req.query?.paymentId || '').trim();
    if (SAFE_ID_RE.test(rawId)) targetPaymentId = rawId;
  } catch {}

  // Fetch recent pending donations from Supabase
  const filter = targetPaymentId
    ? `tako_payment_id=eq.${encodeURIComponent(targetPaymentId)}&status=eq.pending&limit=1`
    : 'status=eq.pending&order=created_at.desc&limit=12';

  const pendingRes = await fetch(`${supabaseUrl}/rest/v1/tako_pending_donations?${filter}`, {
    headers: sbHeaders,
  });

  if (!pendingRes.ok) {
    return res.status(200).json({ ok: true, synced: 0 });
  }

  const pendingRows = await pendingRes.json().catch(() => []);
  if (!Array.isArray(pendingRows) || pendingRows.length === 0) {
    return res.status(200).json({ ok: true, synced: 0, pendingCount: 0 });
  }

  let synced = 0;
  const nowMs = Date.now();

  for (const p of pendingRows) {
    const paymentId = String(p.tako_payment_id || '').trim();
    const giftId = String(p.tako_gift_id || '').trim();
    const statusInfo = await fetchTakoStatus(takoApiKey, paymentId, giftId);

    if (statusInfo && isPaidStatus(statusInfo.status)) {
      const amountIdr = Math.max(1000, Math.floor(statusInfo.amount || Number(p.amount_idr) || MUANI_PRICE_IDR));
      const muaniCount = Math.max(1, Number(p.muani_count) || Math.floor(amountIdr / MUANI_PRICE_IDR));
      const powerUps = derivePowerUps(amountIdr, p.power_ups || []);

      const ok = await recordDonationIfMissing(supabaseUrl, sbHeaders, {
        user_id: p.user_id || null,
        donor_name: String(p.donor_name || 'Donatur Tako').slice(0, 40),
        donor_avatar_url: p.donor_avatar_url || null,
        donor_avatar_emoji: p.donor_avatar_emoji || 'preset:shades',
        muani_count: muaniCount,
        amount_idr: amountIdr,
        message: String(p.message || '').slice(0, 140),
        power_ups: powerUps,
        tako_payment_id: paymentId || giftId,
        tako_gift_id: giftId || null,
      });

      if (ok) {
        synced += 1;
        await fetch(`${supabaseUrl}/rest/v1/tako_pending_donations?id=eq.${encodeURIComponent(p.id)}`, {
          method: 'PATCH',
          headers: sbHeaders,
          body: JSON.stringify({ status: 'paid' }),
        }).catch(() => {});
      }
    } else if (
      (statusInfo && isTerminalFailedStatus(statusInfo.status))
      || (p.created_at && (nowMs - new Date(p.created_at).getTime()) > 24 * 60 * 60 * 1000)
    ) {
      await fetch(`${supabaseUrl}/rest/v1/tako_pending_donations?id=eq.${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        headers: sbHeaders,
        body: JSON.stringify({ status: 'expired' }),
      }).catch(() => {});
    }
  }

  return res.status(200).json({
    ok: true,
    synced,
    checked: pendingRows.length,
  });
}
