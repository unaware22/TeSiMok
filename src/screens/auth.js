/**
 * screens/auth.js — Clean Unslop Split Auth Screen
 * - Left / Top: Full uncropped TeSiMok artwork poster (teks TESIMOK selalu terlihat jelas)
 * - Right / Bottom: Calm login/signup form (avatar diatur di halaman Profil/Pengaturan setelah daftar)
 *   + persistent Guest#NNNNN login (restores saved stars & scores across logout/login)
 *   + optional Cloudflare Turnstile human verification when VITE_TURNSTILE_SITE_KEY is set.
 */
import { el, mount } from '../lib/dom.js';
import { Button, toast } from '../components/primitives.js';
import { IconGoogle } from '../components/icons.js';
import { ThemeToggleBtn } from '../lib/theme.js';
import { signIn, signUp, signInWithGoogle, signInAnonymouslyAsGuest, supabase, humanizeError } from '../services/supabase.js';
import * as router from '../state/router.js';
import { loadProfile, applyProfile, setState } from '../state/store.js';
import {
  updateLocalProfile,
  getLocalStore,
  getOrCreateGuestIdentity,
  loadGuestProfileSnapshot,
  saveGuestProfileSnapshot,
} from '../services/fallback-data.js';
import { isTurnstileEnabled, mountTurnstile } from '../lib/turnstile.js';

