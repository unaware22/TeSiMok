/**
 * services/fallback-data.js
 * Local state & fallback datasets for TeSiMok:
 * - Survival Leaderboard (Beranda)
 * - Ranked 1v1 Leaderboard across 5 Rank Tiers (Ranked)
 * - Muani Donation Leaderboard (Donasi)
 * - 3 Sticker Mechanics Question Bank (Zoom 1/4, Teks Sensor, Video + Suara)
 */

import { TEXTLESS_STICKER_FILES, STICKER_CENSOR_MAP } from '../lib/text-censor.js';

export const DEFAULT_PROFILE = {
  id: 'player-local-123',
  display_name: 'Pemain',
  avatar_emoji: 'preset:shades',
  avatar_url: null,
  survival_best_score: 0,
  survival_best_rounds: 0,
  rank_stars: 0,
  rating: 0,
  star_raising_pts: 0,
  protection_pts: 0,
  ranked_wins: 0,
  ranked_losses: 0,
  ranked_draws: 0,
  battle_score: 0,
  total_score: 0,
  sound_enabled: true,
};

const GUEST_IDENTITY_KEY = 'tesimok_guest_identity_v1';
const GUEST_PRESET_KEYS = ['preset:shades', 'preset:fox', 'preset:cat', 'preset:ninja', 'preset:panda', 'preset:frog', 'preset:bot', 'preset:astro'];

/**
 * Generate or reuse a unique persistent Guest#NNNNN identity on this browser
 * so every guest has a distinct tag that survives page reloads.
 */
export function getOrCreateGuestIdentity() {
  try {
    const raw = localStorage.getItem(GUEST_IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id && parsed?.display_name) return parsed;
    }
  } catch {}

  let num = 10000 + Math.floor(Math.random() * 89999);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    num = 10000 + (arr[0] % 90000);
  }
  const uid = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    ? `guest-${crypto.randomUUID()}`
    : `guest-${num}-${Date.now().toString(36)}`;

  const identity = {
    id: uid,
    display_name: `Guest#${num}`,
    avatar_emoji: GUEST_PRESET_KEYS[num % GUEST_PRESET_KEYS.length],
    is_guest: true,
  };
  try {
    localStorage.setItem(GUEST_IDENTITY_KEY, JSON.stringify(identity));
  } catch {}
  return identity;
}

