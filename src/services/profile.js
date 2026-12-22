/**
 * services/profile.js
 * Profile reads, mutations, life regen, and avatar upload (Supabase Storage + local fallback).
 */
import { supabase, rpc, getSession, signInAnonymouslyAsGuest } from './supabase.js';
import { LIFE_REGEN_MS, MAX_LIVES } from '../config/game.js';
import {
  getLocalStore,
  updateLocalProfile,
  loadGuestProfileSnapshot,
  saveGuestProfileSnapshot,
  mergeGuestStats,
  getOrCreateGuestIdentity,
} from './fallback-data.js';
import { sanitizeProfilePatch, validateAvatarFile } from '../lib/security.js';

let storageBucketUnavailable = false;

// ============================================================
// Reads
// ============================================================

export async function fetchProfile(passedUser = null) {
  const isLocalGuestId = Boolean(passedUser?.id && String(passedUser.id).startsWith('guest-'));

  if (!isLocalGuestId) {
    try {
      const data = await Promise.race([
        rpc('get_profile'),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1800)),
      ]);
      if (data) return normalizeProfile(data);
    } catch {
      try {
        const user = passedUser || (await supabase.auth.getUser().catch(() => ({})))?.data?.user;
        if (user && !String(user.id || '').startsWith('guest-')) {
          const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
          if (!error && data) return normalizeProfile(data);
        }
      } catch {}
    }
  }

  try {
    const user = passedUser || (await supabase.auth.getUser().catch(() => ({})))?.data?.user;
    if (user) {
      const store = getLocalStore();
      const guestSnap = isLocalGuestId || user.is_anonymous || user.is_guest ? loadGuestProfileSnapshot() : null;
      const base = guestSnap ? mergeGuestStats(store.profile, guestSnap) : store.profile;
      return normalizeProfile({
        ...base,
        id: user.id,
        email: user.email || null,
        display_name: base?.display_name && base.display_name !== 'Pemain'
          ? base.display_name
          : (user.user_metadata?.display_name || user.email?.split('@')[0] || 'Pemain'),
        avatar_emoji: base?.avatar_emoji || user.user_metadata?.avatar_emoji || 'preset:shades',
        avatar_url: base?.avatar_url || user.user_metadata?.avatar_url || null,
        is_guest: Boolean(isLocalGuestId || user.is_anonymous || user.is_guest || base?.is_guest),
      });
    }
  } catch {}

  return null;
}

export async function fetchPublicProfile(userId) {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_emoji, avatar_url, rating, ranked_wins, ranked_losses, total_stars')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) return data;
  } catch {}

  return getLocalStore().profile;
}

export async function fetchProfilesMap(userIds = []) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return {};

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_emoji, avatar_url, rank_stars, rating')
      .in('id', unique);

    if (!error && data) {
      return Object.fromEntries(data.map((p) => [p.id, p]));
    }
  } catch {}

  return {};
}

// ============================================================
// Life regeneration
// ============================================================

export function computeLifeState(profile) {
  if (!profile) {
    return { lives: MAX_LIVES, maxLives: MAX_LIVES, msToNext: 0, isFull: true, progress: 1 };
  }

  const maxLives = profile.max_lives || MAX_LIVES;
  let lives = profile.lives ?? maxLives;
  let msToNext = 0;

  if (lives >= maxLives) {
    return { lives: maxLives, maxLives, msToNext: 0, isFull: true, progress: 1 };
  }

  const elapsed = Date.now() - new Date(profile.life_regen_at || Date.now()).getTime();
  const remainder = Math.max(0, elapsed) % LIFE_REGEN_MS;
  msToNext = LIFE_REGEN_MS - remainder;

  const gained = Math.floor(Math.max(0, elapsed) / LIFE_REGEN_MS);
  lives = Math.min(maxLives, lives + Math.max(0, gained));

  return {
    lives,
    maxLives,
    msToNext: lives >= maxLives ? 0 : msToNext,
    isFull: lives >= maxLives,
    progress: lives / maxLives,
  };
}

// ============================================================
// Avatar Upload (Resize 256x256 square + Supabase Storage `avatars` bucket)
// ============================================================

