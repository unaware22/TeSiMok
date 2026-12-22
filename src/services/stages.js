/**
 * services/stages.js
 * Question pool & generator for all 3 sticker mechanics in Endless Survival & Ranked 1v1:
 *   1. zoom_sticker  — 1/4 zoomed sticker -> 4 visual sticker choices -> zoom-out full reveal
 *   2. censored_text — censored text sticker -> 4 text choices -> uncensored reveal
 *   3. video_audio   — moving video sticker -> 4 playable audio clips -> synced video+audio reveal
 */
import { supabase } from './supabase.js';
import {
  DEFAULT_QUESTIONS,
  DEFAULT_VIDEO_AUDIO_QUESTIONS,
  DEFAULT_VIDEO_TEXT_QUESTIONS,
} from './fallback-data.js';
import { isTextlessSticker, resolveKnownCensorBoxes } from '../lib/text-censor.js';

let zoomPool = null;
let censoredPool = null;
let videoPool = null;
let videoTextPool = null;
let syncedOnce = false;

const ZOOM_REGIONS_EIGHTH = [
  { x: '14%', y: '18%' },
  { x: '38%', y: '18%' },
  { x: '62%', y: '18%' },
  { x: '86%', y: '18%' },
  { x: '14%', y: '80%' },
  { x: '38%', y: '80%' },
  { x: '62%', y: '80%' },
  { x: '86%', y: '80%' },
];

function partitionStaticPools(items) {
  const normalized = items.map((q) => normaliseQuestion(q, items));
  const z = [];
  const c = [];

  for (const q of normalized) {
    // Strictly route textless stickers -> Zoom 1/6 ONLY; text stickers -> Censored Text ONLY!
    if (isTextlessSticker(q) || q.sticker_type === 'zoom_sticker') {
      z.push({ ...q, sticker_type: 'zoom_sticker', has_text: false });
    } else {
      c.push({
        ...q,
        sticker_type: 'censored_text',
        has_text: true,
        censor_boxes: resolveKnownCensorBoxes(q),
      });
    }
  }
  return { z, c };
}

