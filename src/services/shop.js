/**
 * services/shop.js
 * Clean coin-based shop service (Premium Pass & intrusive ads removed).
 */
import { supabase } from './supabase.js';
import { purchaseWithCoins } from './profile.js';
import { DEFAULT_SHOP_ITEMS, getLocalStore } from './fallback-data.js';

export async function fetchShopItems() {
  return DEFAULT_SHOP_ITEMS;
}

export async function fetchStickerCatalogue() {
  try {
    const { data, error } = await supabase
      .from('stickers')
      .select('*')
      .order('sort_order');
    if (!error && data && data.length > 0) return data;
  } catch {}

  return [
    { id: 'hai', emoji: '👋', name: 'Hai Suki', price_coins: 0, rarity: 'common' },
    { id: 'lucu', emoji: '😐', name: 'Dikira Lucu', price_coins: 0, rarity: 'common' },
    { id: 'sigma', emoji: '😎', name: 'Sigma Asli', price_coins: 100, rarity: 'rare' },
    { id: 'mahkota', emoji: '👑', name: 'Raja TeSiMok', price_coins: 200, rarity: 'epic' },
  ];
}

export async function fetchOwnedStickers() {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data, error } = await supabase
        .from('user_stickers')
        .select('sticker_id')
        .eq('user_id', user.id);
      if (!error && data) return data.map((r) => r.sticker_id);
    }
  } catch {}
  return getLocalStore().ownedStickers || ['hai', 'lucu'];
}

export async function buyWithCoins(sku, coinCost) {
  return purchaseWithCoins(sku, coinCost);
}
