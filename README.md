# Nimbus

Cloud pribadi untuk foto dan file, jalan di Windows tanpa Docker.

## Yang dibutuhkan

Node.js 24.7 atau lebih baru, pnpm, PostgreSQL, ExifTool, dan ffmpeg (keduanya ada di PATH).

## Menjalankan pertama kali

1. Salin `.env.example` menjadi `.env`, lalu isi `PGPASSWORD`.
2. `pnpm run setup` memasang paket, membangun aplikasi, dan menyiapkan database.
3. `pnpm start`, lalu buka http://localhost:3000.

Setelah kode berubah, jalankan `pnpm run setup` lagi. Untuk development, pakai `pnpm dev`.

## Susunan

- `apps/server`: API, pintu masuk di port 3000, dan worker yang memproses foto.
- `apps/web`: tampilan Next.js di port 3001, dibuka lewat port 3000.
- `packages/shared`: bentuk data yang dipakai bersama.
- `spikes/fase-0`: uji coba pemasangan Live Photo.
