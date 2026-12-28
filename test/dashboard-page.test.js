const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const dashboardPage = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const server = fs.readFileSync(path.join(root, "index.js"), "utf8");
const dashboardStyles = fs.readFileSync(path.join(root, "assets", "dashboard.css"), "utf8");

test("dashboard hanya memuat aset lokal", () => {
  assert.doesNotMatch(dashboardPage, /https?:\/\//);
  assert.match(dashboardPage, /src="\/vendor\/alpine\.min\.js"/);
  assert.match(dashboardPage, /href="\/vendor\/fontawesome\/css\/all\.min\.css"/);
});

test("versi aset dashboard stabil dan hanya berubah saat isi file berubah", (t) => {
  const { renderDashboard } = require("../lib/dashboard-page");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "dashboard-version-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "index.html"), dashboardPage);
  for (const file of ["dashboard.css", "universal-copy.js", "patrol-map.js"]) {
    fs.copyFileSync(path.join(root, "public", file), path.join(dir, file));
  }

  const first = renderDashboard(dir);
  assert.equal(renderDashboard(dir), first);
  assert.match(first, /href="\/dashboard\.css\?v=[a-f0-9]+"/);
  assert.match(first, /src="\/patrol-map\.js\?v=[a-f0-9]+"/);
  fs.appendFileSync(path.join(dir, "patrol-map.js"), "\n// revisi peta");
  const second = renderDashboard(dir);
  assert.notEqual(second, first);
  assert.equal(second.replace(/patrol-map\.js\?v=\w+/, "patrol-map.js"), first.replace(/patrol-map\.js\?v=\w+/, "patrol-map.js"));
});

test("aset Alpine dan Bootstrap dapat dikirim dari direktori paket tersembunyi", async (t) => {
  const express = require("express");
  const os = require("node:os");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-assets-"));
  const packageDir = path.join(root, ".pnpm", "package", "dist");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(path.join(packageDir, "cdn.min.js"), "window.Alpine = {};");
  fs.writeFileSync(path.join(packageDir, "bootstrap.min.css"), "body{margin:0}");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = express();
  const moduleResolver = { resolve: (name) => path.join(packageDir, path.basename(name)) };
  const routeSource = server.slice(server.indexOf('app.get("/vendor/alpine.min.js"')).split(/app\.use\(\s*"\/vendor\/fontawesome"/)[0];
  vm.runInNewContext(routeSource, { app, path, require: moduleResolver });
  const listener = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => new Promise((resolve) => listener.close(resolve)));
  const base = `http://127.0.0.1:${listener.address().port}`;
  const alpine = await fetch(`${base}/vendor/alpine.min.js`);
  assert.equal(alpine.status, 200);
  assert.match(alpine.headers.get("content-type"), /javascript/);
  const bootstrap = await fetch(`${base}/vendor/bootstrap.min.css`);
  assert.equal(bootstrap.status, 200);
  assert.match(bootstrap.headers.get("content-type"), /text\/css/);
});

test("dashboard login memakai username dan password tanpa OTP", () => {
  assert.match(dashboardPage, /autocomplete="username"/);
  assert.match(dashboardPage, /autocomplete="current-password"/);
  assert.match(dashboardPage, /loginDashboard/);
  assert.doesNotMatch(dashboardPage, /request-otp|Kode OTP|verifyOtp/);
});

test("halaman login mengenalkan patroli sekuriti", () => {
  assert.match(dashboardPage, /Pantau kunjungan setiap titik patroli/);
  assert.match(dashboardPage, /Kelola titik QR, petugas, verifikasi wajah, dan laporan kunjungan/);
  assert.doesNotMatch(dashboardPage, /Pantau anggota dan petugas/);
});

test("fitur absen petugas tidak dimuat atau didaftarkan", () => {
  assert.doesNotMatch(dashboardPage, /src="\/teachers\.js"/);
  assert.doesNotMatch(dashboardPage, /label:"Absen Petugas"/);
  assert.doesNotMatch(dashboardPage, /id:"bot-tu"/);
  assert.doesNotMatch(server, /createTeacherAttendance|registerCamera\(app|registerAdmin\(app/);
  assert.doesNotMatch(server, /app\.(?:get|post|patch|delete)\("\/api\/teachers/);
  assert.doesNotMatch(server, /app\.(?:get|post)\("\/api\/teacher-camera/);
});

test("role dashboard hanya administrator dan pengelola unit", () => {
  assert.match(dashboardPage, /value="admin">Administrator/);
  assert.match(dashboardPage, /value="wali_kelas">Pengelola Unit/);
  assert.doesNotMatch(dashboardPage, /value="tu"/);
  assert.match(server, /\["admin", "wali_kelas"\]\.includes\(role\)/);
});

test("unit kosong dapat dipilih saat menambah pengelola unit", () => {
  assert.match(
    dashboardPage,
    /:disabled="Boolean\(k\.waliKelas && k\.nama!==adminForm\.className\)"/,
  );
  assert.doesNotMatch(
    dashboardPage,
    /:disabled="k\.namaWali && k\.nama!==adminForm\.className"/,
  );
});

test("Administrator dapat mengatur cakupan notifikasi per Unit", () => {
  assert.match(dashboardPage, /Notifikasi Patroli/);
  assert.match(dashboardPage, /value="all"/);
  assert.match(dashboardPage, /value="selected"/);
  assert.match(dashboardPage, /value="none"/);
  assert.match(dashboardPage, /:disabled="!canDisableAdminNotifications"/);
  assert.match(dashboardPage, /:value="adminForm\.notificationUnits\[0\] \|\| ''"/);
  assert.match(dashboardPage, /@change="adminForm\.notificationUnits=\$event\.target\.value\?\[\$event\.target\.value\]:\[\]"/);
  assert.match(dashboardPage, /:value="selfForm\.notificationUnits\[0\] \|\| ''"/);
  assert.match(dashboardPage, /adminForm\.notificationUnits\.length!==1/);
  assert.match(dashboardPage, /get adminNotificationRestricted\(\)/);
  assert.match(dashboardPage, /syncAdminNotificationScope\(\)/);
  assert.match(dashboardPage, /Menerima notifikasi/);
  assert.match(dashboardPage, /Notifikasi hanya untuk unit/);
  assert.match(dashboardPage, /selfForm\.notificationUnits\.length!==1/);
  assert.doesNotMatch(dashboardPage, /x-model="adminForm\.notificationUnits"/);
  assert.doesNotMatch(dashboardPage, /x-model="selfForm\.notificationUnits"/);
  assert.match(server, /ADMIN_NOTIFICATIONS_PATH/);
  assert.match(server, /assertAdminNotificationPolicy/);
});

test("toggle notifikasi Administrator terbatas mengikuti unit terpilih", () => {
  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  assert.ok(inlineScript);
  const context = {};
  vm.runInNewContext(inlineScript[1] + "\nstate = dashboard();", context);
  const state = context.state;
  state.user = { role: "admin" };
  state.adminForm.role = "admin";
  state.adminForm.accessMode = "selected";
  state.adminForm.accessUnits = ["GUDANG"];
  state.adminForm.notificationMode = "all";
  state.adminForm.notificationUnits = ["KANTOR"];
  state.syncAdminNotificationScope();
  assert.equal(state.adminForm.notificationMode, "selected");
  assert.deepEqual([...state.adminForm.notificationUnits], ["GUDANG"]);
  state.adminForm.notificationMode = "none";
  state.syncAdminNotificationScope();
  assert.equal(state.adminForm.notificationMode, "none");
  assert.deepEqual([...state.adminForm.notificationUnits], ["GUDANG"]);
});

test("petunjuk pengaturan lokasi mengikuti unit aktif dan role", () => {
  assert.match(dashboardPage, /Cara mengubah lokasi absensi/);
  assert.match(dashboardPage, /data\.adminUnitScope\?\.activeUnit/);
  assert.match(dashboardPage, /Kirim lokasi Anda saat ini/);
  assert.match(dashboardPage, /Titik lokasi absensi diatur oleh Administrator/);
  assert.doesNotMatch(dashboardPage, /Administrator dapat mengatur lokasi tiap unit dengan mengirim/);
});

test("aksi pengelolaan unit hanya terlihat pada Administrator global", () => {
  assert.match(dashboardPage, /get canManageUnits\(\)\{return this\.user\?\.role==="admin" && this\.data\.adminUnitScope\?\.globalMode === true;/);
  assert.match(dashboardPage, /x-show="canManageUnits" x-cloak @click="openModal\('class'\)"/);
  assert.match(dashboardPage, /<th x-show="canManageUnits" x-cloak class="text-center">Aksi<\/th>/);
  assert.match(dashboardPage, /<td x-show="canManageUnits" x-cloak><div class="flex justify-center gap-1"><button @click="editClass\(k\)"/);
  assert.match(dashboardPage, /:colspan="canManageUnits \? 5 : 4"/);
  assert.match(dashboardPage, /openModal\(type\)\{if\(type==="class"&&!this\.canManageUnits\)return;/);
  assert.match(dashboardPage, /removeClass\(k\)\{if\(!this\.canManageUnits\)return;/);
  assert.match(server, /app\.delete\("\/api\/classes\/:name", requireWebAdmin, requireWebGlobalAdmin/);
});

test("form hak akses Administrator hanya menerima satu unit", () => {
  assert.match(dashboardPage, /Pilih satu unit<select :value="adminForm\.accessUnits\[0\] \|\| ''"/);
  assert.match(dashboardPage, /@change="adminForm\.accessUnits=\$event\.target\.value\?\[\$event\.target\.value\]:\[\];syncAdminNotificationScope\(\)"/);
  assert.match(dashboardPage, /adminForm\.accessUnits\.length!==1/);
  assert.doesNotMatch(dashboardPage, /x-model="adminForm\.accessUnits"/);
  assert.match(server, /adminUnitContext\(\{ id, role: "admin" \}, semuaKelas, adminSettings\)\.allowedUnits/);
});

test("Manajemen Pengguna tetap tersedia untuk Administrator unit tertentu", () => {
  assert.match(dashboardPage, /item\.id!=="brand"/);
  assert.match(dashboardPage, /get canManageAllUsers\(\)/);
  assert.match(dashboardPage, /Kelola akun Operator Bot pada unit aktif saja/);
  assert.match(dashboardPage, /<template x-if="canManageAllUsers"><option value="admin">Administrator<\/option><\/template>/);
  assert.match(dashboardPage, /:disabled="!canManageAllUsers" :required="adminForm\.role==='wali_kelas'"/);
  assert.match(dashboardPage, /role:this\.canManageAllUsers\?"admin":"wali_kelas"/);
  assert.match(dashboardPage, /className:this\.canManageAllUsers\?"":this\.data\.adminUnitScope\?\.activeUnit\|\|""/);
  assert.match(server, /assertOperatorManagementAccess\(req\.webUser, draft\[KELAS_PATH\], draft\[ADMIN_UNITS_PATH\]/);
  assert.match(server, /operatorUnitsForUser\(semuaKelas, id\)/);
  assert.doesNotMatch(server, /app\.post\("\/api\/admins", requireWebAdmin, requireWebGlobalAdmin/);
});

test("Administrator terbatas melihat akun sendiri dan mengatur notifikasi melalui form khusus", () => {
  assert.match(dashboardPage, /admin\.isSelf \? openMyAccount\(\) : editAdmin\(admin\)/);
  assert.match(dashboardPage, /admin\.isSelf \? 'Akun saya' : 'Aktif'/);
  assert.match(dashboardPage, /get myAccount\(\)/);
  assert.match(dashboardPage, /modal==='self'/);
  assert.match(dashboardPage, /saveMyAccount\(\)/);
  assert.match(dashboardPage, /\/api\/admin\/me/);
  assert.match(dashboardPage, /x-model="selfForm\.currentPassword"/);
  assert.match(dashboardPage, /x-model="selfForm\.newPassword"/);
  assert.match(dashboardPage, /data\.adminUnitScope\?\.allowedUnits/);
  assert.match(server, /id === user\.id && role === "admin"/);
  assert.match(server, /isSelf: id === user\.id/);
  assert.match(server, /app\.post\("\/api\/admin\/me", requireWebAdmin, selfAccountLimiter/);

  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  assert.ok(inlineScript);
  const context = {};
  vm.runInNewContext(inlineScript[1] + "\nstate = dashboard();", context);
  const state = context.state;
  state.user = { role: "admin", nomor: "628800000001" };
  state.data.adminUnitScope = {
    globalMode: false, restricted: true, activeUnit: "GUDANG",
    allowedUnits: ["GUDANG", "KANTOR"],
  };
  state.data.admins = [{
    nomor: "628800000001", nama: "Admin Unit", username: "admin.unit",
    role: "admin", isSelf: true, notificationMode: "all", notificationUnits: [],
  }];
  assert.equal(state.visibleTabs.some((tab) => tab.id === "admin"), true);
  state.openMyAccount();
  assert.equal(state.modal, "self");
  assert.equal(state.selfForm.notificationMode, "selected");
  assert.deepEqual([...state.selfForm.notificationUnits], ["GUDANG"]);
  assert.equal(state.myAccount.isSelf, true);
});

test("sidebar memuat menu patroli tanpa menu absensi lama", () => {
  assert.match(dashboardPage, /tab: "patroli"/);
  assert.match(dashboardPage, /label:"Patroli Sekuriti"/);
  assert.match(dashboardPage, /label:"Laporan Patroli"/);
  assert.doesNotMatch(dashboardPage, /label:"Absen Anggota"|label:"Laporan Absensi"|label:"Pengaturan Jadwal"/);
  assert.doesNotMatch(dashboardPage, /teacherMenuOpen/);
  assert.match(dashboardPage, /\["brand","whatsapp","admin"\]/);
});

test("aksi akun sendiri meminta password dan modal reaktivasi hanya tersedia bagi Administrator pusat", async () => {
  assert.match(dashboardPage, /aria-label="Nonaktifkan akun saya"/);
  assert.match(dashboardPage, /aria-label="Hapus akun saya"/);
  assert.match(dashboardPage, /x-model="accountAction.currentPassword"/);
  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  const context = {};
  vm.runInNewContext(`${inlineScript[1]}\nstate = dashboard();`, context);
  const state = context.state;
  state.user = { role: "admin" };
  state.data.admins = [{ isSelf: true, role: "admin", active: true }];
  state.data.adminUnitScope = { globalMode: true };
  state.notify = () => {};
  state.data.selfAccountClosureError = "Administrator terakhir";
  state.openSelfLifecycle("delete");
  assert.equal(state.modal, "");
  state.data.selfAccountClosureError = "";
  state.openSelfLifecycle("deactivate");
  assert.equal(state.modal, "self-lifecycle");
  state.accountAction.currentPassword = "password";
  state.request = async () => { throw new Error("Password salah"); };
  await state.submitSelfLifecycle();
  assert.equal(state.modal, "self-lifecycle");
  assert.equal(state.accountActionError, "Password salah");
  state.closeModal();
  assert.equal(state.accountAction.currentPassword, "");
  const inactive = { role: "admin", active: false, nomor: "628000000001" };
  state.data.adminUnitScope.globalMode = false;
  state.openReactivateAdmin(inactive);
  assert.equal(state.modal, "");
  state.data.adminUnitScope.globalMode = true;
  state.openReactivateAdmin(inactive);
  assert.equal(state.modal, "admin-reactivate");
  const calls = [];
  state.request = async (url) => { calls.push(url); };
  state.refresh = async () => {};
  await state.submitReactivateAdmin();
  assert.deepEqual(calls, ["/api/admins/628000000001/reactivate"]);
  assert.equal(state.modal, "");
});

function patrolEditor() {
  const requests = [];
  const navigator = { geolocation: {
    getCurrentPosition(success, error) { requests.push({ success, error }); },
  } };
  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  const state = vm.runInNewContext(`${inlineScript[1]}\ndashboard()`, { navigator });
  state.user = { role: "admin" };
  state.data.kelas = [{ nama: "REGU A" }];
  state.editPatrolPoint();
  return { state, requests };
}

test("akurasi GPS hanya mengubah radius atas pilihan pengguna dan gugur saat pin dipindahkan", () => {
  const { state, requests } = patrolEditor();
  state.patrolForm.radius = 15;
  state.capturePointLocation();
  requests[0].success({ coords: { latitude: -6.9, longitude: 107.1, accuracy: 5.2 } });
  assert.equal(state.patrolForm.latitude, -6.9);
  assert.equal(state.patrolForm.longitude, 107.1);
  assert.equal(state.patrolForm.radius, 15);
  assert.equal(state.patrolGpsAccuracy, 5.2);
  state.applyGpsRadius();
  assert.equal(state.patrolForm.radius, 6);
  state.selectPatrolLocation(0, 0);
  assert.equal(state.patrolForm.latitude, 0);
  assert.equal(state.patrolForm.longitude, 0);
  assert.equal(state.patrolGpsAccuracy, null);
  assert.equal(state.patrolLocationHint, "");
});

test("GPS yang terlambat tidak menimpa pilihan peta atau form berikutnya", () => {
  const { state, requests } = patrolEditor();
  state.capturePointLocation();
  state.selectPatrolLocation(-6.2, 106.8);
  assert.equal(state.patrolLocating, false);
  state.capturePointLocation();
  requests[0].success({ coords: { latitude: 1, longitude: 2, accuracy: 10 } });
  assert.equal(state.patrolForm.latitude, -6.2);
  assert.equal(state.patrolLocating, true);
  requests[1].error({ code: 1 });
  assert.equal(state.patrolLocating, false);
  assert.match(state.patrolLocationHint, /peta/i);
  assert.equal(state.patrolForm.longitude, 106.8);
  state.capturePointLocation();
  state.closeModal();
  state.editPatrolPoint();
  requests[2].success({ coords: { latitude: 1, longitude: 2, accuracy: 10 } });
  assert.equal(state.patrolForm.latitude, "");
  assert.equal(state.patrolGpsAccuracy, null);
});

test("tambah dan edit titik patroli memakai modal, mempertahankan form saat gagal, lalu menutupnya setelah tersimpan", async () => {
  assert.match(dashboardPage, /<form x-show="modal==='patrol-point'"/);
  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  const context = {};
  vm.runInNewContext(`${inlineScript[1]}\nstate = dashboard();`, context);
  const state = context.state;
  state.user = { role: "admin" };
  state.data.kelas = [{ nama: "REGU A" }];
  state.editPatrolPoint();
  assert.equal(state.modal, "patrol-point");
  assert.equal(state.patrolForm.radius, 1);
  assert.equal(state.patrolForm.unitName, "REGU A");
  state.closeModal();
  assert.equal(state.modal, "");
  const point = { id: "point-1", name: "Gerbang", radius: 5, unitName: "REGU A", latitude: 0, longitude: 0, active: true };
  state.editPatrolPoint(point);
  assert.equal(state.modalTitle, "Edit titik patroli");
  state.patrolForm.radius = 10;
  assert.equal(point.radius, 5);
  state.request = async () => { throw new Error("Gagal menyimpan titik"); };
  await state.savePatrolPoint();
  assert.equal(state.modal, "patrol-point");
  assert.equal(state.patrolModalError, "Gagal menyimpan titik");
  assert.equal(state.patrolForm.radius, 10);
  let release;
  const calls = [];
  state.request = async (_url, options) => {
    calls.push(JSON.parse(options.body));
    await new Promise((resolve) => { release = resolve; });
  };
  state.loadPatrol = async () => {};
  state.notify = () => {};
  const saving = state.savePatrolPoint();
  state.closeModal();
  await state.savePatrolPoint();
  assert.equal(state.modal, "patrol-point");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].radius, 10);
  release();
  await saving;
  assert.equal(state.modal, "");
  assert.equal(state.patrolSaving, false);
});

test("tabel titik memiliki kolom unit terpisah dan modal detail serta hapus", async () => {
  assert.match(dashboardPage, /<th>Titik Patroli<\/th>\s*<th>Unit<\/th>/);
  assert.doesNotMatch(dashboardPage, /<th>Titik \/ unit<\/th>/);
  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  const context = {};
  vm.runInNewContext(`${inlineScript[1]}\nstate = dashboard();`, context);
  const state = context.state;
  const point = { id: "point-1", name: "Gerbang", radius: 5, unitName: "REGU A", latitude: 0, longitude: 0, active: true };
  state.user = { role: "wali_kelas" };
  state.data.kelas = [{ nama: "REGU B" }];
  state.openPatrolDetail(point);
  assert.equal(state.modal, "patrol-detail");
  assert.equal(state.patrolSelectedPoint.name, "Gerbang");
  state.closeModal();
  state.openPatrolDelete(point);
  assert.equal(state.modal, "");
  state.data.kelas = [{ nama: "REGU A" }];
  state.openPatrolDelete(point);
  assert.equal(state.modal, "patrol-delete");
  state.request = async () => { throw new Error("Gagal menghapus titik"); };
  await state.deletePatrolPoint();
  assert.equal(state.modal, "patrol-delete");
  assert.equal(state.patrolModalError, "Gagal menghapus titik");
  let release;
  const calls = [];
  state.request = async (url, options) => { calls.push([url, options.method]); await new Promise((resolve) => { release = resolve; }); };
  state.loadPatrol = async () => {};
  state.notify = () => {};
  const deleting = state.deletePatrolPoint();
  state.closeModal();
  assert.equal(state.modal, "patrol-delete");
  await state.deletePatrolPoint();
  assert.deepEqual(calls, [["/api/patrol-points/point-1", "DELETE"]]);
  release();
  await deleting;
  assert.equal(state.modal, "");
});

test("Pengelola Unit dapat menambah anggota dan titik hanya untuk unit yang ditugaskan", () => {
  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  const context = {};
  vm.runInNewContext(`${inlineScript[1]}\nstate = dashboard();`, context);
  const state = context.state;
  state.user = { role: "wali_kelas" };
  state.data.kelas = [{ nama: "REGU A" }];
  assert.equal(state.canManageUnitData, true);
  assert.equal(state.canManageOwnedUnit("REGU A"), true);
  assert.equal(state.canManageOwnedUnit("REGU B"), false);
  assert.equal(state.canAssignUnassignedMember, false);
  state.openModal("student");
  assert.equal(state.student.kelas, "REGU A");
  state.closeModal();
  state.editStudent({ kelas: "REGU B" });
  assert.equal(state.modal, "");
  state.editPatrolPoint();
  assert.equal(state.patrolForm.unitName, "REGU A");
  assert.equal(state.modal, "patrol-point");
});

test("sesi WhatsApp aktif menampilkan tombol reset QR dengan status loading", () => {
  assert.match(dashboardPage, /Hapus sesi dan buat QR baru/);
  assert.match(dashboardPage, /whatsappResetKey === bot.key/);
  assert.match(dashboardPage, /Command terakhir diterima/);
  assert.match(dashboardPage, /await this.request\(\`\/api\/whatsapp\/\$\{encodeURIComponent\(bot.key\)\}\/reset\`/);
  const script = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  assert.ok(script);
  const context = {};
  vm.runInNewContext(script[1] + "\nstate = dashboard();", context);
  assert.equal(context.state.whatsappResetKey, "");
});

test("koneksi WhatsApp hanya menampilkan bot anggota", () => {
  assert.match(server, /bot\.role !== "tu"/);
  assert.match(dashboardPage, /Nomor pengelola unit/);
});

test("semua input password menyediakan kontrol visibilitas", () => {
  assert.match(dashboardPage, /showLoginPassword/);
  assert.match(dashboardPage, /showAdminPassword/);
  assert.match(dashboardPage, /Tampilkan password/);
  assert.match(dashboardPage, /Sembunyikan password/);
});

test("tabel anggota tetap memiliki filter, sortir, dan pagination", () => {
  assert.match(dashboardPage, /tables\.students\.search/);
  assert.match(dashboardPage, /toggleSort\('students','name'\)/);
  assert.match(dashboardPage, /prevPage\('students'\)/);
  assert.match(dashboardPage, /nextPage\('students',filteredStudents\.length\)/);
});

test("kontak darurat anggota bersifat opsional", () => {
  assert.match(dashboardPage, /WhatsApp Kontak Darurat \(opsional\)/);
  assert.match(server, /if \(orangTua && !\/\^62\\d\{8,14\}\$\/\.test\(orangTua\)\)/);
  assert.match(server, /orangTua: orangTua \? `\$\{orangTua\}@c\.us` : ""/);
});

test("riwayat patroli harian dan laporan patroli terpisah", () => {
  assert.match(dashboardPage, /id:"laporan-patroli",label:"Laporan Patroli",icon:"fa-solid fa-clipboard-list"/);
  assert.match(dashboardPage, /tab === 'patroli'/);
  assert.match(dashboardPage, /tab === 'laporan-patroli'/);
  const ringkasanMarkup = dashboardPage.slice(
    dashboardPage.indexOf("tab === 'patroli'"),
    dashboardPage.indexOf("tab === 'laporan-patroli'")
  );
  assert.doesNotMatch(ringkasanMarkup, /Unduh Excel/);
});

test("laporan absensi lama tersembunyi dan operator dapat membuka laporan patroli", () => {
  assert.match(dashboardPage, /rangeStartDate/);
  assert.match(dashboardPage, /rangeEndDate/);
  assert.match(dashboardPage, /aria-label="Filter unit laporan absensi"/);
  assert.match(dashboardPage, /rangeUnitFilter/);
  assert.match(dashboardPage, /pagedRangeReport/);
  assert.match(dashboardPage, /rangeReportRecapRows/);
  assert.match(dashboardPage, />Total Hari</);
  assert.match(dashboardPage, />Belum Pulang</);
  assert.match(dashboardPage, /\/api\/report-range\?\$\{this\.rangeReportQuery\(\)\}/);
  assert.match(dashboardPage, /\/api\/export\?\$\{this\.rangeReportQuery\(\)\}/);
  assert.match(dashboardPage, /Unduh Excel/);

  const inlineScript = dashboardPage.match(/<script>\s*(function dashboard\(\)[\s\S]*?)<\/script>/);
  assert.ok(inlineScript, "skrip dashboard ditemukan");
  const historyCalls = [];
  const context = {
    history: { replaceState: (...args) => historyCalls.push(args) },
    location: { hash: "" },
  };
  vm.runInNewContext(`${inlineScript[1]}\nstate = dashboard();`, context);
  const state = context.state;
  state.user = { role: "wali_kelas" };
  state.loading = false;
  state.data.whatsappBots = [];
  state.rangeReportLoaded = true;
  state.rangeReport = { startDate: "2026-10-25", endDate: "2026-10-26", rows: [
    { tanggal: "2026-10-25", nomor: "621", nama: "Anggota A", kelas: "Operasional", masuk: "07:55", pulang: "17:00", statusMasuk: "Tepat Waktu", izin: "" },
    { tanggal: "2026-10-26", nomor: "621", nama: "Anggota A", kelas: "Operasional", masuk: "08:20", pulang: "-", statusMasuk: "Terlambat", izin: "" },
    { tanggal: "2026-10-25", nomor: "622", nama: "Anggota B", kelas: "Gudang", masuk: "-", pulang: "-", statusMasuk: "-", izin: "Sakit" },
    { tanggal: "2026-10-26", nomor: "622", nama: "Anggota B", kelas: "Gudang", masuk: "-", pulang: "-", statusMasuk: "-", izin: "" },
  ] };
  state.rangeStartDate = "2026-10-25";
  state.rangeEndDate = "2026-10-26";

  assert.equal(state.rangeReportPeriodLabel, "25/10/2026 sampai 26/10/2026 · Semua unit · 2 anggota · 4 catatan");
  assert.deepEqual(
    Array.from(state.pagedRangeReport, (row) => ({ ...row })),
    [
      { nomor: "621", nama: "Anggota A", kelas: "Operasional", totalHari: 2, hadir: 2, tepatWaktu: 1, terlambat: 1, izin: 0, belumHadir: 0, sudahPulang: 1, belumPulang: 1 },
      { nomor: "622", nama: "Anggota B", kelas: "Gudang", totalHari: 2, hadir: 0, tepatWaktu: 0, terlambat: 0, izin: 1, belumHadir: 1, sudahPulang: 0, belumPulang: 0 },
    ]
  );
  state.rangeUnitFilter = "Gudang & Logistik";
  assert.equal(
    state.rangeReportQuery(),
    "startDate=2026-10-25&endDate=2026-10-26&unit=Gudang%20%26%20Logistik"
  );

  assert.ok(!state.visibleTabs.some((item) => item.id === "laporan"));
  state.changeTab("laporan");
  assert.equal(state.tab, "patroli");
  assert.ok(state.visibleTabs.some((item) => item.id === "laporan-patroli"));
  state.loadPatrolReport = async () => {};
  state.changeTab("laporan-patroli");
  assert.equal(state.tab, "laporan-patroli");
  assert.equal(historyCalls.at(-1)[2], "#laporan-patroli");
  assert.equal(state.formatReportDate("2026-10-26"), "26/10/2026");
});

test("pengaturan brand tetap memiliki pratinjau dan unggah logo", () => {
  assert.match(dashboardPage, /brandLogoPreview/);
  assert.match(dashboardPage, /accept="image\/png,image\/jpeg/);
  assert.match(dashboardPage, /saveBrand/);
});

test("menu akun menyediakan informasi pengguna dan logout", () => {
  assert.match(dashboardPage, /userMenuOpen/);
  assert.match(dashboardPage, /roleLabel\(user\?\.role\)/);
  assert.match(dashboardPage, /@click="logout\(\)"/);
});

test("tombol dashboard memiliki target sentuh dan susunan mobile yang konsisten", () => {
  assert.match(dashboardStyles, /min-height: 2\.75rem/);
  assert.match(dashboardStyles, /min-width: 2\.75rem/);
  assert.match(dashboardStyles, /button:focus-visible/);
  assert.match(dashboardStyles, /@media \(max-width: 639px\)/);
  assert.match(
    dashboardStyles,
    /\.admin-card > div > div\[x-show\] > \.mb-5\.flex \{[\s\S]*?gap: 1rem/,
  );
  assert.match(dashboardStyles, /dashboard-modal form > \.border-t:last-child/);
  assert.match(dashboardPage, /aria-label="Buka atau tutup menu navigasi"/);
  assert.match(dashboardPage, /aria-label="Tutup dialog"/);
});

test("isi semua tabel tetap sejajar dalam satu baris", () => {
  assert.match(
    dashboardPage,
    /\.data-table th, \.data-table td \{[^}]*vertical-align: middle;[^}]*white-space: nowrap;/,
  );
  assert.match(
    dashboardStyles,
    /\.data-table td > \[class="flex justify-center gap-1"\] \{[^}]*flex-wrap: nowrap;/,
  );
  assert.match(
    dashboardStyles,
    /\[class\*="overflow-x-auto"\] \+ \[class\*="mt-4"\] \{[^}]*flex-direction: column;/,
  );
});

test("tombol kamera dan izin menumpuk penuh pada layar sempit", () => {
  for (const file of ["camera.html", "permission.html"]) {
    const page = fs.readFileSync(path.join(root, "public", file), "utf8");
    assert.match(page, /col-12 col-sm-6/);
    assert.match(page, /\.btn:focus-visible/);
    assert.doesNotMatch(page, /<div class="col-6">/);
  }
});
