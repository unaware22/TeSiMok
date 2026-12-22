-- ============================================================================
-- TeSiMok v5 — Unified Cloud Leaderboard & Guest Persistence Migration
-- Paste & Run ONCE in Supabase Dashboard -> SQL Editor
--
-- Fixes:
--   1. Adds missing columns on `public.profiles`:
--      avatar_url, survival_best_score, survival_best_rounds, rank_stars,
--      star_raising_pts, protection_pts, last_ranked_at, guest_client_id
--   2. Server RPCs for Survival Leaderboard, Ranked Leaderboard, and saving
--      scores/stars for BOTH Registered Accounts & Anonymous Guest#NNNNN accounts!
--   3. Deduplicates returning Guests via `guest_client_id` so logout -> re-login
--      restores their exact stars & survival score from Supabase (zero duplicates!).
--   4. Creates `public.donations` table + `get_donation_leaderboard` RPC.
--   5. Keeps Cloudflare security-audit anti-tampering protection active.
-- ============================================================================

-- 1. Ensure all required columns exist on `public.profiles`
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS survival_best_score BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS survival_best_rounds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rank_stars INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS star_raising_pts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS protection_pts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_ranked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS guest_client_id TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_survival_best ON public.profiles (survival_best_score DESC, survival_best_rounds DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_rank_stars ON public.profiles (rank_stars DESC, ranked_wins DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_guest_client ON public.profiles (guest_client_id) WHERE guest_client_id IS NOT NULL;

-- Ensure public read & own-row insert/update policies exist so registered & anonymous guests work seamlessly
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'Profiles are publicly viewable'
  ) THEN
    CREATE POLICY "Profiles are publicly viewable"
      ON public.profiles FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'Users can insert own profile'
  ) THEN
    CREATE POLICY "Users can insert own profile"
      ON public.profiles FOR INSERT TO authenticated
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;

-- 2. Anti-Tampering Trigger (only SECURITY DEFINER RPCs may mutate competitive stats)
CREATE OR REPLACE FUNCTION public.guard_profile_protected_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.trusted_stat_update', true) IS DISTINCT FROM '1'
     AND auth.role() = 'authenticated' THEN
    NEW.rank_stars           := OLD.rank_stars;
    NEW.rating               := OLD.rating;
    NEW.star_raising_pts     := OLD.star_raising_pts;
    NEW.protection_pts       := OLD.protection_pts;
    NEW.survival_best_score  := OLD.survival_best_score;
    NEW.survival_best_rounds := OLD.survival_best_rounds;
    NEW.ranked_wins          := OLD.ranked_wins;
    NEW.ranked_losses        := OLD.ranked_losses;
    NEW.ranked_draws         := OLD.ranked_draws;
    NEW.total_score          := OLD.total_score;
    NEW.coins                := OLD.coins;
  END IF;

  IF NEW.display_name IS NOT NULL THEN
    NEW.display_name := left(btrim(regexp_replace(NEW.display_name, E'[\\x00-\\x1F\\x7F]', '', 'g')), 32);
    IF NEW.display_name = '' THEN
      NEW.display_name := COALESCE(OLD.display_name, 'Pemain');
    END IF;
  END IF;

  IF NEW.avatar_url IS NOT NULL
     AND NEW.avatar_url !~ '^https://'
     AND NEW.avatar_url !~ '^data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$' THEN
    RAISE EXCEPTION 'INVALID_AVATAR_URL';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_protected_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_protected_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_protected_columns();

-- 3. Survival Leaderboard RPC (returns ALL real players & real guests who scored > 0)
DROP FUNCTION IF EXISTS public.get_survival_leaderboard(INTEGER);
CREATE OR REPLACE FUNCTION public.get_survival_leaderboard(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  user_id UUID,
  display_name TEXT,
  avatar_url TEXT,
  avatar_emoji TEXT,
  survival_best_score BIGINT,
  survival_best_rounds INTEGER,
  total_score BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id AS user_id,
    p.display_name,
    p.avatar_url,
    p.avatar_emoji,
    GREATEST(COALESCE(p.survival_best_score, 0), COALESCE(p.total_score, 0)) AS survival_best_score,
    COALESCE(p.survival_best_rounds, 0) AS survival_best_rounds,
    COALESCE(p.total_score, 0) AS total_score
  FROM public.profiles p
  WHERE GREATEST(COALESCE(p.survival_best_score, 0), COALESCE(p.total_score, 0)) > 0
  ORDER BY GREATEST(COALESCE(p.survival_best_score, 0), COALESCE(p.total_score, 0)) DESC,
           COALESCE(p.survival_best_rounds, 0) DESC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 50)));
