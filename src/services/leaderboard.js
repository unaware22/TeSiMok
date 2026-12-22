/**
 * services/leaderboard.js
 * Strictly separate leaderboards for each page:
 *   1. fetchSurvivalLeaderboard() -> Beranda (Survival points & rounds survived)
 *   2. fetchRankedLeaderboard()   -> Ranked 1v1 (RR Rating, 5 Rank Tiers, W/L record)
 * (Donation Leaderboard lives in services/donation.js!)
 */
import { supabase, rpc } from './supabase.js';
import {
  recordLocalSurvivalResult,
  getLocalBoardEntries,
} from './fallback-data.js';
import { getRankTier, getProfileStars } from '../config/game.js';
import { getState } from '../state/store.js';

// ============================================================
// 1. Survival Leaderboard (Beranda)
// ============================================================

export async function fetchSurvivalLeaderboard(limit = 25) {
  let list = [];

  // 1a. Try hardened V5 RPC first (works for both registered & anonymous guests)
  try {
    const rpcData = await Promise.race([
      rpc('get_survival_leaderboard', { p_limit: limit }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1800)),
    ]);
    if (Array.isArray(rpcData) && rpcData.length > 0) {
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
  } catch {}

  // 1b. Fall back to direct `profiles` query (V4+ schema first, then legacy schema)
  if (list.length === 0) {
    try {
      const res = await Promise.race([
        supabase
          .from('profiles')
          .select('id, display_name, avatar_url, avatar_emoji, survival_best_score, survival_best_rounds, total_score')
          .order('survival_best_score', { ascending: false })
          .limit(limit),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2200)),
      ]);

      if (!res.error && Array.isArray(res.data)) {
        list = res.data
          .filter((r) => (r.survival_best_score ?? r.total_score ?? 0) > 0)
          .map((r) => ({
            userId: r.id,
            name: r.display_name || 'Pemain',
            avatarUrl: r.avatar_url || null,
            avatarEmoji: r.avatar_emoji || 'preset:shades',
            score: Number(r.survival_best_score ?? r.total_score ?? 0),
            rounds: Number(r.survival_best_rounds ?? Math.max(1, Math.round((r.total_score || 0) / 180))),
          }));
      } else if (res.error) {
        // Legacy Supabase schema compatibility (before V4/V5 SQL columns exist)
        const legacy = await supabase
          .from('profiles')
          .select('id, display_name, avatar_emoji, total_score, stages_cleared')
          .gt('total_score', 0)
          .order('total_score', { ascending: false })
          .limit(limit);
        if (!legacy.error && Array.isArray(legacy.data)) {
          list = legacy.data.map((r) => ({
            userId: r.id,
            name: r.display_name || 'Pemain',
            avatarUrl: null,
            avatarEmoji: r.avatar_emoji || 'preset:shades',
            score: Number(r.total_score || 0),
            rounds: Number(r.stages_cleared || Math.max(1, Math.round((r.total_score || 0) / 150))),
          }));
        }
      }
    } catch {}
  }

  // Merge local persisted entries (so Guest#NNNNN scores survive reloads & account switches on this device)
  const { profile } = getState();
  const localEntries = getLocalBoardEntries();
  for (const entry of localEntries) {
    if ((entry.survival_best_score || 0) <= 0 && (entry.survival_best_rounds || 0) <= 0) continue;
    const mapped = {
      userId: entry.id,
      name: entry.display_name || 'Pemain',
      avatarUrl: entry.avatar_url || null,
      avatarEmoji: entry.avatar_emoji || 'preset:shades',
      score: Number(entry.survival_best_score || 0),
      rounds: Number(entry.survival_best_rounds || 0),
      isMe: Boolean(profile && (entry.id === profile.id || (entry.is_guest && profile.is_guest && entry.display_name === profile.display_name))),
    };
    const idx = list.findIndex((e) => e.userId === mapped.userId || (entry.is_guest && e.name === mapped.name));
    if (idx >= 0) {
      if (mapped.score >= list[idx].score) list[idx] = { ...list[idx], ...mapped };
    } else {
      list.push(mapped);
    }
  }

  // Always reflect active player's latest score immediately
  if (profile && (profile.survival_best_score > 0 || profile.survival_best_rounds > 0)) {
    const idx = list.findIndex((e) => e.userId === profile.id || (profile.is_guest && e.name === profile.display_name));
    const mine = {
      userId: profile.id,
      name: profile.display_name || 'Kamu',
      avatarUrl: profile.avatar_url || null,
      avatarEmoji: profile.avatar_emoji || 'preset:shades',
      score: Number(profile.survival_best_score || 0),
      rounds: Number(profile.survival_best_rounds || 0),
      isMe: true,
    };
    if (idx >= 0) list[idx] = mine;
    else list.push(mine);
  }

  list.sort((a, b) => b.score - a.score || b.rounds - a.rounds);
  return list.slice(0, limit);
}