function mergeUniqueByUrl(primaryList, fallbackList) {
  const seen = new Set();
  const merged = [];
  for (const item of [...primaryList, ...fallbackList]) {
    const key = (item.video_url || item.full_image_url || item.imageUrl || String(item.id)).toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

function initLocalPools() {
  if (zoomPool && censoredPool && videoPool && videoTextPool) return;
  const defaultStatic = partitionStaticPools(DEFAULT_QUESTIONS);
  const defaultVideo = DEFAULT_VIDEO_AUDIO_QUESTIONS.map(normaliseVideoQuestion);
  const defaultVideoText = DEFAULT_VIDEO_TEXT_QUESTIONS.map((q) => ({
    ...normaliseQuestion(q, DEFAULT_VIDEO_TEXT_QUESTIONS),
    sticker_type: 'video_censored_text',
    has_text: true,
    has_audio: false,
    video_url: q.video_url,
    poster_url: q.poster_url || q.full_image_url,
    censor_boxes: resolveKnownCensorBoxes(q),
  }));

  zoomPool = defaultStatic.z;
  censoredPool = defaultStatic.c;
  videoPool = defaultVideo;
  videoTextPool = defaultVideoText;
}

let bgSyncPromise = null;

function triggerBackgroundQuestionsSync() {
  if (syncedOnce || bgSyncPromise) return;
  const defaultStatic = partitionStaticPools(DEFAULT_QUESTIONS);
  const defaultVideo = DEFAULT_VIDEO_AUDIO_QUESTIONS.map(normaliseVideoQuestion);
  const defaultVideoText = DEFAULT_VIDEO_TEXT_QUESTIONS.map((q) => ({
    ...normaliseQuestion(q, DEFAULT_VIDEO_TEXT_QUESTIONS),
    sticker_type: 'video_censored_text',
    has_text: true,
    has_audio: false,
    video_url: q.video_url,
    poster_url: q.poster_url || q.full_image_url,
    censor_boxes: resolveKnownCensorBoxes(q),
  }));

  bgSyncPromise = (async () => {
    try {
      const res = await Promise.race([
        supabase
          .from('questions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4500)),
      ]);

      if (!res.error && Array.isArray(res.data)) {
        syncedOnce = true;

        if (res.data.length > 0) {
          const dbVideo = res.data
            .filter((r) => r.sticker_type === 'video_audio' && r.video_url)
            .map(normaliseVideoQuestion);
          if (dbVideo.length > 0) {
            videoPool = mergeUniqueByUrl(dbVideo, defaultVideo);
          }

          const dbVideoText = res.data
            .filter((r) => r.sticker_type === 'video_censored_text' && r.video_url)
            .map((q) => ({
              ...normaliseQuestion(q, DEFAULT_VIDEO_TEXT_QUESTIONS),
              sticker_type: 'video_censored_text',
              has_text: true,
              has_audio: false,
              video_url: q.video_url,
              poster_url: q.poster_url || q.full_image_url,
              censor_boxes: resolveKnownCensorBoxes(q),
            }));
          if (dbVideoText.length > 0) {
            videoTextPool = mergeUniqueByUrl(dbVideoText, defaultVideoText);
          }

          const dbStatic = res.data
            .filter((r) => r.sticker_type !== 'video_audio' && r.sticker_type !== 'video_censored_text')
            .map((q) => {
              let fullUrl = q.full_image_url || null;
              if (q.fragment_url) {
                const m = q.fragment_url.match(/frag_([^/]+)\.webp$/i);
                if (m && !fullUrl) fullUrl = `/stickers/${m[1]}.webp`;
              }
              const resolvedFull = fullUrl || q.blank_image_url || q.fragment_url;
              return {
                ...q,
                full_image_url: resolvedFull,
                blank_image_url: resolvedFull,
              };
            })
            .filter((q) => Boolean(q.full_image_url));

          if (dbStatic.length > 0) {
            const { z, c } = partitionStaticPools(dbStatic);
            zoomPool = mergeUniqueByUrl(defaultStatic.z, z);
            censoredPool = mergeUniqueByUrl(defaultStatic.c, c);
          }
        }
      }
    } catch {}
    finally {
      bgSyncPromise = null;
    }
  })();
}

async function ensurePoolsLoaded() {
  // Instant 0ms startup using all 60 local stickers in public/ — NEVER block Round 1 on Supabase!
  initLocalPools();
  triggerBackgroundQuestionsSync();
}

/**
 * Generate a fresh batch of endless Survival questions:
 * - zoom_sticker  : ONLY textless stickers (Zoom 1/6 -> 4 visual sticker choices)
 * - censored_text : ONLY stickers with text (Full multi-box censor -> uncensored reveal)
 * - video_audio   : ONLY special real moving video + audio stickers
 */
export function getStickerUniqueKey(q) {
  if (!q) return '';
  const type = q.sticker_type || 'censored_text';
  const media = q.video_url || q.full_image_url || q.imageUrl || q.file || String(q.id);
  return `${type}::${String(media).toLowerCase().trim()}`;
}

/**
 * Generate a TRUE non-repeating shuffled Survival deck:
 * - Exhausts 100% of unseen stickers in random order before ANY sticker can repeat!
 * - Only after every single sticker in the entire pool has been played does a new shuffled cycle begin
 *   (and avoids repeating the immediately previous sticker across cycle boundaries).
 */
export async function pickSurvivalBatch(mode = 'all', count = 12, { seenKeys = null, lastKey = null } = {}) {
  await ensurePoolsLoaded();

  const buildMasterPool = () => {
    if (mode === 'video_audio') {
      return videoPool.map((q) => ({
        ...q,
        sticker_type: 'video_audio',
        audio_options: shuffle([...(q.audio_options || [])]),
      }));
    }
    if (mode === 'zoom_sticker') {
      return zoomPool.map((q, idx) => buildZoomQuestion(q, zoomPool, idx + secureRandInt(8)));
    }
    if (mode === 'video_censored_text') {
      return (videoTextPool || []).map((q) => ({
        ...q,
        sticker_type: 'video_censored_text',
        options: shuffle([...(q.options || [])]),
      }));
    }
    if (mode === 'censored_text') {
      return [
        ...censoredPool.map((q) => ({ ...q, sticker_type: 'censored_text', options: shuffle([...(q.options || [])]) })),
        ...(videoTextPool || []).map((q) => ({ ...q, sticker_type: 'video_censored_text', options: shuffle([...(q.options || [])]) })),
      ];
    }

    // 'all': ALL 4 sticker types combined into one unified unique deck (75+ stickers!)
    const allItems = [
      ...zoomPool.map((q, idx) => buildZoomQuestion(q, zoomPool, idx + secureRandInt(8))),
      ...censoredPool.map((q) => ({ ...q, sticker_type: 'censored_text', options: shuffle([...(q.options || [])]) })),
      ...(videoTextPool || []).map((q) => ({ ...q, sticker_type: 'video_censored_text', options: shuffle([...(q.options || [])]) })),
      ...videoPool
        .filter((v) => Boolean(v.video_url))
        .map((vq) => ({ ...vq, sticker_type: 'video_audio', audio_options: shuffle([...(vq.audio_options || [])]) })),
    ];

    const uniqueMap = new Map();
    for (const item of allItems) {
      const k = getStickerUniqueKey(item);
      if (!uniqueMap.has(k)) uniqueMap.set(k, item);
    }
    return Array.from(uniqueMap.values());
  };

  // Exhaust 100% of unseen stickers before allowing any repeat!
  if (seenKeys instanceof Set) {
    const master = buildMasterPool();
    if (!master.length) return [];

    const isFreshCycle = seenKeys.size === 0;
    let unseen = master.filter((item) => !seenKeys.has(getStickerUniqueKey(item)));
    if (unseen.length === 0) {
      seenKeys.clear();
      unseen = master;
    }

    let deck = shuffle(unseen);

    // On a fresh Survival cycle, guarantee at least 1 of EACH of the 4 sticker types
    // appears randomly within the opening 5 rounds so every player experiences Video+Audio,
    // Video+Text, Zoom 1/8, and Censored Text right away — while STILL having ZERO duplicates!
    if ((isFreshCycle || unseen.length === master.length) && mode === 'all' && deck.length >= 6) {
      const guaranteedTypes = ['zoom_sticker', 'censored_text', 'video_censored_text', 'video_audio'];
      const opener = [];
      const pickedKeys = new Set();

      for (const t of guaranteedTypes) {
        const match = deck.find((item) => item.sticker_type === t && !pickedKeys.has(getStickerUniqueKey(item)));
        if (match) {
          opener.push(match);
          pickedKeys.add(getStickerUniqueKey(match));
        }
      }
      const rest = deck.filter((item) => !pickedKeys.has(getStickerUniqueKey(item)));
      // Fill opener to 5 cards so the 4 types land in fresh random slots across Rounds 1-5
      if (rest.length > 0 && opener.length < 5) {
        opener.push(rest.shift());
      }
      deck = [...shuffle(opener), ...rest];
    }

    if (lastKey && deck.length > 1 && getStickerUniqueKey(deck[0]) === lastKey) {
      const swapIdx = 1 + secureRandInt(deck.length - 1);
      [deck[0], deck[swapIdx]] = [deck[swapIdx], deck[0]];
    }

    const batch = deck.slice(0, Math.min(count, deck.length));
    for (const item of batch) {
      seenKeys.add(getStickerUniqueKey(item));
    }
    return batch;
  }

  // Non-tracked caller (e.g. Ranked 1v1 24-question deck)
  const out = [];
  const masterLen = buildMasterPool().length;
  if (!masterLen) return [];
  while (out.length < count) {
    const pass = shuffle(buildMasterPool());
    for (const item of pass) {
      if (out.length >= count) break;
      out.push(item);
    }
  }
  return out;
}

export async function pickModeQuestions(mode = 'censored_text', count = 15) {
  return pickSurvivalBatch(mode, count);
}

function buildZoomQuestion(q, pool, seed = 0) {
  const fullImg = q.full_image_url || q.imageUrl || q.fragment_url;
  const correctLabel = formatOptionText(q.correct_answer || 'Stiker');
  const distractors = shuffle(
    pool.filter((other) => {
      const otherImg = other.full_image_url || other.imageUrl;
      return otherImg && otherImg !== fullImg && formatOptionText(other.correct_answer) !== correctLabel;
    }),
  ).slice(0, 3);

  const stickerOptions = shuffle([
    { id: String(q.id), label: correctLabel, imageUrl: fullImg, isCorrect: true },
    ...distractors.map((d) => ({
      id: String(d.id),
      label: formatOptionText(d.correct_answer || 'Stiker'),
      imageUrl: d.full_image_url || d.imageUrl || d.fragment_url,
      isCorrect: false,
    })),
  ]);

  const origin = q.zoom_region || ZOOM_REGIONS_EIGHTH[Math.abs(seed) % ZOOM_REGIONS_EIGHTH.length];
  return {
    ...q,
    sticker_type: 'zoom_sticker',
    full_image_url: fullImg,
    zoomOrigin: origin,
    stickerOptions,
  };
}

function normaliseVideoQuestion(q) {
  const opts = Array.isArray(q.audio_options) ? q.audio_options : [];
  const normalizedOpts = opts.map((o, i) => ({
    id: o.id || `opt-${i}`,
    label: o.label || `Audio ${i + 1}`,
    duration: o.duration || '0:02',
    audioUrl: o.audioUrl || o.audio_url || '',
    isCorrect: Boolean(o.isCorrect || o.label === q.correct_answer || (q.audio_url && (o.audioUrl === q.audio_url || o.audio_url === q.audio_url))),
  }));
  if (normalizedOpts.length > 0 && !normalizedOpts.some((o) => o.isCorrect)) {
    normalizedOpts[0].isCorrect = true;
  }
  const correctOpt = normalizedOpts.find((o) => o.isCorrect);
  // If a real video_url is supplied and audio_url was explicitly left null, keep audio_url = null
  // so revealVideoWithOriginalAudio() unmutes the video's own native sound directly!
  const resolvedAudioUrl = q.video_url && q.audio_url === null
    ? null
    : (q.audio_url || correctOpt?.audioUrl || q.video_url || '');
  return {
    ...q,
    sticker_type: 'video_audio',
    title: q.title || q.correct_answer || 'Stiker video',
    poster_url: q.poster_url || q.full_image_url || q.fragment_url || (q.video_url ? null : '/stickers/jomok5.webp'),
    video_url: q.video_url || null,
    motion_style: q.motion_style || 'groove',
    correct_answer: q.correct_answer || correctOpt?.label || 'Audio 1',
    audio_url: resolvedAudioUrl,
    audio_options: normalizedOpts,
  };
}

export function formatOptionText(text) {
  if (!text || typeof text !== 'string') return '';
  const clean = text.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}]/gu, '').trim();
  if (!clean) return text.trim();
  return clean.toLowerCase().split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

export function normaliseQuestion(q, distractorPool = []) {
  let blankImg = q.blank_image_url || q.fragment_url;
  let fullImg = q.full_image_url || null;
  if (q.fragment_url) {
    const m = q.fragment_url.match(/frag_([^/]+)\.webp$/i);
    if (m) {
      if (!q.blank_image_url) blankImg = `/fragments-blank/${m[1]}.webp`;
      if (!fullImg) fullImg = `/stickers/${m[1]}.webp`;
    }
  }
  const cleanAns = formatOptionText(q.correct_answer || '');
  const rawOpts = Array.isArray(q.options) ? q.options : [];
  const uniqueMap = new Map();
  if (cleanAns) uniqueMap.set(cleanAns.toLowerCase(), cleanAns);

  for (const opt of rawOpts) {
    const formatted = formatOptionText(opt);
    if (formatted && !uniqueMap.has(formatted.toLowerCase())) {
      uniqueMap.set(formatted.toLowerCase(), formatted);
    }
  }
  if (uniqueMap.size < 4 && Array.isArray(distractorPool)) {
    for (const other of distractorPool) {
      if (uniqueMap.size >= 4) break;
      const ans = formatOptionText(other.correct_answer || other.answer || '');
      if (ans && !uniqueMap.has(ans.toLowerCase())) uniqueMap.set(ans.toLowerCase(), ans);
    }
  }

  const options = shuffle(Array.from(uniqueMap.values()).slice(0, 4));
  return {
    ...q,
    correct_answer: cleanAns,
    options,
    full_image_url: fullImg || blankImg || q.fragment_url,
    blank_image_url: blankImg || fullImg || q.fragment_url,
    imageUrl: blankImg || q.fragment_url,
    fallback_image_url: fullImg || q.fragment_url,
  };
}

function secureRandInt(max) {
  if (max <= 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = secureRandInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
