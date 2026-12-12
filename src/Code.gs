/**
 * BACKEND SPMB SMA IT MENARA FITRAH 2027/2028  (versi perbaikan)
 * Simpan sebagai Code.gs di proyek Google Apps Script.
 *
 * Keamanan:
 * - Deploy sebagai "Execute as: Me" dan "Who has access: Anyone" (login memakai email + password aplikasi).
 * - Petugas TIDAK perlu akses ke spreadsheet; jangan bagikan spreadsheet ke mereka.
 * - Password disimpan sebagai hash (kolom D tab Petugas). Admin pertama dibuat dengan aturSandiAwal().
 * - Email petugas juga harus dicantumkan pada tab "Petugas" (kolom Peran: Admin / Pengguna).
 * - Admin mengelola akun lewat tab "Akun" di web; Pengguna tidak dapat mengubah Pengaturan.
 *
 * Perubahan utama:
 * - saveDb: kegagalan menulis tab laporan tidak lagi menyebabkan konflik versi palsu.
 * - Potongan JSON disimpan sebagai teks (tidak dibaca sebagai rumus/angka).
 * - NIK, NISN, NPSN, No HP dan Referensi disimpan sebagai teks (angka 0 tidak hilang).
 * - setupDatabase() menolak berjalan jika database sudah berisi data (mencegah data terhapus).
 * - resetPinOnly memakai lock dan format yang sama dengan saveDb.
 */

