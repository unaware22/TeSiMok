/**
 * screens/ranked.js — Halaman Ranked 1v1 (Sistem Bintang + Mobile Legends Style Post-Match)
 * - Match #1 & #2: warm-up bot fallback allowed if no human opponent joins within 5.5s
 * - Match #3+: strict real-player online matchmaking ONLY (no bot fallback!)
 * - Independent 1v1 Duel Arena: your sticker advances ONLY when YOU answer;
 *   opponent's sticker advances ONLY when THE OPPONENT answers!
 * - MLBB-style Post-Match Screen: Center Rank Banner + Star-Raising Point (0/100 -> +1 Bonus Star)
 *   + Protection Point (0/120 -> blocks star loss on defeat) + 1-Star floor protection.
 */
import { el, mount } from '../lib/dom.js';
import { initAudio, sfx } from '../lib/audio.js';
import { triggerCorrectEffect, triggerWrongEffect, triggerRankUpCeremony, triggerStarChangeEffect, animateScoreValue } from '../lib/effects.js';
import { mountShell, renderAvatarImg } from '../components/shell.js';
import { IconPlay, IconStar, IconRanked, RankEmblem } from '../components/icons.js';
import { Button, Spinner, EmptyState, confirmDialog, toast } from '../components/primitives.js';
import {
  joinQueue, cancelQueue, getBattleState, fetchBattleQuestions,
  submitBattleAnswer, settleBattle, watchBattle, watchMatchmaking,
  fetchOpponent, recordBattleResult,
} from '../services/battle.js';
import { fetchRankedLeaderboard } from '../services/leaderboard.js';
import { pickModeQuestions, formatOptionText } from '../services/stages.js';
import { isTextlessSticker, resolveKnownCensorBoxes, detectMemeTextBoxes, mountCensorBoxes } from '../lib/text-censor.js';
import { STAR_RAISING_MAX, PROTECTION_MAX } from '../services/fallback-data.js';
import { getOnlineCount } from '../services/presence.js';
import {
  RANK_TIERS,
  getRankTier,
  getProfileStars,
  getRankProgress,
  BATTLE_DURATION_SECONDS,
  MATCH_POLL_INTERVAL_MS,
} from '../config/game.js';
import { formatNumber } from '../lib/format.js';
import { getState, applyProfile, clearSession } from '../state/store.js';
import * as router from '../state/router.js';

const LETTERS = ['A', 'B', 'C', 'D'];
const RANKED_ZOOM_ORIGINS = [
  { x: '14%', y: '18%' },
  { x: '38%', y: '18%' },
  { x: '62%', y: '18%' },
  { x: '86%', y: '18%' },
  { x: '14%', y: '80%' },
  { x: '38%', y: '80%' },
  { x: '62%', y: '80%' },
  { x: '86%', y: '80%' },
];

function pickDeterministicZoomOrigin(q) {
  const seed = String(q?.id || q?.file || q?.correct_answer || '0');
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = ((h * 31) + seed.charCodeAt(i)) >>> 0;
  }
  return RANKED_ZOOM_ORIGINS[h % RANKED_ZOOM_ORIGINS.length];
}

