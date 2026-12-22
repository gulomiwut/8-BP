# 8BP Assistant V5.0 — Vercel Only
Proyek GitHub + Vercel saja, tanpa Supabase, tanpa database eksternal. Hosting melalui Vercel Functions dan data akun melalui **Vercel Blob Private** milik Vercel. Panduan Live Aim, Smart Scan, simulasi dan floating overlay Android tetap tersedia setelah login. Bukan aplikasi resmi dari game biliar tertentu.

## Login dan hak akses
- **Admin/Authenticator**: username awal `admin`, password awal ditentukan oleh pemilik project pada Vercel (tidak ada password bawaan). Administrator dapat membuat pengguna, mengganti password sendiri, reset password pengguna, nonaktif/aktifkan akun, dan memakai aplikasi.
- **Pengguna**: login menggunakan username/password dari admin, memakai halaman aplikasi, dan mengganti password sendiri. Pengguna tidak dapat mengakses manajemen akun.
- Password disimpan sebagai hash scrypt bersalt, bukan plaintext. Cookie sesi bersifat HttpOnly, Secure, SameSite=Strict, masa aktif 1 jam. Login ulang jika sesi berakhir.
- Sesi tersimpan sebagai hash dari token acak dan dicabut ketika logout, reset atau ganti password, dan perubahan status pengguna. Server memeriksa status akun dan sesi setiap permintaan yang dilindungi.
- Penyimpanan privat dan pembacaan terbaru tanpa cache digunakan, dengan ETag conditional update untuk menghindari lost updates. Percobaan login dibatasi per username, IP, dan global selama 15 menit. Kuota aplikasi: maksimal 250 akun dan 5 sesi simultan per akun.
- Aplikasi sudah disiapkan untuk koneksi internet dan akun berskala kecil; bukan sistem identitas enterprise atau audit keamanan independen. Tidak ada login TOTP, pendaftaran mandiri, pemulihan email, atau migrasi akun otomatis dari Supabase. Jangan gunakan untuk menyimpan data sensitif lainnya.

## A. Cara hosting (GitHub & Vercel)
1. Ekstrak ZIP. Upload seluruh isi folder ke repository GitHub baru/private, termasuk folder `web`, `app`, `tests`, dan `.github`.
2. Buka https://vercel.com/new → Import repository GitHub.
3. Set **Root Directory = web**, **Framework Preset = Other**, **Build Command = kosong**, **Output Directory = public**. Biarkan Vercel menginstal dependency npm dari `web/package.json` (Node 24).
4. Klik Deploy. Halaman login dapat dibuat sebelum konfigurasi storage selesai, tetapi login sengaja gagal tanpa penyimpanan privat.

## B. Buat Vercel Blob Private (tanpa Supabase)
1. Di Vercel dashboard, buka project 8BP Assistant → **Storage** → **Create / Create Database** → **Blob**.
2. Pilih **Private** (bukan Public). Nama misalnya `8bp-private-auth`. Pilih region yang sesuai.
3. Hubungkan store tersebut ke project 8BP Assistant, environment **Production**. Vercel otomatis menyediakan `BLOB_STORE_ID` dan kredensial OIDC runtime, atau `BLOB_READ_WRITE_TOKEN` untuk koneksi berbasis token. Jangan membagikan token. Aplikasi memakai autentikasi bawaan SDK, tidak perlu menyalin API key jika penyimpanan sudah terhubung.
4. Free/Hobby memiliki batas operasi, transfer dan storage per bulan; pastikan project memenuhi syarat plan. Pada Hobby, jika kuota habis, akses storage dapat dihentikan sampai reset. Vercel Blob bukan database relasional; registry ini hanya ditujukan untuk aplikasi kecil. Jangan menghubungkan storage produksi ke Preview yang dapat menjalankan kode tidak dipercaya.
5. Jika Blob masih tidak terhubung, cek project → Storage dan Settings → Environment Variables. Jangan membuat token palsu; koneksikan store dengan project.

## C. Buat admin pertama di Environment Variables
1. Vercel project → **Settings → Environment Variables → Add New**.
2. Name: `ADMIN_PASSWORD`
3. Value: buat password **sendiri**, unik, minimal 12 karakter dan maksimal 72 byte. Jangan memakai placeholder yang disediakan di contoh env.
4. Pilih **Production** dan simpan sebagai Sensitive/Secret jika pilihan tersedia. Klik Save.
5. Deployments → Redeploy supaya environment baru diterapkan.
6. Buka URL Vercel, login:
   - Username: `admin`
   - Password: password yang Anda masukkan pada `ADMIN_PASSWORD`.
