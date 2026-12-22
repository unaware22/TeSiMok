-- ============================================================================
-- TeSiMok v6 — Verified Tako.id Webhook Donations & Power Ups Migration
-- Paste & Run ONCE in Supabase Dashboard -> SQL Editor
--
-- Upgrades `public.donations` so ONLY real paid Tako.id webhook transactions
-- appear on the Donation Leaderboard, complete with donor message & Power Ups!
-- ============================================================================

-- 1. Extend `public.donations` with Tako reference IDs & Power Ups
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS power_ups TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS tako_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS tako_gift_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_donations_tako_payment_unique
  ON public.donations (tako_payment_id)
  WHERE tako_payment_id IS NOT NULL;

-- Relax exact 5000-multiple constraint so any custom Tako gift amount (e.g. Rp 10.000+) is accepted cleanly
ALTER TABLE public.donations DROP CONSTRAINT IF EXISTS donations_amount_idr_check;
ALTER TABLE public.donations DROP CONSTRAINT IF EXISTS donations_muani_count_check;
ALTER TABLE public.donations
  ADD CONSTRAINT donations_muani_count_check CHECK (muani_count >= 1 AND muani_count <= 10000),
  ADD CONSTRAINT donations_amount_idr_check CHECK (amount_idr >= 1000);

-- Block fake direct client inserts into `public.donations` (server webhook using service_role inserts verified paid rows!)
DROP POLICY IF EXISTS "Authenticated users can record own donations only" ON public.donations;
DROP POLICY IF EXISTS "Authenticated users can record donations" ON public.donations;

-- Enable Supabase Realtime on `public.donations` so live donations pop in immediately!
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.donations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Pending Tako donations staging table (server-only via service_role; zero client read/write!)
CREATE TABLE IF NOT EXISTS public.tako_pending_donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tako_payment_id TEXT UNIQUE,
  tako_gift_id TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name TEXT NOT NULL,
  donor_avatar_url TEXT,
  donor_avatar_emoji TEXT DEFAULT 'preset:shades',
  muani_count INTEGER NOT NULL DEFAULT 1,
  amount_idr BIGINT NOT NULL DEFAULT 5000,
  message TEXT DEFAULT '',
  power_ups TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tako_pending_donations ENABLE ROW LEVEL SECURITY;
-- No public/authenticated policies on `tako_pending_donations` -> strictly accessible only by Vercel serverless service_role!

-- 3. Upgraded Donation Leaderboard RPC (includes aggregated Power Ups, donation count, & latest message!)
DROP FUNCTION IF EXISTS public.get_donation_leaderboard(INTEGER);
CREATE OR REPLACE FUNCTION public.get_donation_leaderboard(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  donor_key TEXT,
  user_id UUID,
  donor_name TEXT,
  donor_avatar_url TEXT,
  donor_avatar_emoji TEXT,
  total_muani BIGINT,
  total_idr BIGINT,
  donation_count BIGINT,
  latest_message TEXT,
  power_ups TEXT[],
  last_donated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ranked_rows AS (
    SELECT
      COALESCE(d.user_id::TEXT, lower(btrim(d.donor_name))) AS d_key,
      d.*,
      ROW_NUMBER() OVER (
        PARTITION BY COALESCE(d.user_id::TEXT, lower(btrim(d.donor_name)))
        ORDER BY d.created_at DESC
      ) AS rn
    FROM public.donations d
  ),
  agg AS (
    SELECT
      r.d_key,
      SUM(r.muani_count)::BIGINT AS total_muani,
      SUM(r.amount_idr)::BIGINT AS total_idr,
      COUNT(*)::BIGINT AS donation_count,
      MAX(r.created_at) AS last_donated_at,
      ARRAY(
        SELECT DISTINCT pu
        FROM ranked_rows r2, LATERAL unnest(COALESCE(r2.power_ups, '{}')) AS pu
        WHERE r2.d_key = r.d_key
      ) AS all_power_ups
    FROM ranked_rows r
    GROUP BY r.d_key
  )
  SELECT
    a.d_key AS donor_key,
    latest.user_id,
    latest.donor_name,
    latest.donor_avatar_url,
    latest.donor_avatar_emoji,
    a.total_muani,
    a.total_idr,
    a.donation_count,
    COALESCE(NULLIF(btrim(latest.message), ''), '') AS latest_message,
    COALESCE(a.all_power_ups, '{}') AS power_ups,
    a.last_donated_at
  FROM agg a
  JOIN ranked_rows latest ON latest.d_key = a.d_key AND latest.rn = 1
  ORDER BY a.total_idr DESC, a.last_donated_at DESC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 50)));
$$;

GRANT EXECUTE ON FUNCTION public.get_donation_leaderboard(INTEGER) TO anon, authenticated;
