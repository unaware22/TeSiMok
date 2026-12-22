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
  // Batch 2 — 5 Stiker Tanpa Teks (Zoom 1/6)
  { file: 'jomok35', answer: 'Bang Jepang Israel', options: ['Bang Jepang Israel', 'Bang Jepang Polos', 'Motor Israel', 'Jendral Rusdi II'] },
  { file: 'jomok36', answer: 'Bang Jepang Polos', options: ['Bang Jepang Polos', 'Bang Jepang Israel', 'Motor Palestina', 'Mas Amba'] },
  { file: 'jomok37', answer: 'Motor Palestina', options: ['Motor Palestina', 'Motor Israel', 'Bang Jepang Polos', 'Jendral Rusdi II'] },
  { file: 'jomok38', answer: 'Motor Israel', options: ['Motor Israel', 'Motor Palestina', 'Bang Jepang Israel', 'Ambatron'] },
  { file: 'jomok39', answer: 'Jendral Rusdi II', options: ['Jendral Rusdi II', 'Mas Rusdi', 'Mas Fuad Sparta', 'Motor Palestina'] },
  // Batch 2 — 10 Stiker Dengan Teks (Mode Sensor)
  { file: 'jomok40', answer: 'Ayam Goreng Jumbo Asli Ngawi', options: ['Ayam Goreng Jumbo Asli Ngawi', 'Hytamkann', 'Tahan Tawak Berat', 'Ketawa Karir'] },
  { file: 'jomok41', answer: 'Hytamkann', options: ['Hytamkann', 'Otak Dipake', 'Aku Serius', 'Yasudahlah'] },
  { file: 'jomok42', answer: 'Tahan Tawak Berat', options: ['Tahan Tawak Berat', 'Ketawa Karir', 'Tertawa Tapi Terluka', 'Dikira Lucu'] },
  { file: 'jomok43', answer: 'Aku Serius', options: ['Aku Serius', 'Serius Lu', 'Ya Ya Saya Setuju', 'Yasudahlah'] },
  { file: 'jomok44', answer: 'Ketawa Karir', options: ['Ketawa Karir', 'Tahan Tawak Berat', 'Alhamdulillah', 'Otak Dipake'] },
  { file: 'jomok45', answer: 'Yasudahlah', options: ['Yasudahlah', 'Ya Ya Saya Setuju', 'Aku Serius', 'Ada Ada Saja'] },
  { file: 'jomok46', answer: 'Otak Dipake', options: ['Otak Dipake', 'Berotak Kontol', 'Serius Lu', 'Hytamkann'] },
  { file: 'jomok47', answer: 'Ya Ya Saya Setuju', options: ['Ya Ya Saya Setuju', 'Yasudahlah', 'Alhamdulillah', 'Aku Serius'] },
  { file: 'jomok48', answer: 'Alhamdulillah', options: ['Alhamdulillah', 'Ketawa Karir', 'Tahan Tawak Berat', 'Hytamkann'] },
  { file: 'jomok49', answer: 'Serius Lu', options: ['Serius Lu', 'Aku Serius', 'Otak Dipake', 'Dikira Lucu'] },
  // Batch 3 — 7 Stiker Tanpa Teks (Zoom 1/8)
  { file: 'jomok50', answer: 'Nikahan Jendral Reja', options: ['Nikahan Jendral Reja', 'Lift Bareng Machi', 'Foto Bertiga Yae Miko', 'Jendral Rusdi II'] },
  { file: 'jomok51', answer: 'Foto Bertiga Yae Miko', options: ['Foto Bertiga Yae Miko', 'Lift Bareng Machi', 'Nikahan Jendral Reja', 'Nongkrong Sarungan'] },
  { file: 'jomok52', answer: 'Lift Bareng Machi', options: ['Lift Bareng Machi', 'Nikahan Jendral Reja', 'Foto Bertiga Yae Miko', 'Ustadz Suki'] },
  { file: 'jomok53', answer: 'Sarungan Di Sekolah', options: ['Sarungan Di Sekolah', 'Nongkrong Sarungan', 'Ustadz Suki', 'Bang Jepang Polos'] },
  { file: 'jomok54', answer: 'Nongkrong Sarungan', options: ['Nongkrong Sarungan', 'Sarungan Di Sekolah', 'Motor Palestina', 'Bang Jepang Israel'] },
  { file: 'jomok55', answer: 'Ustadz Suki', options: ['Ustadz Suki', 'Sarungan Di Sekolah', 'Marinir TNI Mas Amba', 'Jendral Rusdi II'] },
  { file: 'jomok56', answer: 'Marinir TNI Mas Amba', options: ['Marinir TNI Mas Amba', 'Jendral Rusdi II', 'Mas Fuad Sparta', 'Ustadz Suki'] },
  // Batch 3 — 8 Stiker Dengan Teks (Mode Sensor)
  { file: 'jomok57', answer: '500 Days Of Machi', options: ['500 Days Of Machi', 'Ragnamok Serang', 'Ayam Goreng Jumbo Asli Ngawi', 'Luar Biasa'] },
  { file: 'jomok58', answer: 'Apa Tuh', options: ['Apa Tuh', 'Ape Tu Woi', 'Bentar Gua Cek', 'Serius Lu'] },
  { file: 'jomok59', answer: 'Wleeee', options: ['Wleeee', 'Mengejek', 'Ketawa Karir', 'Tahan Tawak Berat'] },
  { file: 'jomok60', answer: 'Mengejek', options: ['Mengejek', 'Wleeee', 'Dikira Lucu', 'Tahan Tawak Berat'] },
  { file: 'jomok61', answer: 'Luar Biasa', options: ['Luar Biasa', 'Alhamdulillah', 'Lapor Pak', 'Ya Ya Saya Setuju'] },
  { file: 'jomok62', answer: 'Bentar Gua Cek', options: ['Bentar Gua Cek', 'Sedang Sibuk', 'Apa Tuh', 'Lapor Pak'] },
  { file: 'jomok63', answer: 'Ragnamok Serang', options: ['Ragnamok Serang', 'Hytamkann', '500 Days Of Machi', 'Bersiaplah'] },
  { file: 'jomok64', answer: 'Lapor Pak', options: ['Lapor Pak', 'Aku Bilangin Ke Polisi', 'Bentar Gua Cek', 'Luar Biasa'] },
  // Batch 4 — 1 Teks Sensor + 1 Zoom 1/8
  { file: 'jomok65', answer: 'Sedih Bgt Woi', options: ['Sedih Bgt Woi', 'Tertawa Tapi Terluka', 'Yasudahlah', 'Cemas'] },
  { file: 'jomok66', answer: 'Polres Ngawi Amba', options: ['Polres Ngawi Amba', 'Jendral Rusdi II', 'Marinir TNI Mas Amba', 'Nikahan Jendral Reja'] },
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

