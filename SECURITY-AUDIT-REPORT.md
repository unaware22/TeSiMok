# TeSiMok Security Audit & Hardening Summary

Audited and hardened using the installed **Cloudflare Security Audit Skill** (`C:\Users\NCNRC\.agents\skills\security-audit\SKILL.md`).

| # | Severity | Finding | Trust Boundary | Fix Applied |
|---|---|---|---|---|
| 1 | **High** | Direct client mass-assignment / tampering of `rank_stars`, `rating`, `survival_best_score`, `ranked_wins`, and `coins` via `profiles` update | Authenticated user → Supabase `profiles` | Added strict client allowlist `sanitizeProfilePatch()` in `src/lib/security.js` & `src/services/profile.js`; added Postgres `BEFORE UPDATE` guard trigger + server-validated RPCs (`record_survival_score`, `record_ranked_match_result`) in `supabase/V4-SECURITY-HARDENING.sql`. |
| 2 | **High** | Stored XSS / Active SVG/HTML execution via `avatar_url` (`data:image/svg+xml`) and permissive `file.type.startsWith('image/')` upload check | User upload / DB `avatar_url` → Other players' browsers | Added `sanitizeAvatarUrl()` (HTTPS + strict base64 WebP/PNG/JPEG only) in `src/lib/security.js` & `src/components/shell.js`; added magic-byte verification `validateAvatarFile()`; restricted `avatars` Storage bucket MIME allowlist & 2MB cap in `supabase/V4-SECURITY-HARDENING.sql`. |
| 3 | **Medium** | Raw `innerHTML` sinks in `src/lib/dom.js` (`html` prop) and `src/lib/effects.js` (`createBadPopup`, `spawnScoreGainBurst`) | Dynamic text → DOM sink | Disabled raw `html` sink and blocked inline `on*` / `javascript:` attributes in `src/lib/dom.js`; replaced all `innerHTML` calls in `src/lib/effects.js` with pure DOM node creation + `textContent`. |
| 4 | **Medium** | Anonymous donation spoofing & flood (`WITH CHECK (auth.uid() = user_id OR user_id IS NULL)`) | Authenticated user → `public.donations` | Tightened RLS to require `auth.uid() = user_id`, added exact `amount_idr = muani_count * 5000` & length constraints + 5-per-10min Postgres trigger in `supabase/V4-SECURITY-HARDENING.sql` + client cooldown in `src/services/donation.js`. |
| 5 | **Medium** | Missing CSP, Clickjacking protection (`X-Frame-Options` / `frame-ancestors`), `nosniff`, and stale local cache after logout | Browser origin / shared device | Added CSP + Referrer policy in `index.html`; added `public/_headers`, `vercel.json`, and hardened `vite.config.js` (`sourcemap: false`, security headers); cleared `tesimok_v*` local storage on `signOut()` in `src/services/supabase.js`. |

## Owner Action Required on Supabase
Run `supabase/V4-SECURITY-HARDENING.sql` once in **Supabase Dashboard → SQL Editor** so the database-side trigger, RPCs, donation RLS, and Storage MIME restrictions take effect live on your Supabase project.
