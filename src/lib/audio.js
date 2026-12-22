/**
 * lib/audio.js
 * Luxurious, layered Web Audio synthesis:
 * - Correct: Warm detuned Rhodes/celesta chords + soft echo tail that climb & sparkle higher with every streak!
 * - Wrong: Cinematic sub-bass impact + damped velvet minor chord fall (rich, weighty, never buzzy).
 * - Audio Clip Player: Supports real Supabase MP3/WAV/OGG + built-in synth demos for Stiker Video + Suara.
 */

let ctx = null;
let enabled = true;

const AudioCtor = window.AudioContext || window.webkitAudioContext;

// ============================================================
// Sampled Game-Show SFX (/sfx/correct.mp3 & /sfx/wrong.mp3)
// Pre-fetched as raw ArrayBuffers immediately, decoded on initAudio()
// for zero-latency playback.
// ============================================================
const SFX_URLS = {
  correct: '/sfx/correct.mp3',
  wrong: '/sfx/wrong.mp3',
};
const rawBuffers = {};
const decodedBuffers = {};
let decodeRequested = false;

function prefetchSfxSamples() {
  if (typeof fetch !== 'function') return;
  for (const [key, url] of Object.entries(SFX_URLS)) {
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return;
        rawBuffers[key] = buf;
        if (ctx) decodeSample(key);
      })
      .catch(() => {});
  }
}

function decodeSample(key) {
  if (!ctx || !rawBuffers[key] || decodedBuffers[key]) return;
  const copy = rawBuffers[key].slice(0);
  ctx.decodeAudioData(copy)
    .then((audioBuf) => {
      decodedBuffers[key] = audioBuf;
    })
    .catch(() => {});
}

prefetchSfxSamples();

export function initAudio() {
  if (!AudioCtor) return;
  if (!ctx) ctx = new AudioCtor();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (!decodeRequested || Object.keys(decodedBuffers).length < 2) {
    decodeRequested = true;
    Object.keys(SFX_URLS).forEach(decodeSample);
  }
}

function playSample(key, { volume = 0.85, playbackRate = 1 } = {}) {
  if (!enabled) return true;
  initAudio();

  const buf = decodedBuffers[key];
  if (ctx && buf) {
    try {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
      return true;
    } catch {
      // fall through to HTML Audio
    }
  }

  // Fallback to HTML Audio if AudioBuffer is still decoding on first click
  const url = SFX_URLS[key];
  if (url && typeof Audio !== 'undefined') {
    try {
      const a = new Audio(url);
      a.volume = Math.min(1, volume);
      a.playbackRate = playbackRate;
      a.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
}

export function isSoundEnabled() {
  return enabled;
}

function playVoice({
  freq,
  to = null,
  type = 'triangle',
  duration = 0.24,
  volume = 0.2,
  delay = 0,
  cutoff = 3800,
  attack = 0.008,
  detune = 0,
}) {
  if (!enabled) return;
  initAudio();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (detune) osc.detune.setValueAtTime(detune, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(24, to), start + duration * 0.82);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, start);
  filter.Q.setValueAtTime(0.9, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0007, start + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.04);
}

/**
 * Dual-detuned celesta/Rhodes shimmer note with soft acoustic echo tail.
 */
function playLuxuryBell(freq, { delay = 0, duration = 0.42, volume = 0.16, shimmer = true } = {}) {
  // Warm chorus body
  playVoice({ freq, type: 'triangle', duration, volume, delay, cutoff: 4600, detune: -4 });
  playVoice({ freq, type: 'sine', duration: duration * 1.12, volume: volume * 0.85, delay, cutoff: 5400, detune: 5 });
  // Octave crystalline overtone
  if (shimmer) {
    playVoice({ freq: freq * 2, type: 'sine', duration: duration * 0.65, volume: volume * 0.36, delay: delay + 0.006, cutoff: 7200 });
  }
  // Soft room echo tail
  playVoice({ freq, type: 'sine', duration: duration * 0.8, volume: volume * 0.22, delay: delay + 0.11, cutoff: 2600 });
}

function playSubImpact({ pitch = 135, endPitch = 40, duration = 0.22, volume = 0.32, delay = 0 }) {
  playVoice({ freq: pitch, to: endPitch, type: 'sine', duration, volume, delay, cutoff: 420, attack: 0.004 });
}

// ============================================================
// Audio Clip Player (Supabase MP3/WAV/OGG + Built-in Synth Demos)
// ============================================================

let activeHtmlAudio = null;
let activeClipTimer = null;
let activeOnEnd = null;

export function stopAudioClip() {
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {}
    activeHtmlAudio = null;
  }
  if (activeClipTimer) {
    clearTimeout(activeClipTimer);
    activeClipTimer = null;
  }
  if (typeof activeOnEnd === 'function') {
    const cb = activeOnEnd;
    activeOnEnd = null;
    cb();
  }
}

