# Nimbus Design System

> Versi 1.1 · 20 Des 2026 · Status: dipakai di development. Ikuti [Riwayat perubahan](#16-riwayat-perubahan) di akhir dokumen.
> Sumber visual: [kanvas desain Nimbus](https://claude.ai/artifact/HxieTy3WK12rZ2TvftQGhd) (papan arah visual, layar Photos, Drive, viewer HP, impor, logo)

Dokumen ini adalah sumber kebenaran tampilan Nimbus. Ditulis untuk dua pembaca: **AI/developer** yang menulis kode (aturan tegas, token siap pakai) dan **manusia** yang ingin paham arah desainnya (penjelasan singkat di tiap bagian).

**Cara membaca untuk AI:**
- Kata **WAJIB** dan **JANGAN** adalah aturan keras. **Sebaiknya** adalah default yang boleh dilanggar dengan alasan jelas.
- Selalu pakai token (CSS variable atau kelas Tailwind dari token). JANGAN menulis nilai hex, px, atau durasi langsung di komponen.
- Kalau ada yang tidak tercakup di sini, ikuti pola komponen terdekat lalu catat di bagian [Keputusan terbuka](#15-keputusan-terbuka).

---

## Daftar isi

1. [Prinsip](#1-prinsip)
2. [Stack UI](#2-stack-ui)
3. [Token warna](#3-token-warna)
4. [Tipografi](#4-tipografi)
5. [Ruang, sudut, bayangan](#5-ruang-sudut-bayangan)
6. [Panel solid](#6-panel-solid)
7. [Ikon](#7-ikon)
8. [Gerak](#8-gerak)
9. [Layout & responsif](#9-layout--responsif)
10. [Komponen](#10-komponen)
11. [Pola UX](#11-pola-ux)
12. [Bahasa & teks (i18n)](#12-bahasa--teks-i18n)
13. [Aksesibilitas](#13-aksesibilitas)
14. [Logo](#14-logo)
15. [Keputusan terbuka](#15-keputusan-terbuka)
16. [Riwayat perubahan](#16-riwayat-perubahan)

---

## 1. Prinsip

| # | Prinsip | Artinya dalam kode |
|---|---|---|
| 1 | **Konten di depan** | Chrome UI netral dan tipis, bernuansa iCloud Photos dan Google Foto: latar putih kebiruan, grid foto rapat (gap 3 px) tanpa bingkai. Warna kuat dipakai untuk aksi, dan artinya tetap di semua layar. |
| 2 | **Akrab, bukan tiruan** | Pola yang dikenal dari iCloud Photos dan Google Foto (Library, Album, Live Photo, sidebar dengan item aktif berbentuk pil, header bulan besar) dengan logo, ikon, font, dan nama milik Nimbus. JANGAN memakai logo, ikon, font, atau nama produk Apple atau Google. |
| 3 | **Cepat terasa** | Thumbnail dulu, resolusi penuh menyusul. Grid besar WAJIB virtualized. Skeleton, bukan spinner, untuk area konten. |
| 4 | **Satu rumah, dua ruang** | Photos dan Drive berbagi sidebar, pencarian, toolbar, dan token yang sama. |
| 5 | **Privasi terlihat** | Semua yang terbuka ke publik (link berbagi via Funnel) WAJIB ditandai warna `--share` dan ikon berbagi. |
| 6 | **HP dulu, laptop juga** | Target sentuh minimal 44 × 44 px. Semua layar WAJIB berfungsi di lebar 360 px. |

---

## 2. Stack UI

Dipilih karena cocok dengan arah visual (token CSS, panel solid, komponen aksesibel) dan berjalan langsung di Windows 10 tanpa Docker.

| Kebutuhan | Pilihan | Catatan |
|---|---|---|
| Framework | **Next.js 16** (App Router) + React + TypeScript | Versi stabil terbaru saat ini 16.x ([nextjs.org/blog](https://nextjs.org/blog)). |
| Styling | **Tailwind CSS v4** | Konfigurasi CSS-first lewat `@theme`, cocok untuk token di bawah ([Tailwind v4](https://tailwindcss.com/blog/tailwindcss-v4)). |
| Komponen dasar | **shadcn/ui** (di atas Radix) | Sudah mendukung Tailwind v4 ([shadcn/ui Tailwind v4](https://ui.shadcn.com/docs/tailwind-v4)). Komponen disalin ke repo, jadi bebas di-restyle ke gaya Nimbus. |
| Ikon | **lucide-react** | Gaya garis 2 px, sesuai bagian 7. |
| Font | `next/font/google` → Plus Jakarta Sans, JetBrains Mono | Di-host sendiri saat build, jadi tetap jalan offline di localhost. |
| Tema terang/gelap | **next-themes** | Atribut `data-theme` di `<html>`. |
| i18n | **next-intl** | Bahasa default `id`, siap `en`. |
| Grid virtual | **@tanstack/react-virtual** | Untuk library puluhan ribu foto. |
| Animasi | CSS transition untuk hampir semua. **Motion** hanya untuk transisi thumbnail → viewer. | Lihat bagian 8. |

Struktur folder yang disarankan:

```
src/
├─ app/                 # route Next.js
├─ components/
│  ├─ ui/               # komponen shadcn yang sudah di-restyle
│  └─ nimbus/           # komponen khusus: PhotoTile, LiveBadge, ...
├─ styles/
│  └─ tokens.css        # SEMUA token di dokumen ini
└─ messages/
   ├─ id.json
   └─ en.json
```

---

## 3. Token warna

Warna dan font bisa dikustomisasi di akhir development. Karena itu semua nilai WAJIB lewat token di satu file `tokens.css`, supaya ganti tema cukup di satu tempat.

### 3.1 Token semantik

Paletnya mengikuti penataan warna Google Foto (latar putih kebiruan, abu netral, aksen biru, item aktif berupa pil biru muda) dan iCloud Photos (biru sebagai warna aksi). Mode gelap memakai abu arang netral, bukan biru malam.

| Token | Terang | Gelap | Dipakai untuk |
|---|---|---|---|
| `--bg` | `#F8FAFD` | `#131314` | latar halaman |
| `--surface` | `#FFFFFF` | `#1E1F20` | kartu, tabel, panel solid |
| `--surface-muted` | `#F1F3F4` | `#28292A` | latar segmented control, skeleton |
| `--border` | `#DADCE0` | `#444746` | garis tepi, pemisah |
| `--text` | `#1F1F1F` | `#E3E3E3` | teks utama |
| `--text-muted` | `#5F6368` | `#C4C7C5` | teks sekunder, label |
| `--accent` | `#1A73E8` | `#1A73E8` | tombol utama, item aktif, cincin fokus |
| `--accent-fg` | `#FFFFFF` | `#FFFFFF` | teks di atas `--accent` dan warna fungsi solid |
| `--accent-soft` | `#E8EAED` | `#37393C` | latar item aktif atau terpilih (pil sidebar, segmented, chip). Abu-abu netral, bukan biru: sedikit lebih gelap dari panel di tema terang, sedikit lebih terang di tema gelap. |
| `--accent-text` | `#0842A0` | `#A8C7FA` | teks aksen di atas latar lembut |

Di mode gelap, warna isian tombol sengaja sama dengan mode terang (lebih dalam, teks putih). JANGAN memakai warna pastel terang sebagai isian di mode gelap.

### 3.2 Warna fungsi dan warna ruang

Setiap warna punya tiga varian: penuh (isian, titik, ikon), lembut (latar), dan teks (di atas latar lembut). Warna ruang (Favorit, Album, Drive) hanya dipakai untuk penanda kecil seperti hati favorit dan segmen meter penyimpanan. `--accent` tidak berganti per ruang: selalu biru.

| Fungsi / ruang | Token | Penuh | Lembut (terang) | Teks (terang) |
|---|---|---|---|---|
| Library | `--photos` | `#1A73E8` | `#E8EAED` (gelap `#37393C`) | `#0842A0` |
| Favorit | `--fav` | `#D6204F` | `#FDE0E8` | `#A1103A` |
| Album | `--album` | `#B06000` | `#FEEFC3` | `#7A4100` |
| Drive | `--drive` | `#0F766E` | `#CCFBF1` | `#115E59` |
| Dibagikan publik | `--share` | `#7C3AED` (gelap `#8046EE`) | `#EDE9FE` | `#5B21B6` |
| Sukses / terima / impor | `--success` | `#188038` | `#CEEAD6` | `#0D652D` |
| Hapus / error | `--danger` | `#D93025` | `#FAD2CF` | `#A50E0E` |
| Live Photo | `--live` | `#4DA3FF` | `#FEF3C7` | `#92400E` |

Kontras teks putih di atas warna penuh terang: Library 4,5, Favorit 5,0, Album 4,7, Drive 5,5, Berbagi 5,7, Sukses 5,0, Hapus 4,8. JANGAN memakai warna penuh sebagai teks di atas putih. Pakai varian "Teks".

### 3.3 Warna tombol dan ikon

Semua tombol dan ikon navigasi berwarna **biru** (`--accent`). Hanya dua warna lain yang boleh jadi isian tombol, karena artinya tetap:

| Aksi | Warna |
|---|---|
| Semua aksi biasa (Upload, Cari, Album baru, Bagikan, Salin link, Buat link) | `--accent` biru |
| Terima, Mulai impor | `--success` hijau |
| Hapus, Cabut, Kosongkan, konfirmasi penghapusan | `--danger` merah |

Pengecualian kecil yang menandai keadaan, bukan aksi: hati Favorit yang aktif berwarna `--fav`, dan ikon "dibagikan" di tabel Drive berwarna `--share`.

### 3.4 `tokens.css`

Sumber kebenaran nilai ada di `apps/web/src/styles/tokens.css`. Ringkasnya:

```css
@theme inline {
  --color-accent: var(--accent);          /* + -fg, -soft, -text */
  --color-fav: var(--fav);                /* + -soft, -text; sama untuk album, drive, share, success, danger */
  --radius-thumb: 4px;  --radius-sm: 10px;  --radius-md: 14px;
  --radius-lg: 20px;    --radius-xl: 26px;  --radius-pill: 999px;
}
:root {
  --bg: #f8fafd;  --surface: #ffffff;  --surface-muted: #f1f3f4;
  --border: #dadce0;  --text: #1f1f1f;  --text-muted: #5f6368;
  --photos: #1a73e8;  --accent: var(--photos);  --accent-fg: #ffffff;
}
[data-theme="dark"] {
  --bg: #131314;  --surface: #1e1f20;  --surface-muted: #28292a;
  --border: #444746;  --text: #e3e3e3;  --text-muted: #c4c7c5;
  --accent-fg: #ffffff;
}
```

---

## 4. Tipografi

Satu keluarga huruf: **Plus Jakarta Sans** (gratis, dibuat desainer Indonesia). **JetBrains Mono** hanya untuk path, checksum, dan kode.

| Peran | Ukuran / tinggi baris | Berat | Spasi huruf | Contoh |
|---|---|---|---|---|
| Display | 40 / 44 | 800 | −0.03em | "Desember 2026" di header bulan |
| Judul | 28 / 34 | 700 | −0.02em | judul album, judul halaman |
| Judul toolbar | 22 / 28 | 800 | −0.02em | judul di toolbar |
| Subjudul | 18 / 26 | 600 | 0 | "Sabtu, 19 Des · Ubud" |
| Body | 15 / 22 | 400 | 0 | teks umum |
| Body kecil | 14 / 20 | 500 | 0 | item sidebar, sel tabel |
| Caption | 12 / 16 | 600 | 0 | nama file, ukuran, meta |
| Label | 11 / 14 | 700 | 0.08em, UPPERCASE | judul grup sidebar |

Aturan:
- WAJIB `font-variant-numeric: tabular-nums` untuk ukuran file, jumlah, tanggal, durasi video.
- Format angka dan tanggal WAJIB lewat `Intl` sesuai locale (`24.318` untuk id, `24,318` untuk en). JANGAN memformat manual.
- Teks minimal 12 px. JANGAN lebih kecil, termasuk badge.

---

## 5. Ruang, sudut, bayangan

**Spasi:** kelipatan 4 px. Skala yang dipakai: 4, 8, 12, 16, 20, 24, 32, 48, 64. Di Tailwind v4 ini sesuai skala default (`p-1` = 4 px).

**Sudut:** makin besar elemennya, makin bulat, seperti awan.

| Elemen | Token |
|---|---|
| Thumbnail foto | `--radius-thumb` (4 px) |
| Chip kecil, item menu | `--radius-sm` (10 px) |
| Input, menu dropdown | `--radius-md` (14 px) |
| Kartu, tabel | `--radius-lg` (20 px) |
| Panel (sidebar, toolbar, sheet) | `--radius-xl` (26 px) |
| Semua tombol, item sidebar, segmented control, badge | `--radius-pill` |

**Bayangan:** hanya untuk lapisan yang melayang (menu, modal, viewer, panel). Kartu di atas `--bg` cukup pakai garis tepi `--border`, tanpa bayangan.

---

## 6. Panel solid

Nimbus **tidak memakai efek kaca**. Sidebar, toolbar, bar pilihan, toast, dan panel unggahan adalah panel solid yang mengambang 12 px dari tepi, dengan garis tepi tipis dan bayangan lembut. Pemilik memilih tampilan ini karena lebih tenang dan lebih mudah dibaca di atas foto.

### 6.1 Varian

| Varian | Latar | Dipakai di |
|---|---|---|
| `panel` | `--surface`, garis `--border`, bayangan `--float` | sidebar, toolbar, bottom bar, bar pilihan, toast, panel unggahan |
| `panel-dark` | `#18181A`, garis putih 14%, teks putih | kontrol di viewer foto dan pratinjau Drive (selalu gelap, apa pun temanya) |

### 6.2 Implementasi

```css
@utility panel {
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--float);
}
@utility panel-dark {
  background: #18181a;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: var(--float);
  color: white;
}
```

### 6.3 Aturan

- WAJIB: panel hanya untuk **navigasi dan kontrol**. JANGAN dipakai untuk konten (kartu foto, isi tabel, teks panjang).
- JANGAN memakai `backdrop-filter`, transparansi, atau kilau tepi pada panel. Tidak ada pengaturan efek kaca.
- Panel boleh menumpuk paling banyak 2 lapis. Elemen di dalam panel memakai `--surface-muted` untuk membedakan diri.

---

## 7. Ikon

- Library: **lucide-react**, garis 2 px, ujung membulat, grid 24 px.
- Ukuran: 16 (di dalam badge), 18 (di tombol), 20 (sidebar), 24 (bottom bar dan viewer).
- Warna ikon ikut `currentColor`. Ikon di item aktif ikut `--accent-text`.
- JANGAN memakai emoji sebagai ikon. JANGAN memakai ikon atau logo merek lain.
- Ikon tanpa label WAJIB punya `aria-label` di tombolnya. Ikon dekoratif WAJIB `aria-hidden="true"`.

Pemetaan ikon inti:

| Konsep | Ikon lucide |
|---|---|
| Library | `Image` |
| Favorit | `Heart` |
| Live Photo | ikon kustom `LiveIcon`: 2 lingkaran + 1 lingkaran putus-putus, warna `--live` |
| Video | `Video` |
| Album | `Layers` |
| File / folder Drive | `Folder`, `File` |
| Terbaru | `Clock` |
| Impor | `Download` |
| Upload | `Upload` |
| Dibagikan | `Share` (warna `--share`) |
| Sampah | `Trash2` |
| Cari | `Search` |

---

## 8. Gerak

| Interaksi | Durasi | Easing |
|---|---|---|
| Hover, fokus, ganti warna | `--duration-fast` (160 ms) | `--ease-out` |
| Buka menu, toast muncul | 200 ms | `--ease-out` |
| Buka viewer (thumbnail membesar ke layar penuh) | `--duration-base` (240 ms) | `--ease-out`, pakai Motion `layoutId` |
| Mulai putar Live Photo saat hover | tunda 400 ms, lalu fade-in video 160 ms | linear |

- WAJIB: hormati `prefers-reduced-motion`. Saat aktif, semua transisi posisi dan skala dimatikan (langsung ke kondisi akhir), dan Live Photo tidak diputar otomatis saat hover.
- JANGAN memakai animasi yang berjalan sendiri terus-menerus (carousel otomatis, shimmer di luar skeleton).

---

## 9. Layout & responsif

| Lebar | Navigasi | Grid foto |
|---|---|---|
| ≥ 1280 px | Sidebar panel 236 px, mengambang 12 px dari tepi | 6–8 kolom |
| 1024–1279 px | Sidebar panel 236 px | 5 kolom |
| 768–1023 px | Sidebar ikon 72 px | 4 kolom |
| < 768 px | **Bottom bar panel** 4 tab: Library, Album, Drive, Lainnya | 3 kolom |

- Toolbar atas: panel setinggi 68 px, mengambang 12 px dari tepi. Konten grid scroll di bawah toolbar.
- Grid foto: gap 3 px, thumbnail persegi, dikelompokkan per hari dengan header tanggal + lokasi.
- Scrubber tanggal di sisi kanan grid (desktop) untuk loncat bulan/tahun.
- Panel detail Drive: panel 320 px di kanan. Di HP berubah jadi bottom sheet.
- Halaman WAJIB tidak scroll horizontal di 360 px. Tabel lebar dibungkus `overflow-x: auto`.

---

## 10. Komponen

Komponen dasar diambil dari shadcn/ui lalu di-restyle dengan token di atas. Komponen khusus Nimbus diberi prefix folder `components/nimbus/`.

### 10.1 Tombol

Semua tombol berbentuk **pil** (`--radius-pill`), seperti iCloud Photos dan Google Foto.

| Varian | Tampilan | Kapan |
|---|---|---|
| `primary` | isian `--accent` biru, teks `--accent-fg`, kilau tipis | aksi utama (Upload, Lanjut, Cari, Album baru, Buat link) |
| `success` | isian `--success` hijau | Terima, Mulai impor |
| `danger` | isian `--danger` merah | konfirmasi hapus, Cabut |
| `danger-soft` | latar `--danger-soft`, teks `--danger-text` | Hapus atau Kosongkan di toolbar |
| `secondary` | latar `--surface`, garis `--border` | aksi kedua |
| `soft` | latar `--accent-soft`, teks `--accent-text` | aksi ringan (Bagikan, Salin link) |
| `ghost` | tanpa latar, hover `--surface-muted` | aksi di toolbar, bar pilihan, dan viewer |

- WAJIB: biru untuk semua aksi biasa. JANGAN menambah warna isian tombol baru tanpa mencatatnya di sini.
- Tinggi 44 px (default) atau 40 px (toolbar desktop).
- Ikon 18 px di kiri label, jarak 8 px.

### 10.2 Komponen khusus Nimbus

| Komponen | Isi dan perilaku |
|---|---|
| `Panel` | utilitas `panel` atau `panel-dark` (bagian 6). |
| `Sidebar` | logo + grup PHOTOS / DRIVE / LAINNYA, item 40 px. Item aktif: latar `--accent` 14%, teks `--accent-text`. Progres impor tampil sebagai persen di item Impor. Meter disk di bawah. |
| `Toolbar` | judul + meta, tombol Upload. Jenis dan skala waktu ada di baris kontrol di bawahnya. |
| `KindFilter` | `Segmented` jenis di dalam `ViewControls`. Pilihan disimpan di `localStorage` dan berlaku di semua tampilan foto. Tetap tampil walau hasilnya kosong supaya bisa kembali ke Semua. |
| `FilterChips` | pil `--accent-soft` untuk tanggal (dari Kenangan) atau area (dari Peta) yang sedang menyaring Library, dengan tombol X. Tinggi 36 px (44 px di layar sentuh). |
| `DriveSearch` | input pil di atas tabel Drive, menyaring nama file di folder yang dibuka (tanpa pindah halaman). Kosong lagi saat pindah folder. |
| `SettingsPage` | bagian Tampilan (tema), Live Photo (putar otomatis), Akun (Keluar, tombol `danger`). Semua pilihan memakai `Segmented`. |
| `StorageSettings` | bagian "Lokasi penyimpanan" di Pengaturan. **Satu lokasi** untuk semua data (foto dan video asli, thumbnail, Drive, cadangan): satu baris berisi jalur, pemakaian, sisa ruang drive, dan satu tombol Pindahkan yang membuka dialog isian jalur tujuan. Setelah selesai, baris abu-abu "Data lama masih ada di …" dengan tombol Hapus data lama dan dialog konfirmasi. Progres pemindahan tampil sebagai kartu di `ProcessPopup`. |
| `PhotoTile` | thumbnail seukuran rasio aslinya (rata baris seperti Google Foto, `--radius-thumb`, jarak 3 px). Klik membuka penampil. Ctrl/Cmd+klik menambah atau mencabut satu pilihan, Shift+klik memilih rentang, dan selama ada yang terpilih klik biasa ikut memilih. Terpilih: cincin aksen 3 px. Overlay: `LiveBadge` kiri atas, durasi video kanan bawah. Saat kursor di atas: "…" kanan atas dan hati kiri bawah (ikon 16 px di lingkaran 24 px). Di layar sentuh ketuk membuka. | Klik kanan membuka `AssetMenu`, atau menu seluruh pilihan saat mode pilih. |
| `LiveBadge` | pil gelap transparan `rgba(15,23,42,.62)`, ikon Live warna `--live`, teks "LIVE" 12 px tebal. Bisa diklik untuk mematikan putar otomatis. |
| `SelectionBar` | pil panel di bawah tengah: "N dipilih" + Tambah ke album, Bagikan, Unduh, Hapus. |
| `ViewControls` | di header, sebelum Upload. Skala waktu (Hari, Bulan, Tahun, Semua) sebagai `Segmented`, tampil ≥ 768 px. Filter jenis (Semua, Foto, Live, Video) lewat satu tombol ikon penyetel berwarna biru yang membuka menu `panel` berisi daftar bertanda centang, dengan titik biru di ikon kalau jenis bukan Semua. Di bawah 768 px menu itu juga memuat skala waktu. |
| `MonthPicker` | tombol kalender (ikon biru) di header, paling kiri di antara kontrol Library, mengikuti iCloud Photos web. Membuka jendela `panel` dua kolom: **daftar tahun** di kiri (tahun aktif berlatar `--accent-soft`) dan di kanan judul tahun dengan **kisi bulan 3 kolom** berisi foto sampul (foto pertama bulan itu) dan nama bulan di pita gelap bawah. Hanya bulan yang punya foto yang ditampilkan dan dimuat, urut dari Januari. Memilih bulan menutup jendela dan menggulir grid ke sana. Sampul dimuat hanya saat jendela terbuka. |
| `DateScrubber` | kapsul melayang ala iOS di tepi kanan, hanya ≥ 768 px. Kapsul 36 px (tepi, `shadow-float`) berisi tahun tebal dan titik bulan; muncul saat menggulir atau saat kursor di penggaris, memudar 300 ms setelah 2,5 detik. Penanda aktif (aksen biru, 3 px) selalu terlihat, melebar saat kapsul muncul, dengan kapsul bulan di sampingnya. Garis hover (warna teks, 2 px) mengikuti kursor dengan kapsul bulannya sendiri. Seret mulus tanpa berhenti per bulan; panah atas/bawah loncat per bulan. | Bilah bawaan browser disembunyikan. |
| `PathPicker` | pengganti kolom ketik jalur: kotak abu-abu berisi jalur terpilih (atau "Belum ada yang dipilih") dan tombol sekunder berikon **Pilih folder…** / **Pilih file ZIP…** yang membuka jendela File Explorer asli di komputer Nimbus (Windows). Dipakai di impor folder/ZIP dan dialog pindah lokasi penyimpanan. Tombol aksi utama tetap nonaktif sampai ada pilihan. |
| `ProcessPopup` | tumpukan kartu panel di **pojok kanan bawah** (lebar maks 20 rem) untuk semua proses yang berjalan: unggahan (dengan progres dan tombol tutup setelah selesai), pemrosesan file (dengan tombol Hentikan merah-lembut yang menghentikan paksa dan menandai filenya gagal), pengenalan wajah (progres), dan impor iCloud (tombol Lihat). Tidak terlihat kalau tidak ada proses. Di HP naik di atas toast. |
| `PhotoViewer` | modal berwarna mengikuti tema (`bg-surface`, ikon aksen biru), meniru iCloud web: kiri bilah atas berisi kembali (<), layar penuh, penggeser zoom (− ○── +) dan tombol mode zoom; tengah berisi lokasi (tebal) dan baris kecil tanggal, jam, "n dari total"; kanan berisi info, bagikan, suka, unduh, hapus, dan "…". Tombol unduh langsung mengunduh versi paling kompatibel (JPEG atau MP4 H.264); pilihan lain (Live Photo ZIP, file asli, kompatibel) ada di "…" > Opsi unduhan lainnya. "…" dan klik kanan di mana pun di penampil (juga layar penuh) membuka `AssetMenu`. Panah berbentuk lingkaran 48 px. Video lama dihentikan dan sumbernya dilepas saat berpindah. Foto di tengah, deretan thumbnail sempit (28 px, yang dilihat 48 px dengan cincin aksen) di bawah dan selalu terpusat. Panah hanya muncul di 18% tepi kiri/kanan. Klik dua kali tidak memperbesar. Di luar mode zoom, scroll pindah foto (jeda 450 ms); dalam mode zoom, scroll memperbesar dan tahan klik kiri menggeser. Live Photo diputar saat kursor di fotonya, bukan di tanda LIVE. Layar penuh: bilah atas muncul saat kursor di atas. | Menu unduh memakai `panel`. |
| `FileTable` | `<table>` asli: Nama, Diubah, Ukuran, Akses. Badge "Publik" warna `--share`. Baris terpilih latar `--accent` 8%. |
| `DropZone` | garis putus-putus `--accent` 35%, teks "Tarik file atau folder ke sini untuk upload". |
| `ImportWizard` | sheet panel, stepper 3 langkah (Sumber, Atur, Proses), 3 kartu sumber, kartu progres dengan statistik. |
| `StorageMeter` | bar 6 px, segmen Foto (`--accent`) dan Drive (`--accent` 60%), label disk dan GB. |
| `Toast` | panel, kiri bawah (desktop) atau atas bottom bar (HP). Proses berjalan memakai `ProcessPopup` di kanan bawah, bukan toast. Untuk hapus WAJIB ada tombol **Batalkan** selama 6 detik. |

### 10.3 Status kosong, muat, dan error

- **Muat:** skeleton dengan bentuk yang sama dengan kontennya (kotak abu-abu `--surface-muted`). Spinner hanya di dalam tombol yang sedang memproses.
- **Kosong:** ikon 48 px, satu kalimat penjelasan, satu tombol aksi. Contoh: "Belum ada foto. Impor dari iCloud atau upload dari laptop." + tombol **Impor**.
- **Error:** jelaskan apa yang gagal dan apa yang bisa dilakukan. Contoh: "3 file gagal diimpor. Coba ulang?" + tombol **Coba ulang**. JANGAN menampilkan pesan error mentah dari server.

---

## 11. Pola UX

| Momen | Perilaku | Alasan |
|---|---|---|
| Lihat Live Photo | Desktop: hover 400 ms di thumbnail atau viewer, video main tanpa suara. HP: tekan lama. Badge LIVE bisa diklik untuk mematikan. | Sesuai kebiasaan di HP, tanpa autoplay yang bikin grid ramai. |
| Jelajah library | Grid per hari, zoom Tahun / Bulan / Hari / Semua, scrubber tanggal. | Library puluhan ribu foto tetap mudah dinavigasi. |
| Pilih banyak | Klik lingkaran di thumbnail, Shift+klik untuk rentang, drag-select di desktop. `SelectionBar` muncul. | Aksi massal tanpa mode khusus. |
| Impor iCloud | Wizard 3 langkah. Bisa ditutup, impor jalan di background, progres tampil di sidebar, notifikasi saat selesai. | Impor ribuan file makan waktu lama. |
| Berbagi | Link publik selalu warna `--share`, punya tanggal kedaluwarsa dan tombol cabut. Item yang dibagikan diberi ikon kecil di grid. | Mencegah berbagi tanpa sadar. |
| Hapus | Masuk Sampah 30 hari + toast Batalkan. Hapus permanen hanya dari Sampah, dengan dialog konfirmasi. | Kenangan tidak boleh hilang karena salah klik. |
| Pintasan keyboard | `/` cari, `U` upload, `F` favorit, `Delete` hapus, `←` `→` foto sebelumnya/berikutnya di viewer, `Esc` tutup. | Cepat untuk pengguna desktop. Pintasan hanya aktif saat fokus tidak di input. |

---

## 12. Bahasa & teks (i18n)

- Bahasa utama **Indonesia** (`id`), lalu dikembangkan ke **Inggris** (`en`).
- WAJIB: tidak ada teks UI yang ditulis langsung di komponen. Semua teks lewat `next-intl` dengan kunci bernama per area, misalnya `photos.toolbar.upload`, `import.step.source`.
- WAJIB: jumlah memakai aturan plural ICU, misalnya `{count, plural, other {# foto}}`.
- Tanggal dan angka lewat `Intl.DateTimeFormat` / `Intl.NumberFormat` dengan locale aktif. Zona waktu default `Asia/Jakarta`.
- Desain WAJIB tahan teks 30% lebih panjang (bahasa Inggris dan bahasa lain bisa lebih panjang). JANGAN memberi lebar tetap pada tombol berlabel.

**Gaya bahasa (id):**
- Santai dan jelas, pakai "kamu". Contoh: "Kamu boleh menutup layar ini."
- Label tombol berupa kata kerja: Upload, Impor, Bagikan, Hapus, Batalkan.
- Istilah yang dipertahankan dalam bahasa Inggris: Live Photo, Upload, Library, Drive, Album.
- Kalimat pendek, tanpa jargon teknis di UI (jangan tulis "ContentIdentifier" atau "icloudpd" di tempat utama; boleh di detail lanjutan).

---

## 13. Aksesibilitas

- Kontras teks minimal **4.5:1** (3:1 untuk teks ≥ 24 px dan ikon penting), di semua tema dan di atas foto.
- Semua kontrol memakai elemen asli: `<button>`, `<a href>`, `<input>` + `<label>`, `<table>`. JANGAN `onClick` di `<div>`.
- Fokus keyboard WAJIB terlihat: cincin 2 px `--accent` dengan offset 2 px.
- Thumbnail foto WAJIB punya teks alternatif (dari keterangan, tempat, atau tanggal), misalnya "Foto, 19 Des 2026, Ubud".
- Warna bukan satu-satunya penanda: status publik juga pakai label "Publik", Live Photo pakai teks "LIVE".
- Target sentuh minimal 44 × 44 px.
- Hormati `prefers-reduced-motion` dan `prefers-reduced-transparency`.

---

## 14. Logo

**Simbol terpilih: awan lensa** (konsep C). Satu siluet padat dari tiga lingkaran dan alas datar, dengan lubang lensa dan titik di tengah: foto dan cloud dalam satu tanda.

SVG master (satu warna, pakai `currentColor`):

```svg
<svg viewBox="11 -3 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Nimbus">
  <defs>
    <mask id="nimbus-lens">
      <rect x="0" y="-10" width="130" height="120" fill="#fff"/>
      <circle cx="60" cy="53" r="12" fill="#000"/>
      <circle cx="60" cy="53" r="4.5" fill="#fff"/>
    </mask>
  </defs>
  <g fill="currentColor" mask="url(#nimbus-lens)">
    <circle cx="32" cy="58" r="18"/>
    <circle cx="60" cy="44" r="26"/>
    <circle cx="88" cy="56" r="20"/>
    <rect x="32" y="56" width="56" height="20"/>
  </g>
</svg>
```

Catatan untuk developer: `id` mask WAJIB unik kalau logo muncul lebih dari sekali di satu halaman (pakai `useId()` di React).

| Varian | Aturan |
|---|---|
| Simbol di sidebar | selalu biru `--accent`, di tema terang maupun gelap. Teks "Nimbus" memakai `--text`: hitam di latar terang, putih di latar gelap. |
| Ikon aplikasi (PWA) | Kotak sudut 22% dari sisi, gradasi biru `#7CC0FF → #2F7BF5 → #1D4ED8` (160°), simbol putih 66% lebar, kilau kaca di atas. Versi gelap: latar `#25324D → #0B1220`, simbol `#93C5FD`. |
| Wordmark | Simbol + "Nimbus" Plus Jakarta Sans 700, spasi huruf −0.045em. Jarak simbol ke teks = diameter lubang lensa. |
| Favicon 16 px | Pakai awan tanpa lubang lensa (lubang hilang di ukuran ini). Mulai 32 px pakai simbol lengkap. |

JANGAN: memberi garis tepi atau gradasi pada simbol satu warna, memutar atau menarik simbol, mengganti warna di luar palet, atau meletakkan simbol langsung di atas foto tanpa panel kaca.

Ruang aman di sekeliling logo minimal setinggi lubang lensa.

---

## 15. Keputusan terbuka

| Topik | Status sekarang | Kapan diputuskan |
|---|---|---|
| Warna aksen dan font final | Biru `#1A73E8` + Plus Jakarta Sans, bisa diganti di akhir development lewat `tokens.css` | Akhir development |
| Tema | Ikut sistem, bisa dipilih manual di Pengaturan. Efek kaca sudah dihapus. | Selesai |
| Bahasa Inggris | Struktur i18n siap sejak awal, terjemahan `en` ditambahkan setelah fitur inti stabil | Setelah MVP |
| Lokasi file | Disimpan di file proyek, dipindah ke repo (`docs/design-system.md`) saat development mulai | Awal development |

---

## 16. Riwayat perubahan

Dokumen ini WAJIB diperbarui setiap kali tampilan berubah atas permintaan pemilik. Tambahkan baris baru di atas.

| Tanggal | Perubahan | Alasan |
|---|---|---|
| 20 Des 2026 | Skeleton untuk data yang lambat dimuat: `Skeleton` (balok berdenyut), `Loading` (pembungkus `role=status` dengan teks untuk pembaca layar), `CardSkeleton`, `RowSkeleton`, `TileCardSkeleton`. Dipakai di Impor (kartu iCloud, riwayat, penyimpanan), Album, Orang, Link berbagi, File, Peta, dan pengaturan penyimpanan. Bentuknya meniru isi aslinya supaya halaman tidak melompat. | Permintaan pemilik. |
| 20 Des 2026 | Penataan mengikuti referensi 21st.dev (dialog konfirmasi, menu klik kanan, kartu album). Dialog: lingkaran ikon lembut di depan judul (merah dengan segitiga peringatan untuk bahaya, biru dengan tanda tanya untuk konfirmasi biasa). Menu: pintasan papan ketik di kanan item, hanya yang benar-benar berlaku (Ctrl+A, Ctrl+D). Kartu album dan orang tanpa bingkai: sampul membulat bershadow tipis, nama dan jumlah di bawahnya, latar lembut saat disorot. Optimisasi: tile grid dibungkus `memo` dengan pengendali lewat ref, `PhotoViewer` dimuat malas setelah foto pertama dibuka. | Permintaan pemilik. |
| 20 Des 2026 | Pemberitahuan memakai komponen Toast dari 21st.dev (Base UI `@base-ui/react/toast`): menumpuk dan menyusut ke belakang, melebar saat kursor di atasnya (timer berhenti), bisa digeser untuk menutup. Bentuknya tetap `ToastCard` Nimbus (nada biru, hijau, kuning, merah). Setiap toast punya bilah hitung mundur yang menyusut lalu toast hilang sendiri: sukses 4 dtk, info 6 dtk, peringatan dan gagal 7 dtk. Kartu "Gambar disalin"-seperti unggahan selesai ikut hilang otomatis. Kartu proses tidak punya batas waktu, dan kalau disembunyikan mengecil jadi bulatan supaya tetap bisa dipantau. Tumpukan pemberitahuan menempel di atas kartu proses. | Permintaan pemilik. |
| 20 Des 2026 | Tile: tombol "…" saat kursor di atas diganti lingkaran centang untuk memilih (putih bergaris, latar hitam 30%, biru terisi saat terpilih dan selalu tampil). Hati memakai lingkaran hitam 30% tanpa bayangan, halus tapi masih terbaca. Menu klik kanan tetap ada. Penampil: ikon hapus merah, dan scroll di atas video memindahkan foto seperti di atas gambar. | Permintaan pemilik. |
| 20 Des 2026 | Satu kartu `ToastCard` untuk semua pemberitahuan dan proses (unggah, pemrosesan, analisis wajah, impor, pemindahan penyimpanan), menumpuk di pojok kanan bawah. Nada: biru/putih biasa, hijau berhasil, kuning peringatan (token `--warning`), merah gagal atau bahaya. Teks panjang membungkus, ikon di kiri, tombol tutup di kanan, jeda saat kursor di atasnya. Kartu proses punya bilah progres dan bisa disembunyikan menjadi bulatan; tombol Batalkan/Hentikan berwarna merah dan meminta konfirmasi lewat modal. Tile Library memakai rasio asli tanpa potong dan tanpa zoom (`object-contain`), sudut `--radius-thumb` tetap saat terpilih. Ctrl/Cmd+D membatalkan pilihan. Ikon hapus album merah. Orang bisa dihapus (menu kartu dan halaman orang). Yang disembunyikan tidak muncul di Favorit, album, orang, dan potret wajah. | Permintaan pemilik. |
| 20 Des 2026 | Penampil tidak lagi memilih foto saat ditutup dan video tidak diputar otomatis (tekan putar sendiri). Zoom lewat scroll tidak lagi meloncat (nilai gema dari penggeser diabaikan). Tile terpilih mengecil (skala 0,86, sudut membulat) selain cincin biru. Rasio tile dibatasi 0,7 sampai 1,7 agar tidak gepeng atau terlalu terpotong; thumbnail 720 px. Ganti nama: klik dua kali lalu ketik langsung di tempat, Enter menyimpan, baru muncul dialog konfirmasi (`AskDialog`). Tambah Pilih semua (Ctrl/Cmd+A dan menu pilihan). Penggaris gulir: garis bulan tipis dan garis tahun panjang di kolom kanan, angka tahun di kolom sendiri sehingga tidak tertutup jarum, kapsul bulan di luar kolom angka. | Permintaan pemilik. |
| 20 Des 2026 | Grid Library rata baris menurut rasio asli foto (server mengirim `ratios` per hari, thumbnail kini 512 px sisi terpanjang tanpa dipotong); baris terakhir tiap kelompok setinggi sasaran. Klik membuka penampil, pilih lewat Ctrl/Shift. Aksi pilihan di header hanya muncul dalam mode pilih; klik kanan saat memilih membuka menu pilihan. Favorit pilihan jamak menjadi hapus favorit bila semuanya sudah favorit. Skala waktu, jenis, dan ukuran thumbnail jadi tiga bagian terpisah dalam satu jendela filter; pemilih bulan tetap di header. Menu klik kanan memakai lapisan penutup: halaman tidak bisa disentuh atau digulir sampai menu ditutup. Penghapusan biasa meminta konfirmasi (dihapus permanen setelah 30 hari). Yang disembunyikan tidak bisa difavoritkan, dibagikan, atau dimasukkan ke album (UI dan server); ikon Sembunyikan jadi mata tercoret. Penampil: panel info menjadi kolom di samping foto (panah tidak tertimpa), foto berbayangan di tema terang. Halaman kosong hanya ikon, judul, subjudul. Ganti nama lewat klik dua kali pada nama lalu dialog konfirmasi. | Permintaan pemilik. |
| 20 Des 2026 | Aksi pilihan pindah ke header halaman (berbagi, favorit, unduh, hapus, "…"): abu-abu dan mati saat belum ada yang dipilih, biru saat ada; di Sampah jadi pulihkan dan hapus permanen. Bilah melayang bawah dihapus. Slider ukuran thumbnail (− ○── +) di header Library. `EmptyState` baru: kartu garis putus-putus dengan ikon di lingkaran biru muda, judul, petunjuk, aksi. Kartu album dan orang: border, bayangan `--float`, tombol hapus dan "…" saat hover, klik kanan membuka `PopupMenu` (lebar 208 px, item 36 px), ganti nama langsung di tempat (`InlineName`, pensil di samping nama) tanpa dialog. Halaman album dan orang punya tombol kembali di header. Peta mengisi layar tanpa gulir. "Arsip" menjadi "Tersembunyi" dan, bersama Sampah, meminta password (`PasswordGate`); hapus permanen meminta password. Semua `Modal` punya tombol tutup (X). Panel info mengikuti tema (bukan hitam). | Permintaan pemilik. |
| 20 Des 2026 | Menu aksi bersama `AssetMenu` (Info, Favorit, Salin gambar, Unduh, Opsi unduhan lainnya, Buat link berbagi, Tambah ke album, Arsipkan, Hapus) untuk klik kanan, tombol "…" di grid, dan penampil. Grid: klik memilih, Ctrl/Shift+klik, klik dua kali membuka, kotak centang dihapus. Tanda LIVE dan progresnya jadi biru (`--color-live: #4da3ff`). `DateScrubber` jadi kapsul melayang. | Permintaan pemilik, mengacu menu klik kanan iCloud. |
| 20 Des 2026 | `PhotoViewer` ditata ulang mengikuti tangkapan iCloud web dengan warna tema, ditambah menu unduh lanjutan, scroll pindah foto, tanpa zoom klik dua kali, dan Live Photo diputar saat kursor di foto. `DateScrubber`: garis aktif selalu tampil, gaya rel dan tanda diperbarui. | Permintaan pemilik. |
| 20 Des 2026 | `PhotoViewer` jadi modal dengan deretan thumbnail, mode layar penuh, mode zoom, keterangan lokasi dan tanggal. `PhotoTile` mendapat tombol suka dan pratinjau video saat hover. | Permintaan pemilik, mengacu iCloud web. |
| 20 Des 2026 | `DateScrubber` kembali ke gaya penggaris (bukan tiruan Google Foto), tapi dengan dua garis: aktif (biru) dan hover (gelap). Logo diekspor ke `docs/logo` dan dipasang di README. | Permintaan pemilik. |
| 20 Des 2026 | `DateScrubber` dibuat mirip Google Foto sampai ukuran piksel: titik bulan, pil tahun, garis biru dan label pendek di atasnya. Teks tidak ikut terblok saat diseret. | Permintaan pemilik: mirip 100%. |
| 20 Des 2026 | `DateScrubber` jadi penggaris ala Google Foto dan menggulir mulus mengikuti kursor (tidak lagi lompat per bulan). Daerah sentuh diperlebar. | Permintaan pemilik. |
| 20 Des 2026 | `MonthPicker`: bulan kosong dihilangkan, dan jendelanya bisa ditutup (`display` pada elemen popover menimpa `display:none` bawaan browser, jadi pakai `[&:popover-open]:flex`). Galeri menyegarkan diri tiap jumlah file yang diproses berubah. | Jendela tidak bisa ditutup, dan hasil impor lambat muncul. |
| 20 Des 2026 | Loncat bulan: tombol kalender `MonthPicker` di header dengan tahun di kiri dan kisi bulan bersampul di kanan, seperti iCloud Photos web. Bilah gulir tipis tetap ada sebagai penunjuk posisi. | Permintaan pemilik, setelah toolbar iCloud Photos web diamati. |
| 20 Des 2026 | `DateScrubber` disederhanakan menjadi bilah gulir tipis ala iCloud Photos: tanpa label tahun dan titik, penanda sepanjang bagian terlihat, kapsul bulan saat disorot. | Permintaan pemilik, setelah iCloud Photos diamati di browser. |
| 20 Des 2026 | Jalur folder/ZIP tidak lagi diketik: `PathPicker` membuka File Explorer. | Permintaan pemilik. |
| 20 Des 2026 | Meter penyimpanan (sidebar dan halaman Impor) menulis "Sisa X dari Y di drive E:\\" dan menghitungnya dari drive lokasi penyimpanan yang aktif. | Setelah data dipindah, angkanya masih dari DATA_DIR. |
| 20 Des 2026 | Kartu "Memproses N file" di `ProcessPopup` diberi tombol Hentikan. | File yang tersangkut tidak bisa dihentikan dan memblokir pemindahan penyimpanan. |
| 20 Des 2026 | Fitur lokasi penyimpanan di Pengaturan (`StorageSettings`), satu lokasi untuk semua data, dan kartu progres pemindahan di `ProcessPopup`. | Permintaan pemilik. |
| 20 Des 2026 | `DateScrubber`: kapsul bulan dan tahun mengikuti kursor saat disorot, dan tetap mengikuti saat diseret. | Permintaan pemilik. |
| 20 Des 2026 | `DateScrubber` disesuaikan dengan Google Foto yang diamati langsung: tanpa panel, label tahun saja dengan titik bulan, posisi berupa garis pendek, kapsul tanggal di kiri. Grid diberi ruang kanan. | Permintaan pemilik: semirip mungkin. |
| 20 Des 2026 | Bilah gulir bawaan disembunyikan. `DateScrubber` jadi garis waktu dengan label tahun di kanan dan penanda posisi serta label bulan di kiri. | Permintaan pemilik: loncat bulan seperti Google Foto. |
| 20 Des 2026 | Header Library dirapikan: skala waktu jadi segmen, jenis jadi satu tombol filter bermenu. Loncat bulan pindah ke bilah di tepi kanan (gaya Google Foto) dan dropdown `Dropdown`/`OptionMenu` dihapus. | Tiga dropdown sejenis terasa ramai. Tiap kontrol memakai bentuk yang sesuai tugasnya: mode, filter, navigasi. |
| 20 Des 2026 | Jenis dan skala waktu berubah dari `Segmented` menjadi dropdown (`Dropdown`, `OptionMenu`), seragam dengan dropdown bulan. Batas tampil inline turun dari 1280 ke 1024 px karena tiga dropdown lebih ringkas. | Permintaan pemilik. |
| 20 Des 2026 | Jenis, skala waktu, dan pemilih bulan digabung di header (`ViewControls`), tidak lagi toolbar dan tombol terpisah. Di bawah 1280 px menjadi satu ikon yang membuka jendela pilihan. Ruang di atas grid kembali 92 px. | Permintaan pemilik: satu navbar atas, ringkas di layar sempit. |
| 20 Des 2026 | Filter jenis dan skala waktu menjadi toolbar mengambang di bawah header. Garis waktu di kanan diganti tombol bulan mengambang yang membuka pemilih tahun dan bulan, lalu menggulir ke pilihan. Ruang di atas grid jadi 156 px (`pt-39`). | Permintaan pemilik: semua kontrol mengambang seperti navbar. |
| 20 Des 2026 | `DateScrubber` didesain ulang sebagai panel dengan tahun akordeon. Proses yang berjalan (unggahan, pemrosesan, pengenalan wajah, impor) pindah ke `ProcessPopup` di pojok kanan bawah. | Permintaan pemilik. |
| 20 Des 2026 | Latar item aktif (`--accent-soft`) diganti dari biru muda ke abu-abu netral: `#E8EAED` di tema terang, `#37393C` di tema gelap. Teks dan ikon aktif tetap biru. | Permintaan pemilik: latar item aktif jangan biru. |
| 20 Des 2026 | Efek kaca dihapus total: `glass` dan `glass-dark` diganti `panel` dan `panel-dark` (solid, tanpa blur), pengaturan Efek kaca dicabut. Logo Nimbus di sidebar selalu biru, teksnya mengikuti tema (hitam di terang, putih di gelap). Pencarian isi foto berbasis AI dihapus dari server (model SigLIP, tabel `asset_embeddings`), pengenalan wajah tetap. | Permintaan pemilik: lebih suka tampilan saat efek kaca dimatikan, logo dan teks sesuai tema. |
| 20 Des 2026 | Searchbar dan pencarian isi foto (AI) dicabut dari Library. Library mendapat filter jenis (Semua, Foto, Live, Video) yang berdampingan dengan skala waktu (Hari, Bulan, Tahun, Semua) dalam satu baris kontrol di atas grid. Searchbar sekarang hanya ada di Drive dan menyaring nama file di folder yang sedang dibuka. | Permintaan pemilik: cari hanya untuk file, foto disaring berdasarkan jenis. |
| 20 Des 2026 | Pencarian dan filter bekerja di halaman Library tanpa pindah halaman: mengetik langsung menyaring grid (jeda 350 ms), URL hanya berganti query. Halaman `/search` dihapus. Filter lanjutan menjadi `FilterPanel` kaca (Jenis, Kamera, Tanggal, Isi foto, Area peta) yang menerapkan perubahan seketika. Filter aktif tampil sebagai `FilterChips` yang bisa dilepas satu per satu, dan tombol filter menampilkan jumlah filter aktif. Kenangan menyaring Library, bukan membuka halaman lain. | Permintaan pemilik: jangan berpindah halaman saat mencari, rapikan filter lanjutan. |
| 20 Des 2026 | Pencarian pindah jadi `SearchBar` pil di header Library (di HP, satu baris di atas grid) dengan tombol Filter lanjutan ke `/search`. Item "Cari" dihapus dari sidebar. Pintasan `/` memfokuskan kolom itu. Halaman Pengaturan dibuat (tema, efek kaca, putar otomatis Live Photo, Keluar merah). Label skala waktu Hari / Bulan / Tahun / Semua diperbaiki. | Permintaan pemilik. Sebelumnya teks `photos.zooms.*` dan `nav.settings` tampil mentah dan Pengaturan tidak punya halaman. |
| 20 Des 2026 | Ikon dan tombol kembali biru semua. Warna per aksi dicabut kecuali hijau (terima) dan merah (hapus). `data-tone` per ruang dihapus, `--accent` selalu biru. | Permintaan pemilik: warna-warni terlalu ramai, kembali ke biru seperti awal. |
| 20 Des 2026 | Palet diganti ke gaya Google Foto dan iCloud Photos: latar `#F8FAFD`, abu netral, aksen `#1A73E8`, mode gelap abu arang `#131314`. Tombol dan item sidebar menjadi pil. Liquid glass dipertahankan, blur 30 px dan saturasi 190%. | Permintaan pemilik: mirip iCloud dan Google Foto, tetap liquid glass. |
| 20 Des 2026 | (Digantikan baris di atas) Warna tombol per aksi: Bagikan ungu, Album amber, Favorit merah muda. | Permintaan pemilik saat itu: tidak hanya biru dan putih. |
| 20 Des 2026 | Mode gelap memakai isian warna yang sama dengan mode terang, teks putih, tanpa pastel terang. | Pastel terang di mode gelap terasa aneh. |
