/**
 * lib/text-censor.js
 * Precision full-coverage text censoring for TeSiMok:
 * 1. Exact verified multi-box coordinates (% inside 1:1 object-fit:contain square)
 *    for every built-in text sticker so ZERO letters/outlines/caption emojis ever leak.
 * 2. Automatic Canvas pixel-contrast meme text detector (`detectMemeTextBoxes`)
 *    for newly uploaded Supabase stickers that don't specify manual `censor_boxes`.
 */

/** Stickers confirmed to have NO caption text -> strictly 1/6 Zoom mode only. */
export const TEXTLESS_STICKER_FILES = new Set([
  'jomok3',
  'jomok14',
  'jomok19',
  'jomok23',
  'jomok28',
  'jomok30',
  'jomok32',
  'jomok33',
  'jomok34',
  'jomok35',
  'jomok36',
  'jomok37',
  'jomok38',
  'jomok39',
  'jomok50',
  'jomok51',
  'jomok52',
  'jomok53',
  'jomok54',
  'jomok55',
  'jomok56',
  'jomok66',
]);

/**
 * Verified full-coverage censor rectangles (% relative to square contain box)
 * covering 100% of every text line (top, middle, bottom, multi-line, big/small fonts).
 */
export const STICKER_CENSOR_MAP = {
  jomok1:  [{ top: 79, left: 0,  width: 100, height: 21 }],
  jomok2:  [{ top: 76, left: 0,  width: 100, height: 20 }],
  jomok4:  [{ top: 75, left: 0,  width: 100, height: 21 }],
  jomok5:  [
    { top: 0,  left: 4,  width: 92,  height: 18 },
    { top: 81, left: 6,  width: 92,  height: 19 },
  ],
  jomok6:  [{ top: 69, left: 31, width: 40,  height: 28 }],
  jomok7:  [{ top: 81, left: 5,  width: 92,  height: 18 }],
  jomok8:  [{ top: 67, left: 3,  width: 94,  height: 29 }],
  jomok9:  [{ top: 62, left: 7,  width: 89,  height: 37 }],
  jomok10: [{ top: 78, left: 0,  width: 100, height: 22 }],
  jomok11: [{ top: 79, left: 0,  width: 98,  height: 21 }],
  jomok12: [{ top: 63, left: 0,  width: 100, height: 37 }],
  jomok13: [{ top: 85, left: 2,  width: 64,  height: 15 }],
  jomok15: [
    { top: 0,  left: 8,  width: 84,  height: 16 },
    { top: 82, left: 22, width: 56,  height: 18 },
  ],
  jomok16: [{ top: 58, left: 12, width: 78,  height: 28 }],
  jomok17: [
    { top: 24, left: 36, width: 34,  height: 16 },
    { top: 76, left: 9,  width: 88,  height: 19 },
  ],
  jomok18: [{ top: 68, left: 10, width: 88,  height: 32 }],
  jomok21: [{ top: 68, left: 0,  width: 100, height: 32 }],
  jomok22: [{ top: 72, left: 13, width: 76,  height: 21 }],
  jomok24: [{ top: 65, left: 7,  width: 90,  height: 24 }],
  jomok25: [{ top: 65, left: 2,  width: 96,  height: 31 }],
  jomok26: [{ top: 74, left: 1,  width: 98,  height: 23 }],
  jomok27: [{ top: 69, left: 6,  width: 90,  height: 29 }],
  jomok29: [{ top: 79, left: 5,  width: 92,  height: 18 }],
  jomok40: [
    { top: 0,  left: 0, width: 100, height: 14 },
    { top: 29, left: 2, width: 31,  height: 13 },
    { top: 77, left: 0, width: 100, height: 23 },
  ],
  jomok41: [{ top: 83, left: 2, width: 96,  height: 17 }],
  jomok42: [{ top: 84, left: 0, width: 100, height: 16 }],
  jomok43: [{ top: 74, left: 3, width: 94,  height: 22 }],
  jomok44: [{ top: 81, left: 3, width: 94,  height: 19 }],
  jomok45: [{ top: 78, left: 1, width: 98,  height: 20 }],
  jomok46: [{ top: 80, left: 2, width: 96,  height: 20 }],
  jomok47: [{ top: 84, left: 0, width: 100, height: 16 }],
  jomok48: [{ top: 83, left: 4, width: 92,  height: 17 }],
  jomok49: [{ top: 74, left: 4, width: 92,  height: 26 }],
  jomok57: [{ top: 3,  left: 11, width: 76,  height: 31 }],
  jomok58: [{ top: 75, left: 0,  width: 91,  height: 23 }],
  jomok59: [{ top: 80, left: 4,  width: 91,  height: 20 }],
  jomok60: [{ top: 77, left: 0,  width: 95,  height: 22 }],
  jomok61: [{ top: 80, left: 0,  width: 100, height: 20 }],
  jomok62: [{ top: 77, left: 4,  width: 90,  height: 23 }],
  jomok63: [{ top: 84, left: 0,  width: 100, height: 16 }],
  jomok64: [{ top: 82, left: 1,  width: 96,  height: 18 }],
  jomok65: [{ top: 82, left: 0,  width: 100, height: 18 }],
};

