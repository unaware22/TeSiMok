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

export function HomeScreen() {
  let isMounted = true;
  let entries = [];
  let loading = true;

  render();
  loadBoard();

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
            // LEFT / TOP: Square TeSiMok Poster + Play Button Below + Quiet Personal Best
            el('section', { class: 'hero-square-wrap', 'aria-label': 'Mulai survival' },
              el('div', { class: 'hero-square' },
                el('img', {
                  class: 'hero-square__img',
                  src: '/brand/tesimok-hero.webp',
                  alt: 'Poster utama Tesimok',
                }),
              ),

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
  };
}