const SPREADSHEET_ID = 'GANTI_DENGAN_ID_SPREADSHEET_ANDA';
const DB_SHEET = 'Database';
const USERS_SHEET = 'Petugas';
const MAX_CHUNK = 40000;
const ROLE_ADMIN = 'Admin';
const ROLE_USER = 'Pengguna';

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'pdf') {
    return pdfEndpoint_(e.parameter);
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('SPMB SMA IT Menara Fitrah 2027/2028')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Jalankan sekali dari editor setelah mengisi SPREADSHEET_ID.
 * Jika database sudah berisi data, fungsi ini berhenti dengan pesan error.
 * Untuk sengaja mengulang dari nol, jalankan setupDatabaseForce().
 */
function setupDatabase() {
  return setupDatabase_(false);
}

/** HATI-HATI: menghapus semua data pendaftar. Backup JSON dulu. */
function setupDatabaseForce() {
  return setupDatabase_(true);
}

function setupDatabase_(force) {
  assertOwner_();
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let db = ss.getSheetByName(DB_SHEET);

  if (db && db.getLastRow() >= 2 && !force) {
    throw new Error('Tab Database sudah berisi data. setupDatabase() dibatalkan agar data tidak terhapus. Jika memang ingin mengulang dari nol, backup dulu lalu jalankan setupDatabaseForce().');
  }

  if (!db) db = ss.insertSheet(DB_SHEET);
  db.clear();
  db.getRange(1, 1, 1, 3).setValues([['Versi', 'Potongan', 'Data JSON']]);
  db.setFrozenRows(1);

  let users = ss.getSheetByName(USERS_SHEET);
  const usersExisted = !!users;
  if (!users) users = ss.insertSheet(USERS_SHEET);
  if (!usersExisted || force) {
    users.clear();
    users.getRange(1, 1, 1, 4).setValues([['Email Petugas yang Diizinkan', 'Keterangan', 'Peran', 'Sandi (hash)']]);
    users.getRange(2, 1, 1, 3).setValues([[Session.getEffectiveUser().getEmail(), 'Pemilik', ROLE_ADMIN]]);
    users.setFrozenRows(1);
    users.autoResizeColumns(1, 4);
  }

  createReportSheet_(ss, 'Pendaftar', ['No SPMB','Nama','NISN','NIK','Tempat Lahir','Tanggal Lahir','Asal Sekolah','NPSN','Ayah','Ibu','No HP','Jenis Kelamin','Alamat','Program','Status SPMB','Alumni','Saudara','Prestasi','Tagihan','Dibayar','Sisa','Status Pembayaran','Tanggal Daftar','Pekerjaan Ayah/Wali','Pekerjaan Ibu']);
  createReportSheet_(ss, 'Pembayaran', ['No SPMB','Nama','ID Transaksi','Tanggal','Nominal','Metode','Referensi','Catatan']);
  createReportSheet_(ss, 'Pengaturan', ['Komponen','Tarif']);
  createReportSheet_(ss, 'Log Aktivitas', ['Waktu','Aktivitas']);
  return 'Siap. Tambahkan email petugas pada tab Petugas dan bagikan spreadsheet kepada mereka sebagai Editor.';
}

function getSpreadsheet_() {
  if (!SPREADSHEET_ID || SPREADSHEET_ID.indexOf('GANTI_') === 0) {
    throw new Error('Administrator belum mengisi SPREADSHEET_ID pada Code.gs.');
  }
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function usersSheet_() {
  const sheet = getSpreadsheet_().getSheetByName(USERS_SHEET);
  if (!sheet) throw new Error('Tab Petugas belum dibuat. Administrator harus menjalankan setupDatabase().');
  return sheet;
}

/** Membaca daftar akun. Kolom: A Email, B Keterangan, C Peran, D Sandi (hash). Bila belum ada Admin, akun pertama dijadikan Admin. */
function readUsers_() {
  const sheet = usersSheet_();
  const head = sheet.getRange(1, 3, 1, 2).getValues()[0];
  if (String(head[0]).trim() !== 'Peran') sheet.getRange(1, 3).setValue('Peran').setFontWeight('bold');
  if (String(head[1]).trim() !== 'Sandi (hash)') sheet.getRange(1, 4).setValue('Sandi (hash)').setFontWeight('bold');
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 4).getDisplayValues();
  const users = [];
  rows.forEach((r, i) => {
    const email = String(r[0]).toLowerCase().trim();
    if (!email) return;
    users.push({ row: i + 2, email: email, note: String(r[1]).trim(), role: String(r[2]).trim() === ROLE_ADMIN ? ROLE_ADMIN : ROLE_USER, hash: String(r[3]).trim() });
  });
  if (users.length && !users.some(u => u.role === ROLE_ADMIN)) {
    users[0].role = ROLE_ADMIN;
    sheet.getRange(users[0].row, 3).setValue(ROLE_ADMIN);
  }
  return users;
}

// ====== LOGIN EMAIL + PASSWORD & SESI ======
let CTX_ = null;   // akun yang sedang memanggil (diisi apiCall)
let TOKEN_ = '';
const SESSION_DETIK = 21600; // 6 jam (batas maksimum CacheService)
const MAX_GAGAL = 5;

function currentUser_() {
  if (!CTX_) throw new Error('Sesi berakhir. Silakan login lagi.');
  return CTX_;
}
function assertAllowedUser_() { return currentUser_().email; }
function assertAdmin_() {
  const me = currentUser_();
  if (me.role !== ROLE_ADMIN) throw new Error('Hanya Admin yang dapat melakukan tindakan ini.');
  return me;
}
/** Fungsi pemeliharaan hanya boleh dijalankan pemilik skrip dari editor, bukan dari web. */
function assertOwner_() {
  const a = (Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!a || a !== (Session.getEffectiveUser().getEmail() || '').toLowerCase()) throw new Error('Hanya pemilik skrip yang boleh menjalankan fungsi ini.');
}

function hashPw_(pw, salt) {
  const saltBytes = Utilities.newBlob(salt).getBytes();
  let bytes = Utilities.newBlob(salt + ':' + pw).getBytes();
  for (let i = 0; i < 600; i++) bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes.concat(saltBytes));
  return Utilities.base64Encode(bytes);
}
function makeHash_(pw) {
  pw = String(pw || '');
  if (pw.length < 8 || pw.length > 100) throw new Error('Password harus 8 sampai 100 karakter.');
  const salt = Utilities.getUuid().replace(/-/g, '');
  return 'v1:' + salt + ':' + hashPw_(pw, salt);
}
function checkPw_(pw, stored) {
  const p = String(stored || '').split(':');
  if (p.length !== 3 || p[0] !== 'v1') { hashPw_(String(pw), 'dummy'); return false; }
  const h = hashPw_(String(pw), p[1]);
  let diff = h.length ^ p[2].length;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ (p[2].charCodeAt(i) || 0);
  return diff === 0;
}
function putHash_(row, hash) {
  const cell = usersSheet_().getRange(row, 4);
  cell.setNumberFormat('@');
  cell.setValue(hash);
}

