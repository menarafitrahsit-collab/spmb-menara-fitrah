# SPMB SMA IT Menara Fitrah

Aplikasi web manajemen pendaftar dan keuangan SPMB. Tampilan bisa dibuka dari **GitHub Pages**; data disimpan di Google Sheets lewat backend Google Apps Script.

## Cara kerja
```
GitHub Pages (docs/index.html)  --login email+password-->  Apps Script (src/Code.gs)  -->  Google Sheets
```
- Login memakai email dan password aplikasi (bukan akun Google). Password disimpan sebagai hash di tab `Petugas`.
- **Admin**: semua fitur, Pengaturan, dan tab **Akun** (tambah akun, ubah peran, reset password, hapus).
- **Pengguna**: pendaftaran, database, pembayaran, laporan. Tidak bisa mengubah tarif, potongan, kuota (dicek di server).
- Percobaan login salah dibatasi (5 kali, dikunci 15 menit). Sesi berlaku 6 jam.

## Pemasangan
1. Buat Google Sheets kosong dan salin ID-nya dari URL. **Jangan bagikan spreadsheet ke petugas.**
2. Di [script.google.com](https://script.google.com) buat proyek baru. Salin `src/Code.gs` dan `src/Index.html` (file HTML bernama `Index`). Aktifkan `appsscript.json` lewat Project Settings > *Show appsscript.json* lalu samakan isinya. Ganti `SPREADSHEET_ID`.
3. Jalankan `setupDatabase()` sekali.
4. Buka fungsi `aturSandiAwal()`, isi `EMAIL` dan `SANDI` (Admin pertama), jalankan sekali, lalu **kembalikan nilainya ke semula**.
5. Deploy > New deployment > Web app: *Execute as* **Me**, *Who has access* **Anyone**. Salin URL yang berakhiran `/exec`.
6. Buka `docs/index.html`, ganti `GANTI_DENGAN_URL_WEB_APP_BERAKHIRAN_/exec` dengan URL tadi.
7. Di GitHub: Settings > Pages > Source **Deploy from a branch**, branch `main`, folder `/docs`. Alamat halaman: `https://USERNAME.github.io/spmb-menara-fitrah/`.

Opsional (kuitansi PDF): jalankan `izinkanDrive()`, `buatKunciPdfBaru()`, `pasangPembersihPdf()` sekali dari editor.

Aplikasi juga bisa dibuka langsung dari URL `/exec` (tanpa GitHub Pages); kosongkan `SPMB_API` di `src/Index.html` untuk mode itu.

## Keamanan
- Jangan commit ID spreadsheet, kunci PDF, password, atau data pendaftar.
- Repo publik hanya berisi kode; data ada di Google Sheets Anda.
- Setelah mengubah `Code.gs`, buat **New version** pada deployment agar perubahan aktif.

## Lisensi
MIT (lihat `LICENSE`). Logo sekolah di dalam file HTML tetap milik SMA IT Menara Fitrah.
