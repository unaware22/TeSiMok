/**
 * lib/effects.js
 * Luxurious, escalating Correct/Wrong VFX & animated Score Roll:
 * - animateScoreValue(): smooth cubic count-up on the HUD score counter with gold/emerald flash
 * - triggerCorrectEffect(): dual expanding shockwave rings, streak-scaled gold/emerald particle burst,
 *   stage shimmer sweep, and bold escalating "+points" + "xStreak" combo banner!
 * - triggerWrongEffect(): stage/button impact shake, crimson vignette flash, falling shards,
 *   heart-loss pop on HUD, and "-1 nyawa / Streak putus" badge!
 */
import { formatNumber } from './format.js';
import { getRankEmblemUrl } from '../components/ranks.js';
import { RANK_TIERS } from '../config/game.js';
import { sfx } from './audio.js';

/**
 * Smoothly count up a numeric HUD element from `fromVal` to `toVal` with highlight pulse
 * and a crisp floating "+delta" chip right below the HUD score.
 */
export function animateScoreValue(node, fromVal, toVal, suffix = ' pts') {
  if (!node) return;
  const start = performance.now();
  const duration = 520;
  const diff = toVal - fromVal;

  node.classList.remove('vfx-score-bump');
  void node.offsetWidth;
  node.classList.add('vfx-score-bump');

  if (diff > 0 && typeof node.getBoundingClientRect === 'function') {
    const rect = node.getBoundingClientRect();
    const delta = document.createElement('div');
    delta.className = 'vfx-hud-delta';
    delta.textContent = `+${formatNumber(diff)}`;
    delta.style.left = `${rect.left + rect.width / 2}px`;
    delta.style.top = `${rect.bottom + 8}px`;
    document.body.appendChild(delta);
    setTimeout(() => delta.remove(), 1050);
  }

  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const current = Math.round(fromVal + diff * eased);
    node.textContent = `${formatNumber(current)}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(() => node.classList.remove('vfx-score-bump'), 660);
}

/**
 * Luxurious correct answer VFX scaling with combo/streak:
 * - Slim, razor-sharp neon green screen-edge tube
 * - Big animated "+points" hero burst over stage (rapid roll-up + gleam + streak badge)
 * - Shockwave rings + particle burst from clicked choice
 */
export function triggerCorrectEffect(targetEl, points = 100, streak = 1, stageEl = null) {
  const isCombo = streak >= 2;
  const isHotCombo = streak >= 3;

  // 0. Crisp slim neon green screen-edge glow flash
  spawnEdgeNeon('ok', isCombo);

  // 1. Stage shimmer & emerald/gold sweep
  if (stageEl) {
    stageEl.classList.remove('vfx-stage--correct', 'vfx-stage--combo', 'vfx-stage--wrong');
    void stageEl.offsetWidth;
    stageEl.classList.add(isCombo ? 'vfx-stage--combo' : 'vfx-stage--correct');

    const sheen = document.createElement('div');
    sheen.className = `vfx-sheen${isCombo ? ' vfx-sheen--gold' : ''}`;
    stageEl.appendChild(sheen);
    setTimeout(() => sheen.remove(), 680);

    setTimeout(() => stageEl.classList.remove('vfx-stage--correct', 'vfx-stage--combo'), 780);
  }

  // 2. Shockwave rings + particle burst from clicked choice
  if (targetEl && typeof targetEl.getBoundingClientRect === 'function') {
    const rect = targetEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    spawnShockwave(cx, cy, isCombo ? 'gold' : 'ok', false);
    if (isCombo) {
      setTimeout(() => spawnShockwave(cx, cy, 'ok', true), 110);
    }

    const palette = isHotCombo
      ? ['#F5C451', '#FFE89E', '#00FF85', '#4CC38A', '#FFFFFF']
      : isCombo
        ? ['#00FF85', '#4CC38A', '#F5C451', '#FFE89E']
        : ['#00FF85', '#4CC38A', '#D49B2A', '#FDFBF7'];

    const count = isHotCombo ? 24 : (isCombo ? 18 : 14);
    spawnRadialBurst(cx, cy, palette, count, isCombo ? 1.2 : 1);
  }

  // 3. Hero animated "+POINTS" value burst at randomized dynamic spots (left/right flanks around stage)
  const anchorEl = stageEl || targetEl;
  if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
    const sRect = anchorEl.getBoundingClientRect();
    const pos = pickRandomBurstSpot(sRect);
    spawnScoreGainBurst(pos.x, pos.y, points, streak, pos.tilt);
  }
}

let lastBurstSlot = -1;

function pickRandomBurstSpot(rect) {
  const slots = [
    { rx: 0.17, ry: 0.24, tilt: -4.5 }, // kiri atas
    { rx: 0.83, ry: 0.24, tilt: 4.5 },  // kanan atas
    { rx: 0.14, ry: 0.56, tilt: -3.2 }, // kiri tengah
    { rx: 0.86, ry: 0.56, tilt: 3.2 },  // kanan tengah
    { rx: 0.21, ry: 0.80, tilt: 2.6 },  // kiri bawah
    { rx: 0.79, ry: 0.80, tilt: -2.6 }, // kanan bawah
  ];

  let idx = Math.floor(Math.random() * slots.length);
  // Avoid repeating the same side consecutively (alternate left/right or pick different slot)
  if (idx === lastBurstSlot || (lastBurstSlot >= 0 && idx % 2 === lastBurstSlot % 2 && Math.random() < 0.75)) {
    const opposite = slots
      .map((_, i) => i)
      .filter((i) => i !== lastBurstSlot && i % 2 !== lastBurstSlot % 2);
    idx = opposite[Math.floor(Math.random() * opposite.length)];
  }
  lastBurstSlot = idx;

  const slot = slots[idx];
  const jitterX = (Math.random() - 0.5) * 32;
  const jitterY = (Math.random() - 0.5) * 22;

  const rawX = rect.left + rect.width * slot.rx + jitterX;
  const rawY = rect.top + rect.height * slot.ry + jitterY;

  const padX = Math.min(104, window.innerWidth * 0.24);
  const x = Math.max(padX, Math.min(window.innerWidth - padX, rawX));
  const y = Math.max(88, Math.min(window.innerHeight - 96, rawY));

  return { x, y, tilt: slot.tilt };
}

/**
 * Dramatic wrong answer VFX: impact shake, crimson vignette, falling shards, heart pop.
 */
export function triggerWrongEffect(targetEl, stageEl = null, label = '-1 nyawa', brokenStreak = 0) {
  if (stageEl) {
    stageEl.classList.remove('vfx-stage--correct', 'vfx-stage--combo', 'vfx-stage--wrong');
    void stageEl.offsetWidth;
    stageEl.classList.add('vfx-stage--wrong');
    setTimeout(() => stageEl.classList.remove('vfx-stage--wrong'), 560);
  }

  if (targetEl) {
    targetEl.classList.remove('vfx-shake');
    void targetEl.offsetWidth;
    targetEl.classList.add('vfx-shake');
    setTimeout(() => targetEl.classList.remove('vfx-shake'), 440);

    const rect = targetEl.getBoundingClientRect();
    spawnFallingShards(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  // Heart HUD shake if present
  const hearts = document.getElementById('hearts-host');
  if (hearts) {
    hearts.classList.remove('vfx-heart-loss');
    void hearts.offsetWidth;
    hearts.classList.add('vfx-heart-loss');
    setTimeout(() => hearts.classList.remove('vfx-heart-loss'), 480);
  }

  // Neon red screen-edge glow flash
  spawnEdgeNeon('bad', false);

  const anchor = targetEl || stageEl;
  if (anchor && typeof anchor.getBoundingClientRect === 'function') {
    const rect = anchor.getBoundingClientRect();
    const text = brokenStreak >= 2 ? `Combo x${brokenStreak} putus · ${label}` : label;
    createBadPopup(rect.left + rect.width / 2, Math.max(44, rect.top - 10), text);
  }
}

function spawnEdgeNeon(tone = 'ok', intense = false) {
  document.querySelectorAll('.vfx-neon-frame').forEach((n) => n.remove());

  const frame = document.createElement('div');
  frame.className = `vfx-neon-frame vfx-neon-frame--${tone}${intense ? ' vfx-neon-frame--overdrive' : ''}`;
  frame.setAttribute('aria-hidden', 'true');

  const parts = [
    'vfx-neon-tube',
    'vfx-neon-wash',
    'vfx-neon-beam vfx-neon-beam--top',
    'vfx-neon-beam vfx-neon-beam--right',
    'vfx-neon-beam vfx-neon-beam--bottom',
    'vfx-neon-beam vfx-neon-beam--left',
    'vfx-neon-corner vfx-neon-corner--tl',
    'vfx-neon-corner vfx-neon-corner--tr',
    'vfx-neon-corner vfx-neon-corner--bl',
    'vfx-neon-corner vfx-neon-corner--br',
  ];
  parts.forEach((cls) => {
    const node = document.createElement('span');
    node.className = cls;
    frame.appendChild(node);
  });

  // Spawn tight, crisp neon edge sparks near the perimeter
  const sparkCount = intense ? 12 : 8;
  for (let i = 0; i < sparkCount; i++) {
    const spark = document.createElement('span');
    spark.className = 'vfx-neon-spark';
    const side = i % 4;
    const pos = 10 + Math.random() * 80;
    const travel = 16 + Math.random() * 20;
    let style = '';
    if (side === 0) style = `top:2px;left:${pos}%;--sx:0px;--sy:${travel}px;`;
    else if (side === 1) style = `bottom:2px;left:${pos}%;--sx:0px;--sy:-${travel}px;`;
    else if (side === 2) style = `left:2px;top:${pos}%;--sx:${travel}px;--sy:0px;`;
    else style = `right:2px;top:${pos}%;--sx:-${travel}px;--sy:0px;`;
    spark.style.cssText = `${style}animation-delay:${(Math.random() * 80).toFixed(0)}ms;`;
    frame.appendChild(spark);
  }

  document.body.appendChild(frame);

  // Fade out smoothly after holding peak neon glow so it's unmistakably visible on every device
  const holdMs = tone === 'ok' ? (intense ? 560 : 480) : 480;
  setTimeout(() => frame.classList.add('vfx-neon-frame--fade'), holdMs);
  setTimeout(() => frame.remove(), holdMs + 380);
}

function spawnShockwave(x, y, tone = 'ok', large = false) {
  const ring = document.createElement('div');
  ring.className = `vfx-ring vfx-ring--${tone}${large ? ' vfx-ring--lg' : ''}`;
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 620);
}

function spawnRadialBurst(x, y, colors, count = 16, spreadMult = 1) {
  const wrap = document.createElement('div');
  wrap.className = 'vfx-burst';
  wrap.style.left = `${x}px`;
  wrap.style.top = `${y}px`;

  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'vfx-burst__dot';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
    const dist = (46 + Math.random() * 64) * spreadMult;
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist - 10;
    const size = 5 + Math.random() * 6;
    const isDiamond = i % 3 === 0;
    p.style.cssText = `
      width:${size}px;
      height:${size}px;
      background:${colors[i % colors.length]};
      border-radius:${isDiamond ? '1px' : (i % 2 === 0 ? '50%' : '2px')};
      --tx:${tx.toFixed(1)}px;
      --ty:${ty.toFixed(1)}px;
      --rot:${isDiamond ? '45deg' : `${Math.round(Math.random() * 180)}deg`};
    `;
    wrap.appendChild(p);
  }

  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 700);
}

function spawnFallingShards(x, y) {
  const wrap = document.createElement('div');
  wrap.className = 'vfx-burst';
  wrap.style.left = `${x}px`;
  wrap.style.top = `${y}px`;

  const colors = ['#C22A2A', '#E5484D', '#7A2020'];
  for (let i = 0; i < 8; i++) {
    const p = document.createElement('span');
    p.className = 'vfx-shard';
    const tx = (Math.random() - 0.5) * 90;
    const ty = 34 + Math.random() * 52;
    p.style.cssText = `
      width:${5 + Math.random() * 4}px;
      height:${5 + Math.random() * 4}px;
      background:${colors[i % colors.length]};
      --tx:${tx.toFixed(1)}px;
      --ty:${ty.toFixed(1)}px;
      --rot:${Math.round((Math.random() - 0.5) * 240)}deg;
    `;
    wrap.appendChild(p);
  }

  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 580);
}

function spawnScoreGainBurst(x, y, points, streak, tilt = 0) {
  document.querySelectorAll('.vfx-score-burst').forEach((n) => n.remove());

  const tier = streak >= 3 ? 'hot' : (streak >= 2 ? 'combo' : 'ok');
  const el = document.createElement('div');
  el.className = `vfx-score-burst vfx-score-burst--${tier}`;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.setProperty('--sb-tilt', `${tilt}deg`);

  const halo = document.createElement('div');
  halo.className = 'vfx-score-burst__halo';

  const card = document.createElement('div');
  card.className = 'vfx-score-burst__card';

  const row = document.createElement('div');
  row.className = 'vfx-score-burst__value-row';

  const numNode = document.createElement('span');
  numNode.className = 'vfx-score-burst__num';
  numNode.textContent = '+0';

  const unitNode = document.createElement('span');
  unitNode.className = 'vfx-score-burst__unit';
  unitNode.textContent = 'PTS';

  row.append(numNode, unitNode);

  const badge = document.createElement('span');
  badge.className = streak >= 2 ? 'vfx-score-burst__combo' : 'vfx-score-burst__tag';
  badge.textContent = streak >= 2 ? `COMBO x${streak}` : 'BENAR';

  card.append(row, badge);
  el.append(halo, card);
  document.body.appendChild(el);

  // Rapid animated roll-up from 0 to +points inside the floating burst
  const start = performance.now();
  const dur = 260;
  const tick = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    const val = Math.max(1, Math.round(points * eased));
    numNode.textContent = `+${formatNumber(val)}`;
    if (t < 1) requestAnimationFrame(tick);
    else numNode.textContent = `+${formatNumber(points)}`;
  };
  requestAnimationFrame(tick);

  setTimeout(() => el.remove(), 1280);
}

function createBadPopup(x, y, text) {
  const popup = document.createElement('div');
  popup.className = 'fx-point-popup';
  popup.style.left = `${x}px`;
  popup.style.top = `${y}px`;
  const core = document.createElement('div');
  core.className = 'fx-point-popup__core fx-point-popup__core--bad';
  const span = document.createElement('span');
  span.textContent = String(text ?? '');
  core.appendChild(span);
  popup.appendChild(core);
  document.body.appendChild(popup);
  setTimeout(() => popup.remove(), 920);
}

export function triggerStarChangeEffect(anchorEl, mode = 'gain') {
  if (!anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') return;
  const rect = anchorEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  if (mode === 'gain' || mode === 'bonus') {
    spawnShockwave(cx, cy, 'gold', true);
    if (mode === 'bonus') {
      setTimeout(() => spawnShockwave(cx, cy, 'ok', true), 110);
    }
    spawnRadialBurst(cx, cy, ['#FDE047', '#F5C451', '#FFFBEB', '#00FF85'], mode === 'bonus' ? 28 : 20, 1.35);
    spawnEdgeNeon('ok', mode === 'bonus');
  } else if (mode === 'burn') {
    spawnFallingShards(cx, cy);
    spawnRadialBurst(cx, cy, ['#FF1E42', '#F97316', '#7F1D1D', '#52525B'], 16, 1.05);
    spawnEdgeNeon('bad', false);
  } else if (mode === 'protected') {
    spawnShockwave(cx, cy, 'ok', false);
    spawnRadialBurst(cx, cy, ['#60A5FA', '#93C5FD', '#E0F2FE', '#FFFFFF'], 14, 1.05);
  }
}

export function triggerConfetti() {
  const container = document.createElement('div');
  container.className = 'confetti-wrap';
  container.setAttribute('aria-hidden', 'true');

  const colors = ['#B92626', '#16803C', '#D49B2A', '#F3C969', '#EFE9DE'];
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement('div');
    const left = Math.random() * 100;
    const size = 6 + Math.random() * 6;
    const dur = 1.6 + Math.random() * 1.1;
    const delay = Math.random() * 0.35;
    const rot = Math.random() * 360;

    piece.style.cssText = `
      position:absolute;
      left:${left}%;
      top:-12px;
      width:${size}px;
      height:${size * (Math.random() > 0.4 ? 1.5 : 1)}px;
      background:${colors[i % colors.length]};
      border-radius:${Math.random() > 0.5 ? '2px' : '50%'};
      transform:rotate(${rot}deg);
      animation:confetti-fall ${dur}s cubic-bezier(0.22,1,0.36,1) ${delay}s forwards;
      opacity:0.92;
    `;
    container.appendChild(piece);
  }

  document.body.appendChild(container);
  setTimeout(() => container.remove(), 3000);
}

// ============================================================
// Epic Rank-Up Promotion Ceremony (Animation + Fanfare SFX + Preview)
// ============================================================

const TIER_VFX_PALETTE = {
  bronze:  { main: '#D68A52', bright: '#FFE0BF', glow: 'rgba(214, 138, 82, 0.52)', particles: ['#D68A52', '#FFE0BF', '#F6C69A', '#FFFFFF'] },
  silver:  { main: '#7DD3FC', bright: '#F8FAFC', glow: 'rgba(56, 189, 248, 0.52)', particles: ['#E2E8F0', '#38BDF8', '#7DD3FC', '#FFFFFF'] },
  gold:    { main: '#F5C451', bright: '#FFF7CC', glow: 'rgba(245, 196, 81, 0.58)', particles: ['#F5C451', '#FFF7CC', '#10B981', '#FFFFFF'] },
  diamond: { main: '#38BDF8', bright: '#E0F2FE', glow: 'rgba(56, 189, 248, 0.62)', particles: ['#38BDF8', '#67E8F9', '#E0F2FE', '#FFFFFF'] },
  master:  { main: '#FF3B5C', bright: '#FDE047', glow: 'rgba(255, 59, 92, 0.64)', particles: ['#FDE047', '#FF3B5C', '#F59E0B', '#FFFBEB'] },
};

/**
 * Plays the full-screen Rank-Up Promotion Ceremony with:
 * - Phase 1: Old rank crest charging up with rising fanfare swell
 * - Phase 2: Impact flash, shockwaves, radial embers, new luxury crest slam-in & heroic fanfare
 * - Optional preview mode with switcher pills to preview all 4 rank promotions
 */
export function triggerRankUpCeremony({ fromTier, toTier, stars = 15, isPreview = false } = {}) {
  document.querySelectorAll('.vfx-rankup-overlay').forEach((n) => n.remove());

  const targetTier = toTier || RANK_TIERS[1];
  const targetIdx = RANK_TIERS.findIndex((t) => t.id === targetTier.id);
  const prevTier = fromTier || RANK_TIERS[Math.max(0, targetIdx - 1)] || RANK_TIERS[0];
  const palette = TIER_VFX_PALETTE[targetTier.id] || TIER_VFX_PALETTE.gold;

  const overlay = document.createElement('div');
  overlay.className = 'vfx-rankup-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `Naik peringkat ke ${targetTier.name}`);
  overlay.style.setProperty('--ru-main', palette.main);
  overlay.style.setProperty('--ru-bright', palette.bright);
  overlay.style.setProperty('--ru-glow', palette.glow);

  // Build safely via DOM nodes (zero untrusted innerHTML interpolation!)
  const backdrop = document.createElement('div');
  backdrop.className = 'vfx-rankup__backdrop';

  const rays = document.createElement('div');
  rays.className = 'vfx-rankup__rays';

  const flash = document.createElement('div');
  flash.className = 'vfx-rankup__flash';

  const card = document.createElement('div');
  card.className = 'vfx-rankup__stage';

  const eyebrow = document.createElement('div');
  eyebrow.className = 'vfx-rankup__eyebrow';
  eyebrow.textContent = isPreview ? 'PREVIEW NAIK PERINGKAT' : 'NAIK PERINGKAT';

  const crestBox = document.createElement('div');
  crestBox.className = 'vfx-rankup__crest-box';

  const ringOuter = document.createElement('div');
  ringOuter.className = 'vfx-rankup__ring vfx-rankup__ring--outer';
  const ringInner = document.createElement('div');
  ringInner.className = 'vfx-rankup__ring vfx-rankup__ring--inner';
  const crestGlow = document.createElement('div');
  crestGlow.className = 'vfx-rankup__crest-glow';

  const crestImg = document.createElement('img');
  crestImg.className = 'vfx-rankup__crest-img vfx-rankup__crest-img--charging';
  crestImg.src = getRankEmblemUrl(prevTier.id);
  crestImg.alt = prevTier.name;
  crestImg.draggable = false;

  crestBox.append(ringOuter, ringInner, crestGlow, crestImg);

  const titleEl = document.createElement('h2');
  titleEl.className = 'vfx-rankup__title';
  titleEl.textContent = prevTier.name;

  const subEl = document.createElement('div');
  subEl.className = 'vfx-rankup__sub';
  subEl.textContent = 'Mempromosikan peringkat...';

  const starPill = document.createElement('div');
  starPill.className = 'vfx-rankup__stars';
  starPill.textContent = `★ ${formatNumber(stars)} Bintang`;

  const actions = document.createElement('div');
  actions.className = 'vfx-rankup__actions';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn--primary btn--lg vfx-rankup__btn';
  closeBtn.textContent = isPreview ? 'Tutup preview' : 'Lanjutkan';

  const timers = [];
  const cleanup = () => {
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', onKey);
    overlay.classList.add('vfx-rankup-overlay--closing');
    setTimeout(() => overlay.remove(), 260);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') cleanup();
  };
  closeBtn.addEventListener('click', cleanup);
  backdrop.addEventListener('click', cleanup);
  window.addEventListener('keydown', onKey);
  actions.appendChild(closeBtn);

  // If preview mode, include quick tier switcher buttons so user can preview any rank promotion
  if (isPreview) {
    const switcher = document.createElement('div');
    switcher.className = 'vfx-rankup__switcher';
    RANK_TIERS.slice(1).forEach((t, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vfx-rankup__pill${t.id === targetTier.id ? ' vfx-rankup__pill--active' : ''}`;
      btn.textContent = t.name;
      btn.addEventListener('click', () => {
        timers.forEach(clearTimeout);
        window.removeEventListener('keydown', onKey);
        triggerRankUpCeremony({
          fromTier: RANK_TIERS[idx],
          toTier: t,
          stars: t.minStars,
          isPreview: true,
        });
      });
      switcher.appendChild(btn);
    });
    actions.appendChild(switcher);
  }

  card.append(eyebrow, crestBox, titleEl, subEl, starPill, actions);
  overlay.append(backdrop, rays, flash, card);
  document.body.appendChild(overlay);

  // Trigger heroic Rank-Up fanfare audio immediately
  sfx.rankUp(targetTier.id);

  // Phase 2 (at 620ms): Impact promotion reveal!
  timers.push(setTimeout(() => {
    if (!overlay.isConnected) return;
    overlay.classList.add('vfx-rankup-overlay--promoted');
    crestImg.src = getRankEmblemUrl(targetTier.id);
    crestImg.alt = targetTier.name;
    crestImg.classList.remove('vfx-rankup__crest-img--charging');
    void crestImg.offsetWidth;
    crestImg.classList.add('vfx-rankup__crest-img--revealed');

    titleEl.textContent = targetTier.name;
    subEl.textContent = `${prevTier.name} → ${targetTier.name}`;

    // Radial shockwaves + golden/tier embers from crest center
    const rect = crestBox.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    spawnShockwave(cx, cy, 'gold', true);
    timers.push(setTimeout(() => spawnShockwave(cx, cy, 'ok', true), 120));
    spawnRadialBurst(cx, cy, palette.particles, 32, 1.85);
    spawnEdgeNeon('ok', true);
  }, 620));
}
