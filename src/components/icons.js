/**
 * components/icons.js
 * Single cohesive 1.5px stroke line icon set (zero UI emojis)
 * plus 5 bespoke geometric SVG emblems for the 5 Ranked Tiers.
 */

function createSvg(width, height, viewBox, children, extraAttrs = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('xmlns', ns);
  svg.setAttribute('aria-hidden', 'true');

  for (const [k, v] of Object.entries(extraAttrs)) {
    svg.setAttribute(k, String(v));
  }

  for (const child of children) {
    if (!child) continue;
    const node = document.createElementNS(ns, child.tag);
    for (const [k, v] of Object.entries(child.attrs || {})) {
      node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  }
  return svg;
}

// ============================================================
// Navigation & UI Line Icons (16px / 18px, stroke 1.5)
// ============================================================

export function IconHome({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6h-5v6H4a1 1 0 01-1-1v-9.5z', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconRanked({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M12 3l7 3v5.5c0 4.6-3 7.9-7 9.5-4-1.6-7-4.9-7-9.5V6l7-3z', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
    { tag: 'path', attrs: { d: 'M9 12l2 2 4-4', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconDonation({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M12 20.2s-7-4.2-8.7-8.2C2 8.9 4.2 5.5 7.6 5.5c1.9 0 3.4 1 4.4 2.4 1-1.4 2.5-2.4 4.4-2.4 3.4 0 5.6 3.4 4.3 6.5-1.7 4-8.7 8.2-8.7 8.2z', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconPlay({ size = 28, color = 'currentColor', filled = true } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    {
      tag: 'path',
      attrs: {
        d: 'M7 5.2v13.6L18.8 12 7 5.2z',
        fill: filled ? color : 'none',
        stroke: color,
        'stroke-width': '1.6',
        'stroke-linejoin': 'round',
      },
    },
  ]);
}

export function IconStop({ size = 15, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'rect', attrs: { x: '6', y: '6', width: '12', height: '12', rx: '2', fill: color } },
  ]);
}

export function IconHeart({ size = 16, color = 'currentColor', filled = true } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    {
      tag: 'path',
      attrs: {
        d: 'M12 20.2s-7-4.2-8.7-8.2C2 8.9 4.2 5.5 7.6 5.5c1.9 0 3.4 1 4.4 2.4 1-1.4 2.5-2.4 4.4-2.4 3.4 0 5.6 3.4 4.3 6.5-1.7 4-8.7 8.2-8.7 8.2z',
        fill: filled ? color : 'none',
        stroke: color,
        'stroke-width': '1.6',
        'stroke-linejoin': 'round',
      },
    },
  ]);
}

export function IconArrowLeft({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M19 12H5M11 6l-6 6 6 6', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconExternal({ size = 14, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M14 5h5v5M19 5l-9 9M10 7H6a1 1 0 00-1 1v10a1 1 0 001 1h10a1 1 0 001-1v-4', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconUpload({ size = 18, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M12 16V4M7 9l5-5 5 5M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconClose({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M6 6l12 12M18 6L6 18', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round' } },
  ]);
}

export function IconVolume({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconSun({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '4', stroke: color, 'stroke-width': '1.6' } },
    { tag: 'path', attrs: { d: 'M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round' } },
  ]);
}

export function IconMoon({ size = 16, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M20.2 14.8A8.5 8.5 0 019.2 3.8a8.5 8.5 0 1011 11z', stroke: color, 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

export function IconStar({ size = 14, color = '#F5C451', filled = true } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    {
      tag: 'path',
      attrs: {
        d: 'M12 2.6l2.82 5.72 6.31.92-4.57 4.45 1.08 6.29L12 17.01l-5.64 2.97 1.08-6.29-4.57-4.45 6.31-.92L12 2.6z',
        fill: filled ? color : 'none',
        stroke: color,
        'stroke-width': '1.6',
        'stroke-linejoin': 'round',
      },
    },
  ]);
}

export function IconGoogle({ size = 16 } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z', fill: '#4285F4' } },
    { tag: 'path', attrs: { d: 'M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z', fill: '#34A853' } },
    { tag: 'path', attrs: { d: 'M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z', fill: '#FBBC05' } },
    { tag: 'path', attrs: { d: 'M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z', fill: '#EA4335' } },
  ]);
}

export function IconInstagram({ size = 18, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'rect', attrs: { x: '3', y: '3', width: '18', height: '18', rx: '5', stroke: color, 'stroke-width': '1.7' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '4', stroke: color, 'stroke-width': '1.7' } },
    { tag: 'circle', attrs: { cx: '17.3', cy: '6.7', r: '1.1', fill: color } },
  ]);
}

