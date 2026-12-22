-- ============================================================================
-- TeSiMok v4 — Security Audit Hardening SQL (Supabase SQL Editor)
-- Derived from Cloudflare security-audit-skill findings:
--   1. Prevents direct client tampering of rank_stars, survival scores, wins/losses, coins
--   2. Server-validated RPCs for Survival scores & Ranked 1v1 Stars (with 1-star floor & cooldown)
--   3. Blocks spoofed/anonymous/flooded donation inserts with strict RLS & CHECK constraints
--   4. Restricts `avatars` Storage bucket to raster images only (blocks SVG/HTML uploads)
-- ============================================================================

-- Ensure required columns exist before attaching guards
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS survival_best_score BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS survival_best_rounds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rank_stars INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_ranked_at TIMESTAMPTZ;

-- ----------------------------------------------------------------------------
-- 1. Anti-Tampering Trigger on `public.profiles`
--    Blocks authenticated users from modifying competitive stats directly via REST API.
--    Only trusted SECURITY DEFINER RPCs (setting `app.trusted_stat_update = '1'`) may mutate them.
-- ----------------------------------------------------------------------------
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
    NEW.survival_best_score  := OLD.survival_best_score;
    NEW.survival_best_rounds := OLD.survival_best_rounds;
    NEW.ranked_wins          := OLD.ranked_wins;
    NEW.ranked_losses        := OLD.ranked_losses;
    NEW.ranked_draws         := OLD.ranked_draws;
    NEW.total_score          := OLD.total_score;
    NEW.coins                := OLD.coins;
  END IF;

  -- Enforce display_name & avatar_url sanity on every profile write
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

-- ----------------------------------------------------------------------------
-- 2. Hardened Server RPC: Record Survival Score (bounds-checked)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 3. Hardened Server RPC: Record Ranked 1v1 Star Result
--    Enforces +1 on win, -1 on loss with 1-star floor, and 20s anti-farm cooldown.
-- ----------------------------------------------------------------------------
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

  -- Cooldown guard against automated script farming
  IF v_last_at IS NOT NULL AND (now() - v_last_at) < interval '20 seconds' THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;

  v_delta := CASE
    WHEN COALESCE(p_draw, false) THEN 0
    WHEN COALESCE(p_won, false)  THEN 1
    ELSE -1
  END;

  -- Bintang 1 terlindungi: tidak bisa turun lagi jika sudah di bintang 1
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

-- ----------------------------------------------------------------------------
-- 4. Hardened `public.donations` RLS, Integrity Checks & Anti-Flood Rate Limit
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users can record donations" ON public.donations;
CREATE POLICY "Authenticated users can record own donations only"
  ON public.donations FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND muani_count BETWEEN 1 AND 500
    AND amount_idr = muani_count * 5000
    AND char_length(btrim(donor_name)) BETWEEN 1 AND 40
    AND char_length(COALESCE(message, '')) <= 140
  );

CREATE OR REPLACE FUNCTION public.guard_donation_rate_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent INTEGER;
BEGIN
  IF NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COUNT(*) INTO v_recent
  FROM public.donations
  WHERE user_id = NEW.user_id
    AND created_at > now() - interval '10 minutes';

  IF v_recent >= 5 THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;

  IF NEW.donor_avatar_url IS NOT NULL
     AND NEW.donor_avatar_url !~ '^https://'
     AND NEW.donor_avatar_url !~ '^data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$' THEN
    NEW.donor_avatar_url := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_donation_rate_limit ON public.donations;
CREATE TRIGGER trg_guard_donation_rate_limit
  BEFORE INSERT ON public.donations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_donation_rate_limit();

-- ----------------------------------------------------------------------------
-- 5. Hardened Storage Bucket (`avatars` — raster images only, max 2 MB, blocks SVG/HTML)
-- ----------------------------------------------------------------------------
UPDATE storage.buckets
SET
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/webp', 'image/png', 'image/jpeg']
WHERE id = 'avatars';
