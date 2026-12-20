<div align="center">

<img src="docs/logo/nimbus-logo.svg" alt="Logo Nimbus" width="96">

# Nimbus

**Cloud pribadi untuk foto, video, dan file.** Jalan di laptop Anda sendiri, di Windows, tanpa Docker.

![Status](https://img.shields.io/badge/status-dalam%20pengembangan-orange)
![Platform](https://img.shields.io/badge/platform-Windows-0078d4)
![Next.js](https://img.shields.io/badge/web-Next.js%2016-000000)
![NestJS](https://img.shields.io/badge/server-NestJS-e0234e)
![PostgreSQL](https://img.shields.io/badge/database-PostgreSQL-336791)

<img src="docs/screenshots/library-terang.jpg" alt="Galeri Nimbus dalam tema terang" width="880">

</div>

> **Masih dalam tahap pengembangan.** Nimbus belum punya rilis stabil. Tampilan, fitur, dan format data masih berubah, dan bug masih ada. Jangan jadikan satu-satunya tempat menyimpan foto Anda: simpan salinan aslinya, dan cadangkan folder `DATA_DIR` secara berkala.
>
> Foto pada tangkapan layar di bawah sengaja diburamkan.

## Kenapa Nimbus

Layanan seperti iCloud Photos dan Google Foto nyaman, tapi foto Anda tinggal di server orang lain. Nimbus memberi rasa yang mirip (linimasa, Live Photo, album, pencarian orang, peta) dengan semua file tetap di disk Anda sendiri.

## Yang sudah ada

**Galeri**
- Linimasa per hari, bulan, tahun, atau semua, dengan filter foto, Live Photo, dan video.
- Live Photo dipasangkan otomatis dan diputar saat kursor diarahkan.
- Loncat ke bulan lewat jendela tahun dan bulan bersampul, atau bilah gulir tipis di tepi kanan.
- Favorit, Album, Arsip, Sampah, Peta, dan Kenangan "tahun lalu".
- Orang: wajah dikelompokkan di laptop sendiri, tanpa dikirim ke mana pun.
- Pilih banyak foto dengan Shift+klik, unduh sebagai ZIP, tarik file atau satu folder penuh untuk upload.

**File dan berbagi**
- Drive: folder dan file biasa dengan sampah sendiri, dan upload yang bisa dilanjutkan.
- Link berbagi dilayani server terpisah yang hanya bisa membaca isi link.

**Masuk ke Nimbus**
- Impor dari iCloud lewat icloudpd, dari ZIP atau folder ekspor Apple, atau lewat folder pantau.
- Folder dan ZIP dipilih lewat File Explorer, tanpa mengetik jalur.
- Semua data bisa dipindah ke folder atau drive lain dari halaman Pengaturan.

**Rasa pemakaian**
- Tema terang, gelap, atau ikut sistem, dengan bahasa Indonesia sebagai bahasa utama.
- Bisa dibuka dari HP lewat Tailscale.
- Database dicadangkan tiap hari.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/library-gelap.jpg" alt="Galeri dalam tema gelap"><br><sub>Tema gelap</sub></td>
    <td width="50%"><img src="docs/screenshots/loncat-bulan.jpg" alt="Jendela loncat ke bulan"><br><sub>Loncat ke bulan, dengan sampul tiap bulan</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/pengaturan.jpg" alt="Halaman Pengaturan dengan lokasi penyimpanan"><br><sub>Pengaturan: tema, Live Photo, dan lokasi penyimpanan</sub></td>
  </tr>
</table>

## Status pengembangan

| Bagian | Keadaan |
|---|---|
| Galeri, album, favorit, arsip, sampah | Dipakai sehari-hari, masih disetel |
| Impor iCloud, folder, dan ZIP | Jalan. ZIP yang rusak atau terpotong ditolak dengan pesan |
| Pengenalan wajah | Jalan, model diunduh sekali. Lisensi modelnya hanya untuk pemakaian nonkomersial |
| Pindah lokasi penyimpanan | Baru. Cadangkan database sebelum memindahkan foto asli |
| Pilihan folder lewat File Explorer | Hanya Windows, dan jendelanya muncul di komputer server |
| Tampilan HP | Sudah responsif, tapi belum diuji sebaik di desktop. Loncat bulan lewat bilah belum ada di HP |
| Rilis dan instalasi | Belum ada. Dijalankan dari kode sumber |

Perubahan tampilan dicatat di [`design-system.md`](design-system.md).

## Teknologi

| Lapisan | Dipakai |
|---|---|
| Web | Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, next-intl |
| Server | NestJS dengan Express, Drizzle ORM, pg-boss untuk antrian pemrosesan |
| Database | PostgreSQL |
| Media | ExifTool dan ffmpeg |
| Wajah | onnxruntime-node dengan model buffalo_s |
| Jaringan | Tailscale untuk akses dari HP dan Funnel untuk link berbagi |

## Yang dibutuhkan

Node.js 24.7 atau lebih baru, npm, PostgreSQL, ExifTool, dan ffmpeg (keduanya ada di PATH).

## Menjalankan pertama kali

1. Salin `.env.example` menjadi `.env`, lalu isi `PGPASSWORD`.
2. `npm run setup` memasang paket, membangun aplikasi, dan menyiapkan database.
3. `npm start`, lalu buka http://localhost:3000.

Setelah kode berubah, jalankan `npm run setup` lagi. Untuk development, cukup `npm run dev` (pasang paket, migrasi database, lalu hot reload API, worker, dan web), tanpa setup terlebih dahulu.

## Membuka dari HP

Nimbus hanya dibuka lewat Tailscale. Setelah Tailscale terpasang dan login di laptop dan HP:

```powershell
tailscale serve --bg 3000
```

## Link berbagi

Link berbagi dilayani server terpisah di port 3100 yang hanya bisa membaca isi link. Hanya port ini yang boleh dibuka ke internet:

```powershell
tailscale funnel --bg --https=8443 3100
```

Isi `SHARE_URL` di `.env` dengan alamat yang ditampilkan, misalnya `https://laptop.nama-tailnet.ts.net:8443`, lalu jalankan ulang Nimbus. Untuk menutupnya: `tailscale funnel --https=8443 off`.

## Impor dari iCloud

Pasang [icloudpd](https://github.com/icloud-photos-downloader/icloud_photos_downloader/releases) di PATH, atau isi `ICLOUDPD` di `.env` dengan lokasi filenya. Halaman Impor menampilkan perintah login. Nimbus hanya menyalin, isi iCloud tidak diubah.

ZIP atau folder dari Apple dibaca lewat halaman Impor. File yang ditaruh di folder pantau masuk otomatis.

## Pengenalan wajah

Halaman Orang mengelompokkan wajah di laptop memakai model yang diunduh sekali ke folder `models` di dalam `DATA_DIR`:

```powershell
npm run models
```

Modelnya adalah [buffalo_s](https://huggingface.co/immich-app/buffalo_s). Lisensi buffalo_s hanya untuk pemakaian nonkomersial.

## Cadangan

Database dicadangkan tiap hari ke `backups/db` di dalam `DATA_DIR`, tujuh terakhir disimpan. Foto dan file tidak ikut dicadangkan, jadi salin `DATA_DIR` ke disk lain secara berkala.

## Susunan

- `apps/server`: API, pintu masuk di port 3000, dan worker yang memproses foto.
- `apps/server/src/share`: server link berbagi di port 3100.
- `apps/web`: tampilan Next.js di port 3001, dibuka lewat port 3000.
- `packages/shared`: bentuk data yang dipakai bersama.
- `spikes/fase-0`: uji coba pemasangan Live Photo.

## Lokasi penyimpanan

`DATA_DIR` di `.env` adalah lokasi bawaan. Dari **Pengaturan > Lokasi penyimpanan** semua data bisa dipindah sekaligus ke folder atau drive lain: foto dan video asli (`library`), thumbnail dan hasil konversi (`thumbs`, `encoded-video`), Drive (`drive`, `drive-trash`), dan cadangan database (`backups`). Folder impor, model AI, dan data akun tetap di `DATA_DIR`.

- Tujuan harus folder kosong (atau belum ada) dan jalur lengkap di komputer server, misalnya `E:\Nimbus`.
- Data disalin dulu. Folder lama tetap utuh sampai Anda menekan **Hapus data lama**.
- Pilihan disimpan di `DATA_DIR\storage.json`, dan server serta worker langsung memakainya tanpa restart.
- Nimbus menolak memulai kalau masih ada file yang diproses. Jangan mengunggah selama pemindahan.
