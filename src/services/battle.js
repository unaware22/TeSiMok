/**
 * services/battle.js
 * Ranked battle: matchmaking, realtime score sync, taunts, and settlement.
 *
 * Data flow
 *  1. `joinQueue()`    -> creates or joins a battle row (server RPC)
 *  2. `watchBattle()`  -> realtime subscription on `battles` + `taunt_messages`
 *  3. `submitAnswer()` -> server-validated answer, returns updated score
 *  4. `settle()`       -> finalises ratings
 */
import { supabase, rpc, getSession, signInAnonymouslyAsGuest } from './supabase.js';
import { fetchProfilesMap } from './profile.js';
import { normaliseQuestion } from './stages.js';
import { BATTLE_POINTS_PER_CORRECT, BATTLE_STREAK_BONUS } from '../config/game.js';
import {
  recordLocalBattleResult,
  getOrCreateGuestIdentity,
  updateLocalProfile,
  saveGuestProfileSnapshot,
} from './fallback-data.js';
import { registerPendingRankedSync } from './leaderboard.js';
import { getState, setState, applyProfile } from '../state/store.js';

// ============================================================
// Matchmaking
// ============================================================

function isGuestUserState(user, profile) {
  return Boolean(
    !user?.email
    || profile?.is_guest
    || user?.is_anonymous
    || user?.is_guest
    || String(user?.id || '').startsWith('guest-')
    || String(profile?.display_name || '').startsWith('Guest#'),
  );
}

