/**
 * main.js — TeSiMok Application Entry Point
 * Strictly 3 main pages (Beranda, Ranked, Donasi) + Profile + Survival Game + Auth.
 */
import './style.css';

import { onAuthStateChange, getSession } from './services/supabase.js';
import { loadProfile, getState, clearSession } from './state/store.js';
import * as router from './state/router.js';
import { setSoundEnabled } from './lib/audio.js';
import { initTheme } from './lib/theme.js';
import { initOnlinePresence } from './services/presence.js';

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
  initTheme();
  initOnlinePresence();
  showSplash();

  const existing = getState();
  const hasCached = Boolean(existing.user && existing.profile);

  if (hasCached) {
    setSoundEnabled(existing.profile.sound_enabled !== false);
    router.start('home');
    loadProfile().catch(() => {});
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
        if (window.location.hash.includes('/auth') || !window.location.hash) {
          router.navigate('home', {}, { replace: true });
        }
      }
    }
  });

  if (!hasCached) {
    let session = null;
    try {
      session = await Promise.race([
        getSession(),
        new Promise((resolve) => setTimeout(() => resolve(null), 2200)),
      ]);
    } catch {}

    if (session?.user) {
      const profile = await loadProfile().catch(() => null);
      if (profile) {
        setSoundEnabled(profile.sound_enabled !== false);
        router.start('home');
        return;
      }
    }

    clearSession();
    router.start('auth');
  }
}

function showSplash() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="splash">
      <div class="spinner"></div>
      <p class="t-body">Memuat TeSiMok</p>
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