// Special Animated Video + Audio Stickers (9 real moving video stickers with original sound!)
const RAW_VIDEO_STICKERS = [
  { slug: 'kita-hitamkan',   title: 'Kita Hitamkan',       duration: '0:05' },
  { slug: 'video-sticker-2', title: 'Sound Penagih Hutang', duration: '0:12' },
  { slug: 'video-sticker-3', title: 'Ngobrol Sianjas',     duration: '0:10' },
  { slug: 'video-sticker-4', title: 'Teriak Lampu Neon',   duration: '0:06' },
  { slug: 'video-sticker-5', title: 'Kaget Melotot',       duration: '0:06' },
  { slug: 'video-sticker-6', title: 'Gacor Kang',          duration: '0:06' },
  { slug: 'video-sticker-7', title: 'Jomok Teriak',        duration: '0:05' },
  { slug: 'video-sticker-8', title: 'DJ Mas Amba',         duration: '0:08' },
  { slug: 'video-sticker-9', title: 'Hahahahha',           duration: '0:05' },
  { slug: 'video-sticker-10', title: 'Konvoi Motor',       duration: '0:12' },
  { slug: 'video-sticker-11', title: 'Melotot Kaget Lu',   duration: '0:08' },
];

export const DEFAULT_VIDEO_AUDIO_QUESTIONS = RAW_VIDEO_STICKERS.map((item, idx) => {
  const others = RAW_VIDEO_STICKERS.filter((_, j) => j !== idx);
  // Pick 3 distinct real video-sticker MP3 clips as authentic distractors
  const distractors = [
    others[(idx * 2) % others.length],
    others[(idx * 2 + 3) % others.length],
    others[(idx * 2 + 5) % others.length],
  ];
  return {
    id: `va-${item.slug}`,
    sticker_type: 'video_audio',
    title: item.title,
    poster_url: `/video-stickers/${item.slug}.webp`,
    video_url: `/video-stickers/${item.slug}.mp4`,
    correct_answer: item.title,
    audio_url: null, // uses built-in original audio track directly from the .mp4 on reveal
    audio_options: [
      {
        id: `${item.slug}-ok`,
        label: item.title,
        duration: item.duration,
        audioUrl: `/video-stickers/${item.slug}.mp3`,
        isCorrect: true,
      },
      ...distractors.map((d, dIdx) => ({
        id: `${item.slug}-d${dIdx + 1}`,
        label: d.title,
        duration: d.duration,
        audioUrl: `/video-stickers/${d.slug}.mp3`,
        isCorrect: false,
      })),
    ],
    category: 'video_audio',
  };
});