export const RAW_QUESTION_BANK = [
  { file: 'jomok1', answer: 'Bersiaplah', options: ['Bersiaplah', 'Yang Nanya Siapa', 'Tertawa Tapi Terluka', 'Sedang Sibuk'] },
  { file: 'jomok2', answer: 'Berotak Kontol', options: ['Berotak Kontol', 'Sedang Sibuk', 'Dikira Lucu', 'Tertawa Tapi Terluka'] },
  { file: 'jomok3', answer: 'Rusdi', options: ['Rusdi', 'Sedang Sibuk', 'Berotak Kontol', 'Ada Ada Saja'] },
  { file: 'jomok4', answer: 'Gw Lagi Yang Kena', options: ['Gw Lagi Yang Kena', 'Dikira Lucu', 'Gk', 'Rusdi'] },
  { file: 'jomok5', answer: 'Langsung Sigma Gw Bjiir', options: ['Langsung Sigma Gw Bjiir', 'Berotak Kontol', 'Dikira Lucu', 'Aku Nak'] },
  { file: 'jomok6', answer: 'Gk', options: ['Gk', 'Dikira Lucu', 'Tertawa Tapi Terluka', 'Aku Nak'] },
  { file: 'jomok7', answer: 'Sedang Sibuk', options: ['Sedang Sibuk', 'Gk', 'Rusdi', 'Bersiaplah'] },
  { file: 'jomok8', answer: 'Aku Nak', options: ['Aku Nak', 'Ada Ada Saja', 'Tertawa Tapi Terluka', 'Dikira Lucu'] },
  { file: 'jomok9', answer: 'Yang Nanya Siapa', options: ['Yang Nanya Siapa', 'Bersiaplah', 'Gw Lagi Yang Kena', 'Aku Nak'] },
  { file: 'jomok10', answer: 'Dikira Lucu', options: ['Dikira Lucu', 'Ada Ada Saja', 'Gw Lagi Yang Kena', 'Sedang Sibuk'] },
  { file: 'jomok11', answer: 'Ada Ada Saja', options: ['Ada Ada Saja', 'Aku Nak', 'Dikira Lucu', 'Langsung Sigma Gw Bjiir'] },
  { file: 'jomok12', answer: 'Tertawa Tapi Terluka', options: ['Tertawa Tapi Terluka', 'Gk', 'Aku Nak', 'Dikira Lucu'] },
  { file: 'jomok13', answer: 'Ape Tu Woi', options: ['Ape Tu Woi', 'Nak Ikot', 'Amba Remaja', 'Aku Bilangin Ke Polisi'] },
  { file: 'jomok14', answer: 'Mas Amba', options: ['Mas Amba', 'Duh Ketahuan', 'Awas Gw Lagi Sigma', 'Amba Remaja'] },
  { file: 'jomok15', answer: 'Kanaratzu Katsu', options: ['Kanaratzu Katsu', 'Mas Amba', 'Ambatron', 'Awas Gw Lagi Sigma'] },
  { file: 'jomok16', answer: 'Kontol Emosimu Kawan', options: ['Kontol Emosimu Kawan', 'Alamak', 'Banyak Omong Lu Suki', 'Sebaiknya Jangan Terlalu Gegabah'] },
  { file: 'jomok17', answer: 'Awas Gw Lagi Sigma', options: ['Awas Gw Lagi Sigma', 'Ngab Owi', 'Mas Amba', 'Ambatron'] },
  { file: 'jomok18', answer: 'Sebaiknya Jangan Terlalu Gegabah', options: ['Sebaiknya Jangan Terlalu Gegabah', 'Ape Tu Woi', 'Ngab Owi', 'Mas Amba'] },
  { file: 'jomok19', answer: 'Mas Amba', options: ['Mas Amba', 'Ape Tu Woi', 'Aku Bilangin Ke Polisi', 'Mas Rusdi'] },
  { file: 'jomok21', answer: 'Banyak Omong Lu Suki', options: ['Banyak Omong Lu Suki', 'Mas Rusdi', 'Ape Tu Woi', 'Duh Ketahuan'] },
  { file: 'jomok22', answer: 'Nak Ikot', options: ['Nak Ikot', 'Aku Bilangin Ke Polisi', 'Halah Nyocot', 'Amba Remaja'] },
  { file: 'jomok23', answer: 'Mas Amba', options: ['Mas Amba', 'Sebaiknya Jangan Terlalu Gegabah', 'Mas Rusdi', 'Ngab Owi'] },
  { file: 'jomok24', answer: 'Alamak', options: ['Alamak', 'Sebaiknya Jangan Terlalu Gegabah', 'Mas Rusdi', 'Kontol Emosimu Kawan'] },
  { file: 'jomok25', answer: 'Aku Bilangin Ke Polisi', options: ['Aku Bilangin Ke Polisi', 'Ngab Owi', 'Mas Rusdi', 'Nak Ikot'] },
  { file: 'jomok26', answer: 'Duh Ketahuan', options: ['Duh Ketahuan', 'Mas Amba', 'Kontol Emosimu Kawan', 'Ambatron'] },
  { file: 'jomok27', answer: 'Tak Bosan Bosan Aku Memandangmu', options: ['Tak Bosan Bosan Aku Memandangmu', 'Halah Nyocot', 'Alamak', 'Duh Ketahuan'] },
  { file: 'jomok28', answer: 'Mas Fuad Sparta', options: ['Mas Fuad Sparta', 'Mas Rusdi', 'Mas Amba', 'Ambatron'] },
  { file: 'jomok29', answer: 'Halah Nyocot', options: ['Halah Nyocot', 'Banyak Omong Lu Suki', 'Duh Ketahuan', 'Tak Bosan Bosan Aku Memandangmu'] },
  { file: 'jomok30', answer: 'Mas Rusdi', options: ['Mas Rusdi', 'Amba Remaja', 'Mas Amba', 'Ngab Owi'] },
  { file: 'jomok32', answer: 'Ngab Owi', options: ['Ngab Owi', 'Mas Amba', 'Mas Rusdi', 'Ambatron'] },
  { file: 'jomok33', answer: 'Amba Remaja', options: ['Amba Remaja', 'Mas Rusdi', 'Mas Fuad Sparta', 'Ngab Owi'] },
  { file: 'jomok34', answer: 'Ambatron', options: ['Ambatron', 'Mas Amba', 'Mas Fuad Sparta', 'Ngab Owi'] },
];

