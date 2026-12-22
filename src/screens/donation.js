/**
 * screens/donation.js — Halaman Donasi Muani (Terintegrasi Langsung dengan Tako.id API & Webhook)
 * - Tanpa tombol "Tako.id" terpisah & tanpa tombol manual "Catat X Muani"
 * - Input jumlah Muani ketik manual langsung (1 Muani = Rp 5.000) + preset cepat
 * - Pilihan metode bayar (QRIS / GoPay / DANA), Pesan dukungan, & Power Up efek visual
 * - Satu klik "Donasi Sekarang" -> nama, nominal, & pesan otomatis masuk ke Tako.id,
 *   dan begitu pembayaran lunas, webhook otomatis mencatat ke Peringkat Donasi & Pesan Terbaru!
 */
import { el } from '../lib/dom.js';
import { sfx } from '../lib/audio.js';
import { triggerConfetti } from '../lib/effects.js';
import { mountShell, renderAvatarImg } from '../components/shell.js';
import { IconExternal, IconInstagram, IconTikTok } from '../components/icons.js';
import { Button, Spinner, EmptyState, toast } from '../components/primitives.js';
import {
  DONATION_POWERUPS,
  PAYMENT_METHODS,
  fetchDonationLeaderboard,
  fetchRecentDonations,
  createTakoDonation,
  syncPendingTakoDonations,
  watchDonations,
} from '../services/donation.js';
import { MUANI_PRICE_IDR, MUANI_PRESETS, TAKO_URL } from '../config/game.js';
import { formatRupiah, formatNumber } from '../lib/format.js';
import { sanitizeExternalUrl } from '../lib/security.js';
import { getState } from '../state/store.js';

const POWERUP_META = Object.fromEntries(DONATION_POWERUPS.map((p) => [p.id, p]));

function renderPowerUpBadges(powerUps = []) {
  if (!Array.isArray(powerUps) || powerUps.length === 0) return null;
  const labels = {
    fire: 'Fire',
    floating_coins: 'Floating Coins',
    sparkle: 'Sparkle',
    priority_pin: 'Priority',
    hidden_message: 'Hidden',
  };
  const valid = powerUps.filter((id) => labels[id]);
  if (valid.length === 0) return null;

  return el('div', { class: 'pu-badges' },
    ...valid.map((id) =>
      el('span', { class: `pu-badge pu-badge--${id}` }, labels[id]),
    ),
  );
}

function renderMessageNode(message, powerUps = []) {
  if (!message) return null;
  const isHidden = Array.isArray(powerUps) && powerUps.includes('hidden_message');
  if (!isHidden) {
    return el('p', { class: 'donation-msg' }, `“${message}”`);
  }

  const box = el('button', {
    class: 'donation-msg donation-msg--hidden',
    type: 'button',
    title: 'Klik untuk membuka pesan rahasia',
  }, 'Pesan rahasia · Klik untuk buka');

  box.addEventListener('click', () => {
    box.classList.remove('donation-msg--hidden');
    box.classList.add('donation-msg--revealed');
    box.textContent = `“${message}”`;
    box.disabled = true;
  });

  return box;
}

