/**
 * screens/donation.js — Halaman Donasi Tako.id (1 Muani = Rp 5.000)
 * Parallel 2-column Desktop / stacked Mobile architecture:
 * - Left: Tako.id Muani donation calculator & action panel
 * - Right: Dedicated Donation Leaderboard (completely separate from Survival & Ranked)
 *   showing donor profile photo, display name, total Muani, and total Rupiah,
 *   plus recent donation messages below.
 */
import { el } from '../lib/dom.js';
import { sfx } from '../lib/audio.js';
import { triggerConfetti } from '../lib/effects.js';
import { mountShell, renderAvatarImg } from '../components/shell.js';
import { IconExternal } from '../components/icons.js';
import { Button, Spinner, EmptyState, toast } from '../components/primitives.js';
import {
  fetchDonationLeaderboard,
  fetchRecentDonations,
  recordDonation,
} from '../services/donation.js';
import { MUANI_PRICE_IDR, MUANI_PRESETS, TAKO_URL } from '../config/game.js';
import { formatRupiah, formatNumber } from '../lib/format.js';
import { getState } from '../state/store.js';

export function DonationScreen() {
  let isMounted = true;
  let muaniCount = 2;
  let messageText = '';
  let takoOpened = false;
  let submitting = false;
  let loading = true;
  let leaderboard = [];
  let recent = [];

  render();
  loadData();

  async function loadData() {
    try {
      const [board, feed] = await Promise.all([
        fetchDonationLeaderboard(50),
        fetchRecentDonations(10),
      ]);
      if (!isMounted) return;
      leaderboard = board;
      recent = feed;
    } catch (err) {
      console.warn('[donation] load error:', err);
    } finally {
      if (isMounted) {
        loading = false;
        render();
      }
    }
  }

  function render() {
    if (!isMounted) return;
    const { profile } = getState();
    const totalRp = muaniCount * MUANI_PRICE_IDR;
    const totalMuaniAll = leaderboard.reduce((acc, d) => acc + (d.totalMuani || 0), 0);

    const msgInput = el('textarea', {
      class: 'input',
      rows: '2',
      maxlength: '140',
      placeholder: 'Pesan dukungan (opsional)',
      style: { resize: 'none' },
      onInput: (e) => {
        messageText = e.target.value;
      },
    });
    msgInput.value = messageText;

    mountShell({
      activeId: 'donation',
      profile,
      children: [
          el('div', { class: 'split-page' },
            // LEFT / TOP: Tako.id Muani Support Card
            el('section', { class: 'panel stack gap-5', 'aria-label': 'Form donasi Muani' },
              el('div', { class: 'row-between' },
                el('div', {},
                  el('h1', { class: 't-section-title', style: { fontSize: '20px' } }, 'Donasi Muani'),
                  el('p', { class: 't-body', style: { marginTop: '4px' } }, 'Dukung pengembangan TeSiMok lewat Tako.id'),
                ),
                el('a', {
                  class: 'btn btn--secondary btn--sm',
                  href: TAKO_URL,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
                  el('span', {}, 'Tako.id'),
                  IconExternal({ size: 13 }),
                ),
              ),

              // Rate summary bar
              el('div', { class: 'row-between', style: { padding: '12px 14px', background: 'var(--bg-raised)', borderRadius: '8px', border: '1px solid var(--border-hairline)' } },
                el('span', { class: 't-meta' }, 'Nilai tukar dukungan'),
                el('span', { class: 't-mono', style: { fontSize: '13px', fontWeight: '500' } }, '1 Muani = Rp 5.000'),
              ),

              // Preset Muani Grid
              el('div', { class: 'stack gap-2' },
                el('span', { class: 'field__label' }, 'Pilih jumlah Muani'),
                el('div', { class: 'muani-grid' },
                  ...MUANI_PRESETS.map((qty) =>
                    el('button', {
                      class: `muani-btn${muaniCount === qty ? ' muani-btn--active' : ''}`,
                      type: 'button',
                      onClick: () => {
                        muaniCount = qty;
                        sfx.tap();
                        render();
                      },
                    },
                      el('div', { class: 'muani-btn__qty' }, `${qty} Muani`),
                      el('div', { class: 'muani-btn__rp' }, formatRupiah(qty * MUANI_PRICE_IDR)),
                    ),
                  ),
                ),
              ),

              // Manual Stepper
              el('div', { class: 'field' },
                el('label', { class: 'field__label' }, 'Atur manual'),
                el('div', { class: 'muani-stepper' },
                  el('button', {
                    class: 'muani-stepper__btn',
                    type: 'button',
                    'aria-label': 'Kurangi Muani',
                    onClick: () => {
                      muaniCount = Math.max(1, muaniCount - 1);
                      render();
                    },
                  }, '-'),
                  el('div', { class: 't-center' },
                    el('div', { class: 't-mono', style: { fontSize: '15px', fontWeight: '500' } }, `${muaniCount} Muani`),
                    el('div', { class: 't-meta t-mono' }, formatRupiah(totalRp)),
                  ),
                  el('button', {
                    class: 'muani-stepper__btn',
                    type: 'button',
                    'aria-label': 'Tambah Muani',
                    onClick: () => {
                      muaniCount = Math.min(500, muaniCount + 1);
                      render();
                    },
                  }, '+'),
                ),
              ),

              // Message Field
              el('div', { class: 'field' },
                el('label', { class: 'field__label' }, 'Pesan'),
                msgInput,
              ),

              // Donor identity preview
              el('div', { class: 'row gap-3', style: { padding: '10px 12px', background: 'var(--bg-raised)', borderRadius: '8px' } },
                el('span', { class: 'lb-avatar' }, renderAvatarImg(profile)),
                el('div', { class: 'grow' },
                  el('div', { class: 't-meta' }, 'Tampil di papan donasi sebagai'),
                  el('div', { style: { fontSize: '13px', fontWeight: '500' } },
                    `${profile?.display_name || 'Pemain'} · ${muaniCount} Muani (${formatRupiah(totalRp)})`),
                ),
              ),

              // Actions (1 Primary + 1 Secondary)
              el('div', { class: 'stack gap-2' },
                Button({
                  label: `Donasi via Tako.id (${formatRupiah(totalRp)})`,
                  variant: 'primary',
                  size: 'lg',
                  block: true,
                  icon: IconExternal({ size: 14 }),
                  onClick: () => {
                    window.open(TAKO_URL, '_blank', 'noopener,noreferrer');
                    takoOpened = true;
                    sfx.tap();
                    toast('Halaman Tako.id dibuka. Konfirmasi di tombol bawah setelah selesai berdonasi', 'info', 3400);
                    render();
                  },
                }),
                Button({
                  label: submitting
                    ? 'Menyimpan donasi'
                    : (takoOpened ? `Konfirmasi ${muaniCount} Muani ke papan donasi` : `Catat ${muaniCount} Muani di papan donasi`),
                  variant: 'secondary',
                  block: true,
                  disabled: submitting,
                  onClick: handleRecordDonation,
                }),
              ),
            ),

            // RIGHT / BOTTOM: Dedicated Donation Leaderboard + Recent Feed
            el('div', { class: 'stack gap-6' },
              el('section', { class: 'panel panel--flush', 'aria-label': 'Papan peringkat donasi' },
                el('div', { class: 'panel__head' },
                  el('h2', { class: 'panel__title' }, 'Peringkat donasi'),
                  el('span', { class: 'panel__meta' }, `${formatNumber(totalMuaniAll)} Muani`),
                ),

                loading
                  ? Spinner()
                  : leaderboard.length === 0
                    ? EmptyState({
                        title: 'Belum ada donatur',
                        text: 'Jadilah pendukung pertama dengan 1 Muani di Tako.id',
                      })
                    : el('div', { class: 'lb-list' },
                        el('div', { class: 'lb-header lb-grid--donation' },
                          el('span', {}, '#'),
                          el('span', {}, 'Donatur'),
                          el('span', { class: 'lb-col-hide-sm', style: { textAlign: 'right' } }, 'Nominal'),
                          el('span', { style: { textAlign: 'right' } }, 'Muani'),
                        ),
                        el('div', { class: 'lb-scroll', 'aria-label': 'Daftar peringkat donasi' },
                          ...leaderboard.slice(0, 50).map((donor, idx) => {
                            const rank = idx + 1;
                            const isMe = profile?.id && donor.userId === profile.id;
                            return el('div', { class: `lb-row lb-grid--donation${isMe ? ' lb-row--me' : ''}` },
                              el('span', { class: `lb-rank${rank <= 3 ? ' lb-rank--top' : ''}` }, String(rank)),
                              el('div', { class: 'lb-player' },
                                el('span', { class: 'lb-avatar' },
                                  renderAvatarImg({
                                    avatar_url: donor.avatarUrl,
                                    avatar_emoji: donor.avatarEmoji,
                                    display_name: donor.name,
                                  }),
                                ),
                                el('div', { class: 'grow' },
                                  el('div', { class: 'row gap-2' },
                                    el('span', { class: 'lb-name' }, donor.name),
                                    isMe ? el('span', { class: 'tag tag--accent' }, 'Kamu') : null,
                                  ),
                                  el('div', { class: 'lb-sub' }, `${donor.donationCount}x dukungan`),
                                ),
                              ),
                              el('span', { class: 'lb-num lb-num--muted lb-col-hide-sm' }, formatRupiah(donor.totalIdr)),
                              el('span', { class: 'lb-num' }, `${formatNumber(donor.totalMuani)} M`),
                            );
                          }),
                        ),
                      ),
              ),

              // Compact Recent Supporters Feed
              recent.length > 0
                ? el('section', { class: 'panel panel--flush', 'aria-label': 'Dukungan terbaru' },
                    el('div', { class: 'panel__head' },
                      el('h2', { class: 'panel__title' }, 'Dukungan terbaru'),
                      el('span', { class: 'panel__meta' }, `${recent.length} catatan`),
                    ),
                    ...recent.slice(0, 5).map((item) =>
                      el('div', { class: 'donation-feed-item' },
                        el('span', { class: 'lb-avatar' },
                          renderAvatarImg({
                            avatar_url: item.donor_avatar_url,
                            avatar_emoji: item.donor_avatar_emoji,
                            display_name: item.donor_name,
                          }),
                        ),
                        el('div', { class: 'grow' },
                          el('div', { class: 'row-between' },
                            el('span', { style: { fontSize: '14px', fontWeight: '500' } }, item.donor_name),
                            el('span', { class: 't-mono', style: { fontSize: '12px', color: 'var(--accent)' } }, `${item.muani_count} Muani`),
                          ),
                          item.message
                            ? el('p', { class: 't-body', style: { fontSize: '13px', marginTop: '2px' } }, item.message)
                            : null,
                          el('div', { class: 't-meta t-mono', style: { marginTop: '4px' } },
                            `${formatRupiah(item.amount_idr || item.muani_count * MUANI_PRICE_IDR)} · ${timeAgo(item.created_at)}`),
                        ),
                      ),
                    ),
                  )
                : null,
            ),
          ),
        ],
      });
  }

  async function handleRecordDonation() {
    if (submitting) return;
    submitting = true;
    render();
    try {
      await recordDonation({ muaniCount, message: messageText, takoRef: 'tako.id' });
      sfx.win();
      triggerConfetti();
      toast(`${muaniCount} Muani tercatat di papan donasi`, 'ok');
      messageText = '';
      takoOpened = false;
      await loadData();
    } catch (err) {
      toast(err.message || 'Gagal mencatat donasi', 'bad');
    } finally {
      submitting = false;
      if (isMounted) render();
    }
  }

  return () => {
    isMounted = false;
  };
}

function timeAgo(iso) {
  if (!iso) return 'baru saja';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return 'baru saja';
  const m = Math.floor(diff / 60);
  if (m < 60) return `${m} menit lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.floor(h / 24)} hari lalu`;
}
