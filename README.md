# Patroli Sekuriti Universal

Sistem patroli sekuriti berbasis web untuk mencatat kunjungan petugas pada setiap titik QR. Setiap kunjungan diverifikasi menggunakan selfie dan GPS, disimpan dalam SQLite, serta dikirim sebagai notifikasi WhatsApp kepada operator dan administrator.

## Fitur

- Pengelolaan titik patroli per unit, termasuk tambah, detail, edit, hapus, cetak, dan unduh QR.
- Verifikasi wajah dengan foto referensi petugas terdaftar.
- Validasi jarak dan akurasi GPS dengan radius awal 1 meter yang dapat diatur pada setiap titik.
- Kunjungan berulang pada titik yang sama, dengan riwayat waktu, lokasi, jarak, dan selfie.
- Laporan berdasarkan periode, unit, petugas, atau titik serta ekspor Excel.
- Pengelolaan akun administrator dan operator, termasuk hak akses unit, pengaturan akun, dan nonaktivasi akun.
- Bot WhatsApp per operator unit dengan antrean pengiriman persisten.
- Pengaturan nama aplikasi dan logo, serta backup database dan bukti kunjungan.

## Persyaratan

- Node.js **22.12 atau lebih baru**, npm, dan Git.
- Koneksi internet untuk mengunduh model verifikasi wajah dan menghubungkan WhatsApp.
- Nomor WhatsApp operator untuk setiap unit yang digunakan.
- Domain HTTPS yang dapat diakses dari ponsel petugas untuk penggunaan di lapangan.

## Instalasi lokal

Clone repository dan instal dependensi.

```bash
git clone https://github.com/emmeril/patroli-sekuriti-universal.git
cd patroli-sekuriti-universal
npm ci
```

Buat konfigurasi lokal dari contoh yang disediakan.

**Windows (PowerShell)**

```powershell
Copy-Item .env.example .env
```

**Linux/macOS**

```bash
cp .env.example .env
```

Isi nilai berikut di `.env` sebelum menjalankan aplikasi pertama kali.

```dotenv
PUBLIC_BASE_URL=http://localhost:3200
HOST=127.0.0.1
PORT=3200
SESSION_COOKIE_SECURE=false
TRUST_PROXY_HOPS=0
TZ=Asia/Jakarta

INITIAL_ADMIN_NUMBER=6281234567890
INITIAL_ADMIN_USERNAME=admin
INITIAL_ADMIN_PASSWORD=ganti-dengan-password-kuat

DB_PATH=./data/patroli.sqlite
BAILEYS_AUTH_DATA_PATH=./.baileys_auth
FACE_MODEL_PATH=./models
```

Ganti nomor contoh dengan nomor WhatsApp administrator yang sebenarnya dan gunakan password sepanjang minimal 10 karakter. Akun awal dibuat pada inisialisasi database baru. Setelah itu, kelola akun melalui dashboard.

Unduh model wajah, bangun CSS dashboard, kemudian jalankan server.

```bash
npm run models:download
npm run build:css
node index.js
```