export function RankedScreen() {
  let isMounted = true;
  let rankedEntries = [];
  let loadingBoard = true;

  const match = {
    view: 'hub', // 'hub' | 'searching' | 'arena' | 'result'
    battleId: null,
    role: null,
    myId: null,
    opponent: null,
    questions: [],
    myIndex: 0,
    oppIndex: 0,
    myScore: 0,
    oppScore: 0,
    myCorrect: 0,
    oppCorrect: 0,
    oppAnsweredCount: 0,
    streak: 0,
    maxStreak: 0,
    locked: false,
    endsAt: null,
    clockId: null,
    searchSec: 0,
    searchTickId: null,
    unsubBattle: null,
    unsubMatch: null,
    pollId: null,
    botTimer: null,
    oppRevealTimer: null,
    settled: false,
    finished: false,
    allowWarmupBot: false,
  };

  renderHub();
  loadLeaderboard();

  async function loadLeaderboard() {
    try {
      const data = await fetchRankedLeaderboard(50);
      if (!isMounted) return;
      rankedEntries = data;
    } catch (err) {
      console.warn('[ranked] board error:', err);
    } finally {
      if (isMounted) {
        loadingBoard = false;
        if (match.view === 'hub') renderHub();
      }
    }
  }

  // ============================================================
  // 1. RANKED HUB (Clean Square Emblem + Play + 5 Tiers + 1-10 Scrollable Leaderboard)
  // ============================================================

  function renderHub() {
    if (!isMounted) return;
    match.view = 'hub';
    const { profile } = getState();
    const myId = profile?.id;
    const myStars = getProfileStars(profile);
    const prog = getRankProgress(myStars);
    const myTier = prog.tier;

    mountShell({
      activeId: 'ranked',
      profile,
      children: [
          el('div', { class: 'split-page' },
            // LEFT / TOP: Large Rank Emblem Square + Play Button Below + 5 Rank Tiers
            el('section', { class: 'hero-square-wrap', 'aria-label': 'Mulai duel ranked 1v1' },
              el('div', { class: 'ranked-square' },
                el('div', { class: 'ranked-square__top' },
                  el('span', { class: 'ranked-square__tier' }, 'Rank saat ini'),
                  el('span', { class: 'ranked-square__stars' },
                    IconStar({ size: 15, color: '#F5C451' }),
                    el('span', {}, `${formatNumber(myStars)}`),
                  ),
                ),

                el('div', { class: 'ranked-square__center' },
                  el('div', { class: `ranked-emblem-stage ranked-emblem-stage--${myTier.id}` },
                    RankEmblem({ tierId: myTier.id, size: 118 }),
                  ),
                  el('div', { class: 't-center', style: { width: '100%' } },
                    el('div', { style: { fontSize: '24px', fontWeight: '600', color: '#F7F4EE', letterSpacing: '-0.015em' } }, myTier.name),
                    el('div', { style: { fontSize: '12.5px', color: 'rgba(247,244,238,0.68)', marginTop: '4px' } },
                      prog.nextTier
                        ? `${formatNumber(myStars)} / ${prog.nextTier.minStars} bintang menuju ${prog.nextTier.name}`
                        : 'Peringkat tertinggi · King Rongawi',
                    ),
                    el('div', { class: 'ranked-star-bar' },
                      el('div', { class: 'ranked-star-bar__fill', style: { width: `${prog.percent}%` } }),
                    ),
                  ),
                ),
              ),

              Button({
                label: 'Play',
                variant: 'primary',
                size: 'lg',
                block: true,
                class: 'btn btn--primary btn--lg btn--block play-below-btn',
                icon: IconPlay({ size: 18, color: '#FDFBF7' }),
                onClick: startMatchmaking,
              }),

              el('div', { class: 'rank-tiers-strip', 'aria-label': 'Daftar 5 tingkatan rank' },
                ...RANK_TIERS.map((tier) => {
                  const isCurrent = tier.id === myTier.id;
                  return el('div', { class: `rank-tier-cell${isCurrent ? ' rank-tier-cell--current' : ''}` },
                    RankEmblem({ tierId: tier.id, size: 36 }),
                    el('span', { class: 'rank-tier-cell__name' }, tier.name),
                    el('span', { class: 'rank-tier-cell__rr' },
                      IconStar({ size: 10, color: '#F5C451' }),
                      el('span', {}, `${tier.minStars}+`),
                    ),
                  );
                }),
              ),
            ),

            // RIGHT / BOTTOM: Dedicated Ranked Leaderboard (1-10 visible, scroll for 11+)
            el('section', { class: 'panel panel--flush', 'aria-label': 'Papan peringkat ranked' },
              el('div', { class: 'panel__head' },
                el('h1', { class: 'panel__title' }, 'Peringkat ranked'),
                el('span', { class: 'panel__meta' }, '5 tingkat · 100 ★ King'),
              ),

              loadingBoard
                ? Spinner()
                : rankedEntries.length === 0
                  ? EmptyState({
                      title: 'Belum ada pemain ranked',
                      text: 'Menang duel 1v1 untuk mengumpulkan bintang pertamamu',
                    })
                  : el('div', { class: 'lb-list' },
                      el('div', { class: 'lb-header lb-grid--ranked' },
                        el('span', {}, '#'),
                        el('span', {}, 'Pemain'),
                        el('span', { class: 'lb-col-hide-sm' }, 'Rank'),
                        el('span', { style: { textAlign: 'right' } }, 'Bintang'),
                      ),
                      el('div', { class: 'lb-scroll', 'aria-label': 'Daftar peringkat ranked' },
                        ...rankedEntries.slice(0, 50).map((entry, idx) => {
                          const rank = idx + 1;
                          const isMe = entry.userId === myId || entry.isMe;
                          const stars = Number(entry.stars ?? 0);
                          const tier = entry.tier || getRankTier(stars);
                          return el('div', { class: `lb-row lb-grid--ranked${isMe ? ' lb-row--me' : ''}` },
                            el('span', { class: `lb-rank${rank <= 3 ? ' lb-rank--top' : ''}` }, String(rank)),
                            el('div', { class: 'lb-player' },
                              el('span', { class: 'lb-avatar' },
                                renderAvatarImg({
                                  avatar_url: entry.avatarUrl,
                                  avatar_emoji: entry.avatarEmoji,
                                  display_name: entry.name,
                                }),
                              ),
                              el('div', { class: 'grow' },
                                el('div', { class: 'row gap-2' },
                                  el('span', { class: 'lb-name' }, entry.name),
                                  isMe ? el('span', { class: 'tag tag--accent' }, 'Kamu') : null,
                                ),
                                el('div', { class: 'lb-sub lb-sub-sm-only row gap-1' },
                                  RankEmblem({ tierId: tier.id, size: 15 }),
                                  el('span', {}, tier.name),
                                ),
                              ),
                            ),
                            el('span', { class: 'rank-badge-inline lb-col-hide-sm' },
                              RankEmblem({ tierId: tier.id, size: 22 }),
                              el('span', {}, tier.name),
                            ),
                            el('span', { class: 'lb-num lb-stars' },
                              IconStar({ size: 13, color: '#F5C451' }),
                              el('span', {}, formatNumber(stars)),
                            ),
                          );
                        }),
                      ),
                    ),
            ),
          ),
      ],
    });
  }

  // ============================================================
  // 2. LIVE 1v1 MATCHMAKING (Bot ONLY for Match #1 & #2; Match #3+ Real Players Only!)
  // ============================================================

  async function startMatchmaking() {
    const { user, profile } = getState();
    const totalPlayed = (profile?.ranked_wins || 0) + (profile?.ranked_losses || 0) + (profile?.ranked_draws || 0);
    // Warm-up bot allowed ONLY for the player's 1st & 2nd Ranked match; match #3+ strictly PvP!
    match.allowWarmupBot = totalPlayed < 2;

    match.myId = user?.id || profile?.id || 'player-local-123';
    match.battleId = null;
    match.role = null;
    match.finished = false;
    match.settled = false;
    match.myScore = 0;
    match.oppScore = 0;
    match.myCorrect = 0;
    match.oppCorrect = 0;
    match.oppAnsweredCount = 0;
    match.streak = 0;
    match.maxStreak = 0;
    match.myIndex = 0;
    match.oppIndex = 0;
    match.searchSec = 0;
    initAudio();

    renderSearching();

    match.searchTickId = setInterval(() => {
      match.searchSec += 1;
      const elTimer = document.getElementById('search-elapsed');
      if (elTimer) {
        const m = String(Math.floor(match.searchSec / 60)).padStart(2, '0');
        const s = String(match.searchSec % 60).padStart(2, '0');
        elTimer.textContent = `${m}:${s}`;
      }
    }, 1000);

    try {
      const { battleId, role, matched, userId } = await joinQueue();
      if (!isMounted || match.view !== 'searching') return;
      if (userId) match.myId = userId;
      match.battleId = battleId;
      match.role = role;

      if (matched) {
        onMatchedRealPlayer();
        return;
      }

      match.unsubMatch = watchMatchmaking(battleId, () => onMatchedRealPlayer());
      let pollTick = 0;
      match.pollId = setInterval(async () => {
        if (!isMounted || match.view !== 'searching') return;
        pollTick += 1;
        try {
          const snap = await getBattleState(match.battleId);
          if (snap && snap.opponent_joined && (snap.status === 'active' || snap.status === 'countdown')) {
            onMatchedRealPlayer();
            return;
          }
          // Every ~3.6s (or immediately if room was cancelled), heartbeat & merge any waiting opponents
          if (snap?.status === 'cancelled' || pollTick % 3 === 0) {
            const re = await joinQueue();
            if (!isMounted || match.view !== 'searching') return;
            if (re.userId) match.myId = re.userId;
            if (re.battleId && re.battleId !== match.battleId) {
              match.battleId = re.battleId;
              match.role = re.role;
              match.unsubMatch?.();
              match.unsubMatch = watchMatchmaking(re.battleId, () => onMatchedRealPlayer());
            }
            if (re.matched) {
              onMatchedRealPlayer();
            }
          }
        } catch {}
      }, Math.min(1200, MATCH_POLL_INTERVAL_MS));

      // Match #1 & #2: warm-up bot after 4.5s if no human joins.
      // Match #3+: prioritize real humans for 12s, then reveal an optional instant bot button while keeping real PvP queue active!
      if (match.allowWarmupBot) {
        match.botTimer = setTimeout(() => {
          if (isMounted && match.view === 'searching') {
            const id = match.battleId;
            const r = match.role;
            cleanupRealtime();
            if (id && r !== 'player_b') cancelQueue(id).catch(() => {});
            startWarmupOpponent();
          }
        }, 4500);
      } else {
        match.botTimer = setTimeout(() => {
          if (isMounted && match.view === 'searching') {
            const note = document.getElementById('search-status-note');
            if (note) {
              note.textContent = `Belum ada pemain asli lain yang antre saat ini (${getOnlineCount()} online). Tetap menunggu lawan asli, atau langsung mulai lawan bot latihan.`;
            }
            const botSlot = document.getElementById('search-bot-option');
            if (botSlot) botSlot.classList.remove('hidden');
          }
        }, 12000);
      }
    } catch (err) {
      console.warn('[ranked] matchmaking queue info:', err.message);
      if (String(err?.message || '').includes('SESSION_EXPIRED')) {
        cleanupRealtime();
        toast('Sesi login kamu habis, silakan masuk ulang', 'bad', 3500);
        clearSession();
        router.resetHistory();
        router.navigate('auth', {}, { replace: true });
        return;
      }
      if (match.allowWarmupBot) {
        // Match #1 & #2 warm-up fallback when queue RPC is unavailable
        match.botTimer = setTimeout(() => {
          if (isMounted && match.view === 'searching') {
            startWarmupOpponent();
          }
        }, 2800);
      } else {
        // Match #3+: inform player clearly and offer instant retry or bot match instead of infinite hang
        const statusEl = document.getElementById('search-status-note');
        if (statusEl) {
          statusEl.textContent = `Gagal terhubung ke antrean (${err.message || 'koneksi lambat'}). Kamu bisa coba lagi atau lawan bot latihan.`;
        }
        const botSlot = document.getElementById('search-bot-option');
        if (botSlot) botSlot.classList.remove('hidden');
      }
    }
  }

  function renderSearching() {
    match.view = 'searching';
    const { profile } = getState();
    const myStars = getProfileStars(profile);
    const myTier = getRankTier(myStars);

    mountShell({
      activeId: 'ranked',
      profile,
      narrow: true,
      children: [
          el('div', { class: 'panel stack gap-5', style: { maxWidth: '460px', margin: '32px auto 0', textAlign: 'center', alignItems: 'center' } },
            el('div', { class: 'spinner' }),
            el('div', { class: 'stack gap-1' },
              el('h1', { class: 't-section-title', style: { fontSize: '20px' } }, 'Mencari lawan ranked 1v1'),
              el('p', { class: 't-body', id: 'search-status-note' },
                match.allowWarmupBot
                  ? `Mencocokkan lawan di ${myTier.name} (${formatNumber(myStars)} bintang)`
                  : `Mencari pemain asli di ${myTier.name} (${getOnlineCount()} pemain online)...`),
            ),
            el('div', { class: 't-mono', id: 'search-elapsed', style: { fontSize: '18px', fontWeight: '500', color: 'var(--text-secondary)' } }, '00:00'),
            el('div', { class: 'stack gap-2', style: { width: '100%', maxWidth: '280px' } },
              el('div', { id: 'search-bot-option', class: 'hidden' },
                Button({
                  label: 'Lawan Bot Latihan',
                  variant: 'secondary',
                  block: true,
                  onClick: () => {
                    const id = match.battleId;
                    const role = match.role;
                    cleanupRealtime();
                    if (id && role !== 'player_b') cancelQueue(id).catch(() => {});
                    startWarmupOpponent();
                  },
                }),
              ),
              Button({
                label: 'Batalkan',
                variant: 'ghost',
                block: true,
                onClick: async () => {
                  const id = match.battleId;
                  const role = match.role;
                  cleanupRealtime();
                  if (id && role !== 'player_b') cancelQueue(id).catch(() => {});
                  renderHub();
                },
              }),
            ),
          ),
        ],
    });
  }

  async function onMatchedRealPlayer() {
    if (!isMounted || match.finished || match.view !== 'searching') return;
    match.view = 'arena';
    cleanupRealtime();

    try {
      const withGuard = (promise, ms, fallback) => Promise.race([
        promise.catch(() => fallback),
        new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
      ]);
      const [snap, opp, qs] = await Promise.all([
        withGuard(getBattleState(match.battleId), 4000, null),
        withGuard(fetchOpponent(match.battleId, match.myId), 4000, null),
        withGuard(fetchBattleQuestions(match.battleId), 4500, []),
      ]);
      if (!isMounted || match.finished) return;

      match.endsAt = snap?.ends_at || new Date(Date.now() + BATTLE_DURATION_SECONDS * 1000).toISOString();
      match.opponent = opp || { id: 'opp', display_name: 'Lawan Ranked', avatar_url: null, avatar_emoji: 'preset:shades', rank_stars: 0 };
      match.questions = qs?.length ? qs : await pickModeQuestions('censored_text', 24);

      sfx.battleStart();
      toast('Lawan ditemukan', 'ok', 1500);
      renderArena();
      watchLiveBattle();
      startClock();
      renderMyQuestion();
      renderOppQuestion();
    } catch (err) {
      match.view = 'hub';
      toast(err.message || 'Gagal memulai pertandingan', 'bad');
      renderHub();
    }
  }

  async function startWarmupOpponent() {
    if (!isMounted || match.finished) return;
    cleanupRealtime();
    const myStars = getProfileStars(getState().profile);
    const pool = [
      { id: 'bot', display_name: 'Raka Wibowo', avatar_url: null, avatar_emoji: 'preset:shades', rank_stars: Math.max(0, myStars + 1) },
      { id: 'bot', display_name: 'Dika Pratama', avatar_url: null, avatar_emoji: 'preset:fox', rank_stars: Math.max(0, myStars + 2) },
      { id: 'bot', display_name: 'Aulia Kirana', avatar_url: null, avatar_emoji: 'preset:cat', rank_stars: Math.max(0, myStars) },
    ];
    match.opponent = pool[Math.floor(Math.random() * pool.length)];
    match.endsAt = new Date(Date.now() + BATTLE_DURATION_SECONDS * 1000).toISOString();
    match.questions = await pickModeQuestions('censored_text', 24);

    sfx.battleStart();
    renderArena();
    startClock();
    renderMyQuestion();
    renderOppQuestion();
    runSimulatedOpponent();
  }

  function advanceOpponent(isCorrect) {
    if (match.finished || !isMounted) return;
    match.oppAnsweredCount += 1;
    addDot('opp-dots', isCorrect);
    updateScores();

    // Briefly reveal opponent's current sticker before advancing ONLY opponent's question!
    const oppBox = document.getElementById('opp-frag-box');
    const oppImg = document.getElementById('opp-frag');
    const oppPanel = document.getElementById('opp-duel-panel');
    if (oppBox) {
      oppBox.querySelectorAll('.censor-box').forEach((b) => b.classList.add('censor-box--hidden'));
    }
    if (oppImg && oppImg.dataset.zoomed === '1') {
      oppImg.style.objectFit = 'contain';
      oppImg.style.transition = 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)';
      oppImg.style.transform = 'scale(1)';
      oppImg.dataset.zoomed = '0';
    }
    if (oppPanel) {
      oppPanel.classList.remove('duel-panel--opp-hit', 'duel-panel--opp-miss');
      void oppPanel.offsetWidth;
      oppPanel.classList.add(isCorrect ? 'duel-panel--opp-hit' : 'duel-panel--opp-miss');
      setTimeout(() => oppPanel.classList.remove('duel-panel--opp-hit', 'duel-panel--opp-miss'), 480);
    }

    clearTimeout(match.oppRevealTimer);
    match.oppRevealTimer = setTimeout(() => {
      if (match.finished || !isMounted) return;
      match.oppIndex += 1;
      renderOppQuestion();
    }, 520);
  }

  function runSimulatedOpponent() {
    const tick = () => {
      if (match.finished || !isMounted) return;
      const remaining = (new Date(match.endsAt).getTime() - Date.now()) / 1000;
      if (remaining <= 0) return;

      const right = Math.random() < 0.58;
      if (right) {
        match.oppScore += 100 + Math.floor(Math.random() * 20);
        match.oppCorrect += 1;
      }
      advanceOpponent(right);
      match.botTimer = setTimeout(tick, 3100 + Math.random() * 2500);
    };
    match.botTimer = setTimeout(tick, 2800 + Math.random() * 1400);
  }

  function watchLiveBattle() {
    const syncFromSnap = (snap) => {
      if (!snap || match.finished) return;
      const prevOppCorrect = match.oppCorrect;
      if (typeof snap.my_score === 'number') match.myScore = Math.max(match.myScore, snap.my_score);
      if (typeof snap.opp_score === 'number') match.oppScore = Math.max(match.oppScore, snap.opp_score);
      if (typeof snap.my_correct === 'number') match.myCorrect = Math.max(match.myCorrect, snap.my_correct);
      if (typeof snap.opp_correct === 'number') match.oppCorrect = Math.max(match.oppCorrect, snap.opp_correct);
      updateScores();
      if (match.oppCorrect > prevOppCorrect && match.oppIndex < match.oppCorrect) {
        advanceOpponent(true);
      }
      if (snap.status === 'finished' && !match.finished) {
        finalizeBattle({ winner: snap.winner, is_draw: snap.is_draw });
      }
    };

    match.unsubBattle = watchBattle(match.battleId, {
      onBattle: (row) => {
        if (!row) return;
        const iAmA = row.player_a === match.myId;
        const prevOppCorrect = match.oppCorrect;
        match.myScore = iAmA ? row.score_a : row.score_b;
        match.oppScore = iAmA ? row.score_b : row.score_a;
        match.myCorrect = iAmA ? row.correct_a : row.correct_b;
        match.oppCorrect = iAmA ? row.correct_b : row.correct_a;
        updateScores();
        if (match.oppCorrect > prevOppCorrect && match.oppIndex < match.oppCorrect) {
          advanceOpponent(true);
        }
        if (row.status === 'finished' && !match.finished) finalizeBattle(row);
      },
      onAnswer: (ansRow) => {
        if (!ansRow || ansRow.user_id === match.myId) return;
        advanceOpponent(Boolean(ansRow.is_correct));
      },
    });

    // Reliable fallback poll so live scores & opponent progress always sync even if Realtime WS drops
    clearInterval(match.pollId);
    match.pollId = setInterval(async () => {
      if (!isMounted || match.finished || !match.battleId) return;
      try {
        const snap = await getBattleState(match.battleId);
        syncFromSnap(snap);
      } catch {}
    }, 1800);
  }

  // ============================================================
  // 3. 1v1 DUEL ARENA (Independent My Sticker vs Opponent Sticker!)
  // ============================================================

  function renderArena() {
    match.view = 'arena';
    const me = getState().profile;
    const opp = match.opponent || { display_name: 'Lawan', rank_stars: 0 };
    const oppStars = getProfileStars(opp);

    mount(
      el('div', { class: 'arena-frame' },
        el('div', { class: 'row-between' },
          el('div', { class: 'row gap-2' },
            RankEmblem({ tierId: getRankTier(getProfileStars(me)).id, size: 22 }),
            el('span', { style: { fontSize: '15px', fontWeight: '500' } }, 'Ranked 1v1'),
          ),
          el('div', { class: 'row gap-3' },
            el('span', { class: 't-mono', id: 'arena-clock', style: { fontSize: '16px', fontWeight: '500' } }, `${BATTLE_DURATION_SECONDS}d`),
            Button({
              label: 'Menyerah',
              variant: 'ghost',
              size: 'sm',
              onClick: async () => {
                const ok = await confirmDialog({
                  title: 'Menyerah dari duel',
                  body: 'Pertandingan akan diakhiri dan dianggap kalah',
                  confirmLabel: 'Menyerah',
                  cancelLabel: 'Lanjut duel',
                  danger: true,
                });
                if (ok) finalizeBattle(null, true);
              },
            }),
          ),
        ),

        el('div', { class: 'progress' },
          el('div', { class: 'progress__fill', id: 'arena-progress', style: { transform: 'scaleX(1)' } }),
        ),

        el('div', { class: 'arena-split arena-split--vertical' },
          // TOP: Opponent compact live card (advances ONLY when OPPONENT answers!)
          el('div', { class: 'duel-panel duel-panel--opp-top', id: 'opp-duel-panel' },
            el('div', { class: 'duel-opp-main' },
              el('div', { class: 'duel-opp-head' },
                el('div', { class: 'row gap-2' },
                  el('span', { class: 'lb-avatar' }, renderAvatarImg(opp)),
                  el('div', {},
                    el('div', { class: 'row gap-2' },
                      el('span', { style: { fontSize: '14px', fontWeight: '600' } }, opp.display_name || 'Lawan'),
                      el('span', { class: 'tag' }, 'Lawan'),
                    ),
                    el('div', { class: 't-meta t-mono row gap-2', style: { marginTop: '2px' } },
                      el('span', { id: 'opp-q-badge' }, 'Soal 1'),
                      el('span', { class: 'row gap-1' },
                        IconStar({ size: 11, color: '#F5C451' }),
                        el('span', {}, `${formatNumber(oppStars)}`),
                      ),
                    ),
                  ),
                ),
                el('div', { class: 'duel-score-pill' },
                  el('span', { class: 't-meta' }, 'Skor'),
                  el('span', { class: 't-mono', id: 'opp-score', style: { fontSize: '18px', fontWeight: '600' } }, '0'),
                ),
              ),
              el('div', { class: 'duel-dots', id: 'opp-dots' }),
            ),
            el('div', { class: 'duel-opp-preview' },
              el('div', { class: 'duel-frag__box duel-frag__box--opp', id: 'opp-frag-box' },
                el('img', { id: 'opp-frag', alt: 'Stiker lawan' }),
              ),
            ),
          ),

          // BOTTOM: Your main interactive duel stage (advances ONLY when YOU answer)
          el('div', { class: 'duel-panel duel-panel--me' },
            el('div', { class: 'row-between' },
              el('div', { class: 'row gap-2' },
                el('span', { class: 'lb-avatar' }, renderAvatarImg(me)),
                el('div', {},
                  el('div', { class: 'row gap-2' },
                    el('span', { style: { fontSize: '14px', fontWeight: '600' } }, me?.display_name || 'Kamu'),
                    el('span', { class: 'tag tag--accent' }, 'Kamu'),
                  ),
                  el('div', { class: 't-meta t-mono', id: 'my-q-badge', style: { marginTop: '2px' } }, 'Soal 1'),
                ),
              ),
              el('div', { class: 'duel-score-pill duel-score-pill--me' },
                el('span', { class: 't-meta' }, 'Skor'),
                el('span', { class: 't-mono', id: 'my-score', style: { fontSize: '20px', fontWeight: '600', color: 'var(--accent)' } }, '0'),
              ),
            ),
            el('div', { class: 'duel-frag duel-frag--me' },
              el('div', { class: 'duel-frag__box', id: 'my-frag-box' },
                el('img', { id: 'my-frag', alt: 'Stiker duel kamu' }),
              ),
            ),
            el('div', { class: 'duel-opts', id: 'my-opts' }),
            el('div', { class: 'duel-dots', id: 'my-dots' }),
          ),
        ),
      ),
    );
  }

  function applyStickerToBox(q, imgEl, boxEl) {
    if (!q || !imgEl || !boxEl) return;
    const knownBoxes = resolveKnownCensorBoxes(q);

    // Clean up any previous censor overlays, zoom transforms, and silent video stickers
    boxEl.querySelectorAll('.censor-box').forEach((b) => b.remove());
    boxEl.querySelectorAll('video.duel-frag__video').forEach((v) => {
      try { v.pause(); } catch {}
      v.remove();
    });
    imgEl.style.transition = 'none';
    imgEl.style.transform = '';
    imgEl.style.transformOrigin = '';
    imgEl.style.objectFit = 'contain';
    imgEl.dataset.zoomed = '0';

    if (q.video_url) {
      imgEl.style.display = 'none';
      const v = el('video', {
        class: 'duel-frag__video',
        src: q.video_url,
        poster: q.poster_url || undefined,
        autoplay: true,
        loop: true,
        muted: true,
        playsinline: true,
        preload: 'auto',
      });
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.loop = true;
      boxEl.prepend(v);
      v.play().catch(() => {});
      mountCensorBoxes(boxEl, knownBoxes || [{ top: 72, left: 0, width: 100, height: 28 }]);
      return;
    }

    imgEl.style.display = '';
    const imgUrl = q.full_image_url || q.blank_image_url || q.imageUrl;
    imgEl.src = imgUrl;

    // Textless stickers (e.g. jomok19, Mas Rusdi jomok30, etc.) -> strictly 1/8 Zoom mechanic, NEVER censor boxes!
    if (isTextlessSticker(q)) {
      const origin = pickDeterministicZoomOrigin(q);
      imgEl.style.visibility = 'visible';
      imgEl.style.objectFit = 'cover';
      imgEl.style.transformOrigin = `${origin.x} ${origin.y}`;
      imgEl.style.transform = 'scale(3.15)';
      imgEl.dataset.zoomed = '1';
      return;
    }

    if (knownBoxes) {
      imgEl.style.visibility = 'visible';
      mountCensorBoxes(boxEl, knownBoxes);
    } else {
      imgEl.style.visibility = 'hidden';
      const runDetect = () => {
        mountCensorBoxes(boxEl, detectMemeTextBoxes(imgEl));
        imgEl.style.visibility = 'visible';
      };
      if (imgEl.complete && imgEl.naturalWidth > 0) runDetect();
      else imgEl.addEventListener('load', runDetect, { once: true });
    }
  }

  function renderMyQuestion() {
    if (match.finished || !match.questions.length) return;
    const q = match.questions[match.myIndex % match.questions.length];
    if (!q) return;

    match.locked = false;
    const badge = document.getElementById('my-q-badge');
    if (badge) badge.textContent = `Soal ${match.myIndex + 1}`;

    applyStickerToBox(q, document.getElementById('my-frag'), document.getElementById('my-frag-box'));

    const host = document.getElementById('my-opts');
    if (!host) return;
    host.replaceChildren(
      ...(q.options || []).map((opt, idx) =>
        el('button', {
          class: 'duel-opt',
          type: 'button',
          dataset: { value: opt },
          onClick: (e) => submitChoice(q, opt, e.currentTarget),
        },
          el('span', { class: 'keycap' }, LETTERS[idx]),
          el('span', {}, opt),
        ),
      ),
    );
  }

  function renderOppQuestion() {
    if (match.finished || !match.questions.length) return;
    const q = match.questions[match.oppIndex % match.questions.length];
    if (!q) return;

    const badge = document.getElementById('opp-q-badge');
    if (badge) badge.textContent = `Soal ${match.oppIndex + 1}`;

    applyStickerToBox(q, document.getElementById('opp-frag'), document.getElementById('opp-frag-box'));
  }

  async function submitChoice(q, choice, btn) {
    if (match.locked || match.finished) return;
    match.locked = true;

    const correctLower = formatOptionText(q.correct_answer).toLowerCase();
    const isCorrect = formatOptionText(choice).toLowerCase() === correctLower;

    document.querySelectorAll('#my-opts .duel-opt').forEach((b) => {
      b.disabled = true;
      const valLower = formatOptionText(b.dataset.value).toLowerCase();
      if (valLower === correctLower) b.classList.add('duel-opt--correct');
      else if (b === btn && !isCorrect) b.classList.add('duel-opt--wrong');
    });

    // Reveal ONLY your own sticker (uncensor text OR zoom out 1/8 crop; opponent's sticker stays untouched!)
    const myBox = document.getElementById('my-frag-box');
    const myImg = document.getElementById('my-frag');
    if (myBox) {
      myBox.querySelectorAll('.censor-box').forEach((b) => b.classList.add('censor-box--hidden'));
    }
    if (myImg && myImg.dataset.zoomed === '1') {
      myImg.style.objectFit = 'contain';
      myImg.style.transition = 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)';
      myImg.style.transform = 'scale(1)';
      myImg.dataset.zoomed = '0';
    }

    const myPanel = document.querySelector('.duel-panel--me');
    const myScoreEl = document.getElementById('my-score');
    if (isCorrect) {
      const prevScore = match.myScore;
      match.streak += 1;
      match.maxStreak = Math.max(match.maxStreak, match.streak);
      match.myCorrect += 1;
      const pts = 100 + Math.max(0, match.streak - 1) * 20;
      match.myScore += pts;
      sfx.correct(match.streak);
      triggerCorrectEffect(btn, pts, match.streak, myPanel);
      animateScoreValue(myScoreEl, prevScore, match.myScore, '');
    } else {
      const prevStreak = match.streak;
      match.streak = 0;
      sfx.wrong();
      triggerWrongEffect(btn, myPanel, 'Salah', prevStreak);
    }

    addDot('my-dots', isCorrect);

    if (match.battleId && match.opponent?.id !== 'bot') {
      try {
        const res = await submitBattleAnswer(match.battleId, q.id, choice);
        match.myScore = res.my_score;
        match.myCorrect = res.my_correct;
        updateScores();
      } catch {}
    }

    setTimeout(() => {
      if (match.finished) return;
      match.myIndex += 1;
      renderMyQuestion(); // ONLY your question advances!
    }, isCorrect ? 520 : 850);
  }

  function addDot(id, ok) {
    const host = document.getElementById(id);
    if (!host) return;
    if (host.children.length >= 16) host.removeChild(host.firstChild);
    host.appendChild(el('span', { class: `duel-dot${ok ? ' duel-dot--ok' : ' duel-dot--bad'}` }));
  }

  function updateScores() {
    const myEl = document.getElementById('my-score');
    const oppEl = document.getElementById('opp-score');
    if (myEl) myEl.textContent = formatNumber(match.myScore);
    if (oppEl) oppEl.textContent = formatNumber(match.oppScore);
  }

  function startClock() {
    const endMs = new Date(match.endsAt).getTime();
    const tick = () => {
      if (match.finished || !isMounted) return;
      const rem = Math.max(0, (endMs - Date.now()) / 1000);
      const clock = document.getElementById('arena-clock');
      const bar = document.getElementById('arena-progress');
      if (clock) clock.textContent = `${Math.ceil(rem)}d`;
      if (bar) {
        bar.style.transform = `scaleX(${Math.max(0, rem / BATTLE_DURATION_SECONDS)})`;
        if (rem <= 10) bar.className = 'progress__fill progress__fill--bad';
      }
      if (rem <= 0) {
        finalizeBattle();
        return;
      }
      match.clockId = requestAnimationFrame(tick);
    };
    tick();
  }

  // ============================================================
  // 4. MOBILE LEGENDS-STYLE POST-MATCH RESULT SCREEN
  //    (Center Heraldic Rank Banner + Star-Raising Point + Protection Point)
  // ============================================================

  async function finalizeBattle(serverRow = null, forfeited = false) {
    if (match.settled) return;
    match.settled = true;
    match.finished = true;
    cleanupRealtime();

    const isBot = match.opponent?.id === 'bot';
    if (!isBot && match.battleId) {
      try { await settleBattle(match.battleId); } catch {}
    }

    const prevStars = getProfileStars(getState().profile);
    const prevTier = getRankTier(prevStars);

    const iWon = forfeited
      ? false
      : (serverRow?.winner ? serverRow.winner === match.myId : match.myScore > match.oppScore);
    const isDraw = forfeited ? false : (match.myScore === match.oppScore);

    const rec = await recordBattleResult({
      myScore: match.myScore,
      oppScore: match.oppScore,
      won: iWon,
      isDraw,
      myCorrect: match.myCorrect,
      maxStreak: match.maxStreak,
    }).catch(() => null);

    if (rec?.profile) applyProfile(rec.profile);

    const newStars = rec?.newStars ?? prevStars;
    const actualDelta = rec?.starDelta ?? 0;
    const bonusStars = rec?.bonusStars ?? 0;
    const newTier = getRankTier(newStars);
    const didRankUp = newTier.minStars > prevTier.minStars;

    const prevRaising = rec?.prevRaising ?? 0;
    const newRaising = rec?.newRaising ?? 0;
    const gainedRaising = rec?.gainedRaising ?? 0;
    const raisingBreakdown = rec?.raisingBreakdown ?? [];

    const prevProtection = rec?.prevProtection ?? 0;
    const newProtection = rec?.newProtection ?? 0;
    const gainedProtection = rec?.gainedProtection ?? 0;
    const protectionTriggered = Boolean(rec?.protectionTriggered);
    const protectedAtOne = Boolean(rec?.protectedAtOne);

    if (didRankUp) {
      setTimeout(() => {
        triggerRankUpCeremony({ fromTier: prevTier, toTier: newTier, stars: newStars });
      }, 1450);
    }

    const raisingStartPct = Math.min(100, Math.round((prevRaising / STAR_RAISING_MAX) * 100));
    const raisingEndPct = Math.min(100, Math.round((newRaising / STAR_RAISING_MAX) * 100));
    const protStartPct = Math.min(100, Math.round((prevProtection / PROTECTION_MAX) * 100));
    const protEndPct = Math.min(100, Math.round((newProtection / PROTECTION_MAX) * 100));

    match.view = 'result';
    mount(
      el('div', { class: 'ml-result-page' },
        el('div', { class: 'ml-result-shell' },

          // LEFT: Star-Raising Point (0/100 -> +1 Bonus Star)
          el('section', { class: 'ml-meter-card', id: 'ml-raising-card' },
            el('div', { class: 'ml-meter-head' },
              el('span', { class: 'ml-meter-icon ml-meter-icon--star' }, IconStar({ size: 22, color: '#F5C451' })),
              el('div', { class: 'grow' },
                el('div', { class: 'ml-meter-title' }, 'Star-Raising Point'),
                el('div', { class: 'ml-meter-nums' },
                  el('span', { class: 't-mono', id: 'ml-raising-frac' }, `${prevRaising}/${STAR_RAISING_MAX}`),
                  gainedRaising > 0 ? el('span', { class: 'ml-meter-gain' }, `+${gainedRaising}`) : null,
                  el('span', { class: 't-mono t-meta', id: 'ml-raising-pct', style: { marginLeft: 'auto' } }, `${raisingStartPct}%`),
                ),
              ),
            ),

            el('div', { class: 'ml-meter-bar' },
              el('div', {
                class: 'ml-meter-bar__fill ml-meter-bar__fill--star',
                id: 'ml-raising-fill',
                style: { width: `${raisingStartPct}%` },
              }),
            ),

            el('p', { class: 'ml-meter-desc' },
              bonusStars > 0
                ? `Penuh! Kamu mendapat +${bonusStars} bintang tambahan.`
                : 'Capai 100% untuk mendapatkan 1 bintang tambahan.'),

            raisingBreakdown.length > 0
              ? el('div', { class: 'ml-breakdown' },
                  ...raisingBreakdown.map((item, idx) =>
                    el('div', {
                      class: 'ml-breakdown__row ml-breakdown__row--anim',
                      style: { animationDelay: `${200 + idx * 120}ms` },
                    },
                      el('span', {}, item.label),
                      el('span', { class: 't-mono ml-breakdown__val' }, `+${item.pts}`),
                    ),
                  ),
                )
              : null,
          ),

          // CENTER: Heraldic Rank Banner (MLBB Centerpiece with Animated Star Gain / Burn)
          el('section', { class: `ml-banner ml-banner--${newTier.id}` },
            el('div', { class: `ml-outcome ml-outcome--${isDraw ? 'draw' : (iWon ? 'win' : 'lose')}` },
              isDraw ? 'SERI' : (iWon ? 'KEMENANGAN' : 'KEKALAHAN'),
            ),

            el('div', { class: 'ml-duel-score t-mono' },
              el('span', {}, `${formatNumber(match.myScore)}`),
              el('span', { class: 't-meta' }, 'vs'),
              el('span', { class: 't-meta' }, `${formatNumber(match.oppScore)}`),
            ),

            el('div', { class: `ml-banner__crest ranked-emblem-stage ranked-emblem-stage--${newTier.id}` },
              RankEmblem({ tierId: newTier.id, size: 102 }),
            ),

            el('div', { class: 'ml-banner__rank' }, newTier.name),

            el('div', {
              class: `ml-star-change${actualDelta > 0 ? ' ml-star-change--up' : (actualDelta < 0 ? ' ml-star-change--down' : '')}`,
              id: 'ml-star-pill',
            },
              el('span', { class: 'ml-star-change__icon', id: 'ml-star-icon' }, IconStar({ size: 24, color: '#F5C451' })),
              el('span', { class: 'ml-star-change__total t-mono', id: 'ml-star-total' }, formatNumber(prevStars)),
              el('span', { class: 'ml-star-change__delta t-mono', id: 'ml-star-delta', style: { opacity: '0' } },
                actualDelta > 0
                  ? `+${actualDelta}`
                  : (actualDelta < 0 ? `${actualDelta}` : (protectionTriggered || protectedAtOne ? 'Aman' : '0'))),
            ),

            el('div', { class: 't-meta', style: { marginTop: '4px' } },
              `Lawan: ${match.opponent?.display_name || 'Pemain'}`),
          ),

          // RIGHT: Protection Point (0/120 -> blocks -1 star on defeat)
          el('section', { class: 'ml-meter-card', id: 'ml-prot-card' },
            el('div', { class: 'ml-meter-head' },
              el('span', { class: 'ml-meter-icon ml-meter-icon--shield' }, IconRanked({ size: 22, color: '#60A5FA' })),
              el('div', { class: 'grow' },
                el('div', { class: 'ml-meter-title' }, 'Protection Point'),
                el('div', { class: 'ml-meter-nums' },
                  el('span', { class: 't-mono', id: 'ml-prot-frac' }, `${prevProtection}/${PROTECTION_MAX}`),
                  gainedProtection > 0 ? el('span', { class: 'ml-meter-gain ml-meter-gain--shield' }, `+${gainedProtection}`) : null,
                  el('span', { class: 't-mono t-meta', id: 'ml-prot-pct', style: { marginLeft: 'auto' } }, `${protStartPct}%`),
                ),
              ),
            ),

            el('div', { class: 'ml-meter-bar' },
              el('div', {
                class: 'ml-meter-bar__fill ml-meter-bar__fill--shield',
                id: 'ml-prot-fill',
                style: { width: `${protStartPct}%` },
              }),
            ),

            el('p', { class: 'ml-meter-desc' },
              protectionTriggered
                ? 'Protection Point aktif! Bintangmu tidak berkurang pada kekalahan ini.'
                : protectedAtOne
                  ? 'Bintang 1 terlindungi dan tidak bisa berkurang lagi.'
                  : 'Capai 100% agar bintangmu tidak berkurang saat kalah.'),
          ),
        ),

        // Bottom CTA row
        el('div', { class: 'ml-result-actions' },
          Button({
            label: 'Cari lawan lagi',
            variant: 'secondary',
            size: 'lg',
            onClick: () => startMatchmaking(),
          }),
          Button({
            label: 'Lanjutkan',
            variant: 'primary',
            size: 'lg',
            onClick: () => {
              loadLeaderboard();
              renderHub();
            },
          }),
        ),
      ),
    );

    // Choreographed Post-Match Animation Sequence (Meters -> Star Gain / Star Burn / Protection)
    const animateMeterText = (fracId, pctId, fromVal, toVal, maxVal) => {
      const fNode = document.getElementById(fracId);
      const pNode = document.getElementById(pctId);
      if (!fNode && !pNode) return;
      const t0 = performance.now();
      const dur = 680;
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        const cur = Math.round(fromVal + (toVal - fromVal) * eased);
        if (fNode) fNode.textContent = `${cur}/${maxVal}`;
        if (pNode) pNode.textContent = `${Math.min(100, Math.round((cur / maxVal) * 100))}%`;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    // Stage 1 (180ms): Star-Raising Point bar + counter animation + SFX
    setTimeout(() => {
      if (!isMounted || match.view !== 'result') return;
      const rf = document.getElementById('ml-raising-fill');
      const rc = document.getElementById('ml-raising-card');
      if (rf) rf.style.width = `${bonusStars > 0 ? 100 : raisingEndPct}%`;
      if (gainedRaising > 0) {
        sfx.meterFill('star');
        rc?.classList.add('ml-meter-card--pulse-star');
        animateMeterText('ml-raising-frac', 'ml-raising-pct', prevRaising, bonusStars > 0 ? STAR_RAISING_MAX : newRaising, STAR_RAISING_MAX);
        if (bonusStars > 0) {
          setTimeout(() => {
            if (rf) rf.style.width = `${raisingEndPct}%`;
            animateMeterText('ml-raising-frac', 'ml-raising-pct', 0, newRaising, STAR_RAISING_MAX);
          }, 720);
        }
      }
    }, 180);

    // Stage 2 (540ms): Protection Point bar + counter animation + SFX
    setTimeout(() => {
      if (!isMounted || match.view !== 'result') return;
      const pf = document.getElementById('ml-prot-fill');
      const pc = document.getElementById('ml-prot-card');
      if (pf) pf.style.width = `${protEndPct}%`;
      if (gainedProtection > 0) {
        sfx.meterFill('shield');
        pc?.classList.add('ml-meter-card--pulse-shield');
        animateMeterText('ml-prot-frac', 'ml-prot-pct', prevProtection, newProtection, PROTECTION_MAX);
      }
    }, 540);

    // Stage 3 (940ms): Center Star Gain (+1/+2★) OR Star Burn (-1★) OR Protected Shield!
    setTimeout(() => {
      if (!isMounted || match.view !== 'result') return;
      const pill = document.getElementById('ml-star-pill');
      const icon = document.getElementById('ml-star-icon');
      const total = document.getElementById('ml-star-total');
      const delta = document.getElementById('ml-star-delta');

      if (total) total.textContent = formatNumber(newStars);
      if (delta) delta.style.opacity = '1';

      if (actualDelta > 0) {
        pill?.classList.add('ml-star-anim--gain');
        icon?.classList.add('ml-star-icon--pop');
        sfx.starGain(actualDelta >= 2);
        triggerStarChangeEffect(pill, actualDelta >= 2 ? 'bonus' : 'gain');
      } else if (actualDelta < 0) {
        pill?.classList.add('ml-star-anim--burn');
        icon?.classList.add('ml-star-icon--burn');
        sfx.starLose();
        triggerStarChangeEffect(pill, 'burn');
      } else if (protectionTriggered || protectedAtOne) {
        pill?.classList.add('ml-star-anim--protected');
        sfx.starProtected();
        triggerStarChangeEffect(pill, 'protected');
      } else if (iWon) {
        sfx.battleEnd();
      }
    }, 940);
  }

  function cleanupRealtime() {
    if (match.clockId) cancelAnimationFrame(match.clockId);
    match.clockId = null;
    clearInterval(match.pollId);
    clearInterval(match.searchTickId);
    clearTimeout(match.botTimer);
    clearTimeout(match.oppRevealTimer);
    match.pollId = null;
    match.searchTickId = null;
    match.botTimer = null;
    match.oppRevealTimer = null;
    match.unsubBattle?.();
    match.unsubMatch?.();
    match.unsubBattle = null;
    match.unsubMatch = null;
  }

  return () => {
    if (match.view === 'searching' && match.battleId && match.role !== 'player_b') {
      cancelQueue(match.battleId).catch(() => {});
    }
    isMounted = false;
    match.finished = true;
    cleanupRealtime();
  };
}
