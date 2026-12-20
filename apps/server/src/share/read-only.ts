// Harus diimpor sebelum koneksi database dibuat. Server berbagi tidak pernah boleh mengubah data.
process.env.PGOPTIONS = "-c default_transaction_read_only=on";