async function upgradeGuestAnonymousSession(profile) {
  const guest = getOrCreateGuestIdentity();
  const guestName = (profile?.display_name && profile.display_name !== 'Pemain')
    ? profile.display_name
    : guest.display_name;
  const guestAvatar = profile?.avatar_emoji || guest.avatar_emoji;

  const res = await Promise.race([
    signInAnonymouslyAsGuest(guestName, guestAvatar),
    new Promise((resolve) => setTimeout(() => resolve({ data: null, error: new Error('Koneksi antrean timeout') }), 6000)),
  ]);

  if (res?.error || !res?.data?.user?.id) {
    throw new Error(res?.error?.message || 'Gagal membuat sesi Guest di server');
  }

  const upgradedUser = res.data.user;
  const upgradedProfile = updateLocalProfile({
    ...(profile || {}),
    id: upgradedUser.id,
    display_name: guestName,
    avatar_emoji: guestAvatar,
    is_guest: true,
  });
  saveGuestProfileSnapshot(upgradedProfile);
  setState({ user: upgradedUser, profile: upgradedProfile, ready: true });
  applyProfile(upgradedProfile);

  try {
    await Promise.race([
      supabase
        .from('profiles')
        .upsert({
          id: upgradedUser.id,
          display_name: guestName,
          avatar_emoji: guestAvatar,
        }, { onConflict: 'id', ignoreDuplicates: true }),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  } catch {}

  return upgradedUser.id;
}

/**
 * Ensure the active player (Guest OR Registered Gmail/Email) has a live, non-expired
 * Supabase Auth JWT and a `profiles` row before entering the real-time 1v1 matchmaking queue.
 */
export async function ensureRankedSession(forceReauth = false) {
  const { user, profile } = getState();
  const isGuest = isGuestUserState(user, profile);

  let session = null;
  if (!forceReauth) {
    try {
      session = await Promise.race([
        getSession(),
        new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
    } catch {}
  }

  // If JWT is missing, forced, or expiring within 30s, try refreshing the Supabase session first
  const isExpiring = Boolean(session?.expires_at && (session.expires_at * 1000) < (Date.now() + 30_000));
  if (!session?.access_token || isExpiring || forceReauth) {
    try {
      const refreshed = await Promise.race([
        supabase.auth.refreshSession(),
        new Promise((resolve) => setTimeout(() => resolve({ data: { session: null } }), 3500)),
      ]);
      if (refreshed?.data?.session?.user?.id) {
        session = refreshed.data.session;
      }
    } catch {}
  }

  // Have a live Supabase JWT session -> ensure profile row exists
  if (session?.user?.id) {
    try {
      await Promise.race([
        supabase
          .from('profiles')
          .upsert({
            id: session.user.id,
            display_name: profile?.display_name || session.user.user_metadata?.display_name || 'Pemain',
            avatar_emoji: profile?.avatar_emoji || 'preset:shades',
          }, { onConflict: 'id', ignoreDuplicates: true }),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch {}
    return session.user.id;
  }

  // Guest without an active Supabase session -> upgrade silently via Anonymous Auth
  if (isGuest) {
    return upgradeGuestAnonymousSession(profile);
  }

  // Registered Gmail/Email account with expired/missing Supabase token
  throw new Error('SESSION_EXPIRED');
}

/**
 * Enter the ranked queue. Returns { battleId, role, matched, userId }.
 * Automatically heals guest sessions, refreshes expired tokens, and cleans up stale resumed rooms.
 */
export async function joinQueue() {
  let userId = await ensureRankedSession(false);

  const callFind = () => Promise.race([
    rpc('find_or_create_battle'),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Antrean server timeout, coba lagi')), 8000)),
  ]);

  let data;
  try {
    data = await callFind();
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    const isAuthErr = msg.includes('not_authenticated') || msg.includes('masuk dulu') || msg.includes('jwt') || msg.includes('sesi');
    if (!isAuthErr) throw err;
    // Server rejected token -> force refresh or recreate Guest anonymous session and retry once!
    userId = await ensureRankedSession(true);
    data = await callFind();
  }

  // Handle stale or already-matched 'resumed' battles cleanly
  if (data?.role === 'resumed' && data?.battle_id) {
    try {
      const snap = await Promise.race([
        getBattleState(data.battle_id),
        new Promise((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);
      if (snap) {
        if (snap.status === 'finished' || snap.status === 'cancelled' || (snap.status === 'active' && (snap.seconds_left ?? 0) <= 3)) {
          await settleBattle(data.battle_id).catch(() => {});
          await cancelQueue(data.battle_id).catch(() => {});
          data = await callFind();
        } else if (snap.opponent_joined && (snap.status === 'active' || snap.status === 'countdown')) {
          return {
            battleId: data.battle_id,
            role: snap.role === 'b' ? 'player_b' : 'player_a',
            matched: true,
            userId,
          };
        } else if (snap.status === 'waiting') {
          return {
            battleId: data.battle_id,
            role: 'player_a',
            matched: false,
            userId,
          };
        }
      }
    } catch {}
  }

  return {
    battleId: data.battle_id,
    role: data.role === 'player_b' ? 'player_b' : 'player_a',
    matched: Boolean(data.matched),
    userId,
  };
}

export async function getBattleState(battleId) {
  return rpc('get_battle_state', { p_battle_id: battleId });
}

/** Leave the queue by cancelling any unmatched waiting rooms owned by this player. */
export async function cancelQueue(battleId = null) {
  try {
    await rpc('cancel_my_waiting_battles');
  } catch {}
  if (battleId) {
    try {
      await supabase
        .from('battles')
        .update({ status: 'cancelled' })
        .eq('id', battleId)
        .eq('status', 'waiting');
    } catch {}
  }
}

// ============================================================
// Battleplay
// ============================================================

/** Load the shared question list for a battle (identical for both players). */
export async function fetchBattleQuestions(battleId) {
  const { data: battle, error } = await supabase
    .from('battles')
    .select('question_ids')
    .eq('id', battleId)
    .single();

  if (error) throw new Error(error.message);

  const ids = battle?.question_ids || [];
  if (ids.length === 0) return [];

  const { data: questions, error: qError } = await supabase
    .from('questions')
    .select('id, fragment_url, blank_image_url, correct_answer, options, category')
    .in('id', ids);

  if (qError) throw new Error(qError.message);

  // Preserve the battle's canonical order.
  //
  // `imageUrl` mengikuti mekanik v2.1 (stiker tanpa caption). Kalau aset blank
  // belum ada, kita jatuh ke fragment_url supaya pertandingan tidak batal.
  const byId = Object.fromEntries(
    (questions || []).map((q) => [
      q.id,
      normaliseQuestion(q, questions),
    ]),
  );
  return ids.map((id) => byId[id]).filter(Boolean);
}

/**
 * Submit an answer. The server re-validates and returns the running score.
 */
export async function submitBattleAnswer(battleId, questionId, answer) {
  return rpc('submit_battle_answer', {
    p_battle_id: battleId,
    p_question_id: questionId,
    p_answer: answer,
  });
}

/** Finalise and settle ratings. Safe to call from either client. */
export async function settleBattle(battleId) {
  return rpc('finish_battle', { p_battle_id: battleId });
}

/**
 * Record match result via authoritative server RPC (computes Stars + Double Star Raising + Protection Points)
 * so Player A and Player B ALWAYS see the exact same star count on the Ranked Leaderboard!
 */
export async function recordBattleResult({
  myScore = 0,
  oppScore = 0,
  won = false,
  isDraw = false,
  myCorrect = 0,
  maxStreak = 0,
}) {
  const activeProfile = getState().profile;
  const localRes = recordLocalBattleResult({
    myScore,
    oppScore,
    won,
    isDraw,
    myCorrect,
    maxStreak,
    activeProfile,
  });

  // Authoritative server settlement (wait up to 3.2s so result screen & leaderboard show exact server stars!)
  const syncTask = (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user?.id;
    if (!uid) return null;

    try {
      await supabase
        .from('profiles')
        .upsert({
          id: uid,
          display_name: localRes.profile?.display_name || 'Pemain',
          avatar_emoji: localRes.profile?.avatar_emoji || 'preset:shades',
        }, { onConflict: 'id', ignoreDuplicates: true });
    } catch {}

    const safeMyScore = Math.max(0, Math.min(50000, Math.floor(Number(myScore) || 0)));
    const safeOppScore = Math.max(0, Math.min(50000, Math.floor(Number(oppScore) || 0)));
    const safeCorrect = Math.max(0, Math.min(100, Math.floor(Number(myCorrect) || 0)));
    const safeStreak = Math.max(0, Math.min(100, Math.floor(Number(maxStreak) || 0)));

    let serverData = null;
    try {
      // V8 authoritative RPC (computes Double Star Raising + Protection Points server-side)
      serverData = await rpc('record_ranked_match_result', {
        p_won: Boolean(won),
        p_draw: Boolean(isDraw),
        p_score: safeMyScore,
        p_opp_score: safeOppScore,
        p_correct: safeCorrect,
        p_max_streak: safeStreak,
      });
    } catch {
      try {
        // Fallback for V5 3-argument signature if V8 SQL hasn't been executed yet
        serverData = await rpc('record_ranked_match_result', {
          p_won: Boolean(won),
          p_draw: Boolean(isDraw),
          p_score: safeMyScore,
        });
      } catch {
        serverData = null;
      }
    }

    if (serverData && typeof serverData.new_stars === 'number') {
      const syncedProfile = updateLocalProfile({
        ...localRes.profile,
        id: uid,
        rank_stars: serverData.new_stars,
        rating: serverData.new_stars,
        star_raising_pts: typeof serverData.new_raising === 'number' ? serverData.new_raising : localRes.newRaising,
        protection_pts: typeof serverData.new_protection === 'number' ? serverData.new_protection : localRes.newProtection,
        ranked_wins: typeof serverData.ranked_wins === 'number' ? serverData.ranked_wins : localRes.profile.ranked_wins,
        ranked_losses: typeof serverData.ranked_losses === 'number' ? serverData.ranked_losses : localRes.profile.ranked_losses,
        ranked_draws: typeof serverData.ranked_draws === 'number' ? serverData.ranked_draws : localRes.profile.ranked_draws,
      });
      saveGuestProfileSnapshot(syncedProfile);
      applyProfile(syncedProfile);
      return {
        ...localRes,
        prevStars: typeof serverData.prev_stars === 'number' ? serverData.prev_stars : localRes.prevStars,
        newStars: serverData.new_stars,
        starDelta: typeof serverData.star_delta === 'number' ? serverData.star_delta : localRes.starDelta,
        bonusStars: typeof serverData.bonus_stars === 'number' ? serverData.bonus_stars : (serverData.star_delta >= 2 ? 1 : 0),
        prevRaising: typeof serverData.prev_raising === 'number' ? serverData.prev_raising : localRes.prevRaising,
        newRaising: typeof serverData.new_raising === 'number' ? serverData.new_raising : localRes.newRaising,
        gainedRaising: typeof serverData.gained_raising === 'number' ? serverData.gained_raising : localRes.gainedRaising,
        prevProtection: typeof serverData.prev_protection === 'number' ? serverData.prev_protection : localRes.prevProtection,
        newProtection: typeof serverData.new_protection === 'number' ? serverData.new_protection : localRes.newProtection,
        gainedProtection: typeof serverData.gained_protection === 'number' ? serverData.gained_protection : localRes.gainedProtection,
        protectionTriggered: typeof serverData.protection_triggered === 'boolean' ? serverData.protection_triggered : localRes.protectionTriggered,
        protectedAtOne: typeof serverData.protected_at_one === 'boolean' ? serverData.protected_at_one : localRes.protectedAtOne,
        profile: syncedProfile,
      };
    }

    return null;
  })().catch(() => null);

  registerPendingRankedSync(syncTask);

  const serverResolved = await Promise.race([
    syncTask,
    new Promise((resolve) => setTimeout(() => resolve(null), 3200)),
  ]);

  return serverResolved || localRes;
}

/** Which questions has this player already answered in this battle? */
export async function fetchMyAnsweredIds(battleId) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('battle_answers')
    .select('question_id, is_correct')
    .eq('battle_id', battleId)
    .eq('user_id', user.id);

  if (error) throw new Error(error.message);
  return (data || []).map((r) => r.question_id);
}

// ============================================================
// Taunts
// ============================================================

export async function sendTaunt(battleId, sticker) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Kamu harus masuk terlebih dahulu.');

  const { error } = await supabase
    .from('taunt_messages')
    .insert({ battle_id: battleId, sender_id: user.id, sticker });

  if (error) throw new Error(error.message);
}

// ============================================================
// Realtime watcher
// ============================================================

/**
 * Subscribe to a battle.
 * @param {string} battleId
 * @param {object} handlers - { onBattle(row), onTaunt(row), onStatus(status) }
 * @returns {() => void} unsubscribe
 */
export function watchBattle(battleId, handlers = {}) {
  const channelName = `battle:${battleId}`;

  const channel = supabase
    .channel(channelName, {
      config: { broadcast: { self: false } },
    })
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'battles', filter: `id=eq.${battleId}` },
      (payload) => handlers.onBattle?.(payload.new),
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'taunt_messages', filter: `battle_id=eq.${battleId}` },
      (payload) => handlers.onTaunt?.(payload.new),
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'battle_answers', filter: `battle_id=eq.${battleId}` },
      (payload) => handlers.onAnswer?.(payload.new),
    )
    .subscribe((status) => handlers.onStatus?.(status));

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Watch the matchmaking queue for this player: resolves when an opponent joins.
 * @returns {() => void} unsubscribe
 */
export function watchMatchmaking(battleId, onMatched) {
  const channel = supabase
    .channel(`match:${battleId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'battles', filter: `id=eq.${battleId}` },
      (payload) => {
        const row = payload.new;
        if (row?.player_b && row.status !== 'waiting') {
          onMatched?.(row);
        }
      },
    )
    .subscribe();

  return () => supabase.removeChannel(channel);
}

// ============================================================
// Opponent info
// ============================================================

export async function fetchOpponent(battleId, myUserId) {
  const { data, error } = await supabase
    .from('battles')
    .select('player_a, player_b')
    .eq('id', battleId)
    .single();

  if (error) throw new Error(error.message);

  const opponentId = data.player_a === myUserId ? data.player_b : data.player_a;
  if (!opponentId) return null;

  const map = await fetchProfilesMap([opponentId]);
  return map[opponentId] || { id: opponentId, display_name: 'Lawan', avatar_emoji: '🎭' };
}

// ============================================================
// Local scoring preview (mirrors the server's battle scoring)
// ============================================================

export function battlePoints(isCorrect, streak) {
  if (!isCorrect) return 0;
  return BATTLE_POINTS_PER_CORRECT + Math.max(0, streak - 1) * BATTLE_STREAK_BONUS;
}
