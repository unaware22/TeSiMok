/**
 * services/donation.js
 * Verified Tako.id Muani Donation service (1 Muani = Rp 5.000).
 * - Creates real Tako.id gift invoices via `/api/tako-donate` (auto-fills name, amount, & message on Tako.id)
 * - Reads verified paid donations + Power Ups + latest donor messages from Supabase `donations`
 * - Subscribes to Supabase Realtime so newly paid donations appear LIVE automatically
 */
import { supabase, rpc } from './supabase.js';
import { fetchProfilesMap } from './profile.js';
import { MUANI_PRICE_IDR, TAKO_URL } from '../config/game.js';
import { getState } from '../state/store.js';
import { sanitizeAvatarUrl, sanitizeDisplayName, sanitizeMessage, checkRateLimit } from '../lib/security.js';

export const DONATION_POWERUPS = [
  {
    id: 'hidden_message',
    label: 'Hidden Message',
    minMuani: 5,
    minLabel: '5 Muani (Rp 25rb)',
    desc: 'Pesan tampil sebagai spoiler rahasia yang bisa diklik untuk dibuka',
  },
  {
    id: 'sparkle',
    label: 'Sparkle',
    minMuani: 10,
    minLabel: '10 Muani (Rp 50rb)',
    desc: 'Lencana kilau emas di papan donasi dan kartu pesan',
  },
  {
    id: 'priority_pin',
    label: 'Priority Pin',
    minMuani: 20,
    minLabel: '20 Muani (Rp 100rb)',
    desc: 'Pesan dukunganmu disorot khusus di daftar dukungan terbaru',
  },
  {
    id: 'floating_coins',
    label: 'Floating Coins',
    minMuani: 50,
    minLabel: '50 Muani (Rp 250rb)',
    desc: 'Efek kilau koin emas mewah di baris papan donasi',
  },
  {
    id: 'fire',
    label: 'Fire',
    minMuani: 200,
    minLabel: 'Gift >= 1 Jt (200 M)',
    desc: 'Bingkai aura api eksklusif di peringkat donasi & pesan',
  },
];

export const PAYMENT_METHODS = [
  { id: 'qris', label: 'QRIS' },
  { id: 'gopay', label: 'GoPay' },
  { id: 'dana', label: 'DANA' },
];

function cleanDonorUrl(url) {
  return sanitizeAvatarUrl(url);
}

function normalizePowerUps(val) {
  if (!Array.isArray(val)) return [];
  return [...new Set(val.map((v) => String(v || '').toLowerCase().trim()).filter(Boolean))];
}

/** Fetch recent verified individual donation entries (with messages & Power Ups). */
export async function fetchRecentDonations(limit = 30) {
  try {
    let res = await Promise.race([
      supabase
        .from('donations')
        .select('id, user_id, donor_name, donor_avatar_url, donor_avatar_emoji, muani_count, amount_idr, message, power_ups, created_at')
        .order('created_at', { ascending: false })
        .limit(limit),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2200)),
    ]);

    // Compatibility if V6 `power_ups` column isn't migrated yet
    if (res.error) {
      res = await supabase
        .from('donations')
        .select('id, user_id, donor_name, donor_avatar_url, donor_avatar_emoji, muani_count, amount_idr, message, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
    }

    if (!res.error && Array.isArray(res.data)) {
      const userIds = res.data.map((r) => r.user_id).filter(Boolean);
      const profilesMap = userIds.length > 0
        ? await Promise.race([
            fetchProfilesMap(userIds),
            new Promise((resolve) => setTimeout(() => resolve({}), 2200)),
          ]).catch(() => ({}))
        : {};

      return res.data.map((r) => {
        const liveProf = r.user_id ? profilesMap[r.user_id] : null;
        return {
          ...r,
          donor_avatar_url: cleanDonorUrl(liveProf?.avatar_url) || cleanDonorUrl(r.donor_avatar_url),
          donor_avatar_emoji: liveProf?.avatar_emoji || r.donor_avatar_emoji || 'preset:shades',
          power_ups: normalizePowerUps(r.power_ups),
        };
      });
    }
  } catch {}

  return [];
}

/**
 * Fetch ranked Top Muani Donors (only verified paid donations from Supabase)
 * with profile photo, display name, latest message, Power Ups, total Muani, and total Rupiah.
 */