/** Save a completed Survival run to Supabase via hardened RPC (with V4 + legacy fallbacks) + local vault. */
export async function recordSurvivalResult({ score = 0, roundsSurvived = 0 }) {
  const safeRounds = Math.max(0, Math.min(500, Math.floor(Number(roundsSurvived) || 0)));
  const maxPossibleScore = safeRounds * 400 + 500;
  const safeScore = Math.max(0, Math.min(maxPossibleScore, Math.floor(Number(score) || 0)));
  const activeProfile = getState().profile;
  const local = recordLocalSurvivalResult(safeScore, safeRounds, activeProfile);

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) {
      // Ensure profile row exists first (especially for newly created anonymous Guests)
      await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          display_name: local.profile?.display_name || 'Pemain',
          avatar_emoji: local.profile?.avatar_emoji || 'preset:shades',
        }, { onConflict: 'id', ignoreDuplicates: true });

      let synced = false;
      try {
        await rpc('record_survival_score', {
          p_score: safeScore,
          p_rounds: safeRounds,
        });
        synced = true;
      } catch {}

      if (!synced) {
        const up = await supabase
          .from('profiles')
          .update({
            survival_best_score: local.bestScore,
            survival_best_rounds: local.bestRounds,
            total_score: Math.max(local.profile.total_score || 0, local.bestScore),
          })
          .eq('id', user.id);

        if (up.error) {
          // Legacy schema fallback (columns survival_best_* not yet added in Supabase)
          await supabase
            .from('profiles')
            .update({
              total_score: Math.max(local.profile.total_score || 0, local.bestScore),
              stages_cleared: Math.max(local.profile.stages_cleared || 0, local.bestRounds),
            })
            .eq('id', user.id);
        }
      }
    }
  } catch {}

  return local;
}

// ============================================================
// 2. Ranked 1v1 Leaderboard (Ranked Page · 5 Star Tiers up to 100 ★)
// ============================================================

