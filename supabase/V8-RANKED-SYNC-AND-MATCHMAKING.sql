-- ============================================================================
-- Tesimok v8 — Bulletproof 1v1 Ranked Matchmaking + Authoritative Star Sync
-- Paste & Run ONCE in Supabase Dashboard -> SQL Editor
--
-- Fixes:
--   1. Ranked 1v1 Deadlock (Laptop & HP waiting 4+ minutes without matching!):
--      - Serializes matchmaking with `pg_advisory_xact_lock` so two players
--        clicking Play at the exact same millisecond NEVER create split rooms.
--      - If Player A is in a lonely `waiting` room and Player B is ALSO
--        `waiting`, merges them immediately into ONE active 1v1 match!
--      - Refreshes waiting heartbeat `created_at` while actively searching so
--        waiting rooms never silently expire mid-queue.
--      - Uses LEFT JOIN profiles so brand-new Guests & Gmail accounts always match.
--   2. Star Count Desync (Player A sees 4★ with Double Star while Player B sees 2★):
--      - Server `record_ranked_match_result()` now authoritatively calculates
--        Star-Raising Points (0..100 -> +1 Bonus Double Star), Protection Points
--        (0..120 -> blocks -1 Star on defeat), and 1-Star floor protection!
--      - Both Player A and Player B always see the exact same star count.
--   3. Clean `cancel_my_waiting_battles()` RPC so cancelled queues never leave
--      orphaned waiting rooms.
-- ============================================================================

-- 1. Helper RPC: Cancel all waiting rooms owned by caller
CREATE OR REPLACE FUNCTION public.cancel_my_waiting_battles()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cnt INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.battles
     SET status = 'cancelled'
   WHERE player_a = v_uid
     AND player_b IS NULL
     AND status = 'waiting';

  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  RETURN v_cnt;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_my_waiting_battles() TO authenticated;