// Strictly separate textless stickers (Zoom 1/6 ONLY) from text stickers (Censored Text ONLY)
export const DEFAULT_QUESTIONS = RAW_QUESTION_BANK.map((item, idx) => {
  const isTextless = TEXTLESS_STICKER_FILES.has(item.file);
  const fullUrl = `/stickers/${item.file}.webp`;
  return {
    id: idx + 1,
    file: item.file,
    has_text: !isTextless,
    sticker_type: isTextless ? 'zoom_sticker' : 'censored_text',
    censor_boxes: isTextless ? null : (STICKER_CENSOR_MAP[item.file] || null),
    full_image_url: fullUrl,
    blank_image_url: fullUrl,
    fragment_url: `/fragments/frag_${item.file}.webp`,
    imageUrl: fullUrl,
    fallback_image_url: fullUrl,
    correct_answer: item.answer,
    options: item.options,
    category: idx >= 20 ? 'jomok' : 'suki',
  };
});

// Special Animated Video + Audio Stickers (ONLY real moving video stickers with original sound!)
export const DEFAULT_VIDEO_AUDIO_QUESTIONS = [
  {
    id: 'va-kita-hitamkan',
    sticker_type: 'video_audio',
    title: 'Kita Hitamkan',
    poster_url: '/video-stickers/kita-hitamkan.webp',
    video_url: '/video-stickers/kita-hitamkan.mp4',
    correct_answer: 'Kita Hitamkan',
    audio_url: null, // uses the built-in original audio track directly from kita-hitamkan.mp4 on reveal
    audio_options: [
      { id: 'kh-1', label: 'Kita Hitamkan', duration: '0:05', audioUrl: '/video-stickers/kita-hitamkan.mp3', isCorrect: true },
      { id: 'kh-2', label: 'Sirine Polisi', duration: '0:02', audioUrl: 'synth:siren_polisi', isCorrect: false },
      { id: 'kh-3', label: 'Beat Phonk Sigma', duration: '0:02', audioUrl: 'synth:sigma_phonk', isCorrect: false },
      { id: 'kh-4', label: 'Alarm Kaget', duration: '0:02', audioUrl: 'synth:alarm_kaget', isCorrect: false },
    ],
    category: 'video_audio',
  },
];

// Real-only leaderboards (ZERO dummy/fake players — only real accounts & real guests who played!)
export const DEFAULT_SURVIVAL_LEADERBOARD = [];
export const DEFAULT_RANKED_LEADERBOARD = [];
export const DEFAULT_DONATIONS = [];

// Local state manager + Persistent Guest Vault (survives logout -> re-login as Guest!)
const STORAGE_KEY = 'tesimok_v4_store';
const GUEST_VAULT_KEY = 'tesimok_guest_vault_v1';
const LOCAL_BOARD_KEY = 'tesimok_local_board_v1';

