-- ============================================================================
-- TeSiMok v3 — Upgrade Database & Storage
-- Menambahkan:
--   1. Foto profil kustom (`profiles.avatar_url`) + Storage Bucket `avatars`
--   2. 3 Tipe Stiker pada tabel `questions`:
--        - `zoom_sticker`  (Stiker zoom 1/4 -> pilihan stiker -> reveal penuh)
--        - `censored_text` (Stiker teks sensor -> tebak teks -> buka sensor)
--        - `video_audio`   (Stiker video bergerak -> cocokkan pilihan suara!)
--      + Storage Bucket `stickers-media` untuk file video (.mp4/.webm) & audio (.mp3/.wav)
--   3. Tabel `donations` (Tako.id · 1 Muani = Rp 5.000) + RPC Leaderboard Donasi
--
-- CARA PAKAI:
--   Buka Dashboard Supabase -> Menu "SQL Editor" -> "New query"
--   -> Paste seluruh isi file ini -> Klik tombol "Run" (atau Ctrl+Enter).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. PROFILES: Tambah kolom foto profil kustom & rekor Survival (Beranda)
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS survival_best_score BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS survival_best_rounds INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_profiles_survival
  ON public.profiles(survival_best_score DESC, survival_best_rounds DESC);

COMMENT ON COLUMN public.profiles.avatar_url IS
  'URL foto profil pemain (hasil upload galeri ke Storage avatars atau avatar bawaan website).';

-- ---------------------------------------------------------------------------
-- 2. QUESTIONS: Dukungan 3 Tipe Stiker (Zoom 1/4, Teks Sensor, Video + Suara)
-- ---------------------------------------------------------------------------
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS sticker_type TEXT NOT NULL DEFAULT 'censored_text',
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS full_image_url TEXT,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS audio_options JSONB,
  ADD COLUMN IF NOT EXISTS zoom_region JSONB,
  ADD COLUMN IF NOT EXISTS motion_style TEXT DEFAULT 'groove';

-- Pastikan hanya 3 tipe yang valid
ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_sticker_type_check;
ALTER TABLE public.questions
  ADD CONSTRAINT questions_sticker_type_check
  CHECK (sticker_type IN ('zoom_sticker', 'censored_text', 'video_audio'));

-- Izinkan fragment_url & options kosong khusus untuk soal video_audio
ALTER TABLE public.questions ALTER COLUMN fragment_url DROP NOT NULL;
ALTER TABLE public.questions ALTER COLUMN options DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_questions_sticker_type ON public.questions(sticker_type);

-- ---------------------------------------------------------------------------
-- 3. DONATIONS: Donasi Tako.id (1 Muani = Rp 5.000) & Leaderboard Donasi
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.donations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name          TEXT NOT NULL,
  donor_avatar_url    TEXT,
  donor_avatar_emoji  TEXT DEFAULT '😎',
  muani_count         INTEGER NOT NULL CHECK (muani_count > 0),
  amount_idr          INTEGER NOT NULL CHECK (amount_idr >= 5000),
  message             TEXT DEFAULT '',
  tako_ref            TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_donations_created ON public.donations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_user    ON public.donations(user_id);

ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Donations are publicly readable" ON public.donations;
CREATE POLICY "Donations are publicly readable"
  ON public.donations FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can record donations" ON public.donations;
CREATE POLICY "Authenticated users can record donations"
  ON public.donations FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

-- RPC: Leaderboard Donasi (agregasi total Muani & Rupiah per donatur + foto profil terbaru)
CREATE OR REPLACE FUNCTION public.get_donation_leaderboard(p_limit INTEGER DEFAULT 20)
RETURNS TABLE (
  user_id             UUID,
  donor_name          TEXT,
  donor_avatar_url    TEXT,
  donor_avatar_emoji  TEXT,
  total_muani         BIGINT,
  total_idr           BIGINT,
  donation_count      BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    d.user_id,
    MAX(COALESCE(p.display_name, d.donor_name)) AS donor_name,
    MAX(COALESCE(p.avatar_url, d.donor_avatar_url)) AS donor_avatar_url,
    MAX(COALESCE(p.avatar_emoji, d.donor_avatar_emoji, '😎')) AS donor_avatar_emoji,
    SUM(d.muani_count)::BIGINT AS total_muani,
    SUM(d.amount_idr)::BIGINT AS total_idr,
    COUNT(*)::BIGINT AS donation_count
  FROM public.donations d
  LEFT JOIN public.profiles p ON p.id = d.user_id
  GROUP BY COALESCE(d.user_id::TEXT, lower(trim(d.donor_name))), d.user_id
  ORDER BY total_muani DESC, total_idr DESC
  LIMIT p_limit;
$$;

GRANT EXECUTE ON FUNCTION public.get_donation_leaderboard(INTEGER) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. STORAGE BUCKETS: `avatars` (Foto Profil) & `stickers-media` (Video + Audio)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO UPDATE SET public = true;

INSERT INTO storage.buckets (id, name, public)
VALUES ('stickers-media', 'stickers-media', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Kebijakan akses publik baca untuk kedua bucket
DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
CREATE POLICY "Public read avatars"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users upload own avatar" ON storage.objects;
CREATE POLICY "Users upload own avatar"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
CREATE POLICY "Users update own avatar"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "Public read stickers-media" ON storage.objects;
CREATE POLICY "Public read stickers-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'stickers-media');

-- ============================================================================
-- SELESAI! Database TeSiMok v3 siap digunakan.
-- Lihat PANDUAN-SUPABASE.md untuk contoh tambah Stiker Video + Suara.
-- ============================================================================