export function DonationScreen() {
  let isMounted = true;
  let muaniCount = 2;
  let paymentMethod = 'qris';
  let messageText = '';
  const selectedPowerUps = new Set();
  let submitting = false;
  let loading = true;
  let leaderboard = [];
  let recent = [];

  let pendingPollId = null;
  let activePaymentId = '';

  render();
  loadData();
  // Immediately check if any pending Tako.id donations just completed payment
  syncPendingTakoDonations().then((r) => {
    if (isMounted && r?.synced > 0) loadData();
  });

  // Live Realtime update when Tako.id webhook confirms a new paid donation
  const unsubDonations = watchDonations(() => {
    if (!isMounted) return;
    stopPendingPoll();
    loadData();
    sfx.starGain(true);
    triggerConfetti();
    toast('Donasi baru masuk!', 'ok', 2800);
  });

  function stopPendingPoll() {
    if (pendingPollId) {
      clearInterval(pendingPollId);
      pendingPollId = null;
    }
    activePaymentId = '';
  }

  function startPendingPoll(paymentId = '') {
    stopPendingPoll();
    activePaymentId = paymentId;
    let tries = 0;
    const checkNow = async () => {
      if (!isMounted) {
        stopPendingPoll();
        return;
      }
      tries += 1;
      const r = await syncPendingTakoDonations(activePaymentId);
      if (!isMounted) return;
      if (r?.synced > 0) {
        stopPendingPoll();
        await loadData();
        sfx.starGain(true);
        triggerConfetti();
        toast('Donasi terkonfirmasi!', 'ok', 3000);
        return;
      }
      if (tries >= 30) stopPendingPoll(); // stop after ~2.5 min
    };
    pendingPollId = setInterval(checkNow, 5000);
  }

  const handleTabReturn = () => {
    if (document.visibilityState === 'visible' && isMounted) {
      syncPendingTakoDonations(activePaymentId).then((r) => {
        if (isMounted && r?.synced > 0) {
          stopPendingPoll();
          loadData();
          sfx.starGain(true);
          triggerConfetti();
          toast('Donasi terkonfirmasi!', 'ok', 3000);
        }
      });
    }
  };
  document.addEventListener('visibilitychange', handleTabReturn);

  async function loadData() {
    try {
      const [board, feed] = await Promise.all([
        fetchDonationLeaderboard(50),
        fetchRecentDonations(15),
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

  function syncUnlockedSelection() {
    for (const id of [...selectedPowerUps]) {
      const def = POWERUP_META[id];
      if (!def || muaniCount < def.minMuani) {
        selectedPowerUps.delete(id);
      }
    }
  }

  function updateLiveAmountDom() {
    const totalRp = muaniCount * MUANI_PRICE_IDR;
    const rpNode = document.getElementById('muani-live-rp');
    if (rpNode) rpNode.textContent = formatRupiah(totalRp);

    const previewNode = document.getElementById('donor-live-preview');
    const { profile } = getState();
    if (previewNode) {
      previewNode.textContent = `${profile?.display_name || 'Pemain'} · ${formatNumber(muaniCount)} Muani (${formatRupiah(totalRp)})`;
    }

    const ctaBtn = document.getElementById('donate-submit-btn');
    if (ctaBtn) {
      const span = ctaBtn.querySelector('span:last-child') || ctaBtn;
      span.textContent = submitting ? 'Membuat tagihan...' : `Donasi Sekarang (${formatRupiah(totalRp)})`;
    }

    // Update preset highlights
    document.querySelectorAll('.muani-btn[data-qty]').forEach((btn) => {
      btn.classList.toggle('muani-btn--active', Number(btn.dataset.qty) === muaniCount);
    });

    // Update Power Up card unlock states in place without losing input focus
    syncUnlockedSelection();
    document.querySelectorAll('.powerup-card[data-pu]').forEach((card) => {
      const id = card.dataset.pu;
      const def = POWERUP_META[id];
      const unlocked = Boolean(def && muaniCount >= def.minMuani);
      card.disabled = !unlocked;
      card.classList.toggle('powerup-card--locked', !unlocked);
      card.classList.toggle('powerup-card--unlocked', unlocked);
      card.classList.toggle('powerup-card--selected', unlocked && selectedPowerUps.has(id));
      const statusEl = card.querySelector('.powerup-card__state');
      if (statusEl) {
        statusEl.textContent = !unlocked ? 'Terkunci' : (selectedPowerUps.has(id) ? 'Aktif' : 'Terbuka');
      }
    });
  }

  function render() {
    if (!isMounted) return;
    syncUnlockedSelection();
    const { profile } = getState();
    const totalRp = muaniCount * MUANI_PRICE_IDR;
    const totalMuaniAll = leaderboard.reduce((acc, d) => acc + (d.totalMuani || 0), 0);

    const manualInput = el('input', {
      class: 'input muani-manual-input',
      id: 'muani-manual-input',
      type: 'number',
      inputmode: 'numeric',
      min: '1',
      max: '500',
      placeholder: 'Ketik jumlah Muani...',
      onInput: (e) => {
        const raw = parseInt(String(e.target.value || '').replace(/[^\d]/g, ''), 10);
        if (Number.isFinite(raw) && raw >= 1) {
          muaniCount = Math.min(500, raw);
          if (raw > 500) e.target.value = '500';
          updateLiveAmountDom();
        }
      },
      onBlur: (e) => {
        const raw = parseInt(String(e.target.value || '').replace(/[^\d]/g, ''), 10);
        muaniCount = Number.isFinite(raw) ? Math.max(1, Math.min(500, raw)) : 1;
        e.target.value = String(muaniCount);
        updateLiveAmountDom();
      },
    });
    manualInput.value = String(muaniCount);

    const msgInput = el('textarea', {
      class: 'input',
      rows: '2',
      maxlength: '140',
      placeholder: 'Tulis pesan dukungan...',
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
          // LEFT / TOP: Clean Direct Muani Donation Card (Zero Tako top button, Zero manual record button)
          el('section', { class: 'panel stack gap-4', 'aria-label': 'Form donasi Muani' },
            el('div', {},
              el('h1', { class: 't-section-title', style: { fontSize: '20px' } }, 'Donasi Muani'),
              el('p', { class: 't-body', style: { marginTop: '4px' } }, '1 Muani = Rp 5.000'),
            ),

            // Preset Muani Grid
            el('div', { class: 'stack gap-2' },
              el('span', { class: 'field__label' }, 'Pilih cepat'),
              el('div', { class: 'muani-grid' },
                ...MUANI_PRESETS.map((qty) =>
                  el('button', {
                    class: `muani-btn${muaniCount === qty ? ' muani-btn--active' : ''}`,
                    type: 'button',
                    dataset: { qty: String(qty) },
                    onClick: () => {
                      muaniCount = qty;
                      sfx.tap();
                      const inp = document.getElementById('muani-manual-input');
                      if (inp) inp.value = String(qty);
                      updateLiveAmountDom();
                    },
                  },
                    el('div', { class: 'muani-btn__qty' }, `${qty} Muani`),
                    el('div', { class: 'muani-btn__rp' }, formatRupiah(qty * MUANI_PRICE_IDR)),
                  ),
                ),
              ),
            ),

            // Direct Typeable Manual Muani Input
            el('div', { class: 'field' },
              el('label', { class: 'field__label', for: 'muani-manual-input' }, 'Atur jumlah sendiri (Muani)'),
              el('div', { class: 'muani-manual-row' },
                manualInput,
                el('div', { class: 'muani-live-total' },
                  el('span', { class: 't-meta' }, 'Total'),
                  el('span', { class: 't-mono', id: 'muani-live-rp', style: { fontSize: '14px', fontWeight: '600' } }, formatRupiah(totalRp)),
                ),
              ),
            ),

            // Payment Method Selector (sent directly to Tako.id API)
            el('div', { class: 'field' },
              el('span', { class: 'field__label' }, 'Metode pembayaran'),
              el('div', { class: 'pay-method-grid' },
                ...PAYMENT_METHODS.map((pm) =>
                  el('button', {
                    class: `pay-method-btn${paymentMethod === pm.id ? ' pay-method-btn--active' : ''}`,
                    type: 'button',
                    onClick: () => {
                      paymentMethod = pm.id;
                      sfx.tap();
                      render();
                    },
                  }, pm.label),
                ),
              ),
            ),

            // Message Field (synced to Tako.id AND automatically recorded to website leaderboard on payment!)
            el('div', { class: 'field' },
              el('label', { class: 'field__label' }, 'Pesan dukungan (opsional)'),
              msgInput,
            ),

            // Power Up Selector
            el('div', { class: 'stack gap-2' },
              el('span', { class: 'field__label' }, 'Power Up'),
              el('div', { class: 'powerup-grid' },
                ...DONATION_POWERUPS.map((pu) => {
                  const unlocked = muaniCount >= pu.minMuani;
                  const active = unlocked && selectedPowerUps.has(pu.id);
                  return el('button', {
                    class: `powerup-card powerup-card--${pu.id}${unlocked ? ' powerup-card--unlocked' : ' powerup-card--locked'}${active ? ' powerup-card--selected' : ''}`,
                    type: 'button',
                    dataset: { pu: pu.id },
                    disabled: !unlocked,
                    title: pu.desc,
                    onClick: () => {
                      if (muaniCount < pu.minMuani) return;
                      if (selectedPowerUps.has(pu.id)) selectedPowerUps.delete(pu.id);
                      else selectedPowerUps.add(pu.id);
                      sfx.tap();
                      updateLiveAmountDom();
                    },
                  },
                    el('div', { class: 'powerup-card__top' },
                      el('span', { class: 'powerup-card__name' }, pu.label),
                      el('span', { class: 'powerup-card__state' }, !unlocked ? 'Terkunci' : (active ? 'Aktif' : 'Terbuka')),
                    ),
                    el('div', { class: 'powerup-card__req' }, pu.minLabel),
                  );
                }),
              ),
            ),

            // Donor identity preview
            el('div', { class: 'row gap-3', style: { padding: '10px 12px', background: 'var(--bg-raised)', borderRadius: '8px', border: '1px solid var(--border-hairline)' } },
              el('span', { class: 'lb-avatar' }, renderAvatarImg(profile)),
              el('div', { class: 'grow' },
                el('div', { id: 'donor-live-preview', style: { fontSize: '13px', fontWeight: '500' } },
                  `${profile?.display_name || 'Pemain'} · ${formatNumber(muaniCount)} Muani (${formatRupiah(totalRp)})`),
              ),
            ),

            // Single Primary Action Button (Creates live Tako.id checkout with name, amount & message!)
            Button({
              id: 'donate-submit-btn',
              label: submitting ? 'Membuat tagihan...' : `Donasi Sekarang (${formatRupiah(totalRp)})`,
              variant: 'primary',
              size: 'lg',
              block: true,
              disabled: submitting,
              onClick: handleDonate,
            }),
          ),

          // RIGHT / BOTTOM: Verified Donation Leaderboard + Recent Messages with Power Up Effects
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
                      text: 'Jadilah donatur pertama',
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
                          const pus = donor.powerUps || [];
                          const puClass = pus.includes('fire')
                            ? ' lb-row--pu-fire'
                            : (pus.includes('floating_coins') ? ' lb-row--pu-coins' : (pus.includes('sparkle') ? ' lb-row--pu-sparkle' : ''));
                          return el('div', { class: `lb-row lb-grid--donation${isMe ? ' lb-row--me' : ''}${puClass}` },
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
                                el('div', { class: 'row gap-2', style: { flexWrap: 'wrap' } },
                                  el('span', { class: 'lb-name' }, donor.name),
                                  isMe ? el('span', { class: 'tag tag--accent' }, 'Kamu') : null,
                                  renderPowerUpBadges(pus),
                                ),
                                donor.latestMessage
                                  ? renderMessageNode(donor.latestMessage, pus)
                                  : el('div', { class: 'lb-sub' }, `${donor.donationCount}x dukungan`),
                              ),
                            ),
                            el('span', { class: 'lb-num lb-num--muted lb-col-hide-sm' }, formatRupiah(donor.totalIdr)),
                            el('span', { class: 'lb-num' }, `${formatNumber(donor.totalMuani)} M`),
                          );
                        }),
                      ),
                    ),
            ),

            // Social Media Support Card (Instagram & TikTok)
            el('section', { class: 'panel stack gap-3', 'aria-label': 'Dukungan media sosial' },
              el('h2', { class: 'panel__title' }, 'Media sosial'),
              el('div', { class: 'social-support-grid' },
                el('a', {
                  class: 'social-link-card social-link-card--ig',
                  href: 'https://www.instagram.com/adityanl_/',
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
                  el('span', { class: 'social-link-card__icon' }, IconInstagram({ size: 20 })),
                  el('div', { class: 'grow' },
                    el('div', { class: 'social-link-card__platform' }, 'Instagram'),
                    el('div', { class: 'social-link-card__handle t-mono' }, '@adityanl_'),
                  ),
                  el('span', { class: 'social-link-card__ext' }, IconExternal({ size: 14 })),
                ),
                el('a', {
                  class: 'social-link-card social-link-card--tt',
                  href: 'https://www.tiktok.com/@keigawok',
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
                  el('span', { class: 'social-link-card__icon' }, IconTikTok({ size: 20 })),
                  el('div', { class: 'grow' },
                    el('div', { class: 'social-link-card__platform' }, 'TikTok'),
                    el('div', { class: 'social-link-card__handle t-mono' }, '@keigawok'),
                  ),
                  el('span', { class: 'social-link-card__ext' }, IconExternal({ size: 14 })),
                ),
              ),
            ),

            // Recent Supporters Feed (with Power Up visual highlights + clickable Hidden Messages)
            recent.length > 0
              ? el('section', { class: 'panel panel--flush', 'aria-label': 'Pesan donatur terbaru' },
                  el('div', { class: 'panel__head' },
                    el('h2', { class: 'panel__title' }, 'Pesan donatur terbaru'),
                    el('span', { class: 'panel__meta' }, `${recent.length} dukungan`),
                  ),
                  ...recent.slice(0, 8).map((item) => {
                    const pus = item.power_ups || [];
                    const isFire = pus.includes('fire');
                    const isPinned = pus.includes('priority_pin');
                    return el('div', { class: `donation-feed-item${isFire ? ' donation-feed-item--fire' : ''}${isPinned ? ' donation-feed-item--pinned' : ''}` },
                      el('span', { class: 'lb-avatar' },
                        renderAvatarImg({
                          avatar_url: item.donor_avatar_url,
                          avatar_emoji: item.donor_avatar_emoji,
                          display_name: item.donor_name,
                        }),
                      ),
                      el('div', { class: 'grow' },
                        el('div', { class: 'row-between gap-2' },
                          el('div', { class: 'row gap-2', style: { flexWrap: 'wrap' } },
                            el('span', { style: { fontSize: '14px', fontWeight: '500' } }, item.donor_name),
                            renderPowerUpBadges(pus),
                          ),
                          el('span', { class: 't-mono', style: { fontSize: '12px', color: 'var(--accent)', fontWeight: '600', flexShrink: '0' } }, `${item.muani_count} Muani`),
                        ),
                        renderMessageNode(item.message, pus),
                        el('div', { class: 't-meta t-mono', style: { marginTop: '4px' } },
                          `${formatRupiah(item.amount_idr || item.muani_count * MUANI_PRICE_IDR)} · ${timeAgo(item.created_at)}`),
                      ),
                    );
                  }),
                )
              : null,
          ),
        ),
      ],
    });
  }

  async function handleDonate() {
    if (submitting) return;
    submitting = true;
    updateLiveAmountDom();
    sfx.tap();

    // Pre-open tab synchronously during click gesture so mobile/desktop browsers never block Tako checkout popup
    const payTab = window.open('', '_blank');
    if (payTab) {
      try {
        payTab.opener = null;
        payTab.document.title = 'Menyiapkan pembayaran Tako.id...';
      } catch {}
    }

    const openPaymentUrl = (url) => {
      if (payTab && !payTab.closed) {
        try {
          payTab.location.replace(url);
          return;
        } catch {}
      }
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) window.location.assign(url);
    };

    try {
      const res = await createTakoDonation({
        muaniCount,
        paymentMethod,
        message: messageText,
        powerUps: [...selectedPowerUps],
      });

      if (res?.configured && res?.paymentUrl && res.paymentUrl !== TAKO_URL) {
        const safePayUrl = sanitizeExternalUrl(res.paymentUrl, ['tako.id']) || TAKO_URL;
        openPaymentUrl(safePayUrl);
        if (res.paymentId) startPendingPoll(res.paymentId);
        toast('Halaman pembayaran dibuka', 'ok', 2800);
        messageText = '';
        selectedPowerUps.clear();
      } else {
        const safeFallback = sanitizeExternalUrl(res?.fallbackUrl || res?.paymentUrl, ['tako.id']) || TAKO_URL;
        openPaymentUrl(safeFallback);
        toast('Halaman Tako.id dibuka', 'info', 2800);
      }
    } catch (err) {
      if (payTab && !payTab.closed) {
        try { payTab.close(); } catch {}
      }
      toast(err.message || 'Gagal memulai transaksi donasi', 'bad', 3600);
    } finally {
      submitting = false;
      if (isMounted) render();
    }
  }

  return () => {
    isMounted = false;
    stopPendingPoll();
    document.removeEventListener('visibilitychange', handleTabReturn);
    unsubDonations?.();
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
