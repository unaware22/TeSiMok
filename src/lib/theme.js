/**
 * lib/theme.js
 * Unslop Light / Warm Dark theme manager with 1.6px SVG Sun/Moon toggle.
 */
import { el } from './dom.js';
import { IconSun, IconMoon } from '../components/icons.js';

const THEME_STORAGE_KEY = 'tesimok_theme_v4';
const listeners = new Set();

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {}
  return 'light';
}

export function setTheme(theme) {
  const target = theme === 'dark' ? 'dark' : 'light';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, target);
  } catch {}

  document.documentElement.setAttribute('data-theme', target);
  document.documentElement.style.colorScheme = target;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', target === 'dark' ? '#161513' : '#F7F4EE');

  for (const fn of listeners) {
    try { fn(target); } catch {}
  }
  return target;
}

export function toggleTheme() {
  return setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

export function initTheme() {
  return setTheme(getTheme());
}

export function subscribeTheme(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Quiet 36x36 line-icon toggle button for top header */
export function ThemeToggleBtn() {
  const renderIcon = (t) => (t === 'dark' ? IconSun({ size: 16 }) : IconMoon({ size: 16 }));
  const labelFor = (t) => (t === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');

  const current = getTheme();
  const btn = el('button', {
    class: 'icon-btn',
    type: 'button',
    'aria-label': labelFor(current),
    title: labelFor(current),
    onClick: () => {
      const next = toggleTheme();
      btn.replaceChildren(renderIcon(next));
      btn.setAttribute('aria-label', labelFor(next));
      btn.setAttribute('title', labelFor(next));
    },
  }, renderIcon(current));

  subscribeTheme((next) => {
    if (!document.body.contains(btn)) return;
    btn.replaceChildren(renderIcon(next));
    btn.setAttribute('aria-label', labelFor(next));
    btn.setAttribute('title', labelFor(next));
  });

  return btn;
}
