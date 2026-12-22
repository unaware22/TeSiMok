# Panduan Lengkap Supabase TeSiMok v3 (Tambah Stiker Video + Suara, Foto Profil & Donasi)

Panduan ini ditulis langkah demi langkah supaya kamu gampang pakai Supabase lagi meskipun sudah lama tidak membukanya.

---

## Langkah 1: Jalankan SQL Upgrade v3 (Cukup 1 Kali Saja)

1. Buka [https://supabase.com/dashboard](https://supabase.com/dashboard) lalu login ke akunmu.
2. Pilih project **TeSiMok** kamu.
3. Di menu sidebar kiri, klik **SQL Editor** (ikon `>_`).
4. Klik tombol **+ New query**.
5. Buka file `supabase/V3-UPGRADE.sql` di VS Code / folder project, **copy semua isinya**, lalu **paste** ke SQL Editor Supabase.
6. Klik tombol **Run** (kanan bawah) atau tekan `Ctrl + Enter`.
7. Pastikan muncul tulisan **Success. No rows returned** ✅

Apa saja yang otomatis dibuat oleh SQL ini?
- Kolom `avatar_url` di tabel `profiles` (untuk simpan foto profil dari galeri/website).
- Kolom baru di tabel `questions`: `sticker_type`, `full_image_url`, `video_url`, `audio_url`, `audio_options`, `zoom_region`.
- Tabel `donations` & fungsi `get_donation_leaderboard` (untuk Leaderboard Donasi Muani Tako.id).
- 2 Storage Bucket publik otomatis:
  - `avatars` → tempat otomatis menyimpan foto profil yang diupload pemain.
  - `stickers-media` → tempat kamu upload file **video stiker (.mp4/.webm)** dan **audio suara (.mp3/.wav)**!

---

## Langkah 2: Upload File Stiker Video & Audio ke Supabase Storage

> **Cara kerja di game (otomatis):**
> - Saat pemain **sedang memilih suara A/B/C/D**, video stiker `.mp4` / `.webm` **bergerak (looping) dalam kondisi mute / tanpa suara**.
> - Begitu pemain **menjawab (benar maupun salah)** atau waktu habis, video stiker **otomatis mengulang dari detik 0 sambil bergerak dan memutar suara aslinya**!
> - Kamu bisa upload `.mp4` yang **sudah berisi suara aslinya** (jadi tidak perlu repot bikin file `.mp3` terpisah untuk suara yang benar — cukup pakai URL `.mp4` itu di `video_url` dan di opsi audio yang benar, atau upload `.mp3` terpisah jika mau lebih ringan).

1. Di sidebar kiri Supabase, klik menu **Storage** (ikon folder/kotak).
2. Klik bucket **`stickers-media`**.
3. (Opsional biar rapi) klik **Create folder**:
   - buat folder `videos` (untuk file video stiker `.mp4` / `.webm` yang bergerak + bersuara)
   - buat folder `audios` (untuk file suara `.mp3` / `.wav` / `.ogg` pilihan jawaban & pengecoh)
4. Masuk ke folder `videos`, klik **Upload files**, lalu pilih video stiker kamu (misal `stiker-sigma.mp4`).
   > **Tips:** Usahakan ukuran video pendek (2–6 detik, format `.mp4` H.264, di bawah 2 MB) supaya cepat loading dan langsung jalan di HP/PC.
5. Klik file yang baru diupload → klik tombol **Get URL** (atau **Copy URL**) → simpan link-nya (contoh: `https://xxxx.supabase.co/storage/v1/object/public/stickers-media/videos/stiker-sigma.mp4`).
6. Sekarang masuk ke folder `audios`, klik **Upload files**, upload **1 suara yang BENAR** + **3 suara pengecoh** (misal `suara-sigma.mp3`, `suara-polisi.mp3`, `suara-ketawa.mp3`, `suara-kaget.mp3`). *(Catatan: kalau `.mp4`-mu sudah ada suara aslinya dan kamu malas potong `.mp3`, kamu boleh langsung pakai URL `.mp4` itu untuk opsi jawaban benar dan kosongkan `audio_url` -> otomatis suara asli dari `.mp4` yang akan diputar saat reveal!)*
7. Salin (**Copy URL**) dari masing-masing file audio tersebut.

---

## Langkah 3: Masukkan Soal "Stiker Video + Suara" ke Tabel `questions`

Cara paling gampang dan anti-typo adalah lewat **SQL Editor**:

1. Buka **SQL Editor** → **+ New query**.
2. Copy template di bawah ini, ganti URL video, URL 4 audio, dan judulnya dengan URL yang kamu salin di Langkah 2:

```sql
INSERT INTO public.questions (
  sticker_type,
  title,
  category,
  correct_answer,
  video_url,
  full_image_url,
  audio_url,
  audio_options
)
VALUES (
  'video_audio',
  'Stiker Joget Sigma',                          -- Judul soal
  'video_audio',
  'Suara Sigma Asli',                            -- Label jawaban yang BENAR
  'https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/videos/stiker-sigma.mp4',
  'https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/videos/thumbnail-sigma.webp', -- opsional poster
  'https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/audios/suara-sigma.mp3',
  '[
    {
      "id": "opt1",
      "label": "Suara Sigma Asli",
      "duration": "0:03",
      "audioUrl": "https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/audios/suara-sigma.mp3",
      "isCorrect": true
    },
    {
      "id": "opt2",
      "label": "Suara Sirine Polisi",
      "duration": "0:03",
      "audioUrl": "https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/audios/suara-polisi.mp3",
      "isCorrect": false
    },
    {
      "id": "opt3",
      "label": "Suara Ketawa Ngakak",
      "duration": "0:02",
      "audioUrl": "https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/audios/suara-ketawa.mp3",
      "isCorrect": false
    },
    {
      "id": "opt4",
      "label": "Suara Kaget",
      "duration": "0:02",
      "audioUrl": "https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/audios/suara-kaget.mp3",
      "isCorrect": false
    }
  ]'::jsonb
);
```

3. Klik **Run**!
4. Langsung refresh website TeSiMok → buka **Mode Stiker Video + Suara** → soal video + suara barumu otomatis muncul dan bisa langsung dimainkan! 🎉

---

## Langkah 4: Cara Menambah Stiker Tanpa Teks (Zoom 1/6) & Stiker Bertulisan (Mode Sensor Otomatis)

Sekarang kedua tipe stiker gambar **dipisahkan jelas**:
- **Stiker TANPA tulisan** → `sticker_type = 'zoom_sticker'` (khusus masuk ronde **Zoom 1/6**).
- **Stiker ADA tulisan** → `sticker_type = 'censored_text'` (khusus masuk ronde **Teks Sensor**; game otomatis mendeteksi letak tulisan di atas/tengah/bawah dan menutup penuh teksnya, atau kamu boleh isi `censor_boxes` opsional untuk koordinat manual).

1. Upload gambar stiker utuh (`.webp`/`.png`) ke Storage `stickers-media/images/` lalu **Copy URL**.
2. Jalankan SQL berikut di **SQL Editor**:

```sql
-- A. Contoh stiker TANPA tulisan -> masuk Zoom 1/6
INSERT INTO public.questions (
  sticker_type, category, correct_answer, full_image_url, options
) VALUES (
  'zoom_sticker',
  'jomok',
  'Nama Stiker Tanpa Teks',
  'https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/images/stiker-polos.webp',
  ARRAY['Nama Stiker Tanpa Teks', 'Pengecoh 1', 'Pengecoh 2', 'Pengecoh 3']
);

-- B. Contoh stiker ADA tulisan -> masuk Mode Sensor (deteksi teks otomatis!)
INSERT INTO public.questions (
  sticker_type, category, correct_answer, full_image_url, options, censor_boxes
) VALUES (
  'censored_text',
  'jomok',
  'Tulisan Asli di Stiker',
  'https://PROJECT_ID.supabase.co/storage/v1/object/public/stickers-media/images/stiker-teks.webp',
  ARRAY['Tulisan Asli di Stiker', 'Pengecoh 1', 'Pengecoh 2', 'Pengecoh 3'],
  NULL -- biarkan NULL untuk deteksi teks otomatis, atau isi misal '[{"top":0,"left":5,"width":90,"height":18},{"top":78,"left":0,"width":100,"height":22}]'::jsonb
);
```

---

## Langkah 5: Hubungkan Link Tako.id Kamu

Buka file `.env` di folder project, lalu tambahkan/ubah baris berikut dengan link halaman kreator Tako.id milikmu:

```env
VITE_SUPABASE_URL=https://PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=isi_anon_key_kamu
VITE_TAKO_URL=https://tako.id/username_kamu
```

Setelah ubah `.env`, restart server (`npm run dev` atau `npm run build`).
