/**
 * api/tako-webhook.js — Vercel Serverless Function
 * Receives official Tako.id `payment.success` webhook POSTs at:
 *   https://www.tesimok.my.id/api/tako-webhook
 *
 * Security:
 *  - Verifies HMAC SHA-256 signature (`X-Tako-Signature`) using `TAKO_CALLBACK_SECRET` (timing-safe)
 *  - Deduplicates by `tako_payment_id` (unique constraint in `public.donations`)
 *  - Fetches gift details from `GET https://tako.id/api/v1/gift/{giftId}` if needed
 *  - Automatically inserts verified paid donation (name, avatar, Muani, message, Power Ups)
 *    into Supabase `public.donations` so it appears LIVE on the TeSiMok Donation Leaderboard!
 *
 * Required Vercel Environment Variables (Server-side only):
 *   - TAKO_CALLBACK_SECRET       (Callback Secret configured in Tako API Key settings)
 *   - TAKO_API_KEY               (used to fetch `GET /api/v1/gift/{giftId}` for gift message/sender)
 *   - SUPABASE_URL               (or VITE_SUPABASE_URL)
 *   - SUPABASE_SERVICE_ROLE_KEY  (from Supabase Settings -> API -> service_role secret)
 */
import crypto from 'node:crypto';

const MUANI_PRICE_IDR = 5000;
const MAX_BODY_BYTES = 65_536;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export const config = {
  api: {
    bodyParser: false,
  },
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    // Handle Vercel Node.js runtimes where req.body may already be read/parsed before handler executes
    if (req.readableEnded) {
      if (typeof req.body === 'string') return resolve(req.body);
      if (Buffer.isBuffer(req.body)) return resolve(req.body.toString('utf8'));
      if (req.body && typeof req.body === 'object') return resolve(JSON.stringify(req.body));
      return resolve('');
    }
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw && req.body) {
        if (typeof req.body === 'string') return resolve(req.body);
        if (typeof req.body === 'object') return resolve(JSON.stringify(req.body));
      }
      resolve(raw);
    });
    req.on('error', reject);
  });
}

function verifyTakoSignature(rawBody, signatureHeader, secret) {
  // FAIL-CLOSED: NEVER accept unsigned webhooks when TAKO_CALLBACK_SECRET is unset!
  if (!secret || !signatureHeader) return false;

  const provided = String(signatureHeader).replace(/^sha256=/i, '').trim();
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const expectedB64 = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');

  const safeEqual = (a, b) => {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  };

  return safeEqual(provided, expectedHex) || safeEqual(provided, expectedB64);
}

