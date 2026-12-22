# TeSiMok Threat Model (Draft)

Generated using the Cloudflare `security-audit` skill methodology.

## System Summary
- **Client**: Vanilla JS + Vite SPA (`index.html`, `src/`), hosted on static CDN (Cloudflare Pages / Vercel / Netlify).
- **Backend / Auth / Storage**: Supabase (Postgres with RLS, Supabase Auth JWT/OAuth, Supabase Realtime 1v1 duels, Supabase Storage buckets `avatars` and `stickers-media`).
- **External Integration**: Tako.id donation redirect (`https://tako.id/adityanl`).

## Trust Boundaries & Attacker Assumptions
1. **Unauthenticated & Authenticated Browser Players (Untrusted)**: Full control over DevTools, `localStorage`, DOM, network requests, and the public `VITE_SUPABASE_ANON_KEY`.
2. **Database Boundary (Supabase Postgres + RLS)**: Authoritative source of truth for leaderboards, `rank_stars`, survival records, and donations.
3. **Storage Boundary (`avatars` bucket)**: User-uploaded bytes served publicly to all leaderboard viewers.

## Core Security Invariants
1. **No Stored or DOM XSS**: No player-controlled display name, donation note, or avatar URL can execute script in another player's browser.
2. **No Active File Uploads**: Uploaded avatars must be strict raster images (JPG/PNG/WebP), never SVG/HTML.
3. **Protected Competitive State**: Players cannot directly overwrite `rank_stars`, `survival_best_score`, or `ranked_wins` via raw `profiles` updates.
4. **Bounded Donations**: Donation records must belong to the authenticated caller, satisfy `amount_idr = muani_count * 5000`, and be rate-limited.
5. **Clickjacking & Frame Isolation**: Production hosting serves `X-Frame-Options: DENY` and `Content-Security-Policy: ... frame-ancestors 'none'`.
