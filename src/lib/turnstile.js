/**
 * lib/turnstile.js
 * Cloudflare Turnstile (Invisible / Managed Human Verification) integration.
 * - Activated automatically when `VITE_TURNSTILE_SITE_KEY` is configured in .env / Vercel.
 * - Zero overhead and non-blocking in local dev when no site key is configured.
 * - Respects Light / Dark mode (`document.documentElement.dataset.theme`).
 */

const SITE_KEY =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_TURNSTILE_SITE_KEY) || '';

let scriptPromise = null;

export function isTurnstileEnabled() {
  return Boolean(SITE_KEY && SITE_KEY.trim().length > 8);
}

function loadTurnstileScript() {
  if (!isTurnstileEnabled()) return Promise.resolve(false);
  if (typeof window !== 'undefined' && window.turnstile) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.turnstile));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Mount a Cloudflare Turnstile widget into `containerEl`.
 * Returns `{ getToken(), reset(), destroy() }`.
 */
export function mountTurnstile(containerEl, { onToken = null, onExpire = null } = {}) {
  let token = null;
  let widgetId = null;

  if (!isTurnstileEnabled() || !containerEl) {
    return {
      enabled: false,
      getToken: () => null,
      reset: () => {},
      destroy: () => {},
    };
  }

  loadTurnstileScript().then((ok) => {
    if (!ok || !containerEl.isConnected || !window.turnstile) return;
    const isDark = document.documentElement.dataset.theme === 'dark';
    try {
      widgetId = window.turnstile.render(containerEl, {
        sitekey: SITE_KEY.trim(),
        theme: isDark ? 'dark' : 'light',
        callback: (t) => {
          token = t;
          onToken?.(t);
        },
        'expired-callback': () => {
          token = null;
          onExpire?.();
        },
        'error-callback': () => {
          token = null;
        },
      });
    } catch {}
  });

  return {
    enabled: true,
    getToken: () => token,
    reset: () => {
      token = null;
      if (widgetId !== null && window.turnstile) {
        try { window.turnstile.reset(widgetId); } catch {}
      }
    },
    destroy: () => {
      token = null;
      if (widgetId !== null && window.turnstile) {
        try { window.turnstile.remove(widgetId); } catch {}
        widgetId = null;
      }
    },
  };
}