export async function fetchDonationLeaderboard(limit = 50) {
  try {
    const data = await Promise.race([
      rpc('get_donation_leaderboard', { p_limit: limit }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
    ]);
    if (Array.isArray(data) && data.length > 0) {
      const userIds = data.map((row) => row.user_id).filter(Boolean);
      const profilesMap = userIds.length > 0
        ? await Promise.race([
            fetchProfilesMap(userIds),
            new Promise((resolve) => setTimeout(() => resolve({}), 2200)),
          ]).catch(() => ({}))
        : {};

      return data.map((row) => {
        const liveProf = row.user_id ? profilesMap[row.user_id] : null;
        return {
          donorKey: row.donor_key || row.user_id || row.donor_name,
          userId: row.user_id || null,
          name: row.donor_name || 'Donatur',
          avatarUrl: cleanDonorUrl(liveProf?.avatar_url) || cleanDonorUrl(row.donor_avatar_url),
          avatarEmoji: liveProf?.avatar_emoji || row.donor_avatar_emoji || 'preset:shades',
          totalMuani: Number(row.total_muani || 0),
          totalIdr: Number(row.total_idr || Number(row.total_muani || 0) * MUANI_PRICE_IDR),
          donationCount: Number(row.donation_count || 1),
          latestMessage: row.latest_message || '',
          powerUps: normalizePowerUps(row.power_ups),
        };
      });
    }
  } catch {}

  // Fallback aggregation from recent verified `donations` rows
  const recent = await fetchRecentDonations(100);
  const byDonor = new Map();

  for (const row of recent) {
    const key = row.user_id || (row.donor_name || 'anon').toLowerCase().trim();
    const existing = byDonor.get(key);
    const muani = Number(row.muani_count || 0);
    const idr = Number(row.amount_idr || muani * MUANI_PRICE_IDR);
    const pus = normalizePowerUps(row.power_ups);

    if (existing) {
      existing.totalMuani += muani;
      existing.totalIdr += idr;
      existing.donationCount += 1;
      existing.powerUps = [...new Set([...existing.powerUps, ...pus])];
      if (!existing.avatarUrl && row.donor_avatar_url) {
        existing.avatarUrl = row.donor_avatar_url;
      }
    } else {
      byDonor.set(key, {
        donorKey: key,
        userId: row.user_id || null,
        name: row.donor_name || 'Donatur',
        avatarUrl: row.donor_avatar_url || null,
        avatarEmoji: row.donor_avatar_emoji || 'preset:shades',
        totalMuani: muani,
        totalIdr: idr,
        donationCount: 1,
        latestMessage: row.message || '',
        powerUps: pus,
      });
    }
  }

  return Array.from(byDonor.values())
    .sort((a, b) => b.totalIdr - a.totalIdr || b.totalMuani - a.totalMuani)
    .slice(0, limit);
}

/**
 * Create a live Tako.id payment invoice via `/api/tako-donate`.
 * Automatically passes donor name, amount, paymentMethod, & message straight into Tako.id!
 * Once paid, Tako's webhook (`/api/tako-webhook`) records the donation + Power Ups automatically.
 */
export async function createTakoDonation({
  muaniCount = 1,
  paymentMethod = 'qris',
  message = '',
  powerUps = [],
} = {}) {
  if (!checkRateLimit('tako_donate_create', { maxHits: 5, windowMs: 60_000 })) {
    throw new Error('Terlalu banyak permintaan donasi dalam 1 menit. Tunggu sebentar ya.');
  }

  const qty = Math.max(1, Math.min(500, Math.floor(Number(muaniCount) || 1)));
  const { user, profile } = getState();

  const body = {
    muaniCount: qty,
    paymentMethod,
    donorName: sanitizeDisplayName(profile?.display_name, 'Pendukung Tesimok'),
    donorEmail: user?.email || '',
    userId: user?.id || null,
    avatarUrl: cleanDonorUrl(profile?.avatar_url),
    avatarEmoji: profile?.avatar_emoji || 'preset:shades',
    message: sanitizeMessage(message, 140),
    powerUps: normalizePowerUps(powerUps),
  };

  try {
    const res = await fetch('/api/tako-donate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { configured: false, fallbackUrl: TAKO_URL };
    }

    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error || `Gagal membuat pembayaran Tako.id (HTTP ${res.status})`);
    }
    return json;
  } catch (err) {
    if (err?.message?.includes('Failed to fetch') || err?.message?.includes('404')) {
      return { configured: false, fallbackUrl: TAKO_URL };
    }
    throw err;
  }
}

/**
 * Ask `/api/tako-sync` to verify pending Tako.id transactions server-side
 * and immediately promote paid donations into Supabase `public.donations`.
 */
export async function syncPendingTakoDonations(paymentId = '') {
  try {
    const res = await Promise.race([
      fetch('/api/tako-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paymentId ? { paymentId } : {}),
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
    ]);
    if (!res.ok) return { synced: 0 };
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return { synced: 0 };
    return await res.json();
  } catch {
    return { synced: 0 };
  }
}

/** Subscribe to live verified donations so paid Tako.id transactions appear instantly. */
export function watchDonations(onNewDonation) {
  try {
    const channel = supabase
      .channel('public:donations-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'donations' },
        (payload) => onNewDonation?.(payload.new),
      )
      .subscribe();

    return () => {
      try { supabase.removeChannel(channel); } catch {}
    };
  } catch {
    return () => {};
  }
}
