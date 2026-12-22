/**
 * components/shell.js
 * Clean 3-Page Navigation Shell (Desktop Top Bar + Mobile Bottom Bar):
 * 1. Beranda  (#/home)     — Survival poster + Survival Leaderboard
 * 2. Ranked   (#/ranked)   — 1v1 Ranked PvP + 5 Ranks + Ranked Leaderboard
 * 3. Donasi   (#/donation) — Tako.id Muani + Donation Leaderboard
 * Plus quiet Profile avatar trigger in top-right header.
 */
import { el, mount } from '../lib/dom.js';
import * as router from '../state/router.js';
import { getState } from '../state/store.js';
import { IconHome, IconRanked, IconDonation } from './icons.js';
import { getPresetAvatarDataUrl } from './avatars.js';
import { ThemeToggleBtn } from '../lib/theme.js';
import { sanitizeAvatarUrl } from '../lib/security.js';
import { getOnlineCount } from '../services/presence.js';

export const MAIN_NAV = [
  { id: 'home', label: 'Beranda', icon: IconHome },
  { id: 'ranked', label: 'Ranked', icon: IconRanked },
  { id: 'donation', label: 'Donasi', icon: IconDonation },
];

export function renderAvatarImg(profile, fallbackId = 'shades') {
  const safeUrl = sanitizeAvatarUrl(profile?.avatar_url);
  if (safeUrl) {
    return el('img', {
      src: safeUrl,
      alt: profile?.display_name || 'Foto profil',
      referrerpolicy: 'no-referrer',
    });
  }
  const src = getPresetAvatarDataUrl(profile?.avatar_emoji || fallbackId);
  return el('img', { src, alt: profile?.display_name || 'Avatar' });
}

/**
 * Persistent Shell Mount:
 * Keeps `.site-header` and `.mobile-nav` stationary across tab switches (ZERO navbar jump/flicker!)
 * and plays a subtle pure-opacity fade ONLY when switching to a different page (never on data refresh!).
 */
let lastShellRoute = null;

