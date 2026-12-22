/**
 * services/leaderboard.js
 * Strictly separate leaderboards for each page:
 *   1. fetchSurvivalLeaderboard() -> Beranda (Survival points & rounds survived)
 *   2. fetchRankedLeaderboard()   -> Ranked 1v1 (RR Rating, 5 Rank Tiers, W/L record)
 * (Donation Leaderboard lives in services/donation.js!)
 */
import { supabase, rpc, SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase.js';
import {
  recordLocalSurvivalResult,
  getLocalBoardEntries,
} from './fallback-data.js';
import { getRankTier, getProfileStars } from '../config/game.js';
import { getState } from '../state/store.js';

/**
 * Clean public REST RPC call using ONLY the anon apikey (no user JWT).
 * Guarantees returning browsers with stale/expired localStorage JWTs still load
 * the exact same global Supabase leaderboard without 401 failures!
 */
async function fetchPublicLeaderboardRpc(fnName, params = {}, timeoutMs = 7500) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(tid);
  }
}

let pendingSurvivalSync = null;
let pendingRankedSync = null;

export function registerPendingRankedSync(promise) {
  pendingRankedSync = promise;
  promise?.finally?.(() => {
    if (pendingRankedSync === promise) pendingRankedSync = null;
  });
}

// ============================================================
// 1. Survival Leaderboard (Beranda)
// ============================================================

export async function fetchSurvivalLeaderboard(limit = 50) {
  // Wait briefly (max 2.5s) if a just-finished Survival run is still committing to Supabase
  if (pendingSurvivalSync) {
    await Promise.race([pendingSurvivalSync, new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  }

  let list = [];
  let loadedFromServer = false;

  // 1a. Primary: Clean public RPC (immune to stale/expired user JWTs in returning browsers!)
  const rpcData = await fetchPublicLeaderboardRpc('get_survival_leaderboard', { p_limit: limit }, 7500);
  if (Array.isArray(rpcData)) {
    loadedFromServer = true;
    list = rpcData
      .filter((r) => Number(r.survival_best_score ?? r.total_score ?? 0) > 0)
      .map((r) => ({
        userId: r.user_id || r.id,
        name: r.display_name || 'Pemain',
        avatarUrl: r.avatar_url || null,
        avatarEmoji: r.avatar_emoji || 'preset:shades',
        score: Number(r.survival_best_score ?? r.total_score ?? 0),
        rounds: Number(r.survival_best_rounds ?? Math.max(1, Math.round(Number(r.total_score || 0) / 180))),
      }));
  }

  // 1b. Only fall back to direct `profiles` query if RPC itself errored/unavailable
  if (!loadedFromServer) {
    try {
      const res = await Promise.race([
        supabase
          .from('profiles')
          .select('id, display_name, avatar_url, avatar_emoji, survival_best_score, survival_best_rounds, total_score')
          .order('total_score', { ascending: false })
          .limit(limit),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 7500)),
      ]);

      if (!res.error && Array.isArray(res.data)) {
        loadedFromServer = true;
        list = res.data
          .filter((r) => Math.max(Number(r.survival_best_score || 0), Number(r.total_score || 0)) > 0)
          .map((r) => {
            const best = Math.max(Number(r.survival_best_score || 0), Number(r.total_score || 0));
            return {
              userId: r.id,
              name: r.display_name || 'Pemain',
              avatarUrl: r.avatar_url || null,
              avatarEmoji: r.avatar_emoji || 'preset:shades',
              score: best,
              rounds: Number(r.survival_best_rounds || Math.max(1, Math.round(best / 180))),
            };
          });
      }
    } catch {}
  }

  // Only merge localStorage offline entries when completely offline (prevents cross-device mismatch!)
  const { profile } = getState();
  if (!loadedFromServer) {
    const localEntries = getLocalBoardEntries();
    for (const entry of localEntries) {
      if ((entry.survival_best_score || 0) <= 0 && (entry.survival_best_rounds || 0) <= 0) continue;
      list.push({
        userId: entry.id,
        name: entry.display_name || 'Pemain',
        avatarUrl: entry.avatar_url || null,
        avatarEmoji: entry.avatar_emoji || 'preset:shades',
        score: Number(entry.survival_best_score || 0),
        rounds: Number(entry.survival_best_rounds || 0),
        isMe: Boolean(profile && entry.id === profile.id),
      });
    }
  }

  // Reflect active player's latest score immediately (deduped cleanly by userId)
  if (profile && (profile.survival_best_score > 0 || profile.survival_best_rounds > 0)) {
    const idx = list.findIndex((e) => e.userId === profile.id);
    const mine = {
      userId: profile.id,
      name: profile.display_name || 'Kamu',
      avatarUrl: profile.avatar_url || null,
      avatarEmoji: profile.avatar_emoji || 'preset:shades',
      score: Math.max(Number(profile.survival_best_score || 0), idx >= 0 ? list[idx].score : 0),
      rounds: Math.max(Number(profile.survival_best_rounds || 0), idx >= 0 ? list[idx].rounds : 0),
      isMe: true,
    };
    if (idx >= 0) list[idx] = mine;
    else list.push(mine);
  }

  list.sort((a, b) => b.score - a.score || b.rounds - a.rounds);
  return list.slice(0, limit);
}