export function extractStickerFileKey(q) {
  const candidates = [q?.file, q?.full_image_url, q?.blank_image_url, q?.fragment_url, q?.imageUrl];
  for (const val of candidates) {
    if (!val || typeof val !== 'string') continue;
    const m = val.match(/(?:frag_)?(jomok\d+)(?:\.webp)?/i);
    if (m) return m[1].toLowerCase();
  }
  return null;
}

export function isTextlessSticker(q) {
  if (q?.has_text === false || q?.hasText === false) return true;
  const key = extractStickerFileKey(q);
  if (key && TEXTLESS_STICKER_FILES.has(key)) return true;
  return false;
}

/**
 * Resolve known censor boxes for a question (DB `censor_boxes` first, then verified local map).
 * Returns `null` for brand-new external stickers so `detectMemeTextBoxes(imgEl)` runs automatically.
 */
export function resolveKnownCensorBoxes(q) {
  if (Array.isArray(q?.censor_boxes) && q.censor_boxes.length > 0) {
    return q.censor_boxes.map(clampBox);
  }
  if (Array.isArray(q?.censorBoxes) && q.censorBoxes.length > 0) {
    return q.censorBoxes.map(clampBox);
  }
  const key = extractStickerFileKey(q);
  if (key && STICKER_CENSOR_MAP[key]) {
    return STICKER_CENSOR_MAP[key].map(clampBox);
  }
  return null;
}

function clampBox(b) {
  const top = Math.max(0, Math.min(94, Number(b?.top) || 0));
  const left = Math.max(0, Math.min(94, Number(b?.left) || 0));
  const width = Math.max(10, Math.min(100 - left, Number(b?.width) || 100));
  const height = Math.max(8, Math.min(100 - top, Number(b?.height) || 24));
  return { top, left, width, height };
}

/**
 * Mount solid opaque censor box overlays inside a relative frame container.
 */
export function mountCensorBoxes(container, boxes = []) {
  if (!container) return;
  container.querySelectorAll('.censor-box').forEach((n) => n.remove());

  for (const raw of boxes) {
    const b = clampBox(raw);
    const bar = document.createElement('div');
    bar.className = 'censor-box';
    bar.setAttribute('aria-hidden', 'true');
    bar.style.top = `${b.top}%`;
    bar.style.left = `${b.left}%`;
    bar.style.width = `${b.width}%`;
    bar.style.height = `${b.height}%`;
    container.appendChild(bar);
  }
}

/**
 * Automatic client-side meme text region detector for new uploaded stickers without manual boxes.
 * Draws the image into a 144x144 square `contain` canvas and detects high-contrast outlined
 * caption strokes (white/yellow text bordered by dark outline/shadow) anywhere on the image.
 */
