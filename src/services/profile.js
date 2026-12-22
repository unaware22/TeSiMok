/**
 * services/profile.js
 * Profile reads, mutations, life regen, and avatar upload (Supabase Storage + local fallback).
 */
import { supabase, rpc } from './supabase.js';
import { LIFE_REGEN_MS, MAX_LIVES } from '../config/game.js';
import { getLocalStore, updateLocalProfile, loadGuestProfileSnapshot, mergeGuestStats } from './fallback-data.js';
import { sanitizeProfilePatch, validateAvatarFile } from '../lib/security.js';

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
  await validateAvatarFile(file, 5 * 1024 * 1024);

  const { blob, dataUrl } = await compressAvatarImage(file, 256);

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const path = `${user.id}/avatar_${Date.now()}.webp`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(path, blob, {
          contentType: blob.type || 'image/webp',
          upsert: true,
        });

      if (!uploadErr) {
        const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
        if (pub?.publicUrl) {
          return { url: pub.publicUrl, storedInCloud: true };
        }
      }
    }
  } catch (err) {
    console.warn('[profile] Supabase Storage upload fallback to local data URL:', err.message);
  }

  return { url: dataUrl, storedInCloud: false };
}

function compressAvatarImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        // Center-crop square
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

        // Prefer WebP; if browser doesn't support WebP encoding (falls back to huge PNG), encode as compact JPEG!
        let mime = 'image/webp';
        let dataUrl = canvas.toDataURL(mime, 0.84);
        if (!dataUrl.startsWith('data:image/webp')) {
          mime = 'image/jpeg';
          dataUrl = canvas.toDataURL(mime, 0.84);
        }
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.type === 'image/png') {
              canvas.toBlob((jpgBlob) => {
                resolve({ blob: jpgBlob, dataUrl: canvas.toDataURL('image/jpeg', 0.84) });
              }, 'image/jpeg', 0.84);
              return;
            }
            resolve({ blob, dataUrl });
          },
          mime,
          0.84,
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

  try {
    const userId = await currentUserId();
    const { data, error } = await supabase
      .from('profiles')
      .update(safePatch)
      .eq('id', userId)
      .select()
      .single();

    if (!error && data) {
      updateLocalProfile(data);
      return normalizeProfile(data);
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
