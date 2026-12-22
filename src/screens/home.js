/**
 * screens/home.js — Beranda (Mode Survival)
 * Clean, focused, unslopped layout:
 * - Left (Desktop) / Top (Mobile):
 *     1. ONE unobstructed large square TeSiMok artwork poster
 *     2. Crisp primary Play button RIGHT BELOW the poster (Play icon + "Play")
 *     3. Quiet personal Survival best bar (2 nyawa per sesi, acak semua tipe stiker)
 * - Right (Desktop) / Bottom (Mobile):
 *     Dedicated Survival Leaderboard (points & rounds survived)
 */
import { el } from '../lib/dom.js';
import { mountShell, renderAvatarImg } from '../components/shell.js';
import { IconPlay } from '../components/icons.js';
import { Button, Spinner, EmptyState } from '../components/primitives.js';
import { fetchSurvivalLeaderboard } from '../services/leaderboard.js';
import { SURVIVAL_HEARTS } from '../config/game.js';
import { formatNumber } from '../lib/format.js';
import { getState } from '../state/store.js';
import * as router from '../state/router.js';

const HERO_POSTERS = [
  { src: '/brand/tesimok-hero.webp', alt: 'Poster Tesimok 1' },
  { src: '/brand/tesimok-hero-2.webp', alt: 'Poster Tesimok 2' },
  { src: '/brand/tesimok-hero-3.webp', alt: 'Poster Tesimok 3' },
];
const HERO_AUTO_MS = 4500;

