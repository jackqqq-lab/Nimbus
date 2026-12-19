# Nimbus Design System

> Versi 1.0 · 20 Des 2026 · Status: draf sebelum development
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
6. [Material kaca cair](#6-material-kaca-cair)
7. [Ikon](#7-ikon)
8. [Gerak](#8-gerak)
9. [Layout & responsif](#9-layout--responsif)
10. [Komponen](#10-komponen)
11. [Pola UX](#11-pola-ux)
12. [Bahasa & teks (i18n)](#12-bahasa--teks-i18n)
13. [Aksesibilitas](#13-aksesibilitas)
14. [Logo](#14-logo)
15. [Keputusan terbuka](#15-keputusan-terbuka)

---

## 1. Prinsip

| # | Prinsip | Artinya dalam kode |
|---|---|---|
| 1 | **Konten di depan** | Chrome UI netral dan tipis. Grid foto rapat (gap 3 px), tanpa bingkai. Warna kuat hanya untuk aksi utama. |
| 2 | **Akrab, bukan tiruan** | Pola yang dikenal (Library, Album, Live Photo) dengan bentuk, warna, ikon, dan nama milik Nimbus. JANGAN memakai logo, ikon, font, atau nama produk Apple. |
| 3 | **Cepat terasa** | Thumbnail dulu, resolusi penuh menyusul. Grid besar WAJIB virtualized. Skeleton, bukan spinner, untuk area konten. |
| 4 | **Satu rumah, dua ruang** | Photos dan Drive berbagi sidebar, pencarian, toolbar, dan token yang sama. |
| 5 | **Privasi terlihat** | Semua yang terbuka ke publik (link berbagi via Funnel) WAJIB ditandai warna `--share` dan ikon berbagi. |
| 6 | **HP dulu, laptop juga** | Target sentuh minimal 44 × 44 px. Semua layar WAJIB berfungsi di lebar 360 px. |

---

## 2. Stack UI

Dipilih karena cocok dengan arah visual (token CSS, kaca dengan `backdrop-filter`, komponen aksesibel) dan berjalan langsung di Windows 10 tanpa Docker.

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
│  └─ nimbus/           # komponen khusus: PhotoTile, LiveBadge, GlassPanel, ...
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

| Token | Terang | Gelap | Dipakai untuk |
|---|---|---|---|
| `--bg` | `#F6F8FB` (Mist) | `#0B1220` (Night) | latar halaman |
| `--surface` | `#FFFFFF` (Cloud) | `#131C2E` (Dusk) | kartu, tabel, panel solid |
| `--surface-muted` | `#EEF2F7` | `#0F1726` | latar di belakang kaca, segmented control |
| `--border` | `#E3E8EF` | `#243049` | garis tepi, pemisah |
| `--text` | `#0F172A` (Ink) | `#E6EBF5` (Frost) | teks utama |
| `--text-muted` | `#5B6475` | `#A3AEC2` | teks sekunder, label |
| `--accent` | `#2563EB` (Sky) | `#60A5FA` | tombol utama, link, item aktif |
| `--accent-fg` | `#FFFFFF` | `#0B1220` | teks di atas `--accent` |
| `--accent-soft` | `#DBEAFE` | `#1E3A5F` | latar item terpilih |
| `--accent-text` | `#1D4ED8` | `#93C5FD` | teks aksen di atas latar terang/gelap |

### 3.2 Warna fungsi

Setiap warna fungsi punya tiga varian: warna penuh (titik, ikon), latar lembut, dan teks di atas latar lembut.

| Fungsi | Token | Penuh | Latar (terang) | Teks (terang) |
|---|---|---|---|---|
| Live Photo | `--live` | `#F59E0B` | `#FEF3C7` | `#92400E` |
| Favorit | `--fav` | `#EC4899` | `#FCE7F3` | `#9D174D` |
| Dibagikan publik | `--share` | `#8B5CF6` | `#EDE9FE` | `#5B21B6` |
| Sukses / impor selesai | `--success` | `#22C55E` | `#DCFCE7` | `#166534` |
| Hapus / error | `--danger` | `#EF4444` | `#FEE2E2` | `#991B1B` |

JANGAN memakai warna fungsi sebagai teks langsung di atas putih (kontrasnya kurang). Pakai varian "Teks".

### 3.3 `tokens.css`

```css
@import "tailwindcss";

@theme {
  /* warna: dipetakan ke kelas Tailwind, mis. bg-bg, text-text-muted, bg-accent */
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-muted: var(--surface-muted);
  --color-border: var(--border);
  --color-text: var(--text);
  --color-text-muted: var(--text-muted);
  --color-accent: var(--accent);
  --color-accent-fg: var(--accent-fg);
  --color-accent-soft: var(--accent-soft);
  --color-accent-text: var(--accent-text);
  --color-live: #F59E0B;
  --color-fav: #EC4899;
  --color-share: #8B5CF6;
  --color-success: #22C55E;
  --color-danger: #EF4444;

  /* font */
  --font-sans: "Plus Jakarta Sans", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;

  /* sudut */
  --radius-thumb: 4px;
  --radius-sm: 10px;   /* tombol kotak, input kecil */
  --radius-md: 14px;   /* input, menu */
  --radius-lg: 20px;   /* kartu */
  --radius-xl: 26px;   /* panel kaca */
  --radius-pill: 999px;

  /* gerak */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --duration-fast: 160ms;
  --duration-base: 240ms;
}

:root {
  --bg: #F6F8FB;  --surface: #FFFFFF;  --surface-muted: #EEF2F7;
  --border: #E3E8EF;  --text: #0F172A;  --text-muted: #5B6475;
  --accent: #2563EB;  --accent-fg: #FFFFFF;  --accent-soft: #DBEAFE;  --accent-text: #1D4ED8;

  --glass-bg: rgba(255, 255, 255, 0.58);
  --glass-border: rgba(255, 255, 255, 0.70);
  --glass-highlight: rgba(255, 255, 255, 0.95);
  --glass-shadow: 0 10px 36px rgba(15, 23, 42, 0.14);
  --glass-blur: 28px;
  --shadow-float: 0 12px 32px rgba(15, 23, 42, 0.12);
}

[data-theme="dark"] {
  --bg: #0B1220;  --surface: #131C2E;  --surface-muted: #0F1726;
  --border: #243049;  --text: #E6EBF5;  --text-muted: #A3AEC2;
  --accent: #60A5FA;  --accent-fg: #0B1220;  --accent-soft: #1E3A5F;  --accent-text: #93C5FD;

  --glass-bg: rgba(19, 28, 46, 0.55);
  --glass-border: rgba(255, 255, 255, 0.14);
  --glass-highlight: rgba(255, 255, 255, 0.18);
  --glass-shadow: 0 10px 36px rgba(0, 0, 0, 0.40);
}
```

---

## 4. Tipografi

Satu keluarga huruf: **Plus Jakarta Sans** (gratis, dibuat desainer Indonesia). **JetBrains Mono** hanya untuk path, checksum, dan kode.

| Peran | Ukuran / tinggi baris | Berat | Spasi huruf | Contoh |
|---|---|---|---|---|
| Display | 40 / 44 | 800 | −0.03em | "Desember 2026" di header bulan |
| Judul | 28 / 34 | 700 | −0.02em | judul album, judul halaman |
| Judul toolbar | 22 / 28 | 800 | −0.02em | judul di toolbar kaca |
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
| Tombol kotak, chip kecil | `--radius-sm` (10 px) |
| Input, menu dropdown | `--radius-md` (14 px) |
| Kartu, tabel | `--radius-lg` (20 px) |
| Panel kaca (sidebar, toolbar, sheet) | `--radius-xl` (26 px) |
| Tombol di atas kaca, segmented control, badge | `--radius-pill` |

**Bayangan:** hanya untuk lapisan yang melayang (menu, modal, viewer, panel kaca). Kartu di atas `--bg` cukup pakai garis tepi `--border`, tanpa bayangan.

---

## 6. Material kaca cair

Ciri khas visual Nimbus: navigasi dan kontrol berupa panel kaca bening yang mengambang di atas konten. Foto terlihat samar di belakang panel, jadi antarmuka ikut "berwarna" sesuai isi library.

### 6.1 Varian

| Varian | Latar | Blur | Dipakai di |
|---|---|---|---|
| `glass` (terang) | `--glass-bg` | 28 px, saturate 180% | sidebar, toolbar, bar aksi pilihan, panel detail Drive, sheet impor |
| `glass-dark` | `rgba(20,24,33,0.42–0.55)` | 22 px, saturate 170% | kontrol di viewer foto (selalu gelap, apa pun temanya) |
| `glass-inset` | putih 55–72% | tanpa blur | input pencarian, kartu di dalam panel kaca |

### 6.2 Implementasi

```css
@utility glass {
  position: relative;
  background: var(--glass-bg);
  backdrop-filter: blur(var(--glass-blur)) saturate(180%);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(180%);
  border: 1px solid var(--glass-border);
  box-shadow:
    inset 0 1px 0 var(--glass-highlight),       /* kilau tepi atas */
    inset 0 -1px 1px rgba(255, 255, 255, 0.25), /* pantulan tepi bawah */
    var(--glass-shadow);
}
/* pantulan lembut di sudut kiri atas */
.glass::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: radial-gradient(120% 60% at 20% 0%, rgba(255,255,255,.5), transparent 55%);
}
.glass > * { position: relative; }

/* fallback: transparansi dimatikan oleh pengguna, OS, atau browser tidak mendukung */
@media (prefers-reduced-transparency: reduce) {
  .glass { background: var(--surface); backdrop-filter: none; }
  .glass::before { display: none; }
}
@supports not (backdrop-filter: blur(1px)) {
  .glass { background: var(--surface); }
}
[data-glass="off"] .glass { background: var(--surface); backdrop-filter: none; }
[data-glass="off"] .glass::before { display: none; }
```

### 6.3 Aturan

- WAJIB: kaca hanya untuk **navigasi dan kontrol**. JANGAN dipakai untuk konten (kartu foto, isi tabel, teks panjang).
- WAJIB: kontras teks di atas kaca minimal 4.5:1, diukur di atas latar terburuk (foto paling gelap atau paling terang). Kalau tidak tercapai, naikkan opasitas latar kaca, jangan perkecil blur.
- WAJIB: ada pengaturan **Efek kaca: Aktif / Mati** di Pengaturan → Tampilan, disimpan di `localStorage`, diterapkan lewat `data-glass` di `<html>`. Default: Aktif.
- JANGAN menumpuk kaca di atas kaca lebih dari 2 lapis. Elemen di dalam panel kaca memakai `glass-inset`.
- Sebaiknya: di belakang panel yang tidak berada di atas foto, beri latar "ambient" berupa beberapa lingkaran warna dari foto terbaru dengan `filter: blur(70px)` dan opasitas sekitar 0.75, supaya kacanya tetap terasa.
- Performa: blur mahal di HP lama. Batasi maksimal 4 panel kaca terlihat bersamaan. JANGAN memberi `backdrop-filter` pada elemen yang ikut scroll di dalam grid.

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
| ≥ 1280 px | Sidebar kaca 236 px, mengambang 12 px dari tepi | 6–8 kolom |
| 1024–1279 px | Sidebar kaca 236 px | 5 kolom |
| 768–1023 px | Sidebar ikon 72 px | 4 kolom |
| < 768 px | **Bottom bar kaca** 4 tab: Library, Album, Drive, Lainnya | 3 kolom |

- Toolbar atas: panel kaca setinggi 68 px, mengambang 12 px dari tepi. Konten grid scroll **di bawah** toolbar (terlihat samar menembus kaca).
- Grid foto: gap 3 px, thumbnail persegi, dikelompokkan per hari dengan header tanggal + lokasi.
- Scrubber tanggal di sisi kanan grid (desktop) untuk loncat bulan/tahun.
- Panel detail Drive: kaca 320 px di kanan. Di HP berubah jadi bottom sheet.
- Halaman WAJIB tidak scroll horizontal di 360 px. Tabel lebar dibungkus `overflow-x: auto`.

---

## 10. Komponen

Komponen dasar diambil dari shadcn/ui lalu di-restyle dengan token di atas. Komponen khusus Nimbus diberi prefix folder `components/nimbus/`.

### 10.1 Tombol

| Varian | Tampilan | Kapan |
|---|---|---|
| `primary` | latar `--accent`, teks `--accent-fg`, kilau `inset 0 1px 0 rgba(255,255,255,.45)` + bayangan biru tipis | satu aksi utama per layar (Upload, Lanjut) |
| `secondary` | latar `--surface` (atau `glass-inset` di atas kaca), garis `--border` | aksi kedua |
| `ghost` | tanpa latar, hover `--surface-muted` | aksi di toolbar dan bar aksi |
| `danger` | latar `--danger` lembut, teks `--danger` teks | Hapus |
| `share` | latar `--share` lembut, teks `--share` teks | Bagikan link |

- Tinggi 44 px (default) atau 40 px (toolbar desktop). Bentuk pil di atas kaca, `--radius-sm` di atas kartu.
- Ikon 18 px di kiri label, jarak 8 px.

### 10.2 Komponen khusus Nimbus

| Komponen | Isi dan perilaku |
|---|---|
| `GlassPanel` | pembungkus utilitas `glass` dengan varian `light`, `dark`, `inset`. |
| `Sidebar` | logo + grup PHOTOS / DRIVE / LAINNYA, item 40 px. Item aktif: latar `--accent` 14%, teks `--accent-text`. Progres impor tampil sebagai persen di item Impor. Meter disk di bawah. |
| `Toolbar` | judul + meta, segmented control Tahun / Bulan / Hari / Semua, pencarian pil, tombol Upload. |
| `PhotoTile` | thumbnail persegi `--radius-thumb`. Overlay: `LiveBadge` kiri atas, durasi video kanan bawah, hati favorit kiri bawah, lingkaran pilih kanan atas (muncul saat hover atau mode pilih). Terpilih: cincin 3 px `--accent` + centang. |
| `LiveBadge` | pil gelap transparan `rgba(15,23,42,.62)`, ikon Live warna `--live`, teks "LIVE" 12 px tebal. Bisa diklik untuk mematikan putar otomatis. |
| `SelectionBar` | pil kaca di bawah tengah: "N dipilih" + Tambah ke album, Bagikan, Unduh, Hapus. |
| `DateScrubber` | daftar bulan dan tahun vertikal di kanan grid. Bulan aktif berwarna `--accent-text`. |
| `PhotoViewer` | layar penuh, foto di tengah, kontrol `glass-dark` di atas (kembali, tanggal + lokasi, menu) dan di bawah (strip thumbnail, aksi). Progres Live Photo berupa garis `--live`. |
| `FileTable` | `<table>` asli: Nama, Diubah, Ukuran, Akses. Badge "Publik" warna `--share`. Baris terpilih latar `--accent` 8%. |
| `DropZone` | garis putus-putus `--accent` 35%, teks "Tarik file atau folder ke sini untuk upload". |
| `ImportWizard` | sheet kaca, stepper 3 langkah (Sumber, Atur, Proses), 3 kartu sumber, kartu progres dengan statistik. |
| `StorageMeter` | bar 6 px, segmen Foto (`--accent`) dan Drive (`--accent` 60%), label disk dan GB. |
| `Toast` | kaca, kiri bawah (desktop) atau atas bottom bar (HP). Untuk hapus WAJIB ada tombol **Batalkan** selama 6 detik. |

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

- Kontras teks minimal **4.5:1** (3:1 untuk teks ≥ 24 px dan ikon penting), di semua tema dan di atas kaca.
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
| Simbol satu warna | `--text` di latar terang, putih di latar gelap atau di atas kaca gelap. |
| Ikon aplikasi (PWA) | Kotak sudut 22% dari sisi, gradasi biru `#7CC0FF → #2F7BF5 → #1D4ED8` (160°), simbol putih 66% lebar, kilau kaca di atas. Versi gelap: latar `#25324D → #0B1220`, simbol `#93C5FD`. |
| Wordmark | Simbol + "Nimbus" Plus Jakarta Sans 700, spasi huruf −0.045em. Jarak simbol ke teks = diameter lubang lensa. |
| Favicon 16 px | Pakai awan tanpa lubang lensa (lubang hilang di ukuran ini). Mulai 32 px pakai simbol lengkap. |

JANGAN: memberi garis tepi atau gradasi pada simbol satu warna, memutar atau menarik simbol, mengganti warna di luar palet, atau meletakkan simbol langsung di atas foto tanpa panel kaca.

Ruang aman di sekeliling logo minimal setinggi lubang lensa.

---

## 15. Keputusan terbuka

| Topik | Status sekarang | Kapan diputuskan |
|---|---|---|
| Warna aksen dan font final | Sky `#2563EB` + Plus Jakarta Sans, bisa diganti di akhir development lewat `tokens.css` | Akhir development |
| Efek kaca dan tema | Kaca aktif (bisa dimatikan di Pengaturan), tema ikut sistem (bisa dipilih manual). Default ini saya pilih karena belum dijawab. | Konfirmasi dari kamu |
| Bahasa Inggris | Struktur i18n siap sejak awal, terjemahan `en` ditambahkan setelah fitur inti stabil | Setelah MVP |
| Lokasi file | Disimpan di file proyek, dipindah ke repo (`docs/design-system.md`) saat development mulai | Awal development |