export function playAudioClip(audioUrl, { onEnd = null } = {}) {
  stopAudioClip();
  initAudio();

  if (!audioUrl) {
    onEnd?.();
    return;
  }

  activeOnEnd = onEnd;

  if (audioUrl.startsWith('synth:')) {
    const durMs = playSynthPreset(audioUrl.slice(6));
    activeClipTimer = setTimeout(() => {
      activeClipTimer = null;
      const cb = activeOnEnd;
      activeOnEnd = null;
      cb?.();
    }, durMs);
    return;
  }

  const audio = new Audio(audioUrl);
  // Only set crossOrigin for external HTTPS origins; setting it on same-origin Cloudflare-cached MP3s
  // can cause mobile Safari/Chrome playback rejection when CORS headers aren't returned on same-origin hits.
  if (/^https?:\/\//i.test(audioUrl) && !audioUrl.startsWith(window.location.origin)) {
    audio.crossOrigin = 'anonymous';
  }
  audio.preload = 'auto';
  activeHtmlAudio = audio;

  const finish = () => {
    if (activeHtmlAudio === audio) activeHtmlAudio = null;
    const cb = activeOnEnd;
    activeOnEnd = null;
    cb?.();
  };

  audio.addEventListener('ended', finish, { once: true });
  audio.addEventListener('error', finish, { once: true });
  audio.play().catch(finish);
}

