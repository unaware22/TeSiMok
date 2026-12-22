/**
 * screens/profile.js — Profil & Pengaturan Foto Profil
 * - Upload foto profil langsung dari galeri perangkat (auto square crop 256x256 -> Supabase Storage)
 * - Atau pilih Avatar bawaan website (koleksi emoji saja — tidak pernah memakai stiker permainan!)
 * - Pengaturan Mode Gelap / Terang (Unslop Warm Dark / Warm Light) & efek suara
 */
import { el } from '../lib/dom.js';
import { sfx, setSoundEnabled } from '../lib/audio.js';
import { getTheme, toggleTheme } from '../lib/theme.js';
import { mountShell, renderAvatarImg } from '../components/shell.js';
import { IconUpload, IconClose, IconVolume, IconMoon, IconSun, IconStar, RankEmblem } from '../components/icons.js';
import { Button, openSheet, confirmDialog, toast } from '../components/primitives.js';
import { updateProfile, uploadProfileAvatar } from '../services/profile.js';
import { signOut } from '../services/supabase.js';
import { getRankTier, getProfileStars } from '../config/game.js';
import { BUILTIN_AVATARS, getPresetAvatarDataUrl, normalizeAvatarId } from '../components/avatars.js';
import { formatNumber } from '../lib/format.js';
import { getState, applyProfile, clearSession } from '../state/store.js';
import * as router from '../state/router.js';

