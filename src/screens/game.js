/**
 * screens/game.js — Endless Survival Mode (2 Hearts, Random All 3 Sticker Types)
 * 1. zoom_sticker  — 1/6 zoomed sticker -> 4 visual sticker choices -> zoom-out reveal
 * 2. censored_text — censored sticker -> on correct OR wrong immediately reveals original uncensored sticker photo
 * 3. video_audio   — moving video sticker -> preview & match 4 audio clips -> synced reveal
 * With upgraded layered Web Audio SFX and crisp tactile correct/wrong VFX.
 */
import { el, mount } from '../lib/dom.js';
import { initAudio, sfx, playAudioClip, stopAudioClip } from '../lib/audio.js';
import { triggerCorrectEffect, triggerWrongEffect, triggerConfetti, animateScoreValue } from '../lib/effects.js';
import { Button, confirmDialog, toast } from '../components/primitives.js';
import { IconArrowLeft, IconHeart, IconPlay, IconStop, IconStar, SurvivalCrest } from '../components/icons.js';
import { pickSurvivalBatch, getStickerUniqueKey, formatOptionText } from '../services/stages.js';
import { resolveKnownCensorBoxes, detectMemeTextBoxes, mountCensorBoxes } from '../lib/text-censor.js';
import { recordSurvivalResult } from '../services/leaderboard.js';
import { getState, applyProfile } from '../state/store.js';
import * as router from '../state/router.js';
import { formatNumber } from '../lib/format.js';
import {
  SURVIVAL_HEARTS,
  SURVIVAL_BASE_TIME,
  SURVIVAL_MIN_TIME,
  computeSurvivalScore,
} from '../config/game.js';

const LETTERS = ['A', 'B', 'C', 'D'];