function login_(email, pw) {
  email = String(email || '').toLowerCase().trim();
  const cache = CacheService.getScriptCache();
  const fk = 'f:' + email;
  if (Number(cache.get(fk) || 0) >= MAX_GAGAL) throw new Error('Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.');
  const u = readUsers_().find(x => x.email === email);
  if (!u || !checkPw_(pw, u.hash)) {
    cache.put(fk, String(Number(cache.get(fk) || 0) + 1), 900);
    throw new Error('Email atau password salah.');
  }
  cache.remove(fk);
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('s:' + token, u.email + '|' + u.hash.slice(-12), SESSION_DETIK);
  return { token: token, email: u.email, role: u.role };
}
function logout_() {
  CacheService.getScriptCache().remove('s:' + TOKEN_);
  return true;
}
function changePassword_(oldPw, newPw) {
  const me = currentUser_();
  if (!checkPw_(oldPw, me.hash)) throw new Error('Password lama salah.');
  putHash_(me.row, makeHash_(newPw));
  CacheService.getScriptCache().remove('s:' + TOKEN_);
  return true; // sesi lama dicabut; login ulang
}
function setPassword_(email, newPw) {
  assertAdmin_();
  const u = readUsers_().find(x => x.email === String(email || '').toLowerCase().trim());
  if (!u) throw new Error('Akun tidak ditemukan.');
  putHash_(u.row, makeHash_(newPw));
  return { users: usersPublic_() };
}