// Type 4: Silent Moving Video Stickers with Censored Text (Video bergerak + teks disensor, tanpa suara)
export const DEFAULT_VIDEO_TEXT_QUESTIONS = [
  {
    id: 'vt-1',
    sticker_type: 'video_censored_text',
    has_text: true,
    has_audio: false,
    video_url: '/video-text-stickers/vt-1.mp4',
    poster_url: '/video-text-stickers/vt-1.webp',
    full_image_url: '/video-text-stickers/vt-1.webp',
    censor_boxes: [{ top: 82, left: 3, width: 95, height: 15 }],
    correct_answer: 'Kiw Kiw Ceweee',
    options: ['Kiw Kiw Ceweee', 'Lu Pikir Keren Gitu Ha', 'Tertangkap Kau Suki', 'Cemas'],
    category: 'video_censored_text',
  },
  {
    id: 'vt-2',
    sticker_type: 'video_censored_text',
    has_text: true,
    has_audio: false,
    video_url: '/video-text-stickers/vt-2.mp4',
    poster_url: '/video-text-stickers/vt-2.webp',
    full_image_url: '/video-text-stickers/vt-2.webp',
    censor_boxes: [{ top: 68, left: 0, width: 100, height: 32 }],
    correct_answer: 'Lu Pikir Keren Gitu Ha',
    options: ['Lu Pikir Keren Gitu Ha', 'Kiw Kiw Ceweee', 'Banyak Omong Lu Suki', 'Dikira Lucu'],
    category: 'video_censored_text',
  },
  {
    id: 'vt-3',
    sticker_type: 'video_censored_text',
    has_text: true,
    has_audio: false,
    video_url: '/video-text-stickers/vt-3.mp4',
    poster_url: '/video-text-stickers/vt-3.webp',
    full_image_url: '/video-text-stickers/vt-3.webp',
    censor_boxes: [{ top: 4, left: 1, width: 98, height: 32 }],
    correct_answer: 'Tertangkap Kau Suki',
    options: ['Tertangkap Kau Suki', 'Aku Bilangin Ke Polisi', 'Duh Ketahuan', 'Cemas'],
    category: 'video_censored_text',
  },
  {
    id: 'vt-4',
    sticker_type: 'video_censored_text',
    has_text: true,
    has_audio: false,
    video_url: '/video-text-stickers/vt-4.mp4',
    poster_url: '/video-text-stickers/vt-4.webp',
    full_image_url: '/video-text-stickers/vt-4.webp',
    censor_boxes: [{ top: 77, left: 12, width: 77, height: 21 }],
    correct_answer: 'Cemas',
    options: ['Cemas', 'Duh Ketahuan', 'Aku Serius', 'Kiw Kiw Ceweee'],
    category: 'video_censored_text',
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