export function GameScreen({ mode = 'all' } = {}) {
  const validMode = ['all', 'zoom_sticker', 'censored_text', 'video_censored_text', 'video_audio'].includes(mode) ? mode : 'all';

  const run = {
    mode: validMode,
    queue: [],
    seenKeys: new Set(),
    lastKey: null,
    round: 0,
    survived: 0,
    hearts: SURVIVAL_HEARTS,
    score: 0,
    streak: 0,
    maxStreak: 0,
    locked: false,
    timeLimit: SURVIVAL_BASE_TIME,
    secondsLeft: SURVIVAL_BASE_TIME,
    timerId: null,
    advanceId: null,
    finished: false,
    playingAudioId: null,
    keyHandler: null,
  };

  init();

  async function init() {
    mount(
      el('div', { class: 'game-frame' },
        el('div', { class: 'splash', style: { minHeight: '60dvh' } },
          el('div', { class: 'spinner' }),
          el('p', { class: 't-body' }, 'Menyiapkan mode survival'),
        ),
      ),
    );

    try {
      run.queue = await pickSurvivalBatch(run.mode, 25, { seenKeys: run.seenKeys, lastKey: run.lastKey });
      if (!run.queue.length) throw new Error('Soal belum tersedia');
      initAudio();
      renderShell();
      setupKeyboard();
      nextRound();
    } catch (err) {
      toast(err.message || 'Gagal memulai permainan', 'bad');
      router.navigate('home');
    }
  }

  function renderShell() {
    mount(
      el('div', { class: 'game-frame' },
        el('header', { class: 'game-topbar' },
          el('div', { class: 'row gap-3' },
            el('button', {
              class: 'icon-btn',
              type: 'button',
              'aria-label': 'Keluar',
              onClick: confirmQuit,
            }, IconArrowLeft({ size: 16 })),
            el('div', {},
              el('div', { style: { fontSize: '15px', fontWeight: '500' }, id: 'round-label' }, 'Ronde 1'),
            ),
          ),

          el('div', { class: 'game-hud' },
            el('span', { id: 'score-val' }, '0 pts'),
            el('span', { id: 'timer-val' }, `${SURVIVAL_BASE_TIME}d`),
            el('span', { class: 'game-hearts', id: 'hearts-host', 'aria-label': 'Sisa nyawa' }),
          ),
        ),

        el('div', { class: 'progress' },
          el('div', { class: 'progress__fill', id: 'timer-fill', style: { transform: 'scaleX(1)' } }),
        ),

        el('div', { id: 'stage-host' }),
        el('div', { id: 'options-host' }),
      ),
    );

    renderHearts();
  }

  function renderHearts() {
    const host = document.getElementById('hearts-host');
    if (!host) return;
    host.replaceChildren(
      ...Array.from({ length: SURVIVAL_HEARTS }, (_, i) =>
        IconHeart({
          size: 16,
          filled: i < run.hearts,
          color: i < run.hearts ? 'var(--accent)' : 'var(--border-strong)',
        }),
      ),
    );
  }

  async function nextRound() {
    if (run.finished) return;
    stopAudioClip();
    run.playingAudioId = null;

    if (run.hearts <= 0) {
      finishSurvival();
      return;
    }

    if (run.queue.length < 4) {
      const more = await pickSurvivalBatch(run.mode, 25, {
        seenKeys: run.seenKeys,
        lastKey: run.lastKey,
      }).catch(() => []);
      run.queue.push(...more);
    }

    const q = run.queue.shift();
    if (!q) {
      finishSurvival();
      return;
    }
    run.lastKey = getStickerUniqueKey(q);

    run.round += 1;
    run.locked = false;

    const basePace = Math.max(SURVIVAL_MIN_TIME, SURVIVAL_BASE_TIME - Math.floor((run.round - 1) / 4));
    run.timeLimit = q.sticker_type === 'video_audio' ? Math.max(basePace + 7, 18) : basePace;

    updateHud(q);

    const stageHost = document.getElementById('stage-host');
    const optsHost = document.getElementById('options-host');
    if (!stageHost || !optsHost) return;

    if (q.sticker_type === 'zoom_sticker') {
      renderZoomSticker(q, stageHost, optsHost);
    } else if (q.sticker_type === 'video_audio') {
      renderVideoAudio(q, stageHost, optsHost);
    } else {
      renderCensoredText(q, stageHost, optsHost);
    }

    startTimer(q);
  }

  // ------------------------------------------------------------
  // 1. Stiker Zoom 1/6 -> Pilih Jawaban Stiker -> Reveal Stiker Asli
  // ------------------------------------------------------------
  function renderZoomSticker(q, stageHost, optsHost) {
    const ox = q.zoomOrigin?.x || '18%';
    const oy = q.zoomOrigin?.y || '20%';

    stageHost.replaceChildren(
      el('div', { class: 'sticker-stage', id: 'active-stage-card' },
        el('div', {
          class: 'zoom-viewport',
          id: 'zoom-viewport',
          style: { '--zoom-ox': ox, '--zoom-oy': oy },
        },
          el('img', {
            class: 'zoom-viewport__img',
            src: q.full_image_url,
            alt: 'Stiker',
            draggable: 'false',
          }),
        ),
      ),
    );

    optsHost.replaceChildren(
      el('div', { class: 'sticker-options-grid', id: 'active-options' },
        ...(q.stickerOptions || []).map((opt, idx) =>
          el('button', {
            class: 'sticker-choice',
            type: 'button',
            dataset: { index: String(idx), correct: opt.isCorrect ? '1' : '0' },
            onClick: (e) => handleZoomPick(q, opt, e.currentTarget),
          },
            el('span', { class: 'keycap sticker-choice__key' }, LETTERS[idx]),
            el('img', {
              class: 'sticker-choice__img',
              src: opt.imageUrl,
              alt: `Pilihan stiker ${LETTERS[idx]}`,
              draggable: 'false',
            }),
          ),
        ),
      ),
    );
  }

  function handleZoomPick(q, opt, btn) {
    if (run.locked || run.finished) return;
    run.locked = true;
    stopTimer();

    const isCorrect = Boolean(opt.isCorrect);
    document.querySelectorAll('.sticker-choice').forEach((b) => {
      b.disabled = true;
      if (b.dataset.correct === '1') b.classList.add('sticker-choice--correct');
    });
    if (!isCorrect) btn.classList.add('sticker-choice--wrong');

    document.getElementById('zoom-viewport')?.classList.add('zoom-viewport--revealed');

    settleRound(isCorrect, btn, isCorrect ? 1450 : 1750);
  }

  // ------------------------------------------------------------
  // 2 & 4. Tebak Teks Sensor (Stiker Foto maupun Stiker Video Bergerak Tanpa Suara)
  //        -> Full multi-box censor -> Benar/Salah langsung buka teks asli
  // ------------------------------------------------------------
  function renderCensoredText(q, stageHost, optsHost) {
    const knownBoxes = resolveKnownCensorBoxes(q);
    const isSilentVideo = Boolean(q.video_url) && q.sticker_type !== 'video_audio';

    let mediaEl;
    if (isSilentVideo) {
      mediaEl = el('video', {
        class: 'censor-frame__img censor-frame__video',
        id: 'censor-img',
        src: q.video_url,
        poster: q.poster_url || undefined,
        autoplay: true,
        loop: true,
        muted: true,
        playsinline: true,
        preload: 'auto',
      });
      mediaEl.muted = true;
      mediaEl.defaultMuted = true;
      mediaEl.playsInline = true;
      mediaEl.loop = true;
    } else {
      const imgUrl = q.full_image_url || q.blank_image_url || q.imageUrl;
      const isExternal = typeof imgUrl === 'string' && imgUrl.startsWith('https://');
      mediaEl = el('img', {
        class: 'censor-frame__img',
        id: 'censor-img',
        src: imgUrl,
        alt: 'Stiker',
        draggable: 'false',
        crossorigin: isExternal ? 'anonymous' : undefined,
        style: knownBoxes ? undefined : { visibility: 'hidden' },
      });
    }

    const frame = el('div', { class: 'censor-frame', id: 'censor-frame' }, mediaEl);

    if (knownBoxes) {
      // Mount exact verified full-coverage boxes immediately (zero uncensored flash)
      mountCensorBoxes(frame, knownBoxes);
    } else if (!isSilentVideo) {
      // Auto-detect text regions on newly uploaded external stickers before revealing image
      const runDetect = () => {
        const boxes = detectMemeTextBoxes(mediaEl);
        mountCensorBoxes(frame, boxes);
        mediaEl.style.visibility = 'visible';
      };
      if (mediaEl.complete && mediaEl.naturalWidth > 0) {
        runDetect();
      } else {
        mediaEl.addEventListener('load', runDetect, { once: true });
        mediaEl.addEventListener('error', () => {
          mountCensorBoxes(frame, [{ top: 64, left: 0, width: 100, height: 36 }]);
          mediaEl.style.visibility = 'visible';
        }, { once: true });
      }
    } else {
      mountCensorBoxes(frame, [{ top: 72, left: 0, width: 100, height: 28 }]);
    }

    stageHost.replaceChildren(
      el('div', { class: 'sticker-stage', id: 'active-stage-card' }, frame),
    );

    if (isSilentVideo) {
      mediaEl.play().catch(() => {});
    }

    const correctLower = formatOptionText(q.correct_answer).toLowerCase();
    optsHost.replaceChildren(
      el('div', { class: 'mc-grid', id: 'active-options' },
        ...(q.options || []).map((text, idx) => {
          const isRight = formatOptionText(text).toLowerCase() === correctLower;
          return el('button', {
            class: 'mc-option',
            type: 'button',
            dataset: { index: String(idx), correct: isRight ? '1' : '0' },
            onClick: (e) => handleTextPick(q, isRight, e.currentTarget),
          },
            el('span', { class: 'keycap' }, LETTERS[idx]),
            el('span', { class: 'mc-option__text' }, text),
          );
        }),
      ),
    );
  }

  function revealOriginalUncensored(q) {
    const media = document.getElementById('censor-img');
    const frame = document.getElementById('censor-frame');

    if (frame) {
      frame.querySelectorAll('.censor-box').forEach((b) => b.classList.add('censor-box--hidden'));
    }
    if (media) {
      media.style.visibility = 'visible';
      if (media.tagName === 'IMG' && q.full_image_url && media.getAttribute('src') !== q.full_image_url) {
        media.src = q.full_image_url;
      }
      media.classList.remove('censor-frame__img--revealed');
      void media.offsetWidth;
      media.classList.add('censor-frame__img--revealed');
    }
  }

  function handleTextPick(q, isCorrect, btn) {
    if (run.locked || run.finished) return;
    run.locked = true;
    stopTimer();

    document.querySelectorAll('.mc-option').forEach((b) => {
      b.disabled = true;
      if (b.dataset.correct === '1') b.classList.add('mc-option--correct');
    });
    if (!isCorrect) btn.classList.add('mc-option--wrong');

    revealOriginalUncensored(q, isCorrect);
    settleRound(isCorrect, btn, isCorrect ? 1450 : 1750);
  }

  // ------------------------------------------------------------
  // 3. Stiker Video + Suara -> Gerak Tanpa Suara -> Reveal Gerak + Suara Asli
  // ------------------------------------------------------------
  let videoRevealTimer = null;

  function stopRevealVideo() {
    if (videoRevealTimer) {
      clearTimeout(videoRevealTimer);
      videoRevealTimer = null;
    }
    const v = document.getElementById('sticker-video-el');
    if (v) {
      try {
        v.muted = true;
        v.pause();
      } catch {}
    }
  }

  function renderVideoAudio(q, stageHost, optsHost) {
    let videoNode = null;
    if (q.video_url) {
      videoNode = el('video', {
        id: 'sticker-video-el',
        src: q.video_url,
        poster: q.poster_url || undefined,
        autoplay: true,
        loop: true,
        muted: true,
        playsinline: true,
        'webkit-playsinline': 'true',
        preload: 'auto',
      });
      // Enforce silent autoplay via DOM properties so mobile & desktop browsers never block motion while choosing
      videoNode.muted = true;
      videoNode.defaultMuted = true;
      videoNode.playsInline = true;
      videoNode.loop = true;
    }

    const media = videoNode || el('div', { class: `motion-demo${q.motion_style === 'shake' ? ' motion-demo--shake' : ''}` },
      el('img', { src: q.poster_url || '/stickers/jomok5.webp', alt: 'Stiker video bergerak' }),
    );

    stageHost.replaceChildren(
      el('div', { class: 'sticker-stage', id: 'active-stage-card' },
        el('div', { class: 'video-stage', id: 'video-stage' }, media),
      ),
    );

    if (videoNode) {
      videoNode.play().catch(() => {});
    }

    optsHost.replaceChildren(
      el('div', { class: 'audio-grid', id: 'active-options' },
        ...(q.audio_options || []).map((opt, idx) => {
          const playBtn = el('button', {
            class: 'audio-play-btn',
            type: 'button',
            'aria-label': `Putar suara ${LETTERS[idx]}`,
          }, IconPlay({ size: 15, color: '#F7F4EE' }));

          const pickBtn = el('button', {
            class: 'btn btn--secondary btn--sm',
            type: 'button',
            onClick: () => handleAudioPick(q, opt, card),
          }, 'Pilih');

          const card = el('div', {
            class: 'audio-card',
            dataset: { index: String(idx), correct: opt.isCorrect ? '1' : '0' },
          },
            playBtn,
            el('div', { class: 'grow' },
              el('div', { class: 'audio-card__title', style: { fontSize: '13px', fontWeight: '500' } }, `Suara ${LETTERS[idx]}`),
              el('div', { class: 'audio-wave' }, el('span'), el('span'), el('span'), el('span'), el('span')),
            ),
            pickBtn,
          );

          playBtn.onclick = () => togglePreview(opt, card, playBtn);
          return card;
        }),
      ),
    );
  }

  function togglePreview(opt, card, playBtn) {
    if (run.locked || run.finished) return;

    if (run.playingAudioId === opt.id) {
      stopAudioClip();
      run.playingAudioId = null;
      card.classList.remove('audio-card--playing');
      playBtn.replaceChildren(IconPlay({ size: 15, color: '#F7F4EE' }));
      return;
    }

    document.querySelectorAll('.audio-card').forEach((c) => {
      c.classList.remove('audio-card--playing');
      c.querySelector('.audio-play-btn')?.replaceChildren(IconPlay({ size: 15, color: '#F7F4EE' }));
    });

    run.playingAudioId = opt.id;
    card.classList.add('audio-card--playing');
    playBtn.replaceChildren(IconStop({ size: 14, color: '#FDFBF7' }));

    playAudioClip(opt.audioUrl, {
      onEnd: () => {
        if (run.playingAudioId === opt.id) {
          run.playingAudioId = null;
          card.classList.remove('audio-card--playing');
          playBtn.replaceChildren(IconPlay({ size: 15, color: '#F7F4EE' }));
        }
      },
    });
  }

  function revealVideoWithOriginalAudio(q) {
    stopAudioClip();
    if (videoRevealTimer) {
      clearTimeout(videoRevealTimer);
      videoRevealTimer = null;
    }

    const stage = document.getElementById('video-stage');
    if (stage) stage.classList.add('video-stage--revealed');

    const videoEl = document.getElementById('sticker-video-el');
    const separateAudio = q.audio_url && q.audio_url !== q.video_url ? q.audio_url : null;
    const correctOptAudio = (q.audio_options || []).find((o) => o.isCorrect)?.audioUrl || null;

    // Immediately unlock & unmute inside the direct user tap/click gesture (required by iOS Safari & mobile Chrome!)
    if (videoEl && q.video_url) {
      try {
        videoEl.currentTime = 0;
        videoEl.muted = Boolean(separateAudio);
        videoEl.volume = 1;
        const p = videoEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // Fallback to MP3 audio clip if mobile browser blocks unmuted video playback
            if (correctOptAudio) playAudioClip(correctOptAudio);
          });
        }
      } catch {
        if (correctOptAudio) playAudioClip(correctOptAudio);
      }
      if (separateAudio) playAudioClip(separateAudio);
    } else if (q.audio_url || correctOptAudio) {
      playAudioClip(q.audio_url || correctOptAudio);
    }
  }

  function handleAudioPick(q, opt, card) {
    if (run.locked || run.finished) return;
    run.locked = true;
    stopTimer();
    stopAudioClip();

    const isCorrect = Boolean(opt.isCorrect);
    document.querySelectorAll('.audio-card').forEach((c, idx) => {
      c.classList.remove('audio-card--playing');
      c.querySelectorAll('button').forEach((b) => (b.disabled = true));
      const t = c.querySelector('.audio-card__title');
      if (t && q.audio_options?.[idx]) t.textContent = `${LETTERS[idx]} · ${q.audio_options[idx].label}`;
      if (c.dataset.correct === '1') c.classList.add('audio-card--correct');
    });
    if (!isCorrect) card.classList.add('audio-card--wrong');

    // Both correct AND wrong automatically replay the moving sticker with its original sound!
    revealVideoWithOriginalAudio(q);
    // Hold long enough for real moving video stickers (~4.2s) to play their original voice punchline
    settleRound(isCorrect, card, q.video_url ? 4200 : 2650);
  }

  // ------------------------------------------------------------
  // Round Settlement + Rich VFX & Audio
  // ------------------------------------------------------------
  function settleRound(isCorrect, targetEl, holdMs) {
    const stageCard = document.getElementById('active-stage-card');
    const scoreEl = document.getElementById('score-val');

    if (isCorrect) {
      const prevScore = run.score;
      run.survived += 1;
      run.streak += 1;
      run.maxStreak = Math.max(run.maxStreak, run.streak);
      const pts = computeSurvivalScore(run.streak, run.secondsLeft, run.timeLimit);
      run.score += pts;
      sfx.correct(run.streak);
      triggerCorrectEffect(targetEl, pts, run.streak, stageCard);
      animateScoreValue(scoreEl, prevScore, run.score, ' pts');
    } else {
      const prevStreak = run.streak;
      run.streak = 0;
      run.hearts = Math.max(0, run.hearts - 1);
      sfx.wrong();
      triggerWrongEffect(targetEl, stageCard, '-1 nyawa', prevStreak);
      renderHearts();
    }

    run.advanceId = setTimeout(() => {
      run.advanceId = null;
      stopAudioClip();
      stopRevealVideo();
      if (run.hearts <= 0) finishSurvival();
      else nextRound();
    }, holdMs);
  }

  function handleTimeout(q) {
    if (run.locked || run.finished) return;
    run.locked = true;
    stopTimer();
    stopAudioClip();
    sfx.timeout();

    run.streak = 0;
    run.hearts = Math.max(0, run.hearts - 1);
    renderHearts();

    const stageCard = document.getElementById('active-stage-card');
    triggerWrongEffect(null, stageCard, 'Waktu habis');

    document.querySelectorAll('#active-options [data-correct="1"]').forEach((node) => {
      if (node.classList.contains('sticker-choice')) node.classList.add('sticker-choice--correct');
      else if (node.classList.contains('audio-card')) node.classList.add('audio-card--correct');
      else node.classList.add('mc-option--correct');
    });

    if (q.sticker_type === 'zoom_sticker') {
      document.getElementById('zoom-viewport')?.classList.add('zoom-viewport--revealed');
    } else if (q.sticker_type === 'censored_text') {
      revealOriginalUncensored(q, false);
    } else if (q.sticker_type === 'video_audio') {
      revealVideoWithOriginalAudio(q);
    }

    run.advanceId = setTimeout(() => {
      run.advanceId = null;
      stopAudioClip();
      stopRevealVideo();
      if (run.hearts <= 0) finishSurvival();
      else nextRound();
    }, q.sticker_type === 'video_audio' ? (q.video_url ? 4100 : 2550) : 1550);
  }

  function startTimer(q) {
    stopTimer();
    run.secondsLeft = run.timeLimit;
    const fill = document.getElementById('timer-fill');
    const val = document.getElementById('timer-val');
    if (fill) {
      fill.style.transform = 'scaleX(1)';
      fill.className = 'progress__fill';
    }
    if (val) val.textContent = `${Math.ceil(run.secondsLeft)}d`;

    run.timerId = setInterval(() => {
      run.secondsLeft -= 0.1;
      const ratio = Math.max(0, run.secondsLeft / run.timeLimit);
      const secs = Math.max(0, Math.ceil(run.secondsLeft));
      if (val) val.textContent = `${secs}d`;
      if (fill) {
        fill.style.transform = `scaleX(${ratio})`;
        if (ratio < 0.25) fill.className = 'progress__fill progress__fill--bad';
        else if (ratio < 0.5) fill.className = 'progress__fill progress__fill--warn';
      }
      if (run.secondsLeft <= 0) {
        stopTimer();
        handleTimeout(q);
      }
    }, 100);
  }

  function stopTimer() {
    if (run.timerId) {
      clearInterval(run.timerId);
      run.timerId = null;
    }
  }

  function updateHud() {
    const rEl = document.getElementById('round-label');
    if (rEl) rEl.textContent = `Ronde ${run.round}`;
  }

  function setupKeyboard() {
    run.keyHandler = (e) => {
      if (run.locked || run.finished) return;
      const k = e.key.toUpperCase();
      let idx = -1;
      if (['1', 'A'].includes(k)) idx = 0;
      else if (['2', 'B'].includes(k)) idx = 1;
      else if (['3', 'C'].includes(k)) idx = 2;
      else if (['4', 'D'].includes(k)) idx = 3;
      if (idx < 0) return;

      const node = document.querySelector(`#active-options [data-index="${idx}"]`);
      if (!node) return;
      if (node.classList.contains('audio-card')) node.querySelector('.btn--secondary')?.click();
      else if (!node.disabled) node.click();
    };
    window.addEventListener('keydown', run.keyHandler);
  }

  async function finishSurvival() {
    if (run.finished) return;
    run.finished = true;
    stopTimer();
    stopAudioClip();
    clearTimeout(run.advanceId);

    const prevBestScore = Number(getState().profile?.survival_best_score || 0);
    const res = await recordSurvivalResult({ score: run.score, roundsSurvived: run.survived }).catch(() => null);
    if (res?.profile) applyProfile(res.profile);

    const isNewRecord = Boolean(res?.isNewRecord) || (run.score > 0 && run.score > prevBestScore);
    const bestScore = Math.max(run.score, Number(res?.profile?.survival_best_score || prevBestScore));
    const recordDelta = isNewRecord && prevBestScore > 0 ? run.score - prevBestScore : 0;

    if (isNewRecord) {
      sfx.starGain(true);
      triggerConfetti();
    } else if (run.survived >= 3) {
      sfx.win();
      triggerConfetti();
    } else {
      sfx.lose();
    }

    const scoreNumEl = el('div', {
      class: `surv-score-hero__val${isNewRecord ? ' surv-score-hero__val--record' : ''}`,
      id: 'surv-final-score',
    }, '0');

    mount(
      el('div', { class: 'surv-result-page' },
        el('div', { class: `surv-card${isNewRecord ? ' surv-card--record' : ''}` },
          // Top metallic accent strip
          el('div', { class: 'surv-card__bar', 'aria-hidden': 'true' }),

          // Hero Crest + Eyebrow + Heading
          el('div', { class: 'surv-card__hero' },
            el('div', { class: `surv-crest-ring${isNewRecord ? ' surv-crest-ring--record' : ''}` },
              SurvivalCrest({ isNewRecord, size: isNewRecord ? 76 : 68 }),
            ),
            isNewRecord
              ? el('div', { class: 'surv-record-ribbon' },
                  IconStar({ size: 13, color: '#F5C451' }),
                  el('span', {}, 'REKOR PRIBADI BARU'),
                  IconStar({ size: 13, color: '#F5C451' }),
                )
              : el('span', { class: 'surv-eyebrow' }, 'SESI SURVIVAL'),
            el('h1', { class: 'surv-card__title' }, isNewRecord ? 'Rekor baru tercipta!' : 'Survival selesai'),
            el('p', { class: 'surv-card__sub' },
              isNewRecord
                ? 'Skor tertinggimu langsung naik ke papan peringkat Beranda'
                : 'Skor tertinggimu tersimpan di papan peringkat Beranda'),
          ),

          // Centerpiece Final Score Showcase (animated roll-up)
          el('div', { class: `surv-score-hero${isNewRecord ? ' surv-score-hero--record' : ''}` },
            el('span', { class: 'surv-score-hero__label' }, 'SKOR AKHIR'),
            scoreNumEl,
            isNewRecord
              ? el('span', { class: 'surv-delta-pill surv-delta-pill--record' },
                  recordDelta > 0
                    ? `+${formatNumber(recordDelta)} dari rekor lama (${formatNumber(prevBestScore)})`
                    : 'Rekor pertamamu resmi tercatat')
              : el('span', { class: 'surv-delta-pill' }, `Rekor terbaik: ${formatNumber(bestScore)}`),
          ),

          // 3 Structured Stat Tiles
          el('div', { class: 'surv-stats' },
            el('div', { class: 'surv-stat-tile' },
              el('span', { class: 'surv-stat-tile__label' }, 'Bertahan'),
              el('span', { class: 'surv-stat-tile__val' }, `${run.survived}`),
              el('span', { class: 'surv-stat-tile__unit' }, 'ronde'),
            ),
            el('div', { class: 'surv-stat-tile' },
              el('span', { class: 'surv-stat-tile__label' }, 'Streak maks'),
              el('span', { class: 'surv-stat-tile__val' }, `x${run.maxStreak}`),
              el('span', { class: 'surv-stat-tile__unit' }, 'beruntun'),
            ),
            el('div', { class: `surv-stat-tile${isNewRecord ? ' surv-stat-tile--gold' : ''}` },
              el('span', { class: 'surv-stat-tile__label' }, 'Skor terbaik'),
              el('span', { class: 'surv-stat-tile__val' }, formatNumber(bestScore)),
              el('span', { class: 'surv-stat-tile__unit' }, isNewRecord ? 'rekor baru' : 'tertinggi'),
            ),
          ),

          // Action CTAs
          el('div', { class: 'surv-actions' },
            Button({
              label: 'Main lagi',
              variant: 'primary',
              size: 'lg',
              block: true,
              icon: IconPlay({ size: 17, color: '#FDFBF7' }),
              onClick: () => router.navigate('game', { mode: 'all' }, { force: true }),
            }),
            Button({
              label: 'Kembali ke Beranda',
              variant: 'secondary',
              size: 'md',
              block: true,
              onClick: () => router.navigate('home'),
            }),
          ),
        ),
      ),
    );

    // Smooth animated score roll-up right after mount
    requestAnimationFrame(() => {
      if (run.score > 0) {
        animateScoreValue(scoreNumEl, 0, run.score, '');
      } else {
        scoreNumEl.textContent = '0';
      }
    });
  }

  async function confirmQuit() {
    const ok = await confirmDialog({
      title: 'Keluar dari survival',
      body: 'Sesi survival saat ini akan berakhir dan skor sementara tidak disimpan',
      confirmLabel: 'Keluar',
      cancelLabel: 'Lanjut main',
      danger: true,
    });
    if (ok) {
      cleanup();
      router.navigate('home');
    }
  }

  function cleanup() {
    run.finished = true;
    stopTimer();
    stopAudioClip();
    stopRevealVideo();
    clearTimeout(run.advanceId);
    if (run.keyHandler) {
      window.removeEventListener('keydown', run.keyHandler);
      run.keyHandler = null;
    }
  }

  return cleanup;
}