function playSynthPreset(kind) {
  switch (kind) {
    case 'sigma_phonk':
      playVoice({ freq: 145, to: 62, type: 'sawtooth', duration: 0.32, volume: 0.24, delay: 0, cutoff: 1400 });
      playVoice({ freq: 587, type: 'square', duration: 0.14, volume: 0.14, delay: 0.12, cutoff: 2400 });
      playVoice({ freq: 698, type: 'square', duration: 0.14, volume: 0.14, delay: 0.30, cutoff: 2400 });
      playVoice({ freq: 587, type: 'square', duration: 0.18, volume: 0.14, delay: 0.48, cutoff: 2400 });
      playVoice({ freq: 130, to: 55, type: 'sawtooth', duration: 0.42, volume: 0.24, delay: 0.62, cutoff: 1400 });
      playVoice({ freq: 523, type: 'square', duration: 0.25, volume: 0.14, delay: 0.78, cutoff: 2400 });
      return 1250;

    case 'siren_polisi':
      playVoice({ freq: 620, to: 980, type: 'sawtooth', duration: 0.38, volume: 0.14, delay: 0, cutoff: 1800 });
      playVoice({ freq: 980, to: 620, type: 'sawtooth', duration: 0.38, volume: 0.14, delay: 0.38, cutoff: 1800 });
      playVoice({ freq: 620, to: 980, type: 'sawtooth', duration: 0.38, volume: 0.14, delay: 0.76, cutoff: 1800 });
      playVoice({ freq: 980, to: 620, type: 'sawtooth', duration: 0.38, volume: 0.14, delay: 1.14, cutoff: 1800 });
      return 1600;

    case 'vine_boom':
      playVoice({ freq: 165, to: 36, type: 'sine', duration: 0.9, volume: 0.42, delay: 0, cutoff: 500 });
      playVoice({ freq: 92, to: 30, type: 'triangle', duration: 0.85, volume: 0.3, delay: 0.02, cutoff: 400 });
      return 1050;

    case 'ketawa_lucu':
      [420, 560, 420, 560, 660, 520, 740].forEach((f, i) => {
        playVoice({ freq: f, type: 'triangle', duration: 0.2, volume: 0.22, delay: i * 0.12 });
      });
      return 1200;

    case 'alarm_kaget':
      playVoice({ freq: 380, to: 1120, type: 'triangle', duration: 0.22, volume: 0.22, delay: 0 });
      playVoice({ freq: 980, type: 'square', duration: 0.12, volume: 0.13, delay: 0.28, cutoff: 2600 });
      playVoice({ freq: 1180, type: 'square', duration: 0.12, volume: 0.13, delay: 0.45, cutoff: 2600 });
      playVoice({ freq: 1380, to: 420, type: 'sawtooth', duration: 0.35, volume: 0.14, delay: 0.65, cutoff: 2200 });
      return 1150;

    case 'barber_snips':
      playVoice({ freq: 1400, to: 400, type: 'square', duration: 0.08, volume: 0.12, delay: 0, cutoff: 2800 });
      playVoice({ freq: 1600, to: 450, type: 'square', duration: 0.08, volume: 0.12, delay: 0.18, cutoff: 2800 });
      playVoice({ freq: 1400, to: 400, type: 'square', duration: 0.08, volume: 0.12, delay: 0.44, cutoff: 2800 });
      playVoice({ freq: 1800, to: 500, type: 'square', duration: 0.09, volume: 0.13, delay: 0.62, cutoff: 2800 });
      playVoice({ freq: 880, to: 1320, type: 'triangle', duration: 0.26, volume: 0.18, delay: 0.85 });
      return 1200;

    case 'robot_tron':
      playVoice({ freq: 220, to: 440, type: 'sawtooth', duration: 0.2, volume: 0.15, delay: 0, cutoff: 1800 });
      playVoice({ freq: 330, to: 660, type: 'square', duration: 0.2, volume: 0.13, delay: 0.22, cutoff: 1800 });
      playVoice({ freq: 440, to: 880, type: 'sawtooth', duration: 0.25, volume: 0.15, delay: 0.44, cutoff: 2000 });
      playVoice({ freq: 880, to: 220, type: 'square', duration: 0.35, volume: 0.13, delay: 0.72, cutoff: 1800 });
      return 1200;

    case 'dramatic_sad':
      playVoice({ freq: 392, to: 370, type: 'triangle', duration: 0.28, volume: 0.22, delay: 0 });
      playVoice({ freq: 349, to: 330, type: 'triangle', duration: 0.28, volume: 0.22, delay: 0.30 });
      playVoice({ freq: 311, to: 293, type: 'triangle', duration: 0.28, volume: 0.22, delay: 0.60 });
      playVoice({ freq: 261, to: 215, type: 'triangle', duration: 0.55, volume: 0.22, delay: 0.90, cutoff: 1400 });
      return 1550;

    default:
      playLuxuryBell(523.25, { duration: 0.32 });
      return 600;
  }
}

// ============================================================
// Luxurious Game SFX
// ============================================================