7. Pada login pertama, kode membuat registry akun di Blob Private dan menyimpan hanya hash password. Setelah berhasil login, hapus `ADMIN_PASSWORD` di Vercel Environment Variables lalu redeploy. Akun tetap tersimpan di Blob, dan login dengan kata sandi tersebut masih berfungsi. Jangan hapus store atau file registry.
8. Di panel administrator, buat username dan password pengguna. Berikan secara privat. Pengguna dapat mengubah password setelah login. Jangan membagikan kredensial melalui screenshot, GitHub, atau chat.

Jika lupa password admin, hubungi pemilik/developer project untuk pemulihan yang aman; mengganti ADMIN_PASSWORD setelah registry terbuat tidak mengubah akun lama. Tidak ada fitur pemulihan mandiri melalui email. Cadangkan storage secara privat jika diperlukan dan jangan pernah menaruh file registry pada Blob Public.

## D. Verifikasi
- Login sebagai admin, lihat dashboard pengelolaan pengguna.
- Buat pengguna (mis. pengguna01), logout, login menggunakan akun pengguna; /admin.html tidak dapat digunakan untuk manajemen akun.
- Login sebagai admin lagi, nonaktifkan pengguna. Sesi pengguna akan dicabut dan login ditolak.
- Aktifkan kembali; reset password pengguna jika diperlukan.
- Pantau pemakaian Blob pada Vercel. Aplikasi memeriksa sesi sekitar tiap menit ketika terbuka/overlay aktif; pemeriksaan memerlukan operasi baca Blob. Jangan menjalankan banyak sesi terus-menerus pada plan gratis.

## E. Membuat APK Android
Versi native memuat halaman Vercel dalam WebView HTTPS dan memerlukan internet untuk autentikasi. Smart Scan tetap diproses pada perangkat (screenshot tidak diunggah ke server).
1. Setelah hosting berjalan, salin origin URL produksi Vercel, misalnya `https://nama-project.vercel.app` tanpa path.
2. GitHub repository → Settings → Secrets and variables → Actions → Variables → New repository variable.
3. Isi name `ASSISTANT_BASE_URL` dan value URL HTTPS produksi tersebut.
4. Actions → **Build Android debug APK** → Run workflow. Unduh artifact **8BP-Assistant-V5-debug** setelah build berhasil dan ekstrak APK-nya.
5. Alternatif Android Studio dengan SDK 35, JDK 17, Gradle 8.9:
   ```sh
   gradle :app:assembleDebug -PassistantBaseUrl=https://nama-project.vercel.app
   ```
   Paket ZIP bukan APK terkompilasi. Jika asal URL tidak diatur, APK menampilkan pesan konfigurasi.
6. Buka APK → login → ON Overlay Android → izinkan tampil di atas aplikasi lain. Tekan OFF untuk menghentikan. Overlay memeriksa sesi server sebelum dan selama aktif.
7. Browser Vercel biasa hanya memiliki panel dalam halaman; overlay sistem membutuhkan APK native.

### Panduan bidik
- Live Aim: pindah bola atau arahkan bidikan pada meja latihan; gunakan SEJAJARKAN, lalu TEMBAK (SIMULASI).
- Overlay Android: C pusat bola putih, T pusat bola target, P lubang, A arah bidikan yang Anda tetapkan. R−/R+ atur radius, KUNCI untuk panduan non-interaktif. Lakukan bidikan dan tembakan manual pada aplikasi yang mengizinkannya.
- Overlay tidak membaca game secara otomatis, tidak menembak otomatis, tidak menjamin bola masuk. Tidak ada injeksi touch/accessibility atau pengambilan layar otomatis.

## Struktur
- `web/public/`: login, admin, pengaturan akun, aset UI.
- `web/server/auth.cjs`: autentikasi server, pengelolaan akun dan sesi, hash password.
- `web/server/blob-store.cjs`: adaptor private Blob dan ETag.
- `web/api/`: Vercel Functions, halaman /app memerlukan sesi.
- `web/package.json`: dependency resmi Vercel Blob SDK.
- `app/`: shell Android (native).
- `.github/workflows`: test web dan build APK.

## Pengujian
- `node tests/auth.test.cjs` — uji otentikasi menggunakan storage memori (lulus).
- `node tests/blob-store.test.cjs` — uji adaptor Blob dengan SDK tiruan (lulus).
- `node tests/physics.test.cjs` — uji geometri dan simulasi.
- Tes UI Playwright opsional: `npm install --no-save playwright`, `npx playwright install chromium`, `python -m http.server 8765 --directory web/public`, lalu terminal kedua `node tests/browser.test.cjs`. Test ini memakai endpoint auth tiruan.
- Deployment sebenarnya belum dibuat, tidak ada akun Vercel yang terhubung pada lingkungan pengembangan ini. SDK produksi belum diuji terhadap store nyata; uji infrastruktur setelah deploy. APK belum dikompilasi/diuji pada perangkat Android. Uji UI browser belum dijalankan karena binary browser tidak tersedia.
