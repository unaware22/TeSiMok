/**
 * main.js — TeSiMok Application Entry Point
 * Strictly 3 main pages (Beranda, Ranked, Donasi) + Profile + Survival Game + Auth.
 */
import './style.css';

import { onAuthStateChange, getSession, signInAnonymouslyAsGuest, supabase } from './services/supabase.js';
import { loadProfile, getState, setState, applyProfile, clearSession } from './state/store.js';
import { getOrCreateGuestIdentity, updateLocalProfile, saveGuestProfileSnapshot } from './services/fallback-data.js';
import * as router from './state/router.js';
import { setSoundEnabled } from './lib/audio.js';
import { initTheme } from './lib/theme.js';
import { initOnlinePresence } from './services/presence.js';

const CLIENT_STORAGE_REV = '2026-12-22-v7';

/**
 * Auto-heal returning browsers that opened older versions of Tesimok:
 * - Unregister any stale legacy Service Workers
 * - Clear obsolete local leaderboard/flag caches without wiping user's saved Guest Vault
 */
function healReturningBrowser() {
  try {
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister().catch(() => {}));
      }).catch(() => {});
    }
  } catch {}

  try {
    sessionStorage.removeItem('tesimok_anon_disabled');
    if (localStorage.getItem('tesimok_client_rev') !== CLIENT_STORAGE_REV) {
      localStorage.removeItem('tesimok_local_board_v1');
      localStorage.setItem('tesimok_client_rev', CLIENT_STORAGE_REV);
    }
  } catch {}
}

/**
 * If a returning browser holds a legacy local-only Guest ID (`guest-...`, created before Anonymous Auth was enabled)
 * OR its Supabase session expired, silently upgrade it to a real Anonymous Supabase session
 * while preserving the exact Guest#NNNNN name, stars, and survival best score!
 */