export const sfx = {
  /**
   * Classic game-show "DING-DING!" correct SFX from reference audio,
   * with a tiny pitch lift on consecutive streaks for extra punch.
   */
  correct(streak = 1) {
    const rate = streak >= 2 ? Math.min(1.08, 1 + (streak - 1) * 0.02) : 1;
    if (playSample('correct', { volume: 0.86, playbackRate: rate })) return;

    // Fallback synth bright double-bell ding
    playLuxuryBell(1046.5 * rate, { delay: 0, duration: 0.28, volume: 0.2 });
    playLuxuryBell(1318.5 * rate, { delay: 0.11, duration: 0.42, volume: 0.22 });
  },

  /**
   * Classic game-show "BZZT-BZZT!" wrong buzzer SFX from reference audio.
   */
  wrong() {
    if (playSample('wrong', { volume: 0.82, playbackRate: 1 })) return;

    // Fallback synth double buzzer
    playVoice({ freq: 145, to: 132, type: 'sawtooth', duration: 0.22, volume: 0.22, delay: 0, cutoff: 820 });
    playVoice({ freq: 132, to: 118, type: 'sawtooth', duration: 0.3, volume: 0.22, delay: 0.24, cutoff: 760 });
  },

  timeout() {
    if (playSample('wrong', { volume: 0.78, playbackRate: 0.94 })) return;
    playVoice({ freq: 138, to: 112, type: 'sawtooth', duration: 0.34, volume: 0.2, delay: 0, cutoff: 740 });
  },

  win() {
    [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => {
      playLuxuryBell(f, { delay: i * 0.08, duration: 0.56, volume: 0.15 });
    });
  },

  lose() {
    [349.23, 311.13, 277.18, 220].forEach((f, i) => {
      playVoice({ freq: f, type: 'triangle', duration: 0.34, volume: 0.16, delay: i * 0.12, cutoff: 1050 });
    });
  },

  tap() {
    playVoice({ freq: 640, to: 520, type: 'sine', duration: 0.045, volume: 0.08, cutoff: 2600, attack: 0.004 });
  },

  reward() {
    [659.25, 880, 1174.66].forEach((f, i) => {
      playLuxuryBell(f, { delay: i * 0.075, duration: 0.45, volume: 0.14 });
    });
  },

  battleStart() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      playLuxuryBell(f, { delay: i * 0.085, duration: 0.38, volume: 0.14 });
    });
  },

  battleEnd() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      playLuxuryBell(f, { delay: i * 0.075, duration: 0.55, volume: 0.15 });
    });
  },

  /**
   * Epic Cinematic Rank-Up Promotion Fanfare:
   * - 0.00s - 0.58s: Rising anticipation shimmer arpeggio + soft swell
   * - 0.62s: Deep timpani sub-impact + triumphant heroic brass/bell chord + sparkle cascade
   */
  rankUp(tierId = 'gold') {
    if (!enabled) return;
    initAudio();
    if (!ctx) return;

    const isSupreme = tierId === 'master' || tierId === 'diamond';

    // Phase 1: Rising anticipation harp/celesta sweep (0 -> 0.54s)
    const riseNotes = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99];
    riseNotes.forEach((f, i) => {
      playVoice({
        freq: f,
        type: 'triangle',
        duration: 0.24,
        volume: 0.07 + i * 0.012,
        delay: i * 0.072,
        cutoff: 2400 + i * 420,
      });
    });

    // Subtle rising tension swell before impact
    playVoice({
      freq: 130.81,
      to: 261.63,
      type: 'sine',
      duration: 0.58,
      volume: 0.14,
      delay: 0.04,
      cutoff: 900,
      attack: 0.18,
    });

    // Phase 2: Impact reveal at 0.62s — Deep timpani boom + golden brass fanfare
    const t0 = 0.62;
    playSubImpact({ pitch: 122, endPitch: 36, duration: 0.42, volume: 0.36, delay: t0 });
    playSubImpact({ pitch: 196, endPitch: 65, duration: 0.28, volume: 0.2, delay: t0 + 0.02 });

    // Warm heroic brass pad chord (C4 + G4 + C5 + E5)
    [261.63, 392.0, 523.25, 659.25].forEach((f, i) => {
      playVoice({
        freq: f,
        type: 'sawtooth',
        duration: 0.95,
        volume: 0.055,
        delay: t0 + i * 0.015,
        cutoff: 1850,
        attack: 0.03,
        detune: i % 2 === 0 ? -6 : 6,
      });
    });

    // Triumphant ascending melody bells (G4 -> C5 -> E5 -> G5 -> C6)
    const fanfare = [
      { f: 392.0, d: 0.0, dur: 0.42, v: 0.15 },
      { f: 523.25, d: 0.08, dur: 0.5, v: 0.17 },
      { f: 659.25, d: 0.17, dur: 0.56, v: 0.18 },
      { f: 783.99, d: 0.26, dur: 0.72, v: 0.19 },
      { f: 1046.5, d: 0.38, dur: 1.05, v: 0.21 },
    ];
    fanfare.forEach((n) => {
      playLuxuryBell(n.f, { delay: t0 + n.d, duration: n.dur, volume: n.v });
    });

    // Extra crystalline royal sparkle for Jendral Rongawi / King Rongawi
    const sparkles = isSupreme
      ? [1318.5, 1567.98, 1975.53, 2093.0]
      : [1318.5, 1567.98];
    sparkles.forEach((f, i) => {
      playLuxuryBell(f, { delay: t0 + 0.48 + i * 0.08, duration: 0.72, volume: 0.1, shimmer: false });
    });
  },

  /**
   * Smooth rising crystalline ticks as Star-Raising or Protection meter fills up.
   */
  meterFill(tone = 'star') {
    if (!enabled) return;
    initAudio();
    if (!ctx) return;
    const notes = tone === 'shield'
      ? [392.0, 493.88, 587.33, 783.99]
      : [440.0, 554.37, 659.25, 880.0];
    notes.forEach((f, i) => {
      playVoice({
        freq: f,
        type: 'triangle',
        duration: 0.16,
        volume: 0.075 + i * 0.012,
        delay: i * 0.065,
        cutoff: 3200 + i * 400,
      });
    });
  },

  /**
   * Radiant golden star gained (+1★ / +2★ bonus) sound effect.
   */
  starGain(isBonus = false) {
    if (!enabled) return;
    initAudio();
    if (!ctx) return;
    playSubImpact({ pitch: 185, endPitch: 74, duration: 0.14, volume: 0.22, delay: 0 });
    playLuxuryBell(659.25, { delay: 0, duration: 0.36, volume: 0.17 });
    playLuxuryBell(987.77, { delay: 0.075, duration: 0.44, volume: 0.19 });
    playLuxuryBell(1318.5, { delay: 0.15, duration: 0.62, volume: 0.2 });
    if (isBonus) {
      playLuxuryBell(1567.98, { delay: 0.24, duration: 0.68, volume: 0.17 });
      playLuxuryBell(1975.53, { delay: 0.33, duration: 0.72, volume: 0.13, shimmer: false });
    }
  },

  /**
   * Dramatic star burned/shattered (-1★) sound effect.
   */
  starLose() {
    if (!enabled) return;
    initAudio();
    if (!ctx) return;
    // Heavy hollow drop + dissonant crack
    playSubImpact({ pitch: 132, endPitch: 36, duration: 0.36, volume: 0.36, delay: 0 });
    playVoice({ freq: 349.23, to: 233.08, type: 'sawtooth', duration: 0.28, volume: 0.13, delay: 0, cutoff: 1100 });
    playVoice({ freq: 277.18, to: 164.81, type: 'triangle', duration: 0.42, volume: 0.19, delay: 0.08, cutoff: 820 });
    playVoice({ freq: 146.83, to: 82.41, type: 'sine', duration: 0.48, volume: 0.24, delay: 0.16, cutoff: 420 });
  },

  /**
   * Metallic sapphire shield-deflect chime when Protection Point / 1-Star floor saves your star.
   */
  starProtected() {
    if (!enabled) return;
    initAudio();
    if (!ctx) return;
    playSubImpact({ pitch: 160, endPitch: 72, duration: 0.16, volume: 0.18, delay: 0 });
    playLuxuryBell(587.33, { delay: 0, duration: 0.42, volume: 0.15 });
    playLuxuryBell(880.0, { delay: 0.09, duration: 0.54, volume: 0.16 });
  },
};

export default sfx;