export function AuthScreen() {
  let mode = 'signin';
  let guestBusy = false;
  let turnstileCtrl = null;
  const DEFAULT_SIGNUP_AVATAR = 'preset:shades';

  render();

  async function handleGoogleLogin() {
    try {
      const { error } = await signInWithGoogle();
      if (error) throw error;
    } catch (err) {
      toast(humanizeError(err), 'bad');
    }
  }

  async function handleGuestPlay() {
    if (guestBusy) return;
    guestBusy = true;
    render();

    const guest = getOrCreateGuestIdentity();
    const savedSnapshot = loadGuestProfileSnapshot(guest.id);
    const store = getLocalStore();

    // Restore saved guest name, avatar, stars, survival score, and MLBB points across logout/login!
    const guestName = savedSnapshot?.display_name || guest.display_name;
    const guestAvatar = savedSnapshot?.avatar_emoji || guest.avatar_emoji;
    const guestAvatarUrl = savedSnapshot?.avatar_url || null;

    let user = { id: savedSnapshot?.id || guest.id, email: null, is_anonymous: true, is_guest: true };
    const restoredStats = savedSnapshot || {
      survival_best_score: store.profile?.is_guest ? (store.profile.survival_best_score || 0) : 0,
      survival_best_rounds: store.profile?.is_guest ? (store.profile.survival_best_rounds || 0) : 0,
      rank_stars: store.profile?.is_guest ? (store.profile.rank_stars || 0) : 0,
      rating: store.profile?.is_guest ? (store.profile.rank_stars || 0) : 0,
      star_raising_pts: store.profile?.is_guest ? (store.profile.star_raising_pts || 0) : 0,
      protection_pts: store.profile?.is_guest ? (store.profile.protection_pts || 0) : 0,
      ranked_wins: store.profile?.is_guest ? (store.profile.ranked_wins || 0) : 0,
      ranked_losses: store.profile?.is_guest ? (store.profile.ranked_losses || 0) : 0,
      ranked_draws: store.profile?.is_guest ? (store.profile.ranked_draws || 0) : 0,
      battle_score: store.profile?.is_guest ? (store.profile.battle_score || 0) : 0,
      total_score: store.profile?.is_guest ? (store.profile.total_score || 0) : 0,
    };

    const anonDisabled = sessionStorage.getItem('tesimok_anon_disabled') === '1';
    if (!anonDisabled) {
      try {
        const res = await Promise.race([
          signInAnonymouslyAsGuest(guestName, guestAvatar),
          new Promise((resolve) => setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 5500)),
        ]);

        if (res?.error && String(res.error.message || '').toLowerCase().includes('anonymous')) {
          try { sessionStorage.setItem('tesimok_anon_disabled', '1'); } catch {}
        }

        if (!res?.error && res?.data?.user) {
          user = res.data.user;
          // Sync profile & carry-over stats in background so Guest login opens Home immediately!
          void (async () => {
            try {
              const upsertPayload = {
                id: user.id,
                display_name: guestName,
                avatar_emoji: guestAvatar,
              };
              if (guestAvatarUrl) upsertPayload.avatar_url = guestAvatarUrl;
              await supabase
                .from('profiles')
                .upsert(upsertPayload, { onConflict: 'id' });

              if ((restoredStats.survival_best_score || 0) > 0 || (restoredStats.rank_stars || 0) > 0) {
                await supabase.rpc('sync_guest_identity', {
                  p_guest_client_id: guest.id,
                  p_display_name: guestName,
                  p_avatar_emoji: guestAvatar,
                }).catch(() => {});
              }
            } catch {}
          })();
        }
      } catch {}
    }

    const profile = updateLocalProfile({
      ...restoredStats,
      id: user.id,
      display_name: guestName,
      avatar_emoji: guestAvatar,
      avatar_url: guestAvatarUrl,
      is_guest: true,
    });
    saveGuestProfileSnapshot(profile);

    setState({ user, profile, ready: true });
    applyProfile(profile);
    toast(`Masuk sebagai ${profile.display_name}`, 'ok', 2200);
    guestBusy = false;
    router.resetHistory();
    router.navigate('home', {}, { replace: true });
  }

  function render() {
    turnstileCtrl?.destroy();
    turnstileCtrl = null;

    const isSignup = mode === 'signup';
    const errorBox = el('div', { class: 'alert alert--error hidden' });
    const turnstileBox = isTurnstileEnabled() ? el('div', { class: 'turnstile-slot' }) : null;

    const nameInput = el('input', { class: 'input', type: 'text', placeholder: 'Nama pemain', maxlength: '22' });
    const emailInput = el('input', { class: 'input', type: 'email', placeholder: 'nama@email.com', autocomplete: 'email' });
    const passwordInput = el('input', {
      class: 'input',
      type: 'password',
      placeholder: 'Minimal 6 karakter',
      minlength: '6',
      autocomplete: isSignup ? 'new-password' : 'current-password',
    });

    const submitBtn = Button({
      label: isSignup ? 'Buat akun' : 'Masuk',
      variant: 'primary',
      size: 'lg',
      block: true,
      onClick: handleSubmit,
    });

    async function handleSubmit() {
      errorBox.classList.add('hidden');
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const displayName = nameInput.value.trim() || email.split('@')[0] || 'Pemain';

      if (!email || !password) {
        showError('Email dan password wajib diisi');
        return;
      }
      if (password.length < 6) {
        showError('Password minimal 6 karakter');
        return;
      }
      if (turnstileCtrl?.enabled && !turnstileCtrl.getToken()) {
        showError('Selesaikan verifikasi keamanan Cloudflare terlebih dahulu');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.querySelector('span:last-child').textContent = 'Memproses';

      try {
        if (isSignup) {
          const { data, error } = await signUp(email, password, displayName, DEFAULT_SIGNUP_AVATAR);
          if (error) throw error;
          updateLocalProfile({
            display_name: displayName,
            avatar_emoji: DEFAULT_SIGNUP_AVATAR,
            avatar_url: null,
            is_guest: false,
          });
          if (data.user && !data.session) {
            showError('Periksa email kamu untuk konfirmasi akun sebelum masuk');
            return;
          }
        } else {
          const { error } = await signIn(email, password);
          if (error) throw error;
        }

        await loadProfile();
        router.resetHistory();
        router.navigate('home', {}, { replace: true });
      } catch (err) {
        turnstileCtrl?.reset();
        showError(humanizeError(err));
      } finally {
        submitBtn.disabled = false;
        submitBtn.querySelector('span:last-child').textContent = isSignup ? 'Buat akun' : 'Masuk';
      }
    }

    function showError(msg) {
      errorBox.textContent = msg;
      errorBox.classList.remove('hidden');
    }

    [nameInput, emailInput, passwordInput].forEach((inp) => {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleSubmit();
        }
      });
    });

    mount(
      el('div', { class: 'auth-page' },
        el('div', { class: 'auth-split' },
          el('div', { class: 'auth-art' },
            el('img', { src: '/brand/tesimok-hero.webp', alt: 'Poster Tesimok' }),
          ),

          el('div', { class: 'auth-form-panel' },
            el('div', { class: 'row-between', style: { alignItems: 'flex-start' } },
              el('div', {},
                el('h1', { class: 't-page-title' }, 'Tesimok'),
                el('p', { class: 't-body', style: { marginTop: '4px' } },
                  'Tebak Stiker Jomok, Mencari tahu kamu suki atau bukan 😹'),
              ),
              ThemeToggleBtn(),
            ),

            el('div', { class: 'seg-control seg-control--full' },
              el('button', {
                class: `seg-control__btn${!isSignup ? ' seg-control__btn--active' : ''}`,
                type: 'button',
                onClick: () => { mode = 'signin'; render(); },
              }, 'Masuk'),
              el('button', {
                class: `seg-control__btn${isSignup ? ' seg-control__btn--active' : ''}`,
                type: 'button',
                onClick: () => { mode = 'signup'; render(); },
              }, 'Daftar'),
            ),

            errorBox,

            Button({
              label: 'Lanjutkan dengan Google',
              variant: 'secondary',
              block: true,
              icon: IconGoogle({ size: 16 }),
              onClick: handleGoogleLogin,
            }),

            isSignup
              ? el('div', { class: 'field' },
                  el('label', { class: 'field__label' }, 'Nama pemain'),
                  nameInput,
                )
              : null,

            el('div', { class: 'field' },
              el('label', { class: 'field__label' }, 'Email'),
              emailInput,
            ),

            el('div', { class: 'field' },
              el('label', { class: 'field__label' }, 'Password'),
              passwordInput,
            ),

            turnstileBox,
            submitBtn,

            Button({
              label: guestBusy ? 'Menyiapkan akun Guest...' : 'Masuk sebagai tamu',
              variant: 'ghost',
              block: true,
              disabled: guestBusy,
              onClick: handleGuestPlay,
            }),
          ),
        ),
      ),
    );

    if (turnstileBox) {
      turnstileCtrl = mountTurnstile(turnstileBox);
    }
  }

  return () => {
    turnstileCtrl?.destroy();
    turnstileCtrl = null;
  };
}