/**
 * Compress & center-crop a gallery image into a crisp 256x256 square,
 * upload to Supabase Storage `avatars` bucket, and fall back gracefully
 * to a compact Data URL if Storage isn't configured yet.
 * @param {File} file
 * @returns {Promise<{ url: string, storedInCloud: boolean }>}
 */
export async function uploadProfileAvatar(file) {
  await validateAvatarFile(file, 12 * 1024 * 1024);

  const { blob, dataUrl } = await compressAvatarImage(file, 256);

  if (!storageBucketUnavailable) {
    try {
      const session = await Promise.race([
        getSession(),
        new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
      ]);
      const user = session?.user;
      if (user) {
        const ext = blob?.type === 'image/jpeg' ? 'jpg' : 'webp';
        const path = `${user.id}/avatar_${Date.now()}.${ext}`;
        const { error: uploadErr } = await Promise.race([
          supabase.storage
            .from('avatars')
            .upload(path, blob, {
              contentType: blob?.type || 'image/jpeg',
              upsert: true,
            }),
          new Promise((resolve) => setTimeout(() => resolve({ error: new Error('timeout') }), 3000)),
        ]);

        if (!uploadErr) {
          const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
          if (pub?.publicUrl) {
            return { url: pub.publicUrl, storedInCloud: true };
          }
        } else if (String(uploadErr.message || '').toLowerCase().includes('bucket not found')) {
          storageBucketUnavailable = true;
        }
      }
    } catch (err) {
      console.warn('[profile] Supabase Storage upload fallback to compact data URL:', err.message);
    }
  }

  return { url: dataUrl, storedInCloud: false };
}

function compressAvatarImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung browser. Gunakan JPG, PNG, atau WebP.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        // Fill clean backdrop before drawing (for transparent PNGs converted to JPEG)
        ctx.fillStyle = '#181715';
        ctx.fillRect(0, 0, size, size);

        // Center-crop square
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

        // Prefer WebP; fall back to compact JPEG (never huge uncompressed PNG!)
        let mime = 'image/webp';
        let quality = 0.82;
        let dataUrl = canvas.toDataURL(mime, quality);
        if (!dataUrl.startsWith('data:image/webp')) {
          mime = 'image/jpeg';
          dataUrl = canvas.toDataURL(mime, quality);
        }
        // Guarantee compact payload (< 120 KB) for fast DB sync & Donation leaderboard rendering
        if (dataUrl.length > 120_000) {
          quality = 0.66;
          dataUrl = canvas.toDataURL(mime, quality);
        }

        canvas.toBlob(
          (blob) => {
            if (!blob || blob.type === 'image/png') {
              canvas.toBlob((jpgBlob) => {
                resolve({ blob: jpgBlob, dataUrl: canvas.toDataURL('image/jpeg', quality) });
              }, 'image/jpeg', quality);
              return;
            }
            resolve({ blob, dataUrl });
          },
          mime,
          quality,
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================
// Mutations
// ============================================================

export async function spendLife() {
  try {
    const data = await rpc('spend_life', { p_user: await currentUserId() });
    if (data) return normalizeProfile(data);
  } catch {}

  const store = getLocalStore();
  const currentLives = store.profile.lives ?? MAX_LIVES;
  const newLives = Math.max(0, currentLives - 1);
  const updated = updateLocalProfile({
    lives: newLives,
    life_regen_at: newLives < MAX_LIVES ? new Date().toISOString() : store.profile.life_regen_at,
  });
  return normalizeProfile(updated);
}

export async function refillLivesServer() {
  try {
    const data = await rpc('refill_lives', { p_user: await currentUserId() });
    if (data) return normalizeProfile(data);
  } catch {}

  return normalizeProfile(updateLocalProfile({ lives: MAX_LIVES }));
}

export async function claimDailyReward() {
  try {
    const data = await rpc('claim_daily_reward');
    if (data) return data;
  } catch {}

  const store = getLocalStore();
  const today = new Date().toISOString().slice(0, 10);
  const streak = ((store.profile.daily_streak || 0) % 5) + 1;

  const updated = updateLocalProfile({
    daily_streak: streak,
    last_daily_claim: today,
    lives: Math.min(MAX_LIVES, (store.profile.lives ?? MAX_LIVES) + 1),
    answer_keys: (store.profile.answer_keys || 0) + 1,
    coins: (store.profile.coins || 0) + 100,
  });

  return {
    success: true,
    streak,
    reward: { lives: 1, keys: 1, coins: 100 },
    profile: normalizeProfile(updated),
  };
}

export async function purchaseWithCoins(sku, coinCost) {
  const store = getLocalStore();
  const currentCoins = store.profile.coins ?? 0;
  if (currentCoins < coinCost) {
    throw new Error('Koin kamu tidak cukup. Mainkan Stage atau Mode Stiker untuk mengumpulkan koin!');
  }

  const patch = { coins: currentCoins - coinCost };
  if (sku === 'lives_refill') {
    patch.lives = MAX_LIVES;
  } else if (sku === 'keys_pack_5') {
    patch.answer_keys = (store.profile.answer_keys || 0) + 5;
  }

  const updated = await updateProfile(patch);
  return { success: true, sku, profile: updated };
}

export async function updateProfile(patch) {
  // Security: enforce strict property-level allowlist (blocks client tampering of stars/scores/coins)
  const safePatch = sanitizeProfilePatch(patch);
  if (Object.keys(safePatch).length === 0) {
    return normalizeProfile(getLocalStore().profile);
  }

  // Always update local cache immediately for instant UI responsiveness
  const localUpdated = updateLocalProfile(safePatch);
  const wasGuest = Boolean(localUpdated?.is_guest || String(localUpdated?.display_name || '').startsWith('Guest#'));

  try {
    let session = await Promise.race([
      getSession(),
      new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);

    // If a Guest lacks an active Supabase session, silently restore/create an Anonymous session so avatar_url syncs to Supabase!
    if (!session?.user && wasGuest) {
      const guest = getOrCreateGuestIdentity();
      const res = await Promise.race([
        signInAnonymouslyAsGuest(
          safePatch.display_name || localUpdated?.display_name || guest.display_name,
          safePatch.avatar_emoji || localUpdated?.avatar_emoji || guest.avatar_emoji,
        ),
        new Promise((resolve) => setTimeout(() => resolve({ data: null }), 4500)),
      ]);
      if (res?.data?.session?.user) {
        session = res.data.session;
      }
    }

    const userId = session?.user?.id || await currentUserId();
    const upsertRow = {
      id: userId,
      display_name: safePatch.display_name || localUpdated?.display_name || 'Pemain',
      avatar_emoji: safePatch.avatar_emoji || localUpdated?.avatar_emoji || 'preset:shades',
      ...safePatch,
    };

    const { data, error } = await Promise.race([
      supabase
        .from('profiles')
        .upsert(upsertRow, { onConflict: 'id' })
        .select()
        .single(),
      new Promise((resolve) => setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 4500)),
    ]);

    if (!error && data) {
      const merged = updateLocalProfile({
        ...data,
        is_guest: Boolean(wasGuest || session?.user?.is_anonymous),
      });
      saveGuestProfileSnapshot(merged);
      return normalizeProfile(merged);
    }
  } catch (err) {
    console.warn('[profile] Supabase update fallback:', err.message);
  }

  return normalizeProfile(localUpdated);
}

export async function buySticker(stickerId) {
  try {
    await rpc('purchase_sticker', { p_sticker_id: stickerId });
  } catch {}
  return fetchProfile();
}

export async function fetchOwnedStickerIds() {
  try {
    const userId = await currentUserId();
    const { data, error } = await supabase
      .from('user_stickers')
      .select('sticker_id')
      .eq('user_id', userId);
    if (!error && data) return data.map((r) => r.sticker_id);
  } catch {}
  return getLocalStore().ownedStickers || [];
}

export async function currentUserId() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Kamu harus masuk terlebih dahulu.');
  return user.id;
}

function normalizeProfile(row) {
  if (!row) return null;
  return {
    ...row,
    max_lives: row.max_lives || MAX_LIVES,
    avatar_url: row.avatar_url || null,
  };
}