$$;

GRANT EXECUTE ON FUNCTION public.get_survival_leaderboard(INTEGER) TO anon, authenticated;

-- 4. Ranked 1v1 Leaderboard RPC (returns ALL real players & real guests with stars or matches)
DROP FUNCTION IF EXISTS public.get_ranked_leaderboard(INTEGER);
CREATE OR REPLACE FUNCTION public.get_ranked_leaderboard(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  user_id UUID,
  display_name TEXT,
  avatar_url TEXT,
  avatar_emoji TEXT,
  rank_stars INTEGER,
  wins INTEGER,
  losses INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id AS user_id,
    p.display_name,
    p.avatar_url,
    p.avatar_emoji,
    COALESCE(p.rank_stars, 0) AS rank_stars,
    COALESCE(p.ranked_wins, 0) AS wins,
    COALESCE(p.ranked_losses, 0) AS losses
  FROM public.profiles p
  WHERE COALESCE(p.rank_stars, 0) > 0
     OR COALESCE(p.ranked_wins, 0) > 0
     OR COALESCE(p.ranked_losses, 0) > 0
  ORDER BY COALESCE(p.rank_stars, 0) DESC,
           COALESCE(p.ranked_wins, 0) DESC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 50)));
$$;

GRANT EXECUTE ON FUNCTION public.get_ranked_leaderboard(INTEGER) TO anon, authenticated;