/**
 * Save a completed Survival run:
 * - Saves to local vault IMMEDIATELY (0ms, never freezes Game Over screen!)
 * - Syncs to Supabase in background with hard timeouts so stale tokens can NEVER hang the UI.
 */
export function recordSurvivalResult({ score = 0, roundsSurvived = 0 }) {
  const safeRounds = Math.max(0, Math.min(500, Math.floor(Number(roundsSurvived) || 0)));
  const maxPossibleScore = safeRounds * 400 + 500;
  const safeScore = Math.max(0, Math.min(maxPossibleScore, Math.floor(Number(score) || 0)));
  const activeProfile = getState().profile;
  const local = recordLocalSurvivalResult(safeScore, safeRounds, activeProfile);

  // Non-blocking remote sync (UI opens instantly in 0ms!), tracked by `pendingSurvivalSync`
  // so clicking "Kembali ke Beranda" waits briefly for the save to land before fetching leaderboard!
  const syncTask = Promise.race([
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (!uid) return;

      // Best-effort ensure profile row exists — NEVER abort score RPC if upsert fails!
      try {
        await supabase
          .from('profiles')
          .upsert({
            id: uid,
            display_name: local.profile?.display_name || 'Pemain',
            avatar_emoji: local.profile?.avatar_emoji || 'preset:shades',
          }, { onConflict: 'id', ignoreDuplicates: true });
      } catch {}

      try {
        await rpc('record_survival_score', {
          p_score: safeScore,
          p_rounds: safeRounds,
        });
      } catch {
        try {
          await supabase
            .from('profiles')
            .update({
              survival_best_score: local.bestScore,
              survival_best_rounds: local.bestRounds,
              total_score: Math.max(local.profile.total_score || 0, local.bestScore),
            })
            .eq('id', uid);
        } catch {}
      }
    })(),
    new Promise((resolve) => setTimeout(resolve, 6000)),
  ]).catch(() => {});

  pendingSurvivalSync = syncTask;
  syncTask.finally(() => {
    if (pendingSurvivalSync === syncTask) pendingSurvivalSync = null;
  });

  return Promise.resolve(local);
}

// ============================================================
// 2. Ranked 1v1 Leaderboard (Ranked Page · 5 Star Tiers up to 100 ★)
// ============================================================

