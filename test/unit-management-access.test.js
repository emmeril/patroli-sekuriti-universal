const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { assertUnitManagementAccess, assertMemberUnitAccess, memberUnitNames, scopeError } = require("../lib/admin-unit-scope");

const source = fs.readFileSync(require.resolve("../index.js"), "utf8");
const operator = { id: "628111111111@c.us", role: "wali_kelas" };
const otherOperator = "628222222222@c.us";
const memberA = "628333333333@c.us";
const memberB = "628444444444@c.us";

function fixture() {
  let state = {
    contacts: { [memberA]: "Andi", [memberB]: "Budi" },
    units: { A: { waliKelas: operator.id, siswa: { [memberA]: { nama: "Andi" } } }, B: { waliKelas: otherOperator, siswa: { [memberB]: { nama: "Budi" } } } },
    permissions: {},
  };
  const routes = {};
  const context = {
    app: { post(url, ...handlers) { routes["POST " + url] = handlers.at(-1); }, delete(url, ...handlers) { routes["DELETE " + url] = handlers.at(-1); } },
    assertUnitManagementAccess, assertMemberUnitAccess, memberUnitNames, scopeError, path,
    KONTAK_PATH: "contacts", KELAS_PATH: "units", IZIN_PATH: "permissions", FACE_DB: "face_db", FACE_REC: "face_rec",
    normalizeNomor: (number) => String(number || "").replace(/\D/g, ""), toTitleCase: (name) => name,
    loadKelas: () => state.units, loadAdminUnitSettings: () => ({}),
    findKelasSiswa: (units, id) => {
      const match = Object.entries(units).find(([, unit]) => unit.siswa?.[id]);
      return match ? { namaKelas: match[0], ...match[1] } : null;
    },
    updateJSONAtomic: async (_paths, mutate, commit) => {
      const draft = structuredClone(state);
      const result = await mutate(draft);
      await commit({ result, transaction: {} });
      state = draft;
    },
    renameAttendanceStudent: async () => {}, renamePendingNotificationRecipient: async () => {}, fillAttendanceSnapshot: async () => {},
    moveManagedFile() {}, deletePrivateFileSafely() {}, cameraSessions: new Map(), permissionSessions: new Map(),
    whatsapp: { sync: async () => {} }, console: { error() {} },
  };
  const start = source.indexOf('app.post("/api/students"');
  const end = source.lastIndexOf("app.post(", source.indexOf('"/api/students/:number/photo"'));
  vm.runInNewContext(source.slice(start, end), context);
  async function request(method, url, body = {}, number = "") {
    let status = 200;
    await routes[method + " " + url]({ webUser: operator, body, params: { number } }, {
      status(code) { status = code; return this; }, json() {},
    });
    return status;
  }
  return { request, get state() { return state; } };
}

test("operator dapat menambah, mengedit, dan menghapus anggota di unit sendiri saja", async () => {
  const f = fixture();
  const form = { nomor: "628555555555", nama: "Citra", kelas: "A" };
  assert.equal(await f.request("POST", "/api/students", { ...form, kelas: "B" }), 403);
  assert.equal(await f.request("POST", "/api/students", { ...form, kelas: "" }), 403);
  assert.equal(await f.request("POST", "/api/students", form), 200);
  assert.equal(f.state.units.A.siswa[form.nomor + "@c.us"].nama, "Citra");
  assert.equal(await f.request("POST", "/api/students", { ...form, originalNomor: "628444444444" }), 403);
  assert.equal(await f.request("POST", "/api/students", { ...form, originalNomor: form.nomor, kelas: "B" }), 403);
  assert.equal(await f.request("POST", "/api/students", { ...form, originalNomor: form.nomor, nama: "Citra Baru" }), 200);
  assert.equal(await f.request("DELETE", "/api/students/:number", {}, "628444444444"), 403);
  assert.equal(await f.request("DELETE", "/api/students/:number", {}, form.nomor), 200);
  assert.equal(f.state.contacts[form.nomor + "@c.us"], undefined);
  assert.equal(f.state.contacts[memberB], "Budi");
  assert.equal(f.state.units.B.siswa[memberB].nama, "Budi");
});

test("hak akses anggota dan foto tidak dapat digunakan pada keanggotaan lintas unit", () => {
  const f = fixture();
  assert.doesNotThrow(() => assertMemberUnitAccess(operator, f.state.units, {}, memberA));
  assert.throws(() => assertMemberUnitAccess(operator, f.state.units, {}, memberB), /ditugaskan/);
  assert.throws(() => assertMemberUnitAccess(operator, f.state.units, {}, "unknown"), /ditugaskan/);
  f.state.units.B.siswa[memberA] = { nama: "Andi" };
  assert.throws(() => assertMemberUnitAccess(operator, f.state.units, {}, memberA), /ditugaskan/);
});