export function mountShell({ activeId = 'home', profile = null, narrow = false, children = [] } = {}) {
  const app = document.getElementById('app');
  const prof = profile || getState().profile || { display_name: 'Pemain', avatar_url: null };
  const existingFrame = app?.querySelector('.app-frame[data-shell="1"]');
  const childList = (Array.isArray(children) ? children : [children]).flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true);

  if (existingFrame) {
    // 1. Update active state on persistent Desktop & Mobile nav items in place (zero DOM rebuild!)
    existingFrame.querySelectorAll('.desktop-nav__item').forEach((btn) => {
      const active = btn.dataset.navId === activeId;
      btn.classList.toggle('desktop-nav__item--active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    existingFrame.querySelectorAll('.mobile-nav__item').forEach((btn) => {
      const active = btn.dataset.navId === activeId;
      btn.classList.toggle('mobile-nav__item--active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    // 2. Sync header user name & avatar in place if changed
    const nameEl = existingFrame.querySelector('.header-user__name');
    const nextName = prof.display_name || 'Pemain';
    if (nameEl && nameEl.textContent !== nextName) nameEl.textContent = nextName;

    const avatarHost = existingFrame.querySelector('.header-user__avatar');
    const avatarSig = `${prof.avatar_url || ''}|${prof.avatar_emoji || ''}`;
    if (avatarHost && avatarHost.dataset.avatarSig !== avatarSig) {
      avatarHost.dataset.avatarSig = avatarSig;
      avatarHost.replaceChildren(renderAvatarImg(prof));
    }

    // 3. Swap ONLY main content area — smooth opacity fade only on real tab change, zero jump on data reload!
    const main = existingFrame.querySelector('#shell-main');
    if (main) {
      main.classList.toggle('page-main--narrow', Boolean(narrow));
      main.replaceChildren(...childList.map((c) => (c instanceof Node ? c : document.createTextNode(String(c)))));
      if (lastShellRoute !== activeId) {
        main.classList.remove('page-main--fade');
        void main.offsetWidth;
        main.classList.add('page-main--fade');
      }
      lastShellRoute = activeId;
      return existingFrame;
    }
  }

  lastShellRoute = activeId;
  const shell = AppShell({ activeId, profile: prof, narrow, children: childList });
  mount(shell);
  return shell;
}

/**
 * Full responsive page chrome wrapping any of the 3 main pages or Profile.
 */
export function AppShell({ activeId = 'home', profile = null, narrow = false, children = [] } = {}) {
  const prof = profile || getState().profile || { display_name: 'Pemain', avatar_url: null };
  const avatarSig = `${prof.avatar_url || ''}|${prof.avatar_emoji || ''}`;

  return el('div', { class: 'app-frame', dataset: { shell: '1' } },
    // Top Header Bar (Desktop & Mobile)
    el('header', { class: 'site-header' },
      el('div', { class: 'site-header__inner' },
        // Left: Brand + Desktop 3-Page Links
        el('div', { class: 'row gap-6' },
          el('button', {
            class: 'site-brand',
            type: 'button',
            onClick: () => router.navigate('home'),
          },
            el('span', { class: 'site-brand__mark' },
              el('img', { src: '/brand/tesimok-icon.webp', alt: 'TeSiMok' }),
            ),
            el('span', { class: 'site-brand__name' }, 'TeSiMok'),
          ),

          el('nav', { class: 'desktop-nav', 'aria-label': 'Navigasi utama' },
            ...MAIN_NAV.map((item) => {
              const active = item.id === activeId;
              return el('button', {
                class: `desktop-nav__item${active ? ' desktop-nav__item--active' : ''}`,
                type: 'button',
                dataset: { navId: item.id },
                'aria-current': active ? 'page' : null,
                onClick: () => router.navigate(item.id),
              },
                el('span', { class: 'desktop-nav__icon' }, item.icon({ size: 16 })),
                el('span', {}, item.label),
              );
            }),
          ),
        ),

        // Right: Quiet Online Count + Dark/Light Toggle + Profile Avatar Trigger
        el('div', { class: 'row gap-2' },
          el('span', {
            class: 'online-stat',
            title: 'Pemain aktif di website saat ini',
            'aria-live': 'polite',
          },
            el('span', { class: 'online-stat__dot', 'aria-hidden': 'true' }),
            el('span', { class: 'online-stat__num', dataset: { onlineCount: '1' } }, String(getOnlineCount())),
            el('span', { class: 'online-stat__label' }, 'online'),
          ),
          ThemeToggleBtn(),
          el('button', {
            class: 'header-user',
            type: 'button',
            title: 'Buka profil dan ganti foto',
            onClick: () => router.navigate('profile'),
          },
            el('span', { class: 'header-user__avatar', dataset: { avatarSig } }, renderAvatarImg(prof)),
            el('span', { class: 'header-user__name' }, prof.display_name || 'Pemain'),
          ),
        ),
      ),
    ),

    // Main Content Area
    el('main', { id: 'shell-main', class: `page-main page-main--fade${narrow ? ' page-main--narrow' : ''}` },
      ...(Array.isArray(children) ? children : [children]),
    ),

    // Mobile Bottom Navigation (3 pages only)
    el('nav', { class: 'mobile-nav', 'aria-label': 'Navigasi mobile' },
      el('div', { class: 'mobile-nav__inner' },
        ...MAIN_NAV.map((item) => {
          const active = item.id === activeId;
          return el('button', {
            class: `mobile-nav__item${active ? ' mobile-nav__item--active' : ''}`,
            type: 'button',
            dataset: { navId: item.id },
            'aria-current': active ? 'page' : null,
            onClick: () => router.navigate(item.id),
          },
            item.icon({ size: 18 }),
            el('span', {}, item.label),
          );
        }),
      ),
    ),
  );
}