export function IconTikTok({ size = 18, color = 'currentColor' } = {}) {
  return createSvg(size, size, '0 0 24 24', [
    { tag: 'path', attrs: { d: 'M14.5 3.5v10.7a3.8 3.8 0 11-3.1-3.73', stroke: color, 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
    { tag: 'path', attrs: { d: 'M14.5 3.5c.6 2.6 2.5 4.4 5 4.7', stroke: color, 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
  ]);
}

// ============================================================
// 5 Luxury Vector Rank Emblems (Suki -> King Rongawi)
// ============================================================
export { RankEmblem, getRankEmblemUrl } from './ranks.js';

// ============================================================
// Survival Finish Crests (Golden Trophy Crown vs Crimson Shield)
// Rendered via data-URI <img> for rich metallic gradients + strict CSP
// ============================================================
const RECORD_CREST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">
  <defs>
    <linearGradient id="gRim" x1="16" y1="10" x2="80" y2="86" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFF2B2"/>
      <stop offset="38%" stop-color="#F5C451"/>
      <stop offset="72%" stop-color="#C98A1B"/>
      <stop offset="100%" stop-color="#FFE694"/>
    </linearGradient>
    <linearGradient id="gCup" x1="28" y1="22" x2="68" y2="72" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFF6CC"/>
      <stop offset="45%" stop-color="#F4BF47"/>
      <stop offset="100%" stop-color="#9E6510"/>
    </linearGradient>
    <linearGradient id="gBg" x1="48" y1="8" x2="48" y2="88" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#362812"/>
      <stop offset="100%" stop-color="#17120A"/>
    </linearGradient>
  </defs>
  <polygon points="48,6 84,26 84,70 48,90 12,70 12,26" fill="url(#gBg)" stroke="url(#gRim)" stroke-width="2.6"/>
  <polygon points="48,12 78,29 78,67 48,84 18,67 18,29" fill="none" stroke="rgba(255,232,150,0.22)" stroke-width="1"/>
  <path d="M31 28h34v14c0 10-7.6 17-17 17s-17-7-17-17V28z" fill="url(#gCup)" stroke="#FFF2B2" stroke-width="1.2"/>
  <path d="M31 33h-7c0 8 3 13 9 14" stroke="url(#gRim)" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M65 33h7c0 8-3 13-9 14" stroke="url(#gRim)" stroke-width="2.6" stroke-linecap="round"/>
  <rect x="44" y="57" width="8" height="10" rx="1.5" fill="url(#gRim)"/>
  <path d="M35 67h26l2.5 5.5h-31L35 67z" fill="url(#gCup)" stroke="#FFF2B2" stroke-width="1"/>
  <path d="M48 34l2.4 4.8 5.3.8-3.8 3.7.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.8-3.7 5.3-.8L48 34z" fill="#3B2608" opacity="0.65"/>
  <path d="M48 16l1.3 3.2 3.2 1.3-3.2 1.3L48 25l-1.3-3.2-3.2-1.3 3.2-1.3L48 16z" fill="#FFF3BD"/>
  <circle cx="24" cy="24" r="1.8" fill="#FFE694" opacity="0.85"/>
  <circle cx="72" cy="24" r="1.8" fill="#FFE694" opacity="0.85"/>
</svg>`;

const SURVIVAL_CREST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">
  <defs>
    <linearGradient id="sRim" x1="16" y1="10" x2="80" y2="86" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F07171"/>
      <stop offset="48%" stop-color="#B92626"/>
      <stop offset="100%" stop-color="#7A1818"/>
    </linearGradient>
    <linearGradient id="sBg" x1="48" y1="10" x2="48" y2="86" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2C1818"/>
      <stop offset="100%" stop-color="#161211"/>
    </linearGradient>
    <linearGradient id="sGem" x1="36" y1="26" x2="60" y2="66" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFD1D1"/>
      <stop offset="45%" stop-color="#DC3C3C"/>
      <stop offset="100%" stop-color="#8A1919"/>
    </linearGradient>
  </defs>
  <path d="M48 8L80 20v26c0 20-13.6 33.4-32 42-18.4-8.6-32-22-32-42V20L48 8z" fill="url(#sBg)" stroke="url(#sRim)" stroke-width="2.5"/>
  <path d="M48 15L73 24.5v21.5c0 15.8-10.6 26.8-25 34-14.4-7.2-25-18.2-25-34V24.5L48 15z" fill="none" stroke="rgba(240,113,113,0.22)" stroke-width="1"/>
  <polygon points="48,25 63,45 48,68 33,45" fill="url(#sGem)" stroke="#FFC4C4" stroke-width="1.2"/>
  <polygon points="48,25 63,45 48,47" fill="#FFFFFF" opacity="0.18"/>
  <polygon points="48,34 55,45 48,57 41,45" fill="#251111" opacity="0.45"/>
</svg>`;

const RECORD_CREST_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(RECORD_CREST_SVG)}`;
const SURVIVAL_CREST_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SURVIVAL_CREST_SVG)}`;

export function SurvivalCrest({ isNewRecord = false, size = 76 } = {}) {
  const img = document.createElement('img');
  img.src = isNewRecord ? RECORD_CREST_URI : SURVIVAL_CREST_URI;
  img.width = size;
  img.height = size;
  img.alt = isNewRecord ? 'Piala Rekor Baru' : 'Lencana Survival';
  img.style.width = `${size}px`;
  img.style.height = `${size}px`;
  img.style.objectFit = 'contain';
  img.style.flexShrink = '0';
  return img;
}