/** Satu-satunya pintu masuk dari web (google.script.run maupun doPost dari GitHub Pages). */
const API_ = {
  loadDb: () => loadDb_(), saveDb: (j, v) => saveDb_(j, v), getMyAccount: () => getMyAccount_(),
  listUsers: () => listUsers_(), addUser: (e, n, r, p) => addUser_(e, n, r, p),
  updateUser: (e, n, r) => updateUser_(e, n, r), deleteUser: e => deleteUser_(e),
  setPassword: (e, p) => setPassword_(e, p), changePassword: (o, n) => changePassword_(o, n), logout: () => logout_()
};
function apiCall(token, fn, args) {
  args = args || [];
  if (fn === 'login') return login_(args[0], args[1]);
  if (!Object.prototype.hasOwnProperty.call(API_, fn)) throw new Error('Perintah tidak dikenal.');
  const cache = CacheService.getScriptCache();
  const val = String(cache.get('s:' + token) || '');
  const email = val.split('|')[0];
  const u = email ? readUsers_().find(x => x.email === email) : null;
  if (!u || val !== u.email + '|' + u.hash.slice(-12)) throw new Error('Sesi berakhir. Silakan login lagi.');
  cache.put('s:' + token, val, SESSION_DETIK);
  CTX_ = u; TOKEN_ = String(token);
  return API_[fn].apply(null, args);
}
function doPost(e) {
  let out;
  try {
    const b = JSON.parse(e.postData.contents);
    out = { ok: true, result: apiCall(b.token, b.fn, b.args) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Jalankan SEKALI dari editor untuk membuat password Admin pertama.
 * Isi dua nilai di bawah, jalankan, lalu KEMBALIKAN seperti semula (jangan commit ke GitHub).
 */
function aturSandiAwal() {
  assertOwner_();
  const EMAIL = 'GANTI@email.com', SANDI = 'GANTI-PASSWORD';
  if (EMAIL.indexOf('GANTI') === 0 || SANDI.indexOf('GANTI') === 0) throw new Error('Isi EMAIL dan SANDI di dalam fungsi ini dulu.');
  const email = EMAIL.toLowerCase().trim();
  let u = readUsers_().find(x => x.email === email);
  if (!u) { usersSheet_().appendRow([email, 'Admin', ROLE_ADMIN, '']); u = readUsers_().find(x => x.email === email); }
  usersSheet_().getRange(u.row, 3).setValue(ROLE_ADMIN);
  putHash_(u.row, makeHash_(SANDI));
  Logger.log('Password untuk ' + email + ' sudah dibuat. Kembalikan nilai EMAIL dan SANDI seperti semula.');
}

// ====== MANAJEMEN AKUN (hanya Admin) ======
function getMyAccount_() {
  const me = currentUser_();
  return { email: me.email, role: me.role };
}
function usersPublic_() {
  return readUsers_().map(u => ({ email: u.email, note: u.note, role: u.role, hasPass: !!u.hash }));
}
function listUsers_() {
  assertAdmin_();
  return usersPublic_();
}
function safeText_(v) {
  const t = String(v == null ? '' : v).trim().slice(0, 80);
  return /^[=+\-@]/.test(t) ? "'" + t : t; // cegah teks dibaca sebagai rumus
}
function addUser_(email, note, role, password) {
  assertAdmin_();
  email = String(email || '').toLowerCase().trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Format email tidak valid.');
  role = role === ROLE_ADMIN ? ROLE_ADMIN : ROLE_USER;
  const hash = makeHash_(password);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (readUsers_().some(u => u.email === email)) throw new Error('Email ' + email + ' sudah terdaftar.');
    usersSheet_().appendRow([email, safeText_(note), role, '']);
    putHash_(readUsers_().find(u => u.email === email).row, hash);
  } finally {
    lock.releaseLock();
  }
  return { users: usersPublic_() };
}
function updateUser_(email, note, role) {
  assertAdmin_();
  email = String(email || '').toLowerCase().trim();
  role = role === ROLE_ADMIN ? ROLE_ADMIN : ROLE_USER;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const users = readUsers_();
    const u = users.find(x => x.email === email);
    if (!u) throw new Error('Akun tidak ditemukan.');
    if (u.role === ROLE_ADMIN && role !== ROLE_ADMIN && users.filter(x => x.role === ROLE_ADMIN).length < 2) {
      throw new Error('Tidak bisa menurunkan Admin terakhir. Jadikan akun lain Admin terlebih dahulu.');
    }
    usersSheet_().getRange(u.row, 2, 1, 2).setValues([[safeText_(note), role]]);
  } finally {
    lock.releaseLock();
  }
  return { users: usersPublic_() };
}
function deleteUser_(email) {
  const me = assertAdmin_();
  email = String(email || '').toLowerCase().trim();
  if (email === me.email) throw new Error('Anda tidak bisa menghapus akun sendiri.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const u = readUsers_().find(x => x.email === email);
    if (!u) throw new Error('Akun tidak ditemukan.');
    usersSheet_().deleteRow(u.row);
  } finally {
    lock.releaseLock();
  }
  return { users: usersPublic_() };
}

function stable_(v) {
  if (Array.isArray(v)) return '[' + v.map(stable_).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable_(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

function loadDb_() {
  assertAllowedUser_();
  const sheet = getSpreadsheet_().getSheetByName(DB_SHEET);
  if (!sheet) throw new Error('Tab Database belum dibuat. Jalankan setupDatabase().');
  const last = sheet.getLastRow();
  if (last < 2) return { data: null, version: 0 };
  const rows = sheet.getRange(2, 1, last - 1, 3).getValues();
  const version = Number(rows[0][0]) || 0;
  const chunks = rows
    .filter(r => r[2] !== '' && r[2] !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map(r => String(r[2]));
  if (!chunks.length) return { data: null, version: version };
  return { data: chunks.join(''), version: version };
}

function saveDb_(jsonText, expectedVersion) {
  const me = currentUser_();
  if (typeof jsonText !== 'string' || !jsonText) throw new Error('Data kosong.');
  if (jsonText.length > 5000000) throw new Error('Ukuran database terlalu besar untuk sinkronisasi ini.');
  const parsed = JSON.parse(jsonText);
  if (!parsed || !Array.isArray(parsed.students) || !parsed.tariff) {
    throw new Error('Format database SPMB tidak valid.');
  }

  // Pengguna biasa tidak boleh mengubah tarif, persentase potongan, atau kuota cashback.
  if (me.role !== ROLE_ADMIN) {
    let cur = null;
    try { cur = readDbRaw_(); } catch (e) { cur = null; }
    if (cur) {
      ['tariff', 'rules', 'promoQuota'].forEach(k => {
        if (cur[k] !== undefined && stable_(cur[k]) !== stable_(parsed[k])) {
          throw new Error('Hanya Admin yang dapat mengubah pengaturan tarif, potongan, dan kuota.');
        }
      });
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(DB_SHEET);
    if (!sheet) throw new Error('Tab Database belum dibuat.');
    const last = sheet.getLastRow();
    const currentVersion = last >= 2 ? Number(sheet.getRange(2, 1).getValue()) || 0 : 0;
    if (Number(expectedVersion || 0) !== currentVersion) {
      return {
        ok: false,
        version: currentVersion,
        message: 'Database telah diubah petugas lain. Untuk mencegah data tertimpa, muat ulang aplikasi sebelum menyimpan perubahan berikutnya.'
      };
    }

    const nextVersion = currentVersion + 1;
    const rows = [];
    for (let i = 0; i < jsonText.length; i += MAX_CHUNK) {
      rows.push([nextVersion, rows.length + 1, jsonText.slice(i, i + MAX_CHUNK)]);
    }
    if (!rows.length) rows.push([nextVersion, 1, '{}']);

    if (last >= 2) sheet.getRange(2, 1, last - 1, 3).clearContent();
    const need = rows.length + 1;
    if (sheet.getMaxRows() < need) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
    sheet.getRange(2, 3, rows.length, 1).setNumberFormat('@');
    sheet.getRange(2, 1, rows.length, 3).setValues(rows);
    SpreadsheetApp.flush();

    // Tab laporan hanya turunan dari Database. Jika gagal, jangan menggagalkan penyimpanan utama.
    try {
      updateReportSheets_(ss, parsed);
    } catch (e) {
      console.error('Tab laporan gagal diperbarui: ' + e);
    }
    return { ok: true, version: nextVersion };
  } finally {
    lock.releaseLock();
  }
}

function createReportSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  sh.clear();
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
}

function updateReportSheets_(ss, db) {
  const students = db.students || [];
  const pendaftar = ss.getSheetByName('Pendaftar');
  const paymentSheet = ss.getSheetByName('Pembayaran');
  const tariffSheet = ss.getSheetByName('Pengaturan');
  const logSheet = ss.getSheetByName('Log Aktivitas');

  const studentRows = students.map(s => {
    const totalPaid = (s.payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const t = s.t || db.tariff || {};
    const items = [
      ['Pendaftaran (Registrasi)', t.reg], ['SPP Juli', t.spp],
      ['Buku Pelajaran', t.buku], ['Seragam ' + (s.gender || ''), s.gender === 'Putri' ? t.serW : t.serP],
      ['Prasarana Tahunan', t.pras], ['Kegiatan Tahunan', t.keg], ['Bangunan', t.bld]
    ];
    if (s.program === 'Asrama') {
      items.push(['Asrama, Konsumsi, Laundry', t.asr], ['Kegiatan Kepesantrenan & Kesehatan', t.pes]);
    }
    const gross = items.reduce((sum, item) => sum + (Number(item[1]) || 0), 0);
    const R = Object.assign({ alumni: 30, sibling: 25, prestasi: 25 }, s.r || db.rules || {});
    const rate = (s.alumni ? Number(R.alumni) || 0 : 0) + (s.prestasi ? (s.alumni ? Number(s.rate) || 0 : Number(R.prestasi) || 0) : 0);
    const discount = (s.sibling ? (Number(t.keg) || 0) * (Number(R.sibling) || 0) / 100 : 0)
      + Math.min(Number(t.bld) || 0, (Number(t.bld) || 0) * rate / 100);
    const total = gross - discount;
    return [
      s.no || '', s.name || '', s.nisn || '', s.nik || '', s.birthPlace || '', s.birthDate || '',
      s.school || '', s.npsn || '', s.father || '', s.mother || '', s.phone || '',
      s.gender || '', s.address || '', s.program || '', s.spmbStatus || '',
      !!s.alumni, !!s.sibling, !!s.prestasi, total, totalPaid, Math.max(0, total - totalPaid),
      totalPaid >= total ? 'Lunas' : totalPaid > 0 ? 'Cicilan' : 'Belum bayar', s.created || '',
      s.fatherJob || '', s.motherJob || ''
    ];
  });
  replaceData_(pendaftar, studentRows, 25, [3, 4, 8, 11]); // NISN, NIK, NPSN, No HP sebagai teks

  const paymentRows = [];
  students.forEach(s => (s.payments || []).forEach(p => paymentRows.push([
    s.no || '', s.name || '', p.id || '', p.date || '', Number(p.amount) || 0,
    p.method || '', p.ref || '', p.note || ''
  ])));
  replaceData_(paymentSheet, paymentRows, 8, [7]); // Referensi sebagai teks

  const tariffRows = Object.entries(db.tariff || {}).map(([key, value]) => [key, Number(value) || 0]);
const rr = db.rules || {};
tariffRows.push(['Potongan alumni (%)', Number(rr.alumni) || 0], ['Potongan saudara kandung (%)', Number(rr.sibling) || 0]);
  replaceData_(tariffSheet, tariffRows, 2);

  const logRows = (db.log || []).map(entry => {
    const parts = String(entry).split('|');
    return [parts.shift() || '', parts.join('|')];
  });
  replaceData_(logSheet, logRows, 2);
}

function replaceData_(sheet, rows, columnCount, textCols) {
  if (!sheet) return;
  const last = sheet.getLastRow();
  if (last > 1) sheet.getRange(2, 1, last - 1, Math.max(sheet.getLastColumn(), columnCount)).clearContent();
  if (!rows.length) return;
  const need = rows.length + 1;
  if (sheet.getMaxRows() < need) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
  (textCols || []).forEach(c => sheet.getRange(2, c, rows.length, 1).setNumberFormat('@'));
  sheet.getRange(2, 1, rows.length, columnCount).setValues(rows);
}

/** Menghapus PIN aplikasi tanpa mengubah data lain. Jalankan dari editor bila PIN terlupa. */
function resetPinOnly() {
  assertOwner_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ss.getSheetByName(DB_SHEET);
    if (!sheet) throw new Error('Tab Database tidak ditemukan.');

    const lastRow = sheet.getLastRow();
    if (lastRow < 2) throw new Error('Database belum memiliki data.');

    const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
    const version = Number(rows[0][0]) || 0;
    const chunks = rows
      .filter(row => row[2] !== '' && row[2] !== null)
      .sort((a, b) => Number(a[1]) - Number(b[1]))
      .map(row => String(row[2]));
    if (!chunks.length) throw new Error('Data database tidak ditemukan.');

    const db = JSON.parse(chunks.join(''));
    db.pin = '';

    const json = JSON.stringify(db);
    const newVersion = version + 1;
    const output = [];
    for (let i = 0; i < json.length; i += MAX_CHUNK) {
      output.push([newVersion, output.length + 1, json.substring(i, i + MAX_CHUNK)]);
    }

    sheet.getRange(2, 1, lastRow - 1, 3).clearContent();
    sheet.getRange(2, 3, output.length, 1).setNumberFormat('@');
    sheet.getRange(2, 1, output.length, 3).setValues(output);
    SpreadsheetApp.flush();

    Logger.log('PIN berhasil dihapus. Data lainnya tetap dipertahankan. Versi baru: ' + newVersion);
  } finally {
    lock.releaseLock();
  }
}

// ====== PDF KUITANSI UNTUK KODULAR ======
// Kunci PDF disimpan di Script Properties, tidak ditulis di kode.
const PDF_UMUR_MENIT = 30; // tautan PDF dicabut dan file dibuang setelah sekian menit
const PDF_FOLDER_NAMA = 'Kuitansi SPMB (sementara)';

/** Jalankan dari editor. Membuat kunci baru (kunci lama langsung tidak berlaku). Salin dari Log ke Kodular. */
function buatKunciPdfBaru() {
  assertOwner_();
  const kunci = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('PDF_KEY', kunci);
  Logger.log('Kunci PDF baru: ' + kunci);
}

/** Jalankan sekali dari editor. Memasang pembersih otomatis tiap 15 menit. */
function pasangPembersihPdf() {
  assertOwner_();
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'bersihkanPdfLama')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('bersihkanPdfLama').timeBased().everyMinutes(15).create();
  folderPdf_();
  Logger.log('Pembersih PDF terpasang.');
}

function folderPdf_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PDF_FOLDER_ID');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) {
      console.warn('Folder PDF lama tidak bisa dibuka: ' + e);
    }
  }
  const folder = DriveApp.createFolder(PDF_FOLDER_NAMA);
  props.setProperty('PDF_FOLDER_ID', folder.getId());
  return folder;
}