async function ensureHealthyGuestSession() {
  const { user, profile } = getState();
  if (!profile) return;

  const isGuest = Boolean(
    !user?.email
    || profile.is_guest
    || user?.is_anonymous
    || user?.is_guest
    || String(user?.id || '').startsWith('guest-')
    || String(profile.display_name || '').startsWith('Guest#'),
  );

  let session = null;
  try {
    session = await Promise.race([
      getSession(),
      new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
  } catch {}

  // If a registered email/Gmail user has a dead cached session, try refreshing once;
  // if still dead, clear zombie cache so they don't hit NOT_AUTHENTICATED on Ranked/Leaderboard!
  if (!isGuest) {
    if (!session?.user) {
      try {
        const refreshed = await Promise.race([
          supabase.auth.refreshSession(),
          new Promise((resolve) => setTimeout(() => resolve({ data: { session: null } }), 3000)),
        ]);
        if (refreshed?.data?.session?.user) return;
      } catch {}
      clearSession();
      router.resetHistory();
      router.navigate('auth', {}, { replace: true });
    }
    return;
  }

  const needsUpgrade = !session?.user || String(user?.id || '').startsWith('guest-');
  if (!needsUpgrade) return;

  try {
    const guest = getOrCreateGuestIdentity();
    const res = await Promise.race([
      signInAnonymouslyAsGuest(profile.display_name || guest.display_name, profile.avatar_emoji || guest.avatar_emoji),
      new Promise((resolve) => setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 3500)),
    ]);
    if (!res?.error && res?.data?.user) {
      const upgradedUser = res.data.user;
      const upgradedProfile = updateLocalProfile({
        ...profile,
        id: upgradedUser.id,
        is_guest: true,
      });
      saveGuestProfileSnapshot(upgradedProfile);
      setState({ user: upgradedUser, profile: upgradedProfile, ready: true });
      applyProfile(upgradedProfile);

      await supabase
        .from('profiles')
        .upsert({
          id: upgradedUser.id,
          display_name: upgradedProfile.display_name,
          avatar_emoji: upgradedProfile.avatar_emoji || 'preset:shades',
        }, { onConflict: 'id' });

      if ((upgradedProfile.survival_best_score || 0) > 0) {
        await supabase.rpc('record_survival_score', {
          p_score: upgradedProfile.survival_best_score,
          p_rounds: upgradedProfile.survival_best_rounds || 0,
        }).catch(() => {});
      }
    }
  } catch {}
}

// ============================================================
// Route Registry (3 Core Pages + Survival Arena + Profile + Auth)
// ============================================================

router.register('auth', () => import('./screens/auth.js').then((m) => m.AuthScreen));
router.register('home', () => import('./screens/home.js').then((m) => m.HomeScreen));
router.register('game', () => import('./screens/game.js').then((m) => m.GameScreen));
router.register('ranked', () => import('./screens/ranked.js').then((m) => m.RankedScreen));
router.register('donation', () => import('./screens/donation.js').then((m) => m.DonationScreen));
router.register('profile', () => import('./screens/profile.js').then((m) => m.ProfileScreen));

// Graceful aliases for any legacy hashes
router.register('battle', () => import('./screens/ranked.js').then((m) => m.RankedScreen));
router.register('stages', () => import('./screens/home.js').then((m) => m.HomeScreen));
router.register('leaderboard', () => import('./screens/home.js').then((m) => m.HomeScreen));

// ============================================================
// Boot
// ============================================================

async function boot() {
  healReturningBrowser();
  initTheme();
  initOnlinePresence();
  showSplash();

  const existing = getState();
  const hasCached = Boolean(existing.user && existing.profile);
  const isOAuthCallback = window.location.hash.includes('access_token=')
    || window.location.hash.includes('refresh_token=')
    || new URLSearchParams(window.location.search).has('code');

  if (hasCached && !isOAuthCallback) {
    setSoundEnabled(existing.profile.sound_enabled !== false);
    router.start('home');
    ensureHealthyGuestSession().finally(() => {
      loadProfile().catch(() => {});
    });
  }

  onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_OUT') {
      clearSession();
      router.resetHistory();
      router.navigate('auth', {}, { replace: true });
      return;
    }

    if (session?.user && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')) {
      const profile = await loadProfile();
      if (profile) {
        setSoundEnabled(profile.sound_enabled !== false);
        const h = window.location.hash || '';
        const shouldGoHome = !h || h.includes('/auth') || h.includes('access_token=') || h.includes('refresh_token=');
        if (shouldGoHome) {
          // Clean OAuth query params (?code=...) from URL bar after sign-in completes
          if (window.location.search) {
            window.history.replaceState(null, '', `${window.location.pathname}#/home`);
          }
          router.navigate('home', {}, { replace: true });
        }
      }
    }
  });

  if (!hasCached || isOAuthCallback) {
    let session = null;
    try {
      session = await Promise.race([
        getSession(),
        new Promise((resolve) => setTimeout(() => resolve(null), isOAuthCallback ? 5500 : 2200)),
      ]);
    } catch {}

    // If returning from Google OAuth and session is still exchanging, wait briefly for SIGNED_IN
    if (!session?.user && isOAuthCallback) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try { session = await getSession(); } catch {}
    }

    if (session?.user) {
      const profile = await loadProfile().catch(() => null);
      if (profile) {
        setSoundEnabled(profile.sound_enabled !== false);
        if (window.location.search) {
          window.history.replaceState(null, '', `${window.location.pathname}#/home`);
        }
        router.start('home');
        return;
      }
    }

    if (!isOAuthCallback) {
      clearSession();
    }
    router.start('auth');
  }
}

function showSplash() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="splash">
      <div class="spinner"></div>
      <p class="t-body">Memuat Tesimok</p>
    </div>`;
}

document.addEventListener('dragstart', (e) => {
  if (e.target.tagName === 'IMG') e.preventDefault();
});

boot().catch((err) => {
  console.error('[TeSiMok] Boot failed:', err);
  const app = document.getElementById('app');
  if (app) {
    app.textContent = '';
    const box = document.createElement('div');
    box.className = 'splash';
    const msg = document.createElement('p');
    msg.className = 't-body';
    msg.textContent = `Gagal memuat aplikasi: ${err?.message || 'Kesalahan tidak diketahui'}`;
    box.appendChild(msg);
    app.appendChild(box);
  }
});
