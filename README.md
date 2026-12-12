# SPMB SMA IT Menara Fitrah

Aplikasi web manajemen pendaftar dan keuangan SPMB, berjalan di Google Apps Script dengan Google Sheets sebagai database.

## Fitur
- Pendaftaran calon siswa, database, pembayaran bertahap, kuitansi, dan laporan
- Pengaturan tarif, potongan, dan kuota cashback
- **Akun Admin dan Pengguna** dengan tab **Akun** untuk menambah, mengubah peran, dan menghapus akun

| Peran | Hak akses |
|---|---|
| Admin | Semua fitur, termasuk Pengaturan dan tab Akun |
| Pengguna | Pendaftaran, database, pembayaran, laporan (tidak bisa mengubah tarif, potongan, kuota) |

Akun adalah email Google; Gmail pribadi juga bisa. Daftar akun disimpan di tab `Petugas` pada spreadsheet (kolom Email, Keterangan, Peran).

## Pemasangan
1. Buat Google Sheets kosong, salin ID-nya dari URL.
2. Buka [script.google.com](https://script.google.com), buat proyek baru, lalu salin isi `src/Code.gs` dan `src/Index.html` (file HTML bernama `Index`). Ganti `SPREADSHEET_ID` di `Code.gs`.
3. Jalankan `setupDatabase()` sekali. Email yang menjalankan menjadi **Admin** pertama.
4. Deploy > Web app: *Execute as* **User accessing the web app**, *Who has access* **Anyone with Google account**.
5. Buka URL `/exec`, lalu tambahkan akun lain lewat tab **Akun**.

Opsional (kuitansi PDF): jalankan `izinkanDrive()`, `buatKunciPdfBaru()`, dan `pasangPembersihPdf()` sekali dari editor.

## Catatan keamanan
- Jangan commit ID spreadsheet, kunci PDF, atau data pendaftar. Kunci PDF disimpan di Script Properties, bukan di kode.
- Pembatasan peran diperiksa di server (`Code.gs`), bukan hanya disembunyikan di tampilan.
- Aplikasi ini memakai `google.script.run`, sehingga tidak bisa dijalankan dari GitHub Pages. GitHub menyimpan kode sumber; aplikasi tetap dibuka lewat URL Web App.

## Sinkronisasi dengan GitHub (opsional)
Gunakan [clasp](https://github.com/google/clasp): `clasp clone <SCRIPT_ID> --rootDir src`, lalu `clasp push` setelah mengubah kode.

## Lisensi
MIT (lihat `LICENSE`). Logo sekolah di dalam `Index.html` tetap milik SMA IT Menara Fitrah.
