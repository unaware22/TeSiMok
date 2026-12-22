/**
 * lib/security.js
 * Central client-side security controls derived from the Cloudflare security-audit review:
 * - Strict URL scheme & raster data-URI validation (blocks javascript:, data:image/svg+xml, http:)
 * - Magic-byte image file verification (prevents MIME/extension spoofing on avatar uploads)
 * - Input sanitization (strips control chars, bidi overrides, excess length)
 * - Explicit property allowlist for profile updates (prevents client-side mass assignment)
 * - Lightweight client-side action rate limiting
 */

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
]);
const SAFE_RASTER_DATA_URI = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Validate an avatar / media URL before assigning it to an <img src>.
 * Allows ONLY:
 * - https:// URLs (never javascript:, vbscript:, file:, or insecure http://)
 * - strict base64 raster data URIs (webp/png/jpeg, <= 250KB; explicitly rejects data:image/svg+xml)
 * - safe same-origin static paths (excluding legacy /stickers/ & /brand/ for user avatars)
 */
export function sanitizeAvatarUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 300000) return null;

  if (trimmed.startsWith('/stickers/') || trimmed.startsWith('/brand/')) {
    return null;
  }

  if (trimmed.startsWith('data:')) {
    return SAFE_RASTER_DATA_URI.test(trimmed) ? trimmed : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Validate external navigation URLs (e.g. Tako.id donation link) against an explicit HTTPS allowlist.
 */
export function sanitizeExternalUrl(url, allowedHosts = ['tako.id']) {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const ok = allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
    return ok ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Sanitize user-entered display names (strips control chars & bidi spoofing, caps length).
 */
export function sanitizeDisplayName(raw, fallback = 'Pemain') {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(CONTROL_CHARS_RE, '').replace(/\s+/g, ' ').trim().slice(0, 32);
  return clean || fallback;
}

/**
 * Sanitize free-text messages (e.g. donation notes).
 */
export function sanitizeMessage(raw, maxLen = 140) {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL_CHARS_RE, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Property-level write allowlist for user-initiated profile edits.
 * Strips any protected competitive or currency fields (rank_stars, rating, scores, wins, coins).
 */
const ALLOWED_PROFILE_FIELDS = new Set([
  'display_name',
  'avatar_url',
  'avatar_emoji',
  'sound_enabled',
]);

export function sanitizeProfilePatch(patch = {}) {
  const safe = {};
  if (!patch || typeof patch !== 'object') return safe;

  for (const [key, val] of Object.entries(patch)) {
    if (!ALLOWED_PROFILE_FIELDS.has(key)) continue;

    if (key === 'display_name') {
      safe.display_name = sanitizeDisplayName(val);
    } else if (key === 'avatar_url') {
      safe.avatar_url = val === null ? null : sanitizeAvatarUrl(val);
    } else if (key === 'avatar_emoji') {
      if (typeof val === 'string') {
        safe.avatar_emoji = val.replace(CONTROL_CHARS_RE, '').trim().slice(0, 32) || 'preset:shades';
      }
    } else if (key === 'sound_enabled') {
      safe.sound_enabled = Boolean(val);
    }
  }
  return safe;
}

/**
 * Inspect file MIME allowlist, size limit, AND magic bytes (header signature)
 * to block spoofed SVG/HTML/script files masquerading as images.
 */
export async function validateAvatarFile(file, maxBytes = 12 * 1024 * 1024) {
  if (!file || !(file instanceof Blob)) {
    throw new Error('Pilih file gambar yang valid (JPG, PNG, atau WebP).');
  }
  const mime = String(file.type || '').toLowerCase().trim();
  if (mime === 'image/svg+xml' || mime.startsWith('text/') || (mime && !ALLOWED_IMAGE_MIMES.has(mime))) {
    throw new Error('Format harus JPG, PNG, atau WebP (SVG/HTML tidak diizinkan).');
  }
  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error('Ukuran gambar maksimal 12 MB.');
  }

  const headerBuf = await file.slice(0, 64).arrayBuffer();
  const b = new Uint8Array(headerBuf);
  const headText = new TextDecoder('ascii', { fatal: false }).decode(b).toLowerCase();
  if (headText.includes('<svg') || headText.includes('<html') || headText.includes('<script') || headText.includes('<!doctype')) {
    throw new Error('File SVG/HTML tidak diizinkan untuk foto profil.');
  }

  const isJpeg = b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
  const isPng = b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47
    && b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A;
  const isWebp = b.length >= 12
    && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  const isGif = b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38;
  // ISO BMFF container (HEIC / HEIF / AVIF): bytes 4..7 == 'ftyp'
  const isIsoBmff = b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70;

  if (!isJpeg && !isPng && !isWebp && !isGif && !isIsoBmff) {
    throw new Error('Isi file bukan gambar JPG, PNG, atau WebP yang valid.');
  }
  return true;
}

/**
 * Simple in-memory action rate limiter to deter rapid button spam / flood abuse.
 */
const rateBuckets = new Map();

export function checkRateLimit(actionKey, { maxHits = 5, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const hits = (rateBuckets.get(actionKey) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxHits) {
    return false;
  }
  hits.push(now);
  rateBuckets.set(actionKey, hits);
  return true;
}