function tutupTautan_(file) {
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
}

/** Dipanggil oleh trigger dan setiap ada permintaan PDF. */
function bersihkanPdfLama() {
  const batas = Date.now() - PDF_UMUR_MENIT * 60000;
  const files = folderPdf_().getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (f.getDateCreated().getTime() > batas) continue;
    try {
      tutupTautan_(f);
      f.setTrashed(true);
    } catch (e) {
      console.error('Gagal membersihkan ' + f.getName() + ': ' + e);
    }
  }
}

/**
 * Jalankan sekali dari editor. Mencabut tautan publik PDF kuitansi yang dibuat versi lama.
 * File TIDAK dihapus. Jika log menyebut masih ada sisa, jalankan lagi.
 */
function cabutTautanPdfLama() {
  assertOwner_();
  const files = DriveApp.searchFiles("title contains 'Kuitansi-SPMB-' and mimeType = 'application/pdf' and 'me' in owners and trashed = false");
  const mulai = Date.now();
  let jumlah = 0;
  while (files.hasNext() && Date.now() - mulai < 300000) {
    const f = files.next();
    if (f.getSharingAccess() === DriveApp.Access.PRIVATE) continue;
    tutupTautan_(f);
    jumlah++;
  }
  Logger.log(jumlah + ' tautan PDF dicabut.' + (files.hasNext() ? ' Masih ada sisa, jalankan lagi.' : ''));
}