function derivePowerUps(amountIdr, existing = [], giftObj = null) {
  const set = new Set(Array.isArray(existing) ? existing : []);
  if (amountIdr >= 50_000) set.add('sparkle');
  if (amountIdr >= 100_000) set.add('priority_pin');
  if (amountIdr >= 250_000) set.add('floating_coins');
  if (amountIdr >= 1_000_000) set.add('fire');

  // If Tako's gift payload ever exposes powerUps / effects natively, merge them automatically
  const rawEffects = giftObj?.powerUps || giftObj?.power_ups || giftObj?.effects || [];
  if (Array.isArray(rawEffects)) {
    for (const ef of rawEffects) {
      const key = String(typeof ef === 'string' ? ef : (ef?.id || ef?.name || '')).toLowerCase().replace(/\s+/g, '_');
      if (key) set.add(key);
    }
  }
  return [...set];
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secret = process.env.TAKO_CALLBACK_SECRET || '';
  if (!secret) {
    console.error('[tako-webhook] TAKO_CALLBACK_SECRET is not configured');
    return res.status(503).json({ error: 'Webhook not configured' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (err) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Payload too large' });
    }
    return res.status(400).json({ error: 'Failed to read request body' });
  }

  const sig = req.headers['x-tako-signature'] || req.headers['X-Tako-Signature'];

  if (!verifyTakoSignature(rawBody, sig, secret)) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody || '{}');
  } catch {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  if (payload?.event !== 'payment.success') {
    return res.status(200).json({ ok: true, ignored: payload?.event || 'unknown' });
  }

  const data = payload?.data || {};
  const rawPaymentId = String(data.id || '').trim();
  const rawGiftId = data.relatedGiftId ? String(data.relatedGiftId).trim() : null;
  const paymentId = SAFE_ID_RE.test(rawPaymentId) ? rawPaymentId : '';
  const giftId = rawGiftId && SAFE_ID_RE.test(rawGiftId) ? rawGiftId : null;
  const amountIdr = Math.max(MUANI_PRICE_IDR, Math.min(500_000_000, Math.floor(Number(data.amount ?? data.price ?? 0))));

  // Ignore plain balance top-ups or malformed IDs (blocks PostgREST filter injection!)
  if (!giftId && !paymentId) {
    return res.status(200).json({ ok: true, ignored: 'not_a_valid_gift' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({ error: 'Supabase server credentials missing' });
  }

  const sbHeaders = {
    apikey: serviceRoleKey,
    'Content-Type': 'application/json',
  };
  if (!serviceRoleKey.startsWith('sb_secret_')) {
    sbHeaders.Authorization = `Bearer ${serviceRoleKey}`;
  }

  // 1. Lookup pending record created by `/api/tako-donate` (has avatar, user_id, chosen powerUps, message)
  let pending = null;
  try {
    const filter = giftId
      ? `or=(tako_payment_id.eq.${encodeURIComponent(paymentId)},tako_gift_id.eq.${encodeURIComponent(giftId)})`
      : `tako_payment_id=eq.${encodeURIComponent(paymentId)}`;
    const pRes = await fetch(`${supabaseUrl}/rest/v1/tako_pending_donations?${filter}&limit=1`, { headers: sbHeaders });
    if (pRes.ok) {
      const rows = await pRes.json();
      if (Array.isArray(rows) && rows.length > 0) pending = rows[0];
    }
  } catch {}

  // 2. Fetch full gift details from Tako API (`GET /api/v1/gift/{giftId}`) to capture sender/message/powerUps
  let giftDetails = null;
  if (giftId && process.env.TAKO_API_KEY) {
    try {
      const gRes = await fetch(`https://tako.id/api/v1/gift/${encodeURIComponent(giftId)}`, {
        headers: {
          Authorization: `Bearer ${process.env.TAKO_API_KEY}`,
          'User-Agent': 'TeSiMok/1.0 (https://www.tesimok.my.id)',
          Accept: 'application/json',
        },
      });
      if (gRes.ok) {
        const gj = await gRes.json().catch(() => null);
        giftDetails = gj?.result || gj?.data || gj || null;
      }
    } catch {}
  }

  const muaniCount = pending?.muani_count || Math.max(1, Math.floor(amountIdr / MUANI_PRICE_IDR));
  const donorName = String(pending?.donor_name || giftDetails?.name || giftDetails?.senderName || 'Donatur Tako').slice(0, 40);
  const message = String(pending?.message || giftDetails?.message || '').slice(0, 140);
  const powerUps = derivePowerUps(amountIdr, pending?.power_ups || [], giftDetails);

  // 3. Insert verified donation into `public.donations` (avoid `?on_conflict=` on partial unique index -> prevents Postgres 42P10!)
  const dedupKey = paymentId || giftId;
  let alreadyExists = false;
  try {
    const checkRes = await fetch(
      `${supabaseUrl}/rest/v1/donations?tako_payment_id=eq.${encodeURIComponent(dedupKey)}&select=id&limit=1`,
      { headers: sbHeaders },
    );
    if (checkRes.ok) {
      const rows = await checkRes.json().catch(() => []);
      if (Array.isArray(rows) && rows.length > 0) alreadyExists = true;
    }
  } catch {}

  if (!alreadyExists) {
    const insertRes = await fetch(`${supabaseUrl}/rest/v1/donations`, {
      method: 'POST',
      headers: {
        ...sbHeaders,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        user_id: pending?.user_id || null,
        donor_name: donorName,
        donor_avatar_url: pending?.donor_avatar_url || null,
        donor_avatar_emoji: pending?.donor_avatar_emoji || 'preset:shades',
        muani_count: muaniCount,
        amount_idr: amountIdr,
        message,
        power_ups: powerUps,
        tako_payment_id: dedupKey,
        tako_gift_id: giftId,
      }),
    });

    if (!insertRes.ok && insertRes.status !== 409) {
      const errText = await insertRes.text().catch(() => '');
      console.error('[tako-webhook] Supabase insert failed:', insertRes.status, errText);
      return res.status(500).json({ error: 'Failed to record verified donation' });
    }
  }

  // 4. Mark pending row as paid
  if (pending?.id) {
    await fetch(`${supabaseUrl}/rest/v1/tako_pending_donations?id=eq.${encodeURIComponent(pending.id)}`, {
      method: 'PATCH',
      headers: sbHeaders,
      body: JSON.stringify({ status: 'paid' }),
    }).catch(() => {});
  }

  return res.status(200).json({ ok: true, recorded: true, donorName, muaniCount, powerUps });
}
