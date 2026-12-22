const test = require("node:test");
const assert = require("node:assert/strict");
const { patrolPointInput, validatePatrolLocation, findPatrolPoint, patrolUnitIds } = require("../lib/patrol");

test("titik patroli memakai radius awal satu meter dan menerima radius per titik", () => {
  const input = { name: "Pos Utara", latitude: -6, longitude: 108 };
  assert.equal(patrolPointInput(input).radius, 1);
  assert.equal(patrolPointInput({ ...input, radius: 25 }).radius, 25);
  assert.throws(() => patrolPointInput({ ...input, latitude: null }), /koordinat/i);
  assert.throws(() => patrolPointInput({ ...input, radius: 0 }), /radius/i);
});

test("lokasi patroli harus dekat dengan titik dan memiliki akurasi yang sesuai", () => {
  const point = { latitude: 0, longitude: 0, radius: 1 };
  assert.ok(validatePatrolLocation(point, { latitude: 0, longitude: 0.000005, accuracy: 0.5 }).distance < 1);
  assert.throws(() => validatePatrolLocation(point, { latitude: 0, longitude: 0.00002, accuracy: 0.5 }), /radius/i);
  assert.throws(() => validatePatrolLocation(point, { latitude: 0, longitude: 0, accuracy: 10 }), /akurasi/i);
  assert.throws(() => validatePatrolLocation(point, { latitude: null, longitude: 0, accuracy: 0.5 }), /koordinat/i);
  assert.ok(validatePatrolLocation({ ...point, radius: 30 }, { latitude: 0, longitude: 0.0001, accuracy: 10 }).distance < 30);
});

test("identitas unit dan titik stabil saat unit diganti nama", () => {
  const point = { id: "point-1", name: "Gerbang" };
  const units = { BARU: { patrolId: "unit-1", patrolPoints: { "point-1": point } }, LAIN: { patrolId: "unit-2" } };
  assert.deepEqual(findPatrolPoint(units, "point-1"), { unitName: "BARU", unit: units.BARU, point });
  assert.equal(findPatrolPoint(units, "toString"), null);
  assert.deepEqual(patrolUnitIds(units, ["BARU"]), ["unit-1"]);
});

