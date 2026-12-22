/**
 * api/tako-donate.js — Vercel Serverless Function
 * Creates a real Tako.id Gift payment invoice (`POST https://tako.id/api/v1/gift/<username>`)
 * so donor name, amount (Muani * Rp 5.000), and message are sent directly to Tako.id
 * AND stored as a pending record in Supabase until Tako's `payment.success` webhook confirms payment.
 *
 * Required Vercel Environment Variables (Server-side only — NEVER prefix with VITE_):
 *   - TAKO_API_KEY            (from https://tako.id/me/api-keys)
 *   - TAKO_USERNAME           (optional, defaults to "adityanl")
 *   - SUPABASE_URL            (or VITE_SUPABASE_URL)
 *   - SUPABASE_SERVICE_ROLE_KEY (from Supabase Settings -> API -> service_role secret)
 */

const MUANI_PRICE_IDR = 5000;
const ALLOWED_METHODS = new Set(['qris', 'gopay', 'dana']);
const ALLOWED_POWERUPS = new Set(['sparkle', 'hidden_message', 'priority_pin', 'floating_coins', 'fire']);
const ALLOWED_ORIGINS = new Set([
  'https://www.tesimok.my.id',
  'https://tesimok.my.id',
  'https://te-si-mok.vercel.app',
]);

// Lightweight per-IP sliding-window rate limiter to deter API key quota exhaustion & DB flood
const ipRateBuckets = new Map();
function isRateLimited(ip, maxHits = 6, windowMs = 60_000) {
  const now = Date.now();
  const key = String(ip || 'unknown').slice(0, 64);
  const hits = (ipRateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxHits) return true;
  hits.push(now);
  ipRateBuckets.set(key, hits);
  if (ipRateBuckets.size > 2000) ipRateBuckets.clear();
  return false;
}

function isAllowedOrigin(req) {
  const origin = String(req.headers?.origin || '').trim();
  if (!origin) return true; // same-origin non-CORS or server checks
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function validateTakoPaymentUrl(rawUrl, fallbackUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol === 'https:' && (parsed.hostname === 'tako.id' || parsed.hostname.endsWith('.tako.id'))) {
      return parsed.href;
    }
  } catch {}
  return fallbackUrl;
}