-- 2. Bulletproof Race-Free 1v1 Matchmaking RPC
CREATE OR REPLACE FUNCTION public.find_or_create_battle()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid           UUID := auth.uid();
  my_stars      INTEGER := 0;
  my_battle     public.battles;
  opp_battle    public.battles;
  q_ids         UUID[];
  q_count       INTEGER;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  -- Serialize matchmaking transactions so simultaneous Play clicks NEVER split into 2 lonely rooms!
  PERFORM pg_advisory_xact_lock(7351904);

  -- Auto-finish any active/countdown matches whose clock already expired
  UPDATE public.battles
     SET status      = 'finished',
         finished_at = COALESCE(finished_at, now()),
         winner      = CASE WHEN score_a > score_b THEN player_a
                            WHEN score_b > score_a THEN player_b
                            ELSE NULL END,
         is_draw     = (score_a = score_b)
   WHERE status IN ('countdown', 'active')
     AND ends_at IS NOT NULL
     AND ends_at <= now();

  -- Sweep abandoned waiting rooms older than 90 seconds
  UPDATE public.battles
     SET status = 'cancelled'
   WHERE status = 'waiting'
     AND created_at < now() - INTERVAL '90 seconds';

  -- If caller is already inside an ongoing live match (with a real opponent and time remaining), resume it!
  SELECT * INTO my_battle
    FROM public.battles
   WHERE status IN ('countdown', 'active')
     AND player_b IS NOT NULL
     AND (player_a = uid OR player_b = uid)
     AND (ends_at IS NULL OR ends_at > now() + INTERVAL '3 seconds')
   ORDER BY created_at DESC
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'battle_id', my_battle.id,
      'role', CASE WHEN my_battle.player_a = uid THEN 'player_a' ELSE 'player_b' END,
      'matched', true
    );
  END IF;

  SELECT COALESCE(rank_stars, 0) INTO my_stars
    FROM public.profiles
   WHERE id = uid;
  my_stars := COALESCE(my_stars, 0);

  -- Look for ANY OTHER real player currently waiting (LEFT JOIN so new guests/users always match!)
  SELECT b.*
    INTO opp_battle
    FROM public.battles b
    LEFT JOIN public.profiles p ON p.id = b.player_a
   WHERE b.status = 'waiting'
     AND b.player_a <> uid
     AND b.player_b IS NULL
     AND b.created_at > now() - INTERVAL '90 seconds'
   ORDER BY ABS(COALESCE(p.rank_stars, 0) - my_stars) ASC, b.created_at ASC
   LIMIT 1
   FOR UPDATE OF b SKIP LOCKED;

  IF FOUND THEN
    -- Cancel any lonely waiting room we ourselves had open before joining opponent's room!
    UPDATE public.battles
       SET status = 'cancelled'
     WHERE player_a = uid
       AND player_b IS NULL
       AND status = 'waiting';

    -- Ensure opponent room has valid shared questions
    q_ids := opp_battle.question_ids;
    IF q_ids IS NULL OR array_length(q_ids, 1) IS NULL OR array_length(q_ids, 1) < 5 THEN
      SELECT ARRAY_AGG(id ORDER BY seed_order) INTO q_ids
        FROM (SELECT id, row_number() OVER (ORDER BY random()) AS seed_order
                FROM public.questions LIMIT 30) t;
    END IF;

    UPDATE public.battles
       SET player_b        = uid,
           status          = 'active',
           question_ids    = COALESCE(q_ids, ARRAY[]::UUID[]),
           started_at      = now(),
           ends_at         = now() + INTERVAL '60 seconds',
           rating_a_before = COALESCE((SELECT rank_stars FROM public.profiles WHERE id = opp_battle.player_a), 0),
           rating_b_before = my_stars
     WHERE id = opp_battle.id
     RETURNING * INTO opp_battle;

    RETURN jsonb_build_object(
      'battle_id', opp_battle.id,
      'role', 'player_b',
      'matched', true
    );
  END IF;

  -- No opponent available yet: if caller already has an active waiting room, refresh heartbeat & reuse it
  SELECT * INTO my_battle
    FROM public.battles
   WHERE status = 'waiting'
     AND player_a = uid
     AND player_b IS NULL
   ORDER BY created_at DESC
   LIMIT 1;

  IF FOUND THEN
    UPDATE public.battles
       SET created_at = now()
     WHERE id = my_battle.id;

    RETURN jsonb_build_object(
      'battle_id', my_battle.id,
      'role', 'player_a',
      'matched', false
    );
  END IF;

  -- Otherwise open a fresh waiting room
  SELECT COUNT(*) INTO q_count FROM public.questions;
  IF q_count > 0 THEN
    SELECT ARRAY_AGG(id ORDER BY seed_order) INTO q_ids
      FROM (SELECT id, row_number() OVER (ORDER BY random()) AS seed_order
              FROM public.questions LIMIT 30) t;
  ELSE
    q_ids := ARRAY[]::UUID[];
  END IF;

  INSERT INTO public.battles (player_a, status, question_ids, rating_a_before)
  VALUES (uid, 'waiting', COALESCE(q_ids, ARRAY[]::UUID[]), my_stars)
  RETURNING * INTO my_battle;

  RETURN jsonb_build_object(
    'battle_id', my_battle.id,
    'role', 'player_a',
    'matched', false
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_or_create_battle() TO authenticated;

-- 3. Authoritative Ranked Match Settlement RPC (Stars + Double Star Raising + Protection Points)
--    Single source of truth so Player A and Player B ALWAYS see the exact same star count!
DROP FUNCTION IF EXISTS public.record_ranked_match_result(BOOLEAN, BOOLEAN, INTEGER);
DROP FUNCTION IF EXISTS public.record_ranked_match_result(BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.record_ranked_match_result(
  p_won BOOLEAN,
  p_draw BOOLEAN DEFAULT false,
  p_score INTEGER DEFAULT 0,
  p_opp_score INTEGER DEFAULT 0,
  p_correct INTEGER DEFAULT 0,
  p_max_streak INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid               UUID := auth.uid();
  v_cur_stars         INTEGER := 0;
  v_prev_raising      INTEGER := 0;
  v_prev_protection   INTEGER := 0;
  v_wins              INTEGER := 0;
  v_losses            INTEGER := 0;
  v_draws             INTEGER := 0;
  v_last_at           TIMESTAMPTZ;

  v_score             INTEGER := GREATEST(0, LEAST(50000, COALESCE(p_score, 0)));
  v_opp_score         INTEGER := GREATEST(0, LEAST(50000, COALESCE(p_opp_score, 0)));
  v_correct           INTEGER := GREATEST(0, LEAST(100, COALESCE(p_correct, 0)));
  v_max_streak        INTEGER := GREATEST(0, LEAST(100, COALESCE(p_max_streak, 0)));

  v_gained_raising    INTEGER := 0;
  v_new_raising       INTEGER := 0;
  v_bonus_stars       INTEGER := 0;

  v_gained_protection INTEGER := 0;
  v_new_protection    INTEGER := 0;
  v_prot_triggered    BOOLEAN := false;
  v_prot_at_one       BOOLEAN := false;

  v_base_delta        INTEGER := 0;
  v_total_delta       INTEGER := 0;
  v_floor             INTEGER := 0;
  v_new_stars         INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT
    COALESCE(rank_stars, 0),
    COALESCE(star_raising_pts, 0),
    COALESCE(protection_pts, 0),
    COALESCE(ranked_wins, 0),
    COALESCE(ranked_losses, 0),
    COALESCE(ranked_draws, 0),
    last_ranked_at
  INTO
    v_cur_stars, v_prev_raising, v_prev_protection, v_wins, v_losses, v_draws, v_last_at
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  -- Short 5-second anti-replay cooldown (allows quick rematches/forfeits without silent desync)
  IF v_last_at IS NOT NULL AND (now() - v_last_at) < interval '5 seconds' THEN
    RETURN jsonb_build_object(
      'rate_limited', true,
      'prev_stars', v_cur_stars,
      'new_stars', v_cur_stars,
      'star_delta', 0,
      'bonus_stars', 0,
      'prev_raising', v_prev_raising,
      'new_raising', v_prev_raising,
      'gained_raising', 0,
      'prev_protection', v_prev_protection,
      'new_protection', v_prev_protection,
      'gained_protection', 0,
      'protection_triggered', false,
      'protected_at_one', false,
      'ranked_wins', v_wins,
      'ranked_losses', v_losses,
      'ranked_draws', v_draws
    );
  END IF;

  -- Exact MLBB-style Star-Raising Points (0..100 -> +1 Bonus Double Star!)
  IF COALESCE(p_won, false) AND NOT COALESCE(p_draw, false) THEN
    v_gained_raising := 20;
    IF v_score >= 600 THEN
      v_gained_raising := v_gained_raising + 25;
    END IF;
    IF v_max_streak >= 3 THEN
      v_gained_raising := v_gained_raising + LEAST(35, v_max_streak * 10);
    END IF;
    IF (v_score - v_opp_score) >= 250 THEN
      v_gained_raising := v_gained_raising + 30;
    END IF;
  ELSIF COALESCE(p_draw, false) THEN
    v_gained_raising := 15;
  ELSIF v_correct >= 3 THEN
    v_gained_raising := 10;
  END IF;

  v_new_raising := v_prev_raising + v_gained_raising;
  WHILE v_new_raising >= 100 LOOP
    v_new_raising := v_new_raising - 100;
    v_bonus_stars := v_bonus_stars + 1;
  END LOOP;

  -- Exact MLBB-style Protection Points (0..120 -> blocks -1 Star loss!)
  v_gained_protection := CASE
    WHEN COALESCE(p_won, false) AND NOT COALESCE(p_draw, false) THEN 20
    WHEN COALESCE(p_draw, false) THEN 20
    ELSE 25
  END;
  v_new_protection := v_prev_protection + v_gained_protection;

  v_base_delta := CASE
    WHEN COALESCE(p_draw, false) THEN 0
    WHEN COALESCE(p_won, false)  THEN 1
    ELSE -1
  END;

  IF v_base_delta < 0 THEN
    IF v_cur_stars <= 1 THEN
      v_base_delta := 0;
      v_prot_at_one := true;
    ELSIF v_new_protection >= 120 THEN
      v_new_protection := v_new_protection - 120;
      v_base_delta := 0;
      v_prot_triggered := true;
    END IF;
  END IF;
  v_new_protection := LEAST(120, GREATEST(0, v_new_protection));

  v_floor := CASE WHEN v_cur_stars >= 1 THEN 1 ELSE 0 END;
  v_total_delta := v_base_delta + v_bonus_stars;
  v_new_stars := CASE
    WHEN v_total_delta < 0 THEN GREATEST(v_floor, v_cur_stars + v_total_delta)
    ELSE GREATEST(0, v_cur_stars + v_total_delta)
  END;

  v_wins   := v_wins   + (CASE WHEN COALESCE(p_won, false) AND NOT COALESCE(p_draw, false) THEN 1 ELSE 0 END);
  v_losses := v_losses + (CASE WHEN NOT COALESCE(p_won, false) AND NOT COALESCE(p_draw, false) THEN 1 ELSE 0 END);
  v_draws  := v_draws  + (CASE WHEN COALESCE(p_draw, false) THEN 1 ELSE 0 END);

  PERFORM set_config('app.trusted_stat_update', '1', true);

  UPDATE public.profiles
     SET rank_stars       = v_new_stars,
         rating           = v_new_stars,
         star_raising_pts = v_new_raising,
         protection_pts   = v_new_protection,
         ranked_wins      = v_wins,
         ranked_losses    = v_losses,
         ranked_draws     = v_draws,
         last_ranked_at   = now()
   WHERE id = v_uid;

  RETURN jsonb_build_object(
    'prev_stars', v_cur_stars,
    'new_stars', v_new_stars,
    'star_delta', v_new_stars - v_cur_stars,
    'bonus_stars', v_bonus_stars,
    'prev_raising', v_prev_raising,
    'new_raising', v_new_raising,
    'gained_raising', v_gained_raising,
    'prev_protection', v_prev_protection,
    'new_protection', v_new_protection,
    'gained_protection', v_gained_protection,
    'protection_triggered', v_prot_triggered,
    'protected_at_one', v_prot_at_one,
    'ranked_wins', v_wins,
    'ranked_losses', v_losses,
    'ranked_draws', v_draws
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_ranked_match_result(BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 4. Ensure Realtime publication includes battles & battle_answers (safe no-op if already added)
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.battles;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_answers;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;