test("alur QR langsung menyimpan kunjungan berulang dan notifikasi hanya setelah verifikasi", async (t) => {
  const express = require("express");
  const crypto = require("node:crypto");
  const fs = require("node:fs");
  const path = require("node:path");
  const os = require("node:os");
  const vm = require("node:vm");
  const moment = require("moment");
  const ExcelJS = require("exceljs");
  process.env.DB_PATH = ":memory:";
  const { initJsonStore, closeDatabase, PatrolVisit, NotificationOutbox, withDatabaseTransaction, enqueueNotifications } = require("../models/database");
  const { JsonState } = require("../lib/json-state");
  const { adminUnitContext, assertAdminUnitScope, assertUnitManagementAccess } = require("../lib/admin-unit-scope");
  const { unitBotKey } = require("../lib/unit-bot");
  const { isManagedPath, writePrivateFile, deleteManagedFile } = require("../lib/private-files");
  const { qrToSvg } = require("../lib/qr-svg");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "patrol-test-"));
  const memberId = "628123456789@c.us";
  const operatorId = "628111111111@c.us";
  const adminId = "628222222222@c.us";
  const otherOperator = "628333333333@c.us";
  const units = { A: { waliKelas: operatorId, siswa: { [memberId]: {} } }, B: { waliKelas: otherOperator, siswa: {} } };
  const state = new JsonState({ initial: { units }, writeBatch: async () => {} });
  const loadKelas = () => state.read("units");
  const settings = { restricted: { mode: "selected", units: ["B"] } };
  const users = { admin: { id: adminId, role: "admin" }, restricted: { id: "restricted", role: "admin" }, operator: { id: operatorId, role: "wali_kelas" }, other: { id: otherOperator, role: "wali_kelas" } };
  const app = express();
  app.use(express.json());
  fs.writeFileSync(path.join(root, "628123456789.jpg"), "reference");
  let faceMatches = true;
  let failNotifications = false;
  await initJsonStore({});
  t.after(async () => { await closeDatabase(); fs.rmSync(root, { recursive: true, force: true }); });
  const source = fs.readFileSync(require.resolve("../index.js"), "utf8");
  const context = {
    app, fs, path, crypto, moment, ExcelJS, Buffer, console: { error() {} }, PatrolVisit, withDatabaseTransaction, patrolSessions: new Map(),
    enqueueNotifications: async (jobs, options) => {
      if (failNotifications) throw new Error("outbox unavailable");
      return enqueueNotifications(jobs, options);
    },
    patrolPointInput, validatePatrolLocation, findPatrolPoint, patrolUnitIds, loadKelas, unitBotKey, qrToSvg,
    FACE_REC: root, ATTENDANCE_PHOTO_DIR: root, KONTAK_PATH: "contacts", KELAS_PATH: "units", jsonState: state,
    loadJSON: () => ({ [memberId]: "Andi" }), normalizeNomor: (number) => String(number || "").replace(/\D/g, ""),
    parseImageDataUrl: () => ({ mimetype: "image/jpeg", buffer: Buffer.from("photo") }), validateImagePayload: async () => {},
    antreVerifikasiWajah: () => ({ promise: Promise.resolve(faceMatches) }), faceFailureResponse: (_error, message) => ({ status: 400, message }),
    getWaktu: () => ({ tanggal: "2026-12-22", jam: "10:00:00" }), imageExtension: () => "jpg", writePrivateFile,
    deletePrivateFileSafely: deleteManagedFile, getStudentNotificationRecipients: (_member, _unit, options) => {
      assert.equal(options.includeEmergency, false);
      return new Set([operatorId, adminId]);
    },
    imageNotification: (botKey, recipientId, mediaPath, text, options) => ({ botKey, recipientId, kind: "image", mediaPath, text, ...options }),
    textNotification: (botKey, recipientId, text, options) => ({ botKey, recipientId, kind: "text", text, ...options }),
    notificationOutboxProcessor: { wake() {} },
    requireWebAuth: (req, res, next) => { req.webUser = users[req.headers["x-user"]]; if (req.webUser) next(); else res.sendStatus(401); },
    requireWebAdmin: (req, res, next) => req.webUser.role === "admin" ? next() : res.sendStatus(403),
    loadAdminUnitSettings: () => settings, assertAdminUnitScope, assertUnitManagementAccess, scopeFor: (user, all) => adminUnitContext(user, all, settings),
    kelasUntukWali: (all, id) => Object.fromEntries(Object.entries(all).filter(([, unit]) => unit.waliKelas === id)),
    updateJSON: (key, mutate) => state.update(key, mutate), publicBaseUrl: () => "https://patrol.example", isManagedPath,
    isValidDate: (value) => moment(value, "YYYY-MM-DD", true).isValid(),
  };
  for (const [start, end] of [["async function exportExcel(", "function ensureDir("], ["function exportDateRange(", "async function buildReportRangeRows("], ["function reportUnitFilter(", "function filterReportRowsByUnit("]]) {
    vm.runInNewContext(source.slice(source.indexOf(start), source.indexOf(end)), context);
  }
  vm.runInNewContext(source.slice(source.indexOf("function requireActivePatrolPoint("), source.indexOf('app.post("/api/admin/active-unit"')), context);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (url, { user, body, method = body ? "POST" : "GET" } = {}) => fetch(base + url, {
    method, headers: { ...(user ? { "x-user": user } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const pointInput = { name: "Gerbang Utara", unitName: "A", latitude: 0, longitude: 0 };
  assert.equal((await request("/api/patrol-points", { user: "restricted", body: pointInput })).status, 403);
  assert.equal((await request("/api/patrol-points", { user: "other", body: pointInput })).status, 403);
  const created = await request("/api/patrol-points", { user: "operator", body: pointInput });
  assert.equal(created.status, 200);
  const { id } = await created.json();
  const scanUrl = `/api/patrol-scan/${id}`;
  const point = await (await request(scanUrl)).json();
  assert.equal(point.radius, 1);
  assert.equal((await request(`/api/patrol-points/${id}/qr.svg`, { user: "other" })).status, 404);
  assert.match(await (await request(`/api/patrol-points/${id}/qr.svg`, { user: "operator" })).text(), /<svg/);
  const submission = { token: point.token, number: "628123456789", latitude: 0, longitude: 0, accuracy: 0.5, image: "photo" };
  assert.equal((await request(scanUrl, { body: { ...submission, longitude: 0.01 } })).status, 400);
  faceMatches = false;
  assert.equal((await request(scanUrl, { body: submission })).status, 400);
  assert.equal(await PatrolVisit.count(), 0);
  assert.equal(await NotificationOutbox.count(), 0);
  faceMatches = true;
  failNotifications = true;
  assert.equal((await request(scanUrl, { body: submission })).status, 503);
  assert.equal(await PatrolVisit.count(), 0);
  assert.equal(await NotificationOutbox.count(), 0);
  assert.equal(fs.existsSync(path.join(root, "patrol", "2026-12-22", `${point.token}.jpg`)), false);
  failNotifications = false;
  assert.equal((await request(scanUrl, { body: submission })).status, 200);
  assert.equal((await request(scanUrl, { body: submission })).status, 200);
  assert.equal(await PatrolVisit.count(), 1);
  assert.equal(await NotificationOutbox.count(), 3);
  const nextPoint = await (await request(scanUrl)).json();
  assert.equal((await request(scanUrl, { body: { ...submission, token: nextPoint.token } })).status, 200);
  assert.equal(await PatrolVisit.count(), 2);
  assert.equal(await NotificationOutbox.count(), 6);
  const history = await (await request("/api/patrol-history", { user: "operator" })).json();
  assert.equal(history.rows.length, 2);
  assert.equal(history.rows[0].location.accuracy, 0.5);
  assert.equal(history.rows[0].photoPath, undefined);
  assert.equal((await (await request("/api/patrol-history", { user: "other" })).json()).rows.length, 0);
  assert.equal((await request(`/api/patrol-history/${point.token}/photo`, { user: "other" })).status, 404);
  assert.equal(await (await request(`/api/patrol-history/${point.token}/photo`, { user: "operator" })).text(), "photo");
  const rangeQuery = "startDate=2026-12-21&endDate=2026-12-22&unit=A";
  const reportResponse = await request(`/api/patrol-report?${rangeQuery}`, { user: "operator" });
  assert.equal(reportResponse.status, 200);
  const report = await reportResponse.json();
  assert.equal(report.rows.length, 2);
  assert.equal(report.recap[0].visits, 2);
  assert.equal(report.recap[0].points, 1);
  assert.equal(report.recap[0].days, 1);
  assert.equal(report.rows[0].photoPath, undefined);
  assert.equal((await (await request("/api/patrol-report?startDate=2026-12-20&endDate=2026-12-21", { user: "admin" })).json()).rows.length, 0);
  assert.equal((await (await request(`/api/patrol-report?${rangeQuery}&search=tidak-ada`, { user: "operator" })).json()).rows.length, 0);
  assert.equal((await request(`/api/patrol-report?${rangeQuery}`, { user: "other" })).status, 403);
  assert.equal((await request("/api/patrol-report?startDate=2026-12-23&endDate=2026-12-22", { user: "admin" })).status, 400);
  const excelResponse = await request(`/api/patrol-export?${rangeQuery}`, { user: "operator" });
  assert.equal(excelResponse.status, 200);
  assert.match(excelResponse.headers.get("content-disposition"), /Laporan-Patroli/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await excelResponse.arrayBuffer()));
  assert.equal(workbook.worksheets.length, 2);
  assert.equal(workbook.getWorksheet("Rekap Petugas").rowCount, 2);
  assert.equal(workbook.getWorksheet("Rincian Kunjungan").rowCount, 3);
  assert.equal((await request(`/api/patrol-export?${rangeQuery}`, { user: "other" })).status, 403);
  assert.equal((await request("/api/patrol-points", { user: "other", body: { ...pointInput, id, radius: 20 } })).status, 403);
  assert.equal((await request("/api/patrol-points", { user: "operator", body: { ...pointInput, id, radius: 20 } })).status, 200);
  assert.equal((await (await request(scanUrl)).json()).radius, 20);
  await request("/api/patrol-points", { user: "admin", body: { ...pointInput, id, radius: 20, active: false } });
  assert.equal((await request(scanUrl)).status, 404);
  await request("/api/patrol-points", { user: "admin", body: { ...pointInput, id, radius: 20, active: true } });
  const pendingScan = await (await request(scanUrl)).json();
  const deleteUrl = `/api/patrol-points/${id}`;
  assert.equal((await request(deleteUrl, { user: "other", method: "DELETE" })).status, 403);
  assert.equal((await request(deleteUrl, { user: "restricted", method: "DELETE" })).status, 403);
  assert.equal((await request(deleteUrl, { user: "operator", method: "DELETE" })).status, 200);
  assert.equal((await (await request("/api/patrol-points", { user: "admin" })).json()).points.length, 0);
  assert.equal((await request(scanUrl)).status, 404);
  assert.equal((await request(scanUrl, { body: { ...submission, token: pendingScan.token } })).status, 404);
  assert.equal((await request(`/api/patrol-points/${id}/qr.svg`, { user: "admin" })).status, 404);
  assert.equal((await request(deleteUrl, { user: "admin", method: "DELETE" })).status, 404);
  assert.equal((await (await request(`/api/patrol-report?${rangeQuery}`, { user: "operator" })).json()).rows.length, 2);
  assert.equal((await request(`/api/patrol-history/${point.token}/photo`, { user: "operator" })).status, 200);
});