function cleanText(val, maxLen, fallback = '') {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function cleanAvatarUrl(val) {
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s.slice(0, 500);
  if (/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 180_000) return s;
  return null;
}

function allowedPowerUpsForAmount(muaniCount, requested = []) {
  const amountIdr = muaniCount * MUANI_PRICE_IDR;
  const eligible = new Set();
  if (amountIdr >= 25_000) eligible.add('hidden_message');
  if (amountIdr >= 50_000) eligible.add('sparkle');
  if (amountIdr >= 100_000) eligible.add('priority_pin');
  if (amountIdr >= 250_000) eligible.add('floating_coins');
  if (amountIdr >= 1_000_000) eligible.add('fire');

  const safeReq = Array.isArray(requested) ? requested : [];
  const picked = safeReq.filter((id) => ALLOWED_POWERUPS.has(id) && eligible.has(id));
  // Auto-award flagship visual powerups when amount hits threshold even if user didn't click
  if (amountIdr >= 1_000_000 && !picked.includes('fire')) picked.push('fire');
  if (amountIdr >= 250_000 && !picked.includes('floating_coins')) picked.push('floating_coins');
  if (amountIdr >= 50_000 && !picked.includes('sparkle')) picked.push('sparkle');
  return [...new Set(picked)];
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: 'Forbidden origin' });
  }

  const clientIp = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress;
  if (isRateLimited(clientIp, 6, 60_000)) {
    return res.status(429).json({ error: 'Terlalu banyak permintaan donasi. Coba lagi dalam 1 menit.' });
  }

  const contentLen = Number(req.headers['content-length'] || 0);
  if (contentLen > 240_000) {
    return res.status(413).json({ error: 'Payload terlalu besar' });
  }

  const takoApiKey = process.env.TAKO_API_KEY;
  const takoUsername = (process.env.TAKO_USERNAME || 'adityanl').replace(/[^a-zA-Z0-9._-]/g, '');
  const fallbackUrl = `https://tako.id/${takoUsername}`;

  if (!takoApiKey) {
    return res.status(200).json({
      configured: false,
      fallbackUrl,
      message: 'TAKO_API_KEY belum dipasang di Vercel Environment Variables.',
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const muaniCount = Math.max(1, Math.min(500, Math.floor(Number(body.muaniCount) || 1)));
    const amountIdr = muaniCount * MUANI_PRICE_IDR;
    const donorName = cleanText(body.donorName, 36, 'Pendukung Tesimok');
    const rawEmail = cleanText(body.donorEmail, 120, '');
    const donorEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ? rawEmail
      : `supporter+${Date.now().toString(36)}@tesimok.my.id`;
    const paymentMethod = ALLOWED_METHODS.has(String(body.paymentMethod || '').toLowerCase())
      ? String(body.paymentMethod).toLowerCase()
      : 'qris';
    const message = cleanText(body.message, 140, '');
    const userId = typeof body.userId === 'string' && /^[0-9a-f-]{36}$/i.test(body.userId) ? body.userId : null;
    const avatarUrl = cleanAvatarUrl(body.avatarUrl);
    const avatarEmoji = cleanText(body.avatarEmoji, 32, 'preset:shades');
    const powerUps = allowedPowerUpsForAmount(muaniCount, body.powerUps);

    // 1. Create real Tako.id Gift transaction via official Tako REST API v1
    const takoRes = await fetch(`https://tako.id/api/v1/gift/${encodeURIComponent(takoUsername)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${takoApiKey}`,
        'User-Agent': 'TeSiMok/1.0 (https://www.tesimok.my.id)',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        name: donorName,
        email: donorEmail,
        amount: amountIdr,
        paymentMethod,
        message: message || `Dukungan ${muaniCount} Muani di Tesimok`,
      }),
    });

    const takoJson = await takoRes.json().catch(() => ({}));
    if (!takoRes.ok) {
      return res.status(502).json({
        configured: true,
        error: takoJson?.message || takoJson?.error || `Tako API error (HTTP ${takoRes.status})`,
        fallbackUrl,
      });
    }

    // Tako REST API v1 returns `{ statusCode: 206, result: { success, giftId, transactionId, paymentUrl } }`
    const d = takoJson?.result || takoJson?.data || takoJson || {};
    const paymentId = String(d.transactionId || d.paymentId || d.id || '').slice(0, 80);
    const giftId = String(d.giftId || d.relatedGiftId || d.gift?.id || '').slice(0, 80);
    const rawPayUrl = d.paymentUrl || d.payment?.paymentUrl || (paymentId ? `https://tako.id/pay/${encodeURIComponent(paymentId)}` : '');
    const paymentUrl = validateTakoPaymentUrl(rawPayUrl, fallbackUrl);
    const directCheckout = Boolean(rawPayUrl && paymentUrl !== fallbackUrl);

    // 2. Store pending record in Supabase (supports both new `sb_secret_...` and legacy JWT `service_role` keys)
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supabaseUrl && serviceRoleKey && (paymentId || giftId)) {
      const sbHeaders = {
        apikey: serviceRoleKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      };
      if (!serviceRoleKey.startsWith('sb_secret_')) {
        sbHeaders.Authorization = `Bearer ${serviceRoleKey}`;
      }
      const pInsert = await fetch(`${supabaseUrl}/rest/v1/tako_pending_donations`, {
        method: 'POST',
        headers: sbHeaders,
        body: JSON.stringify({
          tako_payment_id: paymentId || null,
          tako_gift_id: giftId || null,
          user_id: userId,
          donor_name: donorName,
          donor_avatar_url: avatarUrl,
          donor_avatar_emoji: avatarEmoji,
          muani_count: muaniCount,
          amount_idr: amountIdr,
          message,
          power_ups: powerUps,
          status: 'pending',
        }),
      }).catch(() => null);
      if (pInsert && !pInsert.ok) {
        const errTxt = await pInsert.text().catch(() => '');
        console.error('[tako-donate] pending insert failed:', pInsert.status, errTxt);
      }
    }

    return res.status(200).json({
      configured: true,
      directCheckout,
      paymentId,
      giftId,
      paymentUrl,
      amountIdr,
      muaniCount,
      powerUps,
    });
  } catch (err) {
    return res.status(500).json({
      configured: true,
      error: err?.message || 'Gagal membuat transaksi Tako.id',
      fallbackUrl,
    });
  }
}