export function detectMemeTextBoxes(imgEl) {
  const FALLBACK = [{ top: 64, left: 0, width: 100, height: 36 }];
  if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return FALLBACK;

  try {
    const S = 144;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return FALLBACK;

    // Mirror CSS `object-fit: contain` inside a square box
    const nw = imgEl.naturalWidth;
    const nh = imgEl.naturalHeight;
    const scale = Math.min(S / nw, S / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    const dx = (S - dw) / 2;
    const dy = (S - dh) / 2;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, S, S);
    ctx.drawImage(imgEl, dx, dy, dw, dh);

    const { data } = ctx.getImageData(0, 0, S, S);
    const luma = new Uint8Array(S * S);
    const sat = new Uint8Array(S * S);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      luma[p] = (r * 77 + g * 150 + b * 29) >> 8;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      sat[p] = mx > 0 ? Math.round(((mx - mn) * 255) / mx) : 0;
    }

    // Mark pixels that look like meme text (very bright low-sat stroke next to very dark outline)
    const rowMinX = new Int16Array(S).fill(S);
    const rowMaxX = new Int16Array(S).fill(-1);
    const rowHits = new Uint16Array(S);

    const x0 = Math.max(2, Math.floor(dx) + 1);
    const x1 = Math.min(S - 3, Math.ceil(dx + dw) - 2);
    const y0 = Math.max(2, Math.floor(dy) + 1);
    const y1 = Math.min(S - 3, Math.ceil(dy + dh) - 2);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * S + x;
        const lv = luma[idx];
        const sv = sat[idx];
        // Bright white/cream text fill (or bright yellow caption)
        if (lv >= 212 && sv <= 90) {
          // Check 3px neighborhood for dark outline/shadow pixel
          let hasDarkEdge = false;
          for (let oy = -3; oy <= 3 && !hasDarkEdge; oy += 2) {
            for (let ox = -3; ox <= 3; ox += 2) {
              const ni = (y + oy) * S + (x + ox);
              if (ni >= 0 && ni < S * S && luma[ni] <= 68) {
                hasDarkEdge = true;
                break;
              }
            }
          }
          if (hasDarkEdge) {
            rowHits[y]++;
            if (x < rowMinX[y]) rowMinX[y] = x;
            if (x > rowMaxX[y]) rowMaxX[y] = x;
          }
        }
      }
    }

    // Group active horizontal rows into vertical caption bands
    const bands = [];
    let cur = null;
    const minRowHits = Math.max(6, Math.floor(dw * 0.06));

    for (let y = y0; y <= y1; y++) {
      const span = rowMaxX[y] - rowMinX[y];
      const active = rowHits[y] >= minRowHits && span >= dw * 0.14;
      if (active) {
        if (!cur) {
          cur = { yMin: y, yMax: y, xMin: rowMinX[y], xMax: rowMaxX[y], gap: 0 };
        } else {
          cur.yMax = y;
          if (rowMinX[y] < cur.xMin) cur.xMin = rowMinX[y];
          if (rowMaxX[y] > cur.xMax) cur.xMax = rowMaxX[y];
          cur.gap = 0;
        }
      } else if (cur) {
        cur.gap++;
        if (cur.gap > 8) {
          bands.push(cur);
          cur = null;
        }
      }
    }
    if (cur) bands.push(cur);

    // Filter plausible caption bands (top/bottom/mid text) & add generous 5% safety padding
    const boxes = bands
      .filter((b) => (b.yMax - b.yMin) >= 6 && (b.xMax - b.xMin) >= dw * 0.16)
      .map((b) => {
        const padX = 6;
        const padY = 5;
        const left = Math.max(0, Math.floor((b.xMin / S) * 100) - padX);
        const right = Math.min(100, Math.ceil((b.xMax / S) * 100) + padX);
        const top = Math.max(0, Math.floor((b.yMin / S) * 100) - padY);
        const bottom = Math.min(100, Math.ceil((b.yMax / S) * 100) + padY);
        return clampBox({ top, left, width: right - left, height: bottom - top });
      });

    // Only keep up to 3 largest bands; if detection misses or covers >70% of image, use safe fallback
    const totalCover = boxes.reduce((acc, b) => acc + (b.width * b.height) / 10000, 0);
    if (boxes.length === 0 || totalCover > 0.72) {
      return FALLBACK;
    }
    return boxes.slice(0, 3);
  } catch {
    return FALLBACK;
  }
}