export function HomeScreen() {
  let isMounted = true;
  let entries = [];
  let loading = true;
  let slideIdx = 0;
  let autoTimer = null;
  let dragStartX = null;
  let dragStartY = null;
  let dragDeltaX = 0;
  let isSwiping = false;

  render();
  loadBoard();
  startHeroAutoplay();

  function startHeroAutoplay() {
    clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      if (!isMounted || isSwiping) return;
      goToSlide((slideIdx + 1) % HERO_POSTERS.length, 1);
    }, HERO_AUTO_MS);
  }

  function goToSlide(nextIdx, dir = 1) {
    const total = HERO_POSTERS.length;
    const normalized = ((nextIdx % total) + total) % total;
    if (normalized === slideIdx) return;

    const prevIdx = slideIdx;
    slideIdx = normalized;

    const slides = document.querySelectorAll('#hero-carousel .hero-slide');
    const dots = document.querySelectorAll('#hero-carousel .hero-dot');
    if (!slides.length) return;

    slides.forEach((node, i) => {
      node.classList.remove(
        'hero-slide--active',
        'hero-slide--enter-next',
        'hero-slide--enter-prev',
        'hero-slide--exit-next',
        'hero-slide--exit-prev',
      );
      node.style.transform = '';
      node.style.transition = '';

      if (i === prevIdx) {
        node.classList.add(dir >= 0 ? 'hero-slide--exit-next' : 'hero-slide--exit-prev');
      } else if (i === slideIdx) {
        node.classList.add('hero-slide--active', dir >= 0 ? 'hero-slide--enter-next' : 'hero-slide--enter-prev');
      }
    });

    dots.forEach((d, i) => {
      d.classList.toggle('hero-dot--active', i === slideIdx);
      d.setAttribute('aria-current', i === slideIdx ? 'true' : 'false');
    });
  }

  function bindHeroGestures(carouselEl) {
    if (!carouselEl) return;

    const onStart = (clientX, clientY) => {
      dragStartX = clientX;
      dragStartY = clientY;
      dragDeltaX = 0;
      isSwiping = false;
    };

    const onMove = (clientX, clientY, preventFn) => {
      if (dragStartX === null) return;
      const dx = clientX - dragStartX;
      const dy = clientY - dragStartY;
      if (!isSwiping && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        isSwiping = true;
      }
      if (isSwiping) {
        preventFn?.();
        dragDeltaX = Math.max(-140, Math.min(140, dx));
        const activeSlide = carouselEl.querySelector('.hero-slide--active');
        if (activeSlide) {
          activeSlide.style.transition = 'none';
          activeSlide.style.transform = `translate3d(${dragDeltaX * 0.45}px, 0, 0) scale(${1 - Math.abs(dragDeltaX) * 0.0004})`;
        }
      }
    };

    const onEnd = () => {
      if (dragStartX === null) return;
      const activeSlide = carouselEl.querySelector('.hero-slide--active');
      if (isSwiping && Math.abs(dragDeltaX) >= 38) {
        const dir = dragDeltaX < 0 ? 1 : -1;
        goToSlide(slideIdx + dir, dir);
        startHeroAutoplay();
      } else if (activeSlide) {
        activeSlide.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
        activeSlide.style.transform = '';
      }
      dragStartX = null;
      dragStartY = null;
      dragDeltaX = 0;
      isSwiping = false;
    };

    carouselEl.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    carouselEl.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY, () => e.preventDefault());
    }, { passive: false });
    carouselEl.addEventListener('touchend', onEnd, { passive: true });
    carouselEl.addEventListener('touchcancel', onEnd, { passive: true });

    // Also allow pointer drag on desktop mice/trackpads
    carouselEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.target.closest('.hero-dot')) return;
      onStart(e.clientX, e.clientY);
    });
    carouselEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      onMove(e.clientX, e.clientY);
    });
    carouselEl.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      onEnd();
    });
    carouselEl.addEventListener('pointercancel', onEnd);
  }

  async function loadBoard() {
    try {
      const data = await fetchSurvivalLeaderboard(50);
      if (!isMounted) return;
      entries = data;
    } catch (err) {
      console.warn('[home] survival leaderboard error:', err);
    } finally {
      if (isMounted) {
        loading = false;
        render();
      }
    }
  }

  function startSurvival() {
    router.navigate('game', { mode: 'all' });
  }

  function render() {
    if (!isMounted) return;
    const { profile } = getState();
    const myId = profile?.id;
    const bestScore = profile?.survival_best_score || 0;
    const bestRounds = profile?.survival_best_rounds || 0;

    mountShell({
      activeId: 'home',
      profile,
      children: [
          el('div', { class: 'split-page' },
            // LEFT / TOP: Animated Swipeable 3-Poster Tesimok Square + Play Button Below + Quiet Personal Best
            el('section', { class: 'hero-square-wrap', 'aria-label': 'Mulai survival' },
              (() => {
                const carousel = el('div', {
                  class: 'hero-square hero-carousel',
                  id: 'hero-carousel',
                  'aria-roledescription': 'carousel',
                  'aria-label': 'Galeri poster Tesimok',
                },
                  ...HERO_POSTERS.map((p, idx) =>
                    el('div', { class: `hero-slide${idx === slideIdx ? ' hero-slide--active' : ''}` },
                      el('img', {
                        class: 'hero-square__img',
                        src: p.src,
                        alt: p.alt,
                        draggable: 'false',
                      }),
                    ),
                  ),
                  el('div', { class: 'hero-dots', role: 'tablist', 'aria-label': 'Pilih poster' },
                    ...HERO_POSTERS.map((_, idx) =>
                      el('button', {
                        class: `hero-dot${idx === slideIdx ? ' hero-dot--active' : ''}`,
                        type: 'button',
                        'aria-label': `Poster ${idx + 1}`,
                        'aria-current': idx === slideIdx ? 'true' : 'false',
                        onClick: () => {
                          const dir = idx >= slideIdx ? 1 : -1;
                          goToSlide(idx, dir);
                          startHeroAutoplay();
                        },
                      }),
                    ),
                  ),
                );
                bindHeroGestures(carousel);
                return carousel;
              })(),

              Button({
                label: 'Play',
                variant: 'primary',
                size: 'lg',
                block: true,
                class: 'btn btn--primary btn--lg btn--block play-below-btn',
                icon: IconPlay({ size: 18, color: '#FDFBF7' }),
                onClick: startSurvival,
              }),

              el('div', { class: 'survival-meta' },
                el('div', { class: 'survival-meta__item' },
                  el('span', { class: 't-meta' }, `Survival · ${SURVIVAL_HEARTS} nyawa`),
                  el('span', { class: 'survival-meta__val' }, `${bestRounds} ronde`),
                ),
                el('div', { class: 'survival-meta__item', style: { textAlign: 'right' } },
                  el('span', { class: 't-meta' }, 'Skor survival tertinggi'),
                  el('span', { class: 'survival-meta__val' }, formatNumber(bestScore)),
                ),
              ),
            ),

            // RIGHT / BOTTOM: Dedicated Survival Leaderboard
            el('section', { class: 'panel panel--flush', 'aria-label': 'Papan peringkat survival' },
              el('div', { class: 'panel__head' },
                el('h1', { class: 'panel__title' }, 'Peringkat survival'),
                el('span', { class: 'panel__meta' }, 'Poin bertahan'),
              ),

              loading
                ? Spinner()
                : entries.length === 0
                  ? EmptyState({
                      title: 'Belum ada skor survival',
                      text: 'Tekan tombol Play untuk mencetak rekor pertama',
                    })
                  : el('div', { class: 'lb-list' },
                      el('div', { class: 'lb-header lb-grid--survival' },
                        el('span', {}, '#'),
                        el('span', {}, 'Pemain'),
                        el('span', { class: 'lb-col-hide-sm', style: { textAlign: 'right' } }, 'Bertahan'),
                        el('span', { style: { textAlign: 'right' } }, 'Skor'),
                      ),
                      el('div', { class: 'lb-scroll', 'aria-label': 'Daftar peringkat survival' },
                        ...entries.slice(0, 50).map((entry, idx) => {
                          const rank = idx + 1;
                          const isMe = entry.userId === myId || entry.isMe;
                          return el('div', { class: `lb-row lb-grid--survival${isMe ? ' lb-row--me' : ''}` },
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
                                el('div', { class: 'lb-sub' }, `${entry.rounds} ronde bertahan`),
                              ),
                            ),
                            el('span', { class: 'lb-num lb-num--muted lb-col-hide-sm' }, `${entry.rounds} rnd`),
                            el('span', { class: 'lb-num' }, formatNumber(entry.score)),
                          );
                        }),
                      ),
                    ),
            ),
          ),
        ],
      });
  }

  return () => {
    isMounted = false;
    clearInterval(autoTimer);
    autoTimer = null;
  };
}