function izinkanDrive() {
  assertOwner_();
  DriveApp.getRootFolder(); // hanya untuk memunculkan izin Drive
}

function pdfEndpoint_(p) {
  try {
    const kunci = PropertiesService.getScriptProperties().getProperty('PDF_KEY');
    if (!kunci || !p.key || p.key !== kunci) throw new Error('Kunci salah.');
    return ContentService.createTextOutput(buatPdfKuitansi_(p.no, p.trx));
  } catch (err) {
    return ContentService.createTextOutput('ERROR: ' + err.message);
  }
}

function readDbRaw_() {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(DB_SHEET);
  const last = sheet.getLastRow();
  if (last < 2) throw new Error('Database kosong.');
  const rows = sheet.getRange(2, 1, last - 1, 3).getValues();
  const chunks = rows.filter(r => r[2] !== '' && r[2] !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1])).map(r => String(r[2]));
  return JSON.parse(chunks.join(''));
}

function esc_(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buatPdfKuitansi_(noSpmb, idTrx) {
  const db = readDbRaw_();
  const s = (db.students || []).find(x => String(x.no) === String(noSpmb));
  if (!s) throw new Error('Pendaftar tidak ditemukan.');
  const p = (s.payments || []).find(x => String(x.id) === String(idTrx));
  if (!p) throw new Error('Transaksi tidak ditemukan.');

  const nominal = Number(p.amount || 0).toLocaleString('id-ID');
  const html =
    '<div style="font-family:Arial;padding:20px;border:1px solid #000;">' +
    '<h2 style="text-align:center;margin:0;">KUITANSI PEMBAYARAN</h2>' +
    '<p style="text-align:center;margin:2px 0 10px;">SPMB SMA IT Menara Fitrah 2027/2028</p><hr>' +
    '<table style="width:100%;font-size:14px;">' +
    '<tr><td width="32%">No SPMB</td><td>: ' + esc_(s.no) + '</td></tr>' +
    '<tr><td>Nama</td><td>: ' + esc_(s.name) + '</td></tr>' +
    '<tr><td>ID Transaksi</td><td>: ' + esc_(p.id) + '</td></tr>' +
    '<tr><td>Tanggal</td><td>: ' + esc_(p.date) + '</td></tr>' +
    '<tr><td>Metode</td><td>: ' + esc_(p.method) + '</td></tr>' +
    '<tr><td>Jumlah</td><td>: <b>Rp ' + nominal + '</b></td></tr>' +
    '<tr><td>Catatan</td><td>: ' + esc_(p.note) + '</td></tr>' +
    '</table><br><p style="text-align:right;">Petugas,<br><br><br>(................)</p></div>';

  const blob = Utilities.newBlob(html, 'text/html', 'kuitansi.html')
    .getAs('application/pdf').setName('Kuitansi-' + s.no + '-' + p.id + '.pdf');
  try {
    bersihkanPdfLama();
  } catch (e) {
    console.error('Pembersihan PDF gagal: ' + e);
  }
  const f = folderPdf_().createFile(blob);
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getId();
}