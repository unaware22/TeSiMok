-- ============================================================================
-- TeSiMok v7 — Security Audit Hardening Patch (Supabase SQL Editor)
-- Fixes security finding:
--   `public.profiles.guest_client_id` was exposed via the public SELECT policy
--   on `public.profiles`, which could allow an attacker to read another guest's
--   `guest_client_id` and pass it to `sync_guest_identity()` to steal their
--   survival score / ranked stars and zero out the victim's profile!
--
-- Fix:
--   1. Move guest identity links into a strictly private table
--      `public.guest_identity_links` (RLS enabled, ZERO public/client SELECT!)
--   2. Store ONLY a SHA-256 hash of `guest_client_id` inside that private table
--   3. Update `sync_guest_identity()` to read/write ONLY the private hashed table
--   4. Drop `guest_client_id` from `public.profiles` so it is never exposed publicly!
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Private table (strictly accessible ONLY inside SECURITY DEFINER RPCs)
CREATE TABLE IF NOT EXISTS public.guest_identity_links (
  guest_hash TEXT PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.guest_identity_links ENABLE ROW LEVEL SECURITY;
-- Intentionally NO SELECT/INSERT/UPDATE/DELETE policies -> zero client exposure!

-- Migrate any existing guest_client_id values securely into hashed private links
INSERT INTO public.guest_identity_links (guest_hash, profile_id, updated_at)
SELECT
  encode(digest(guest_client_id, 'sha256'), 'hex') AS guest_hash,
  id AS profile_id,
  COALESCE(updated_at, now())
FROM public.profiles
WHERE guest_client_id IS NOT NULL AND length(btrim(guest_client_id)) >= 8
ON CONFLICT (guest_hash) DO NOTHING;

-- Remove exposed column from public.profiles
DROP INDEX IF EXISTS idx_profiles_guest_client;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS guest_client_id;

-- 2. Hardened `sync_guest_identity` (uses private hashed table; zero public leakage!)
CREATE OR REPLACE FUNCTION public.sync_guest_identity(
  p_guest_client_id TEXT,
  p_display_name TEXT,
  p_avatar_emoji TEXT DEFAULT 'preset:shades'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_hash TEXT;
  v_prev_id UUID;
  v_prev RECORD;
BEGIN
  IF v_uid IS NULL OR p_guest_client_id IS NULL OR length(btrim(p_guest_client_id)) < 16 THEN
    RETURN jsonb_build_object('synced', false);
  END IF;

  v_hash := encode(digest(btrim(p_guest_client_id), 'sha256'), 'hex');

  SELECT profile_id INTO v_prev_id
  FROM public.guest_identity_links
  WHERE guest_hash = v_hash
  FOR UPDATE;

  PERFORM set_config('app.trusted_stat_update', '1', true);

  IF v_prev_id IS NOT NULL AND v_prev_id <> v_uid THEN
    SELECT * INTO v_prev FROM public.profiles WHERE id = v_prev_id;
    IF FOUND THEN
      UPDATE public.profiles
      SET
        display_name         = COALESCE(NULLIF(btrim(p_display_name), ''), v_prev.display_name),
        avatar_emoji         = COALESCE(NULLIF(btrim(p_avatar_emoji), ''), v_prev.avatar_emoji),
        survival_best_score  = GREATEST(COALESCE(survival_best_score, 0), COALESCE(v_prev.survival_best_score, 0)),
        survival_best_rounds = GREATEST(COALESCE(survival_best_rounds, 0), COALESCE(v_prev.survival_best_rounds, 0)),
        rank_stars           = GREATEST(COALESCE(rank_stars, 0), COALESCE(v_prev.rank_stars, 0)),
        rating               = GREATEST(COALESCE(rank_stars, 0), COALESCE(v_prev.rank_stars, 0)),
        star_raising_pts     = GREATEST(COALESCE(star_raising_pts, 0), COALESCE(v_prev.star_raising_pts, 0)),
        protection_pts       = GREATEST(COALESCE(protection_pts, 0), COALESCE(v_prev.protection_pts, 0)),
        ranked_wins          = GREATEST(COALESCE(ranked_wins, 0), COALESCE(v_prev.ranked_wins, 0)),
        ranked_losses        = GREATEST(COALESCE(ranked_losses, 0), COALESCE(v_prev.ranked_losses, 0)),
        ranked_draws         = GREATEST(COALESCE(ranked_draws, 0), COALESCE(v_prev.ranked_draws, 0)),
        total_score          = GREATEST(COALESCE(total_score, 0), COALESCE(v_prev.total_score, 0))
      WHERE id = v_uid;

      UPDATE public.profiles
      SET
        survival_best_score  = 0,
        survival_best_rounds = 0,
        rank_stars           = 0,
        ranked_wins          = 0,
        ranked_losses        = 0,
        ranked_draws         = 0,
        total_score          = 0
      WHERE id = v_prev.id;
    END IF;
  END IF;

  INSERT INTO public.guest_identity_links (guest_hash, profile_id, updated_at)
  VALUES (v_hash, v_uid, now())
  ON CONFLICT (guest_hash) DO UPDATE SET profile_id = EXCLUDED.profile_id, updated_at = now();

  RETURN jsonb_build_object('synced', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_guest_identity(TEXT, TEXT, TEXT) TO authenticated;