export function ProfileScreen() {
  let isMounted = true;

  render();

  function render() {
    if (!isMounted) return;
    const { profile } = getState();
    if (!profile) {
      router.navigate('auth');
      return;
    }

    const myStars = getProfileStars(profile);
    const tier = getRankTier(myStars);
    const soundOn = profile.sound_enabled !== false;
    const isDark = getTheme() === 'dark';

    mountShell({
      activeId: 'profile',
      profile,
      narrow: true,
      children: [
          el('div', { class: 'stack gap-6' },
            // Header identity panel
            el('section', { class: 'panel' },
              el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '16px' } },
                el('div', { class: 'row gap-4' },
                  el('div', {
                    style: {
                      width: '68px',
                      height: '68px',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      border: '1px solid var(--border-mid)',
                      background: 'var(--bg-raised)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '30px',
                      flexShrink: '0',
                    },
                  }, renderAvatarImg(profile)),
                  el('div', { class: 'stack gap-1' },
                    el('h1', { class: 't-page-title', style: { fontSize: '22px' } }, profile.display_name || 'Pemain'),
                    el('div', { class: 'row gap-2' },
                      RankEmblem({ tierId: tier.id, size: 22 }),
                      el('span', { class: 't-body row gap-1' },
                        el('span', {}, `${tier.name} · `),
                        IconStar({ size: 13, color: '#F5C451' }),
                        el('span', { class: 't-mono' }, `${formatNumber(myStars)}`),
                      ),
                    ),
                  ),
                ),

                Button({
                  label: 'Edit profil & foto',
                  variant: 'primary',
                  onClick: openEditModal,
                }),
              ),

              el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--border-hairline)' } },
                el('div', {},
                  el('div', { class: 't-meta' }, 'Rekor survival'),
                  el('div', { class: 't-mono', style: { fontSize: '20px', fontWeight: '500', marginTop: '4px' } },
                    formatNumber(profile.survival_best_score || 0)),
                  el('div', { class: 't-meta t-mono' }, `${profile.survival_best_rounds || 0} ronde`),
                ),
                el('div', {},
                  el('div', { class: 't-meta' }, 'Bintang ranked'),
                  el('div', { class: 't-mono row gap-1', style: { fontSize: '20px', fontWeight: '500', marginTop: '4px' } },
                    IconStar({ size: 17, color: '#F5C451' }),
                    el('span', {}, `${formatNumber(myStars)}`),
                  ),
                ),
                el('div', {},
                  el('div', { class: 't-meta' }, 'Tingkat rank'),
                  el('div', { class: 'row gap-2', style: { marginTop: '6px' } },
                    RankEmblem({ tierId: tier.id, size: 26 }),
                    el('span', { style: { fontSize: '15px', fontWeight: '500' } }, tier.name),
                  ),
                ),
              ),
            ),

            // Settings Panel
            el('section', { class: 'panel panel--flush' },
              el('div', { class: 'panel__head' },
                el('h2', { class: 'panel__title' }, 'Pengaturan'),
              ),

              // Dark Mode row
              el('div', { class: 'row-between', style: { padding: '16px 20px', borderBottom: '1px solid var(--border-hairline)' } },
                el('div', { class: 'row gap-3' },
                  isDark ? IconMoon({ size: 16, color: 'var(--text-muted)' }) : IconSun({ size: 16, color: 'var(--text-muted)' }),
                  el('div', {},
                    el('div', { style: { fontSize: '14px', fontWeight: '500' } }, 'Mode tampilan'),
                    el('div', { class: 't-meta' }, isDark ? 'Mode gelap aktif' : 'Mode terang aktif'),
                  ),
                ),
                Button({
                  label: isDark ? 'Gelap' : 'Terang',
                  variant: 'secondary',
                  size: 'sm',
                  onClick: () => {
                    toggleTheme();
                    render();
                  },
                }),
              ),

              // Sound row
              el('div', { class: 'row-between', style: { padding: '16px 20px', borderBottom: '1px solid var(--border-hairline)' } },
                el('div', { class: 'row gap-3' },
                  IconVolume({ size: 16, color: 'var(--text-muted)' }),
                  el('div', {},
                    el('div', { style: { fontSize: '14px', fontWeight: '500' } }, 'Efek suara'),
                    el('div', { class: 't-meta' }, soundOn ? 'Suara permainan aktif' : 'Suara permainan dimatikan'),
                  ),
                ),
                Button({
                  label: soundOn ? 'Aktif' : 'Mati',
                  variant: soundOn ? 'ink' : 'secondary',
                  size: 'sm',
                  onClick: async () => {
                    const next = !soundOn;
                    setSoundEnabled(next);
                    const updated = await updateProfile({ sound_enabled: next });
                    applyProfile(updated);
                    render();
                  },
                }),
              ),

              // Sign out row
              el('div', { class: 'row-between', style: { padding: '16px 20px' } },
                el('div', {},
                  el('div', { style: { fontSize: '14px', fontWeight: '500' } }, 'Sesi akun'),
                  el('div', { class: 't-meta' }, 'Keluar dari akun saat ini pada perangkat ini'),
                ),
                Button({
                  label: 'Keluar',
                  variant: 'danger',
                  size: 'sm',
                  onClick: handleLogout,
                }),
              ),
            ),
          ),
        ],
      });
  }

  function openEditModal() {
    const { profile } = getState();
    let activeTab = profile.avatar_url ? 'gallery' : 'builtin'; // 'gallery' | 'builtin'
    let selectedPreset = `preset:${normalizeAvatarId(profile.avatar_emoji)}`;
    let pendingFile = null;
    let previewUrl = profile.avatar_url || null;
    let saving = false;

    const host = el('div', { class: 'stack gap-4' });
    const handle = openSheet({ content: host });

    const nameInput = el('input', {
      class: 'input',
      type: 'text',
      value: profile.display_name || '',
      maxlength: '22',
      placeholder: 'Nama pemain',
    });

    let activeBlobUrl = null;
    const fileInput = el('input', {
      type: 'file',
      accept: 'image/*',
      style: {
        position: 'fixed',
        top: '-9999px',
        left: '-9999px',
        width: '1px',
        height: '1px',
        opacity: '0',
        pointerEvents: 'none',
      },
      onChange: (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const mime = String(file.type || '').toLowerCase();
        if (mime === 'image/svg+xml' || (mime && !mime.startsWith('image/'))) {
          toast('Pilih file gambar JPG, PNG, atau WebP', 'bad');
          e.target.value = '';
          return;
        }
        if (activeBlobUrl) {
          try { URL.revokeObjectURL(activeBlobUrl); } catch {}
        }
        pendingFile = file;
        activeBlobUrl = URL.createObjectURL(file);
        previewUrl = activeBlobUrl;
        activeTab = 'gallery';
        e.target.value = '';
        draw();
      },
    });

    function draw() {
      const showingPhoto = Boolean(previewUrl);

      host.replaceChildren(
        el('div', { class: 'row-between' },
          el('h2', { class: 't-section-title', style: { fontSize: '18px' } }, 'Edit profil'),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Tutup', onClick: () => handle.close() }, IconClose({ size: 16 })),
        ),

        // Preview bar
        el('div', { class: 'row gap-3', style: { padding: '12px', background: 'var(--bg-raised)', borderRadius: '10px' } },
          el('div', {
            style: {
              width: '52px',
              height: '52px',
              borderRadius: '8px',
              overflow: 'hidden',
              border: '1px solid var(--border-mid)',
              background: 'var(--bg-card)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: '0',
            },
          },
            el('img', {
              src: showingPhoto ? previewUrl : getPresetAvatarDataUrl(selectedPreset),
              alt: 'Preview foto',
              style: { width: '100%', height: '100%', objectFit: 'cover' },
            }),
          ),
          el('div', { class: 'grow' },
            el('div', { style: { fontSize: '14px', fontWeight: '500' } }, nameInput.value || profile.display_name || 'Pemain'),
            el('div', { class: 't-meta' }, pendingFile ? `Siap diunggah: ${pendingFile.name}` : 'Tampil di papan Survival, Ranked, dan Donasi'),
          ),
        ),

        el('div', { class: 'field' },
          el('label', { class: 'field__label' }, 'Nama pemain'),
          nameInput,
        ),

        // Switch: Upload Galeri vs Avatar Bawaan (Emoji)
        el('div', { class: 'seg-control seg-control--full' },
          el('button', {
            class: `seg-control__btn${activeTab === 'gallery' ? ' seg-control__btn--active' : ''}`,
            type: 'button',
            onClick: () => { activeTab = 'gallery'; draw(); },
          }, 'Upload galeri'),
          el('button', {
            class: `seg-control__btn${activeTab === 'builtin' ? ' seg-control__btn--active' : ''}`,
            type: 'button',
            onClick: () => { activeTab = 'builtin'; draw(); },
          }, 'Bawaan website'),
        ),

        fileInput,

        activeTab === 'gallery'
          ? el('div', { class: 'avatar-dropzone', onClick: () => fileInput.click() },
              IconUpload({ size: 20, color: 'var(--text-secondary)' }),
              el('div', { style: { fontSize: '14px', fontWeight: '500' } },
                pendingFile ? 'Ganti foto dari galeri' : 'Pilih foto dari galeri perangkat'),
              el('div', { class: 't-meta' }, 'JPG, PNG, atau WebP · otomatis dipotong 256x256'),
              Button({
                label: 'Buka galeri',
                variant: 'secondary',
                size: 'sm',
                onClick: (e) => { e.stopPropagation(); fileInput.click(); },
              }),
            )
          : el('div', { class: 'preset-avatar-grid' },
              ...BUILTIN_AVATARS.map((item) =>
                el('button', {
                  class: `preset-avatar-item${!showingPhoto && selectedPreset === item.key ? ' preset-avatar-item--active' : ''}`,
                  type: 'button',
                  title: item.label,
                  'aria-label': `Pilih avatar ${item.label}`,
                  onClick: () => {
                    pendingFile = null;
                    previewUrl = null;
                    selectedPreset = item.key;
                    sfx.tap();
                    draw();
                  },
                }, el('img', { src: item.url, alt: item.label })),
              ),
            ),

        el('div', { class: 'dialog__actions' },
          Button({
            label: 'Batal',
            variant: 'ghost',
            block: true,
            onClick: () => handle.close(),
          }),
          Button({
            label: saving ? 'Menyimpan' : 'Simpan',
            variant: 'primary',
            block: true,
            disabled: saving,
            onClick: async () => {
              const cleanName = nameInput.value.trim();
              if (!cleanName) {
                toast('Nama pemain tidak boleh kosong', 'bad');
                return;
              }
              saving = true;
              draw();
              try {
                let finalUrl = previewUrl;
                if (pendingFile) {
                  const res = await uploadProfileAvatar(pendingFile);
                  if (!res?.url) throw new Error('Gagal memproses foto dari galeri');
                  finalUrl = res.url;
                }
                const updated = await updateProfile({
                  display_name: cleanName,
                  avatar_url: finalUrl,
                  avatar_emoji: selectedPreset,
                });
                if (activeBlobUrl) {
                  try { URL.revokeObjectURL(activeBlobUrl); } catch {}
                  activeBlobUrl = null;
                }
                applyProfile(updated);
                sfx.reward();
                toast('Profil berhasil diperbarui', 'ok');
                handle.close();
                render();
              } catch (err) {
                toast(err.message || 'Gagal menyimpan profil', 'bad');
                saving = false;
                draw();
              }
            },
          }),
        ),
      );
    }

    draw();
  }

  async function handleLogout() {
    const ok = await confirmDialog({
      title: 'Keluar dari akun',
      body: 'Kamu dapat masuk kembali kapan saja dengan akun yang sama',
      confirmLabel: 'Keluar',
      cancelLabel: 'Batal',
      danger: true,
    });
    if (!ok) return;

    try { await signOut(); } catch {}
    clearSession();
    router.resetHistory();
    router.navigate('auth', {}, { replace: true });
  }

  return () => {
    isMounted = false;
  };
}
