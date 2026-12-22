/**
 * services/presence.js
 * Real-time online player count via Supabase Realtime Presence.
 * Uses a single lightweight shared channel (`tesimok:online`) with zero DB queries
 * and gracefully falls back to 1 (current visitor) when offline/unconfigured.
 */
import { supabase } from './supabase.js';

let onlineCount = 1;
let started = false;
let channel = null;
const listeners = new Set();

function getVisitorKey() {
  const storageKey = 'tesimok_presence_key';
  try {
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(storageKey, id);
    return id;
  } catch {
    return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function setCount(next) {
  const safe = Math.max(1, Math.floor(Number(next) || 1));
  if (safe === onlineCount) return;
  onlineCount = safe;

  // Update all mounted online counters cleanly without forcing full page re-renders
  if (typeof document !== 'undefined') {
    document.querySelectorAll('[data-online-count]').forEach((node) => {
      node.textContent = String(onlineCount);
    });
  }
  listeners.forEach((fn) => {
    try { fn(onlineCount); } catch {}
  });
}

export function getOnlineCount() {
  return onlineCount;
}

export function subscribeOnlineCount(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  fn(onlineCount);
  return () => listeners.delete(fn);
}

export function initOnlinePresence() {
  if (started || typeof window === 'undefined') return;
  started = true;

  try {
    const key = getVisitorKey();
    channel = supabase.channel('tesimok:online', {
      config: {
        presence: { key },
      },
    });

    const syncCount = () => {
      try {
        const state = channel?.presenceState?.() || {};
        const count = Object.keys(state).length;
        setCount(Math.max(1, count));
      } catch {}
    };

    channel
      .on('presence', { event: 'sync' }, syncCount)
      .on('presence', { event: 'join' }, syncCount)
      .on('presence', { event: 'leave' }, syncCount)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try {
            await channel.track({ online_at: new Date().toISOString() });
            syncCount();
          } catch {}
        }
      });

    const leave = () => {
      try { channel?.untrack?.(); } catch {}
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
  } catch {
    // Offline/fallback: keep showing 1 online
  }
}