function readGuestVault() {
  try {
    const raw = localStorage.getItem(GUEST_VAULT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeGuestVault(vault) {
  try {
    localStorage.setItem(GUEST_VAULT_KEY, JSON.stringify(vault));
  } catch {}
}

function readLocalBoard() {
  try {
    const raw = localStorage.getItem(LOCAL_BOARD_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalBoard(board) {
  try {
    localStorage.setItem(LOCAL_BOARD_KEY, JSON.stringify(board));
  } catch {}
}

export function upsertLocalBoardEntry(profile) {
  if (!profile?.id) return;
  const clean = sanitizeStoredStats(profile);
  const hasAnyStat = clean.survival_best_score > 0
    || clean.survival_best_rounds > 0
    || clean.rank_stars > 0
    || clean.ranked_wins > 0
    || clean.ranked_losses > 0
    || clean.ranked_draws > 0;
  if (!hasAnyStat) return;

  const board = readLocalBoard();
  const prev = board[clean.id] || {};
  board[clean.id] = {
    ...clean,
    survival_best_score: Math.max(prev.survival_best_score || 0, clean.survival_best_score),
    survival_best_rounds: Math.max(prev.survival_best_rounds || 0, clean.survival_best_rounds),
    total_score: Math.max(prev.total_score || 0, clean.total_score),
  };
  writeLocalBoard(board);
}

export function getLocalBoardEntries() {
  return Object.values(readLocalBoard()).filter((e) => e && e.id);
}

/** Merge two profile snapshots without ever losing higher survival/ranked stats for a guest. */
export function mergeGuestStats(base = {}, incoming = {}) {
  const a = sanitizeStoredStats(base);
  const b = sanitizeStoredStats(incoming);
  const totalMatchesA = a.ranked_wins + a.ranked_losses + a.ranked_draws;
  const totalMatchesB = b.ranked_wins + b.ranked_losses + b.ranked_draws;
  const useB = totalMatchesB > totalMatchesA || (totalMatchesB === totalMatchesA && b.rank_stars >= a.rank_stars);
  return {
    ...a,
    ...b,
    id: b.id && b.id !== 'player-local-123' ? b.id : a.id,
    display_name: b.display_name && b.display_name !== 'Pemain' ? b.display_name : a.display_name,
    avatar_emoji: b.avatar_emoji || a.avatar_emoji,
    avatar_url: b.avatar_url ?? a.avatar_url ?? null,
    survival_best_score: Math.max(a.survival_best_score, b.survival_best_score),
    survival_best_rounds: Math.max(a.survival_best_rounds, b.survival_best_rounds),
    rank_stars: useB ? b.rank_stars : a.rank_stars,
    rating: useB ? b.rank_stars : a.rank_stars,
    star_raising_pts: useB ? b.star_raising_pts : a.star_raising_pts,
    protection_pts: useB ? b.protection_pts : a.protection_pts,
    ranked_wins: Math.max(a.ranked_wins, b.ranked_wins),
    ranked_losses: Math.max(a.ranked_losses, b.ranked_losses),
    ranked_draws: Math.max(a.ranked_draws, b.ranked_draws),
    battle_score: Math.max(a.battle_score, b.battle_score),
    total_score: Math.max(a.total_score, b.total_score),
    is_guest: Boolean(a.is_guest || b.is_guest),
  };
}

function sanitizeStoredStats(p = {}) {
  const num = (v, min = 0, max = 1_000_000) => {
    const n = Math.floor(Number(v) || 0);
    return Math.max(min, Math.min(max, n));
  };
  return {
    id: typeof p.id === 'string' ? p.id : 'player-local-123',
    display_name: typeof p.display_name === 'string' && p.display_name.trim() ? p.display_name.trim().slice(0, 32) : 'Pemain',
    avatar_emoji: typeof p.avatar_emoji === 'string' ? p.avatar_emoji.slice(0, 32) : 'preset:shades',
    avatar_url: typeof p.avatar_url === 'string' && !p.avatar_url.startsWith('/stickers/') && !p.avatar_url.startsWith('/brand/') ? p.avatar_url : null,
    survival_best_score: num(p.survival_best_score, 0, 500_000),
    survival_best_rounds: num(p.survival_best_rounds, 0, 500),
    rank_stars: num(p.rank_stars, 0, 99_999),
    rating: num(p.rank_stars ?? p.rating, 0, 99_999),
    star_raising_pts: num(p.star_raising_pts, 0, 99),
    protection_pts: num(p.protection_pts, 0, 120),
    ranked_wins: num(p.ranked_wins, 0, 99_999),
    ranked_losses: num(p.ranked_losses, 0, 99_999),
    ranked_draws: num(p.ranked_draws, 0, 99_999),
    battle_score: num(p.battle_score, 0, 50_000_000),
    total_score: num(p.total_score, 0, 50_000_000),
    sound_enabled: p.sound_enabled !== false,
    is_guest: Boolean(p.is_guest),
  };
}

/** Save a guest's profile stats into the persistent Guest Vault (never wiped on logout). */
export function saveGuestProfileSnapshot(profile) {
  if (!profile) return;
  const guest = getOrCreateGuestIdentity();
  const isGuestProfile = Boolean(profile.is_guest)
    || String(profile.id || '').startsWith('guest-')
    || profile.id === guest.id
    || String(profile.display_name || '').startsWith('Guest#');
  if (!isGuestProfile) return;

  const vault = readGuestVault();
  const clean = sanitizeStoredStats({ ...profile, is_guest: true });
  vault[guest.id] = clean;
  writeGuestVault(vault);
  upsertLocalBoardEntry(clean);
}

/** Restore a returning guest's saved stats (stars, survival score, raising/protection points). */
export function loadGuestProfileSnapshot(guestId = null) {
  const guest = getOrCreateGuestIdentity();
  const key = guestId || guest.id;
  const vault = readGuestVault();
  const saved = vault[key];
  if (!saved) return null;
  return sanitizeStoredStats({ ...saved, is_guest: true });
}

function isLegacyBuiltInPath(url) {
  return typeof url === 'string' && (url.startsWith('/stickers/') || url.startsWith('/brand/'));
}

export function getLocalStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      let migrated = false;

      if (parsed?.profile) {
        if (isLegacyBuiltInPath(parsed.profile.avatar_url)) {
          parsed.profile.avatar_url = null;
          if (!parsed.profile.avatar_emoji || parsed.profile.avatar_emoji.length === 1) {
            parsed.profile.avatar_emoji = 'preset:shades';
          }
          migrated = true;
        }
        if (typeof parsed.profile.rank_stars !== 'number') {
          parsed.profile.rank_stars = Math.max(0, Number(parsed.profile.ranked_wins) || 0);
          migrated = true;
        }
      }

      // Purge any legacy dummy seeded donations (`don-1`..`don-12`) so only real donations remain
      if (!Array.isArray(parsed.donations)) {
        parsed.donations = [];
        migrated = true;
      } else {
        const realOnly = parsed.donations.filter((d) => !/^don-\d+$/.test(String(d?.id || '')));
        if (realOnly.length !== parsed.donations.length) {
          parsed.donations = realOnly;
          migrated = true;
        }
      }

      if (migrated) saveLocalStore(parsed);
      return parsed;
    }
  } catch {}

  const initial = {
    profile: { ...DEFAULT_PROFILE },
    donations: [],
  };
  saveLocalStore(initial);
  return initial;
}

export function saveLocalStore(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function updateLocalProfile(patch) {
  const store = getLocalStore();
  store.profile = { ...store.profile, ...patch };
  saveLocalStore(store);
  saveGuestProfileSnapshot(store.profile);
  return store.profile;
}

export function getLocalDonations() {
  return getLocalStore().donations || [];
}

export function addLocalDonation(entry) {
  const store = getLocalStore();
  const list = Array.isArray(store.donations) ? store.donations : [];
  list.unshift(entry);
  store.donations = list;
  saveLocalStore(store);
  return entry;
}

export function recordLocalSurvivalResult(score, roundsSurvived, activeProfile = null) {
  const store = getLocalStore();
  if (activeProfile && activeProfile.id) {
    store.profile = { ...store.profile, ...activeProfile };
  }
  const bestScore = Math.max(store.profile.survival_best_score || 0, score);
  const bestRounds = Math.max(store.profile.survival_best_rounds || 0, roundsSurvived);
  const isNewRecord = score > (store.profile.survival_best_score || 0);

  store.profile.survival_best_score = bestScore;
  store.profile.survival_best_rounds = bestRounds;
  store.profile.total_score = Math.max(store.profile.total_score || 0, bestScore);
  saveLocalStore(store);
  saveGuestProfileSnapshot(store.profile);
  upsertLocalBoardEntry(store.profile);

  return { bestScore, bestRounds, isNewRecord, profile: store.profile };
}

export const STAR_RAISING_MAX = 100;
export const PROTECTION_MAX = 120;

/**
 * Settle Ranked 1v1 match using Mobile Legends-style Star + Star-Raising + Protection Points:
 * - Win: +1 Star + Star-Raising Points (at 100/100 grants +1 Bonus Star!) + Protection Points
 * - Loss: -1 Star (UNLESS already at 1 Star floor OR Protection Points >= 120 blocks the loss!)
 * - Draw: 0 Star + small Star-Raising & Protection Points
 */
export function recordLocalBattleResult({
  myScore = 0,
  oppScore = 0,
  won = false,
  isDraw = false,
  myCorrect = 0,
  maxStreak = 0,
  activeProfile = null,
}) {
  const store = getLocalStore();
  if (activeProfile && activeProfile.id) {
    store.profile = { ...store.profile, ...activeProfile };
  }
  const currentStars = typeof store.profile.rank_stars === 'number'
    ? store.profile.rank_stars
    : Math.max(0, Number(store.profile.ranked_wins) || 0);

  const prevRaising = Math.max(0, Math.floor(Number(store.profile.star_raising_pts) || 0));
  const prevProtection = Math.max(0, Math.floor(Number(store.profile.protection_pts) || 0));

  // Build MLBB-style performance breakdown for Star-Raising Points
  const raisingBreakdown = [];
  let gainedRaising = 0;
  if (won) {
    raisingBreakdown.push({ label: 'Poin Kemenangan Dasar', pts: 20 });
    gainedRaising += 20;
    if (myScore >= 600) {
      raisingBreakdown.push({ label: 'Bonus Skor Tinggi', pts: 25 });
      gainedRaising += 25;
    }
    if (maxStreak >= 3) {
      const sPts = Math.min(35, maxStreak * 10);
      raisingBreakdown.push({ label: `Poin Combo x${maxStreak}`, pts: sPts });
      gainedRaising += sPts;
    }
    if (myScore - oppScore >= 250) {
      raisingBreakdown.push({ label: 'Bonus MVP Menang Telak', pts: 30 });
      gainedRaising += 30;
    }
  } else if (isDraw) {
    raisingBreakdown.push({ label: 'Poin Seri Sengit', pts: 15 });
    gainedRaising += 15;
  } else if (myCorrect >= 3) {
    raisingBreakdown.push({ label: 'Poin Performa Bertahan', pts: 10 });
    gainedRaising += 10;
  }

  let newRaising = prevRaising + gainedRaising;
  let bonusStars = 0;
  while (newRaising >= STAR_RAISING_MAX) {
    newRaising -= STAR_RAISING_MAX;
    bonusStars += 1;
  }

  // Protection Points accumulation & loss protection trigger
  const gainedProtection = won ? 20 : (isDraw ? 20 : 25);
  let newProtection = prevProtection + gainedProtection;
  let protectionTriggered = false;
  let protectedAtOne = false;

  let baseStarDelta = isDraw ? 0 : (won ? 1 : -1);
  if (baseStarDelta < 0) {
    if (currentStars <= 1) {
      baseStarDelta = 0;
      protectedAtOne = true;
    } else if (newProtection >= PROTECTION_MAX) {
      newProtection -= PROTECTION_MAX;
      baseStarDelta = 0;
      protectionTriggered = true;
    }
  }
  newProtection = Math.min(PROTECTION_MAX, newProtection);

  const minFloor = currentStars >= 1 ? 1 : 0;
  const totalDelta = baseStarDelta + bonusStars;
  const newStars = totalDelta < 0
    ? Math.max(minFloor, currentStars + totalDelta)
    : Math.max(0, currentStars + totalDelta);
  const actualDelta = newStars - currentStars;

  store.profile.rank_stars = newStars;
  store.profile.rating = newStars;
  store.profile.star_raising_pts = newRaising;
  store.profile.protection_pts = newProtection;

  if (won) store.profile.ranked_wins = (store.profile.ranked_wins || 0) + 1;
  else if (isDraw) store.profile.ranked_draws = (store.profile.ranked_draws || 0) + 1;
  else store.profile.ranked_losses = (store.profile.ranked_losses || 0) + 1;

  store.profile.battle_score = (store.profile.battle_score || 0) + myScore;
  saveLocalStore(store);
  saveGuestProfileSnapshot(store.profile);
  upsertLocalBoardEntry(store.profile);

  return {
    prevStars: currentStars,
    newStars,
    starDelta: actualDelta,
    bonusStars,
    prevRaising,
    newRaising,
    gainedRaising,
    raisingBreakdown,
    prevProtection,
    newProtection,
    gainedProtection,
    protectionTriggered,
    protectedAtOne,
    profile: store.profile,
  };
}