Buka [http://localhost:3200](http://localhost:3200) dan login dengan akun administrator yang telah dikonfigurasi. Pengujian dari komputer dapat memakai localhost. Untuk memindai QR dari ponsel, atur alamat publik HTTPS terlebih dahulu.

Model wajah yang digunakan berasal dari [face-api.js versi 0.22.2](https://github.com/justadudewhohacks/face-api.js/tree/0.22.2/weights). Perintah unduhan memasang model deteksi wajah, landmark wajah, dan pengenalan wajah yang diperlukan oleh aplikasi.

## Deployment ke server Linux dengan PM2

### 1. Siapkan server

Pastikan Node.js dan npm tersedia pada akun yang akan menjalankan aplikasi.

```bash
node --version
npm --version
git clone https://github.com/emmeril/patroli-sekuriti-universal.git
cd patroli-sekuriti-universal
npm ci
cp .env.example .env
```

Jika dependensi Canvas perlu dikompilasi, instal paket sistem yang diperlukan sesuai [dokumentasi node-canvas](https://github.com/Automattic/node-canvas#compiling).

### 2. Konfigurasi produksi

Edit file `.env`. Contoh konfigurasi untuk aplikasi di belakang reverse proxy atau Cloudflare Tunnel berikut menggunakan port internal 3201.

```dotenv
PUBLIC_BASE_URL=https://patroli.example.com
HOST=127.0.0.1
PORT=3201
SESSION_COOKIE_SECURE=true
TRUST_PROXY_HOPS=1
TZ=Asia/Jakarta

INITIAL_ADMIN_NUMBER=6281234567890
INITIAL_ADMIN_USERNAME=admin
INITIAL_ADMIN_PASSWORD=ganti-dengan-password-kuat

DB_PATH=./data/patroli.sqlite
BAILEYS_AUTH_DATA_PATH=./.baileys_auth
FACE_MODEL_PATH=./models
```

Sesuaikan domain, nomor WhatsApp, kredensial serta jumlah reverse proxy tepercaya dengan server Anda. Simpan `.env` di server dengan akses terbatas.

```bash
chmod 600 .env
npm run models:download
npm run build:css
```

### 3. Jalankan dengan PM2

```bash
npm install -g pm2
pm2 start ecosystem.config.js
pm2 status
pm2 logs patroli-sekuriti-universal
pm2 startup
pm2 save
```

Jalankan perintah tambahan yang ditampilkan `pm2 startup` untuk mengaktifkan startup otomatis. Konfigurasi PM2 membaca `.env` dari direktori project dan menjalankan satu instance proses agar SQLite, sesi WhatsApp, dan antrean notifikasi digunakan secara konsisten.

Referensi [konfigurasi aplikasi PM2](https://pm2.keymetrics.io/docs/usage/application-declaration/) dan [startup PM2](https://pm2.keymetrics.io/docs/usage/startup/).

### 4. Hubungkan domain publik

Hubungkan domain HTTPS yang tercantum dalam `PUBLIC_BASE_URL` ke origin HTTP `http://127.0.0.1:3201` menggunakan reverse proxy HTTPS atau Cloudflare Tunnel. Jika menggunakan Cloudflare Tunnel, pilih service HTTP dan masukkan alamat origin tersebut pada konfigurasi public hostname.

Buka domain melalui ponsel dan pastikan halaman login, izin kamera, dan GPS dapat diakses. Alamat `PUBLIC_BASE_URL` harus benar sebelum QR titik patroli dicetak.

### 5. Update aplikasi

```bash
git pull --ff-only
npm ci
npm run models:download
npm run build:css
pm2 restart ecosystem.config.js --update-env
pm2 save
```

Cadangkan data sebelum melakukan pembaruan.

## Penggunaan aplikasi

### 1. Siapkan unit dan pengguna

1. Login sebagai Administrator.
2. Buka **Patroli Sekuriti > Unit**, lalu tambahkan unit atau regu sekuriti.
3. Buka **Pengaturan > Manajemen Pengguna**, buat akun Operator Bot dengan nomor WhatsApp dan unit yang ditugaskan.
4. Tambahkan anggota pada **Patroli Sekuriti > Anggota**, isi nomor WhatsApp, pilih unit, dan unggah foto referensi wajah yang jelas.

### 2. Hubungkan bot WhatsApp

Buka **Pengaturan > Bot Anggota**. Pindai QR koneksi dari WhatsApp operator pada menu perangkat tertaut.

Pastikan status bot unit terhubung sebelum menguji notifikasi. Jika perlu menautkan ulang, gunakan tindakan reset sesi pada kartu bot yang sesuai. Setiap unit memakai nomor bot yang telah ditetapkan.

### 3. Kelola titik patroli

1. Buka **Patroli Sekuriti > Titik Patroli**, pilih **Tambah titik**.
2. Isi nama titik dan unit. Pilih **Peta** (OpenStreetMap) untuk melihat jalan atau **Satelit** (Esri World Imagery) untuk mengenali bangunan. Perbesar tampilan, lalu ketuk lokasi atau geser pin. Jika berada di lokasi, pilih **Gunakan GPS perangkat** dan izinkan akses lokasi. Koordinat juga bisa diisi manual.
3. Periksa lingkaran radius di peta. Radius awal **1 meter**. Setelah GPS terbaca, pilih **Pakai radius … m dari GPS** untuk memakai akurasi yang dibulatkan ke atas dalam meter. Saat memindai QR, jarak petugas dari titik dan akurasi GPS harus dalam batas radius yang disimpan.
4. Simpan titik, cetak atau unduh QR, lalu pasang QR pada lokasi fisik yang ditentukan.

Titik dapat dilihat, diedit, dinonaktifkan, dan dihapus. QR tetap sama ketika nama, koordinat, atau radius titik diedit. Penghapusan membatalkan QR terkait dan mempertahankan riwayat kunjungan sebelumnya.

### 4. Lakukan patroli

1. Petugas tiba di titik dan memindai QR dengan kamera ponsel.
2. Halaman verifikasi membuka nama titik dan unit secara otomatis.
3. Petugas memasukkan nomor WhatsApp terdaftar, mengizinkan kamera, mengambil selfie, dan mengirimkan verifikasi dengan GPS aktif.
4. Server memeriksa keanggotaan unit, kecocokan wajah, akurasi GPS, dan jarak terhadap titik.
5. Jika berhasil, kunjungan tercatat dan notifikasi WhatsApp berisi petugas, titik, unit, waktu, jarak, dan selfie masuk ke antrean pengiriman.

Petugas dapat mengulangi proses pada titik lain maupun mengunjungi kembali titik yang sama.

### 5. Pantau laporan

- **Riwayat Patroli** menampilkan kunjungan harian dan bukti selfie.
- **Laporan Patroli** menampilkan rekap petugas dan rincian kunjungan pada periode tertentu.
- Gunakan filter unit dan pencarian berdasarkan nama, nomor, atau titik.
- Klik **Unduh Excel** untuk mengunduh rekap petugas dan rincian kunjungan sesuai filter.

## Hak akses dan pengaturan akun

| Peran | Kewenangan |
| --- | --- |
| Administrator pusat | Mengelola unit, titik, anggota, pengguna, bot, laporan, serta pengaturan aplikasi. |
| Administrator unit | Mengelola titik, anggota, laporan, dan operator pada satu unit yang ditetapkan. |
| Pengelola Unit | Menambah, melihat, mengedit, menghapus titik patroli dan anggota, mengelola foto referensi, laporan, serta bot WhatsApp pada unit yang ditugaskan. |

Administrator pusat dapat memilih unit aktif melalui header dashboard. Pilihan **Semua unit** membuka manajemen pusat, termasuk pengaturan akun administrator lainnya.

Pada **Manajemen Pengguna**, administrator dapat mengatur cakupan notifikasi per unit. Setiap unit wajib memiliki penerima notifikasi administrator.

Baris **Akun saya** menyediakan pengaturan akun yang dapat diperbarui, penonaktifan akun, dan penghapusan akun. Kedua tindakan terakhir memerlukan password saat ini, mencabut seluruh sesi login, serta menghentikan penerimaan notifikasi administrator baru. Administrator pusat dapat mengaktifkan kembali akun nonaktif. Sistem memastikan administrator aktif lain tetap tersedia dengan akses seluruh unit.

## Penyimpanan dan backup

```bash
npm run backup
```

Backup menyimpan snapshot database dan direktori data pendukung ke lokasi `BACKUP_DIR` (default `data/backups`). Retensi dapat disetel melalui `BACKUP_RETENTION_DAYS`. Simpan database, foto referensi, foto bukti kunjungan, konfigurasi `.env`, dan sesi WhatsApp di lokasi privat yang terlindungi.

Variabel konfigurasi lengkap untuk pekerja verifikasi wajah, antrean WhatsApp, percobaan ulang notifikasi, dan backup tersedia pada [`.env.example`](.env.example).

## Pengujian

```bash
npm test
npm run build:css
```

Pengujian mencakup verifikasi radius dan koordinat, siklus kunjungan QR, hak akses unit, laporan Excel, autentikasi, pengelolaan akun, serta antrean notifikasi.

## Catatan penggunaan di lapangan

- Gunakan HTTPS agar kamera dan lokasi dapat diakses dari perangkat petugas.
- Radius 1 meter memerlukan akurasi GPS yang tinggi. Sesuaikan radius tiap titik dengan kondisi medan, terutama di dalam ruangan.
- Verifikasi wajah mencocokkan selfie dengan foto referensi. Pemeriksaan liveness dan pencegahan manipulasi GPS belum tersedia.
- Lindungi akses dashboard, database, foto wajah, dan sesi WhatsApp. Cadangkan data secara berkala.