export async function fetchRankedLeaderboard(limit = 25) {
  let list = [];

  // 2a. Try `get_ranked_leaderboard` RPC
  try {
    const data = await Promise.race([
      rpc('get_ranked_leaderboard', { p_limit: limit }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1800)),
    ]);

    if (Array.isArray(data) && data.length > 0) {
      list = data
        .filter((row) => Number(row.rank_stars ?? row.wins ?? 0) > 0 || Number(row.losses ?? 0) > 0)
        .map((row) => {
          const stars = Math.max(0, Math.floor(Number(row.rank_stars ?? row.wins ?? 0)));
          return {
            userId: row.user_id || row.id,
            name: row.display_name || row.player_name || 'Pemain Ranked',
            avatarUrl: row.avatar_url || null,
            avatarEmoji: row.avatar_emoji || 'preset:shades',
            stars,
            tier: getRankTier(stars),
            wins: Number(row.wins ?? row.ranked_wins ?? 0),
            losses: Number(row.losses ?? row.ranked_losses ?? 0),
          };
        });
    }
  } catch {}

  // 2b. Fall back to querying `profiles` (V4+ schema first, then legacy schema)
  if (list.length === 0) {
    try {
      const res = await Promise.race([
        supabase
          .from('profiles')
          .select('id, display_name, avatar_url, avatar_emoji, rank_stars, ranked_wins, ranked_losses')
          .order('rank_stars', { ascending: false })
          .limit(limit),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2200)),
      ]);
      if (!res.error && Array.isArray(res.data)) {
        list = res.data
          .filter((p) => (Number(p.rank_stars) || 0) > 0 || (Number(p.ranked_wins) || 0) > 0 || (Number(p.ranked_losses) || 0) > 0)
          .map((p) => {
            const stars = Math.max(0, Math.floor(Number(p.rank_stars ?? p.ranked_wins ?? 0)));
            return {
              userId: p.id,
              name: p.display_name || 'Pemain',
              avatarUrl: p.avatar_url || null,
              avatarEmoji: p.avatar_emoji || 'preset:shades',
              stars,
              tier: getRankTier(stars),
              wins: Number(p.ranked_wins ?? 0),
              losses: Number(p.ranked_losses ?? 0),
            };
          });
      } else if (res.error) {
        // Legacy Supabase schema fallback (before `rank_stars` column exists)
        const legacy = await supabase
          .from('profiles')
          .select('id, display_name, avatar_emoji, rating, ranked_wins, ranked_losses')
          .or('ranked_wins.gt.0,ranked_losses.gt.0')
          .order('ranked_wins', { ascending: false })
          .limit(limit);
        if (!legacy.error && Array.isArray(legacy.data)) {
          list = legacy.data.map((p) => {
            const stars = Math.max(0, Math.floor(Number(p.rating < 500 ? p.rating : p.ranked_wins) || 0));
            return {
              userId: p.id,
              name: p.display_name || 'Pemain',
              avatarUrl: null,
              avatarEmoji: p.avatar_emoji || 'preset:shades',
              stars,
              tier: getRankTier(stars),
              wins: Number(p.ranked_wins ?? 0),
              losses: Number(p.ranked_losses ?? 0),
            };
          });
        }
      }
    } catch {}
  }

  // Merge local persisted entries (so Guest#NNNNN ranked stars persist across reloads & switches)
  const { profile } = getState();
  const localEntries = getLocalBoardEntries();
  for (const entry of localEntries) {
    const stars = Math.max(0, Math.floor(Number(entry.rank_stars ?? 0)));
    const hasPlayed = stars > 0 || (entry.ranked_wins || 0) > 0 || (entry.ranked_losses || 0) > 0 || (entry.ranked_draws || 0) > 0;
    if (!hasPlayed) continue;
    const mapped = {
      userId: entry.id,
      name: entry.display_name || 'Pemain',
      avatarUrl: entry.avatar_url || null,
      avatarEmoji: entry.avatar_emoji || 'preset:shades',
      stars,
      tier: getRankTier(stars),
      wins: Number(entry.ranked_wins ?? 0),
      losses: Number(entry.ranked_losses ?? 0),
      isMe: Boolean(profile && (entry.id === profile.id || (entry.is_guest && profile.is_guest && entry.display_name === profile.display_name))),
    };
    const idx = list.findIndex((e) => e.userId === mapped.userId || (entry.is_guest && e.name === mapped.name));
    if (idx >= 0) {
      if (mapped.stars >= list[idx].stars) list[idx] = { ...list[idx], ...mapped };
    } else {
      list.push(mapped);
    }
  }

  // Always inject/update active player's latest ranked stars
  if (profile) {
    const stars = getProfileStars(profile);
    const hasPlayedRanked = stars > 0 || (profile.ranked_wins || 0) > 0 || (profile.ranked_losses || 0) > 0 || (profile.ranked_draws || 0) > 0;
    if (hasPlayedRanked) {
      const idx = list.findIndex((e) => e.userId === profile.id || (profile.is_guest && e.name === profile.display_name));
      const mine = {
        userId: profile.id,
        name: profile.display_name || 'Kamu',
        avatarUrl: profile.avatar_url || null,
        avatarEmoji: profile.avatar_emoji || 'preset:shades',
        stars,
        tier: getRankTier(stars),
        wins: Number(profile.ranked_wins ?? 0),
        losses: Number(profile.ranked_losses ?? 0),
        isMe: true,
      };
      if (idx >= 0) list[idx] = mine;
      else list.push(mine);
    }
  }

  list.sort((a, b) => b.stars - a.stars || b.wins - a.wins);
  return list.slice(0, limit);
}