export async function fetchRankedLeaderboard(limit = 50) {
  if (pendingRankedSync) {
    await Promise.race([pendingRankedSync, new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  }

  let list = [];
  let loadedFromServer = false;

  // 2a. Primary: Clean public RPC (immune to stale/expired user JWTs in returning browsers!)
  const data = await fetchPublicLeaderboardRpc('get_ranked_leaderboard', { p_limit: limit }, 7500);
  if (Array.isArray(data)) {
    loadedFromServer = true;
    list = data
      .filter((row) => Number(row.rank_stars ?? 0) > 0 || Number(row.wins ?? 0) > 0 || Number(row.losses ?? 0) > 0)
      .map((row) => {
        const rawStars = Number(row.rank_stars ?? 0);
        const wins = Number(row.wins ?? row.ranked_wins ?? 0);
        const stars = Math.max(0, Math.floor(rawStars > 0 ? rawStars : wins));
        return {
          userId: row.user_id || row.id,
          name: row.display_name || row.player_name || 'Pemain Ranked',
          avatarUrl: row.avatar_url || null,
          avatarEmoji: row.avatar_emoji || 'preset:shades',
          stars,
          tier: getRankTier(stars),
          wins,
          losses: Number(row.losses ?? row.ranked_losses ?? 0),
        };
      });
  }

  // 2b. Only fall back to direct `profiles` query if RPC errored/unavailable
  if (!loadedFromServer) {
    try {
      const res = await Promise.race([
        supabase
          .from('profiles')
          .select('id, display_name, avatar_url, avatar_emoji, rank_stars, ranked_wins, ranked_losses')
          .order('rank_stars', { ascending: false })
          .limit(limit),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 7500)),
      ]);
      if (!res.error && Array.isArray(res.data)) {
        loadedFromServer = true;
        list = res.data
          .filter((p) => (Number(p.rank_stars) || 0) > 0 || (Number(p.ranked_wins) || 0) > 0 || (Number(p.ranked_losses) || 0) > 0)
          .map((p) => {
            const rawStars = Number(p.rank_stars ?? 0);
            const wins = Number(p.ranked_wins ?? 0);
            const stars = Math.max(0, Math.floor(rawStars > 0 ? rawStars : wins));
            return {
              userId: p.id,
              name: p.display_name || 'Pemain',
              avatarUrl: p.avatar_url || null,
              avatarEmoji: p.avatar_emoji || 'preset:shades',
              stars,
              tier: getRankTier(stars),
              wins,
              losses: Number(p.ranked_losses ?? 0),
            };
          });
      }
    } catch {}
  }

  // Only fall back to localStorage entries when offline
  const { profile } = getState();
  if (!loadedFromServer) {
    const localEntries = getLocalBoardEntries();
    for (const entry of localEntries) {
      const stars = Math.max(0, Math.floor(Number(entry.rank_stars ?? 0)));
      const hasPlayed = stars > 0 || (entry.ranked_wins || 0) > 0 || (entry.ranked_losses || 0) > 0 || (entry.ranked_draws || 0) > 0;
      if (!hasPlayed) continue;
      list.push({
        userId: entry.id,
        name: entry.display_name || 'Pemain',
        avatarUrl: entry.avatar_url || null,
        avatarEmoji: entry.avatar_emoji || 'preset:shades',
        stars,
        tier: getRankTier(stars),
        wins: Number(entry.ranked_wins ?? 0),
        losses: Number(entry.ranked_losses ?? 0),
        isMe: Boolean(profile && entry.id === profile.id),
      });
    }
  }

  // Reflect active player's latest stars cleanly (deduped by userId)
  if (profile) {
    const stars = getProfileStars(profile);
    const hasPlayedRanked = stars > 0 || (profile.ranked_wins || 0) > 0 || (profile.ranked_losses || 0) > 0 || (profile.ranked_draws || 0) > 0;
    if (hasPlayedRanked) {
      const idx = list.findIndex((e) => e.userId === profile.id);
      const mine = {
        userId: profile.id,
        name: profile.display_name || 'Kamu',
        avatarUrl: profile.avatar_url || null,
        avatarEmoji: profile.avatar_emoji || 'preset:shades',
        stars: Math.max(stars, idx >= 0 ? list[idx].stars : 0),
        tier: getRankTier(Math.max(stars, idx >= 0 ? list[idx].stars : 0)),
        wins: Math.max(Number(profile.ranked_wins ?? 0), idx >= 0 ? list[idx].wins : 0),
        losses: Math.max(Number(profile.ranked_losses ?? 0), idx >= 0 ? list[idx].losses : 0),
        isMe: true,
      };
      if (idx >= 0) list[idx] = mine;
      else list.push(mine);
    }
  }

  list.sort((a, b) => b.stars - a.stars || b.wins - a.wins);
  return list.slice(0, limit);
}
