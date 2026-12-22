/**
 * config/game.js
 * Core tuning for TeSiMok:
 * - Survival Mode (Beranda): 2 hearts, random mix of all 3 sticker mechanics
 * - Ranked 1v1 (Ranked): 5 distinct rank tiers
 * - Donation (Donasi): Tako.id (1 Muani = Rp 5.000)
 * - Built-in website avatars: Emoji set only (never reuses game stickers!)
 */

// ---------- Survival Mode ----------
export const SURVIVAL_HEARTS = 2;
export const SURVIVAL_BASE_TIME = 15;
export const SURVIVAL_MIN_TIME = 8;
export const BASE_POINTS = 100;
export const STREAK_BONUS = 25;
export const MAX_STREAK_BONUS = 200;
export const SPEED_BONUS_MAX = 50;

// ---------- Ranked 1v1 & 5 Rank Tiers (Sistem Bintang · 100 ★ = King Rongawi) ----------
export const BATTLE_DURATION_SECONDS = 60;
export const BATTLE_POINTS_PER_CORRECT = 100;
export const BATTLE_STREAK_BONUS = 20;
export const BATTLE_STARTING_STARS = 0;
export const BATTLE_STARTING_RATING = 0; // alias kept for backward compatibility
export const RANK_KING_STARS = 100;
export const MATCH_POLL_INTERVAL_MS = 2000;

export const RANK_TIERS = [
  { id: 'bronze',  name: 'Suki',             minStars: 0,   maxStars: 14,       color: '#D68A52' },
  { id: 'silver',  name: 'Pasukan Ragnamok', minStars: 15,  maxStars: 34,       color: '#94A3B8' },
  { id: 'gold',    name: 'Prajurit Rongawi', minStars: 35,  maxStars: 64,       color: '#F5C451' },
  { id: 'diamond', name: 'Jendral Rongawi',  minStars: 65,  maxStars: 99,       color: '#38BDF8' },
  { id: 'master',  name: 'King Rongawi',     minStars: 100, maxStars: Infinity, color: '#FF3B5C' },
];

export function getProfileStars(profile) {
  if (!profile) return 0;
  if (typeof profile.rank_stars === 'number' && Number.isFinite(profile.rank_stars)) {
    return Math.max(0, Math.floor(profile.rank_stars));
  }
  return Math.max(0, Math.floor(Number(profile.ranked_wins) || 0));
}

export function getRankTier(stars = 0) {
  const s = Math.max(0, Number(stars) || 0);
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (s >= RANK_TIERS[i].minStars) return RANK_TIERS[i];
  }
  return RANK_TIERS[0];
}

export function getRankProgress(stars = 0) {
  const s = Math.max(0, Math.floor(Number(stars) || 0));
  const tierIndex = RANK_TIERS.findIndex((t, i) => {
    const next = RANK_TIERS[i + 1];
    return next ? s < next.minStars : true;
  });
  const idx = tierIndex >= 0 ? tierIndex : 0;
  const tier = RANK_TIERS[idx];
  const nextTier = RANK_TIERS[idx + 1] || null;
  if (!nextTier) {
    return { tier, nextTier: null, percent: 100, starsToNext: 0 };
  }
  const span = Math.max(1, nextTier.minStars - tier.minStars);
  const into = Math.max(0, s - tier.minStars);
  return {
    tier,
    nextTier,
    percent: Math.min(100, Math.round((into / span) * 100)),
    starsToNext: Math.max(0, nextTier.minStars - s),
  };
}

// ---------- Donation (Tako.id · 1 Muani = Rp 5.000) ----------
export const MUANI_PRICE_IDR = 5000;
export const TAKO_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_TAKO_URL) ||
  'https://tako.id/adityanl';

export const MUANI_PRESETS = [1, 2, 5, 10, 20, 50];

// ---------- Built-in Website Avatars (Emoji only — never uses game stickers) ----------
export const BUILTIN_EMOJI_AVATARS = [
  '😎', '🤠', '🦊', '🐱',
  '🐼', '🐸', '🦁', '🐙',
  '🤖', '👻', '🥷', '🧠',
  '🎭', '🦖', '🦉', '🦝',
];

// ---------- Legacy constants kept for compatibility ----------
export const MAX_LIVES = 5;
export const LIFE_REGEN_MS = 2 * 60 * 60 * 1000;
export const QUESTIONS_PER_STAGE = 5;

export function computeSurvivalScore(streak, secondsLeft, timeLimit) {
  const streakBonus = Math.min(STREAK_BONUS * Math.max(0, streak - 1), MAX_STREAK_BONUS);
  const speedRatio = timeLimit > 0 ? Math.max(0, secondsLeft / timeLimit) : 0;
  const speedBonus = Math.round(SPEED_BONUS_MAX * speedRatio);
  return BASE_POINTS + streakBonus + speedBonus;
}