-- 5. Hardened RPC: Save Survival Score
CREATE OR REPLACE FUNCTION public.record_survival_score(
  p_score BIGINT,
  p_rounds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rounds INTEGER := GREATEST(0, LEAST(500, COALESCE(p_rounds, 0)));
  v_max_score BIGINT := (v_rounds::BIGINT * 400) + 500;
  v_score BIGINT := GREATEST(0, LEAST(v_max_score, COALESCE(p_score, 0)));
  v_best_score BIGINT;
  v_best_rounds INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  PERFORM set_config('app.trusted_stat_update', '1', true);

  UPDATE public.profiles
  SET
    survival_best_score  = GREATEST(COALESCE(survival_best_score, 0), v_score),
    survival_best_rounds = GREATEST(COALESCE(survival_best_rounds, 0), v_rounds),
    total_score          = GREATEST(COALESCE(total_score, 0), v_score)
  WHERE id = v_uid
  RETURNING survival_best_score, survival_best_rounds
  INTO v_best_score, v_best_rounds;

  RETURN jsonb_build_object(
    'best_score', COALESCE(v_best_score, v_score),
    'best_rounds', COALESCE(v_best_rounds, v_rounds)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_survival_score(BIGINT, INTEGER) TO authenticated;

-- 6. Hardened RPC: Save Ranked 1v1 Result (Stars + 1-Star Floor + 15s Cooldown)
CREATE OR REPLACE FUNCTION public.record_ranked_match_result(
  p_won BOOLEAN,
  p_draw BOOLEAN DEFAULT false,
  p_score INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cur_stars INTEGER;
  v_last_at TIMESTAMPTZ;
  v_floor INTEGER;
  v_delta INTEGER;
  v_new_stars INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(rank_stars, 0), last_ranked_at
  INTO v_cur_stars, v_last_at
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF v_last_at IS NOT NULL AND (now() - v_last_at) < interval '15 seconds' THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;

  v_delta := CASE
    WHEN COALESCE(p_draw, false) THEN 0
    WHEN COALESCE(p_won, false)  THEN 1
    ELSE -1
  END;

  v_floor := CASE WHEN v_cur_stars >= 1 THEN 1 ELSE 0 END;
  v_new_stars := CASE
    WHEN v_delta < 0 THEN GREATEST(v_floor, v_cur_stars + v_delta)
    ELSE GREATEST(0, v_cur_stars + v_delta)
  END;

  PERFORM set_config('app.trusted_stat_update', '1', true);

  UPDATE public.profiles
  SET
    rank_stars     = v_new_stars,
    rating         = v_new_stars,
    ranked_wins    = COALESCE(ranked_wins, 0) + (CASE WHEN p_won AND NOT p_draw THEN 1 ELSE 0 END),
    ranked_losses  = COALESCE(ranked_losses, 0) + (CASE WHEN NOT p_won AND NOT p_draw THEN 1 ELSE 0 END),
    ranked_draws   = COALESCE(ranked_draws, 0) + (CASE WHEN p_draw THEN 1 ELSE 0 END),
    last_ranked_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'new_stars', v_new_stars,
    'star_delta', v_new_stars - v_cur_stars
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_ranked_match_result(BOOLEAN, BOOLEAN, INTEGER) TO authenticated;

-- 7. Returning Guest Identity Carry-Over RPC (when Guest signs out and logs back in via Anonymous Auth)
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
  v_prev RECORD;
BEGIN
  IF v_uid IS NULL OR p_guest_client_id IS NULL OR length(btrim(p_guest_client_id)) < 8 THEN
    RETURN jsonb_build_object('synced', false);
  END IF;

  SELECT *
  INTO v_prev
  FROM public.profiles
  WHERE guest_client_id = p_guest_client_id
    AND id <> v_uid
  ORDER BY updated_at DESC
  LIMIT 1;

  PERFORM set_config('app.trusted_stat_update', '1', true);

  IF FOUND THEN
    UPDATE public.profiles
    SET
      guest_client_id      = p_guest_client_id,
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

    -- Zero out old stale anonymous row so the same Guest#NNNNN never appears twice on leaderboards
    UPDATE public.profiles
    SET
      guest_client_id      = NULL,
      survival_best_score  = 0,
      survival_best_rounds = 0,
      rank_stars           = 0,
      ranked_wins          = 0,
      ranked_losses        = 0,
      ranked_draws         = 0,
      total_score          = 0
    WHERE id = v_prev.id;
  ELSE
    UPDATE public.profiles
    SET guest_client_id = p_guest_client_id
    WHERE id = v_uid;
  END IF;

  RETURN jsonb_build_object('synced', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_guest_identity(TEXT, TEXT, TEXT) TO authenticated;

-- 8. Donations Table & Leaderboard RPC (fixes Donasi 404 too)
CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name TEXT NOT NULL CHECK (char_length(btrim(donor_name)) BETWEEN 1 AND 40),
  donor_avatar_url TEXT,
  donor_avatar_emoji TEXT DEFAULT 'preset:shades',
  muani_count INTEGER NOT NULL CHECK (muani_count BETWEEN 1 AND 500),
  amount_idr BIGINT NOT NULL CHECK (amount_idr = muani_count * 5000),
  message TEXT DEFAULT '' CHECK (char_length(COALESCE(message, '')) <= 140),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Donations are publicly viewable" ON public.donations;
CREATE POLICY "Donations are publicly viewable"
  ON public.donations FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated users can record own donations only" ON public.donations;
CREATE POLICY "Authenticated users can record own donations only"
  ON public.donations FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND muani_count BETWEEN 1 AND 500
    AND amount_idr = muani_count * 5000
    AND char_length(btrim(donor_name)) BETWEEN 1 AND 40
    AND char_length(COALESCE(message, '')) <= 140
  );

DROP FUNCTION IF EXISTS public.get_donation_leaderboard(INTEGER);
CREATE OR REPLACE FUNCTION public.get_donation_leaderboard(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  donor_key TEXT,
  donor_name TEXT,
  donor_avatar_url TEXT,
  donor_avatar_emoji TEXT,
  total_muani BIGINT,
  total_idr BIGINT,
  last_donated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(d.user_id::TEXT, lower(btrim(d.donor_name))) AS donor_key,
    MAX(d.donor_name) AS donor_name,
    MAX(d.donor_avatar_url) AS donor_avatar_url,
    MAX(d.donor_avatar_emoji) AS donor_avatar_emoji,
    SUM(d.muani_count)::BIGINT AS total_muani,
    SUM(d.amount_idr)::BIGINT AS total_idr,
    MAX(d.created_at) AS last_donated_at
  FROM public.donations d
  GROUP BY COALESCE(d.user_id::TEXT, lower(btrim(d.donor_name)))
  ORDER BY SUM(d.amount_idr) DESC, MAX(d.created_at) DESC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 50)));
$$;

GRANT EXECUTE ON FUNCTION public.get_donation_leaderboard(INTEGER) TO anon, authenticated;
