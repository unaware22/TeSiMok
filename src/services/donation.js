/**
 * services/donation.js
 * Tako.id Muani Donation service (1 Muani = Rp 5.000).
 * Reads & writes Supabase `donations` table with graceful local fallback
 * so the Donation Leaderboard & Recent Supporters Feed always stay live.
 */
import { supabase, rpc } from './supabase.js';
import { MUANI_PRICE_IDR } from '../config/game.js';
import { getLocalDonations, addLocalDonation } from './fallback-data.js';
import { getState } from '../state/store.js';
import { sanitizeAvatarUrl, sanitizeDisplayName, sanitizeMessage, checkRateLimit } from '../lib/security.js';

function cleanDonorUrl(url) {
  return sanitizeAvatarUrl(url);
}

/** Fetch recent individual donation entries. */
export async function fetchRecentDonations(limit = 30) {
  let dbRows = [];

  try {
    const res = await Promise.race([
      supabase
        .from('donations')
        .select('id, user_id, donor_name, donor_avatar_url, donor_avatar_emoji, muani_count, amount_idr, message, created_at')
        .order('created_at', { ascending: false })
        .limit(limit),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1800)),
    ]);

    if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
      dbRows = res.data.map((r) => ({ ...r, donor_avatar_url: cleanDonorUrl(r.donor_avatar_url) }));
    }
  } catch {}

  const localRows = getLocalDonations().map((r) => ({ ...r, donor_avatar_url: cleanDonorUrl(r.donor_avatar_url) }));
  if (dbRows.length === 0) return localRows.slice(0, limit);

  // Merge DB rows with any unsynced local rows (dedupe by id)
  const seen = new Set(dbRows.map((r) => r.id));
  const merged = [...dbRows];
  for (const r of localRows) {
    if (!seen.has(r.id) && String(r.id).startsWith('local-don-')) {
      merged.push(r);
    }
  }
  merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return merged.slice(0, limit);
}

/**
 * Aggregate donations into a ranked Leaderboard (Top Muani Donors)
 * with each donor's profile photo, display name, total Muani, and total Rupiah.
 */
export async function fetchDonationLeaderboard(limit = 20) {
  // 1. Try server RPC first
  try {
    const data = await Promise.race([
      rpc('get_donation_leaderboard', { p_limit: limit }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1600)),
    ]);
    if (Array.isArray(data) && data.length > 0) {
      return data.map((row) => ({
        donorKey: row.user_id || row.donor_name,
        userId: row.user_id,
        name: row.donor_name || 'Donatur',
        avatarUrl: cleanDonorUrl(row.donor_avatar_url),
        avatarEmoji: row.donor_avatar_emoji || '😎',
        totalMuani: Number(row.total_muani || 0),
        totalIdr: Number(row.total_idr || Number(row.total_muani || 0) * MUANI_PRICE_IDR),
        donationCount: Number(row.donation_count || 1),
      }));
    }
  } catch {}

  // 2. Fallback: aggregate from recent donations list
  const recent = await fetchRecentDonations(100);
  const byDonor = new Map();

  for (const row of recent) {
    const key = row.user_id || (row.donor_name || 'anon').toLowerCase().trim();
    const existing = byDonor.get(key);
    const muani = Number(row.muani_count || 0);
    const idr = Number(row.amount_idr || muani * MUANI_PRICE_IDR);

    if (existing) {
      existing.totalMuani += muani;
      existing.totalIdr += idr;
      existing.donationCount += 1;
      if (!existing.avatarUrl && row.donor_avatar_url) {
        existing.avatarUrl = row.donor_avatar_url;
      }
    } else {
      byDonor.set(key, {
        donorKey: key,
        userId: row.user_id || null,
        name: row.donor_name || 'Donatur',
        avatarUrl: row.donor_avatar_url || null,
        avatarEmoji: row.donor_avatar_emoji || '😎',
        totalMuani: muani,
        totalIdr: idr,
        donationCount: 1,
      });
    }
  }

  return Array.from(byDonor.values())
    .sort((a, b) => b.totalMuani - a.totalMuani || b.totalIdr - a.totalIdr)
    .slice(0, limit);
}

/**
 * Record a Muani donation (after user donates via Tako.id).
 * Persists to Supabase `donations` table and local storage.
 */
export async function recordDonation({ muaniCount = 1, message = '', takoRef = null } = {}) {
  if (!checkRateLimit('record_donation', { maxHits: 4, windowMs: 60_000 })) {
    throw new Error('Terlalu banyak kiriman donasi dalam 1 menit. Coba sebentar lagi.');
  }

  const qty = Math.max(1, Math.min(500, Math.floor(Number(muaniCount) || 1)));
  const amountIdr = qty * MUANI_PRICE_IDR;
  const { user, profile } = getState();

  const payload = {
    user_id: user?.id || null,
    donor_name: sanitizeDisplayName(profile?.display_name, 'Pemain TeSiMok'),
    donor_avatar_url: cleanDonorUrl(profile?.avatar_url),
    donor_avatar_emoji: profile?.avatar_emoji || 'preset:shades',
    muani_count: qty,
    amount_idr: amountIdr,
    message: sanitizeMessage(message, 140),
    tako_ref: takoRef ? sanitizeMessage(String(takoRef), 64) : null,
  };

  let saved = null;

  try {
    const { data, error } = await supabase
      .from('donations')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      saved = data;
    }
  } catch (err) {
    console.warn('[donation] Supabase insert fallback to local:', err.message);
  }

  const entry = saved || {
    ...payload,
    id: `local-don-${Date.now()}`,
    created_at: new Date().toISOString(),
  };

  addLocalDonation(entry);
  return entry;
}
