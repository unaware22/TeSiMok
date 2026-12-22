# Panduan Pasang Cloudflare Security (Gratis) di TeSiMok + Vercel

Panduan singkat ini memasang perlindungan **Cloudflare DDoS, WAF, Bot Fight Mode, SSL Strict, dan Cloudflare Turnstile** di depan domain TeSiMok kamu yang di-hosting di Vercel — **100% Gratis**.

---

## 1. Hubungkan Domain ke Cloudflare (Proxy + DDoS Protection)
1. Daftar akun gratis di [https://dash.cloudflare.com](https://dash.cloudflare.com) → klik **Add a site** → masukkan domain kamu → pilih paket **Free**.
2. Ganti **Nameservers** di tempat kamu beli domain (Niagahoster / DomaiNesia / Cloudflare Registrar / Namecheap) ke 2 nameserver yang diberikan Cloudflare.
3. Di menu **DNS → Records** Cloudflare, arahkan ke Vercel:
   - `A` record `@` → `76.76.21.21` (nyalakan awan oranye **Proxied**).
   - `CNAME` record `www` → `cname.vercel-dns.com` (**Proxied**).
4. Di menu **SSL/TLS → Overview**, pilih mode **Full (Strict)** dan aktifkan **Always Use HTTPS** di tab **Edge Certificates**.

---

## 2. Aktifkan Perlindungan Anti-Peretas & Anti-Bot Gratis
1. **Security → Bots**: aktifkan **Bot Fight Mode** (memblokir scraper & bot spam otomatis).
2. **Security → Settings**: set **Security Level** ke **Medium** dan aktifkan **Browser Integrity Check**.
3. **Security → WAF → Rate limiting rules** (gratis 1 rule):
   - Buat rule untuk membatasi spam flood, misal: jika 1 IP melakukan lebih dari **60 request per 10 detik** → aksi **Managed Challenge / Block**.
4. **Caching → Cache Rules** (hemat bandwidth Vercel!):
   - Buat rule untuk path `/stickers/*`, `/video-stickers/*`, `/sfx/*`, `/brand/*` → **Eligible for cache** dengan Edge TTL **1 bulan** (membuat aset stiker & video dimuat langsung dari CDN global Cloudflare!).

---

## 3. Aktifkan Cloudflare Turnstile (Verifikasi Manusia Anti-Spam di Login/Daftar)
Kode Turnstile **sudah terpasang** di `src/lib/turnstile.js` dan `src/screens/auth.js`! Kamu tinggal masukkan kunci gratisnya:
1. Di Cloudflare Dashboard, buka menu **Turnstile** → **Add widget**.
2. Isi **Domain** kamu (dan `localhost` jika mau tes lokal), pilih mode **Managed** (ringan, tidak bikin capek klik lampu merah!).
3. Salin **Site Key** lalu masukkan ke:
   - **Vercel Dashboard → Project TeSiMok → Settings → Environment Variables**:
     - `VITE_TURNSTILE_SITE_KEY` = `(paste Site Key kamu)`
4. **Redeploy** di Vercel → widget verifikasi Cloudflare Turnstile otomatis aktif di halaman Masuk & Daftar!
5. *(Opsional tambahan di Supabase)*: di **Supabase Dashboard → Authentication → Bot and Abuse Protection**, kamu juga bisa tempel **Secret Key** Turnstile yang sama supaya server Supabase ikut memverifikasi tokennya di sisi backend!
