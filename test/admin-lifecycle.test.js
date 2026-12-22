const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { JsonState } = require("../lib/json-state");
const { adminUnitContext, assertAdminUnitScope, scopeError } = require("../lib/admin-unit-scope");
const { VALID_NOTIFICATION_MODES, normalizeNotificationPreference, receivesUnit, notificationPolicyError } = require("../lib/admin-notifications");
const { serializeSessionCookie } = require("../lib/web-security");

const source = fs.readFileSync(require.resolve("../index.js"), "utf8");
const ownId = "6289000000001@c.us";
const otherId = "6289000000002@c.us";
const owner = { id: ownId, role: "admin", username: "owner" };
const other = { id: otherId, role: "admin", username: "other" };

function fixture({ sole = false, limitedOther = false, uncovered = false } = {}) {
  const initial = {
    roles: { [ownId]: "admin", ...(sole ? {} : { [otherId]: "admin" }) },
    names: { [ownId]: "Admin Uji", [otherId]: "Admin Lain" },
    accounts: { owner: { userId: ownId, passwordHash: "hash:own-password" }, ...(sole ? {} : { other: { userId: otherId, passwordHash: "hash:other-password" } }) },
    preferences: { [ownId]: { mode: "all", units: [] }, [otherId]: uncovered ? { mode: "selected", units: ["B"] } : { mode: "all", units: [] } },
    settings: limitedOther ? { [otherId]: { mode: "selected", units: ["B"], activeUnit: "B" } } : {},
    units: { A: {}, B: {} },
    sessions: { one: { id: ownId }, two: { id: ownId }, other: { id: otherId } },
  };
  const state = new JsonState({ initial, writeBatch: async () => {} });
  const webSessions = new Map(Object.entries(initial.sessions));
  const routes = {};
  const context = {
    app: { post(path, ...handlers) { routes[path] = handlers.at(-1); } },
    requireWebAdmin() {}, selfAccountLimiter() {}, crypto, webSessions,
    ROLE_PATH: "roles", USER_NAMES_PATH: "names", DASHBOARD_ACCOUNTS_PATH: "accounts",
    ADMIN_NOTIFICATIONS_PATH: "preferences", ADMIN_UNITS_PATH: "settings", KELAS_PATH: "units", WEB_SESSIONS_PATH: "sessions",
    loadRoles: () => state.read("roles"), loadDashboardAccounts: () => state.read("accounts"), loadAdminUnitSettings: () => state.read("settings"),
    updateJSON: (keys, mutate) => state.update(keys, mutate),
    normalizeNomor: (value) => String(value || "").replace(/\D/g, ""), normalizeUsername: (value) => String(value || "").trim().toLowerCase(),
    verifyPassword: async (password, hash) => `hash:${password}` === hash,
    adminUnitContext, assertAdminUnitScope, scopeError, VALID_NOTIFICATION_MODES, normalizeNotificationPreference, receivesUnit, notificationPolicyError,
    serializeSessionCookie, sessionCookieIsSecure: () => false, DUMMY_PASSWORD_HASH: "dummy", WEB_SESSION_TTL_MS: 60_000,
    resolveDashboardUserName: async () => "Admin Uji",
  };
  for (const [start, end] of [
    ["function adminIds(", "function dashboardUserName("],
    ["function webSessionKey(", "async function deleteWebSession("],
    ["function removeStoredUserSessions(", "async function restoreWebSessions("],
    ['app.post("/api/admin/me/lifecycle"', 'app.post("/api/admins",'],
    ['app.post("/api/auth/login"', 'app.get("/api/auth/me"'],
  ]) vm.runInNewContext(source.slice(source.indexOf(start), source.indexOf(end)), context);
  async function post(path, body, actor = owner, params = {}) {
    let status = 200;
    let payload;
    const headers = {};
    await routes[path]({ body, webUser: actor, params }, {
      status(value) { status = value; return this; },
      json(value) { payload = value; return this; },
      setHeader(key, value) { headers[key] = value; },
    });
    return { status, body: payload, headers };
  }
  return { state, webSessions, post, context };
}

test("akun sendiri memerlukan password benar dan administrator global yang masih aktif", async () => {
  const f = fixture({ limitedOther: true });
  assert.equal((await f.post("/api/admin/me/lifecycle", { action: "delete", currentPassword: "wrong" })).status, 403);
  assert.equal((await f.post("/api/admin/me/lifecycle", { action: "delete", currentPassword: "own-password" })).status, 400);
  assert.equal(f.state.read("roles")[ownId], "admin");
  assert.equal(f.webSessions.size, 3);
  const sole = fixture({ sole: true });
  assert.equal((await sole.post("/api/admin/me/lifecycle", { action: "deactivate", currentPassword: "own-password" })).status, 400);
  assert.equal(sole.state.read("roles")[ownId], "admin");
});

test("akun sendiri tidak dapat dinonaktifkan jika unit kehilangan penerima notifikasi", async () => {
  const f = fixture({ uncovered: true });
  const result = await f.post("/api/admin/me/lifecycle", { action: "deactivate", currentPassword: "own-password" });
  assert.equal(result.status, 400);
  assert.match(result.body.error, /notifikasi/i);
  assert.equal(f.state.read("roles")[ownId], "admin");
  assert.equal(f.state.read("sessions").one.id, ownId);
});

test("nonaktifkan akun mempertahankan kredensial, mencabut semua sesi, dan dapat diaktifkan admin global", async () => {
  const f = fixture();
  const result = await f.post("/api/admin/me/lifecycle", { action: "deactivate", currentPassword: "own-password" });
  assert.equal(result.status, 200);
  assert.match(result.headers["Set-Cookie"], /Max-Age=0/);
  assert.equal(f.state.read("roles")[ownId], "admin_disabled");
  assert.equal(f.state.read("accounts").owner.userId, ownId);
  assert.equal(f.state.read("preferences")[ownId].mode, "all");
  assert.deepEqual([...f.context.adminIds(f.state.read("roles"))], [otherId]);
  assert.equal(f.webSessions.has("one"), false);
  assert.equal(f.webSessions.has("two"), false);
  assert.equal(f.webSessions.has("other"), true);
  assert.equal(f.state.read("sessions").one, undefined);
  assert.equal((await f.post("/api/auth/login", { username: "owner", password: "own-password" })).status, 401);
  await f.state.update("settings", (draft) => { draft.settings[otherId] = { mode: "selected", units: ["B"], activeUnit: "B" }; });
  assert.equal((await f.post("/api/admins/:number/reactivate", {}, other, { number: ownId })).status, 403);
  await f.state.update("settings", (draft) => { delete draft.settings[otherId]; });
  assert.equal((await f.post("/api/admins/:number/reactivate", {}, other, { number: ownId })).status, 200);
  assert.equal(f.state.read("roles")[ownId], "admin");
  assert.equal(f.webSessions.has("one"), false);
  assert.equal((await f.post("/api/auth/login", { username: "owner", password: "own-password" })).status, 200);
});

test("hapus akun sendiri menghapus identitas dashboard dan mencabut sesi tanpa menghapus unit", async () => {
  const f = fixture();
  const result = await f.post("/api/admin/me/lifecycle", { action: "delete", currentPassword: "own-password" });
  assert.equal(result.status, 200);
  for (const key of ["roles", "names", "preferences", "settings"]) assert.equal(f.state.read(key)[ownId], undefined);
  assert.equal(f.state.read("accounts").owner, undefined);
  assert.equal(f.state.read("sessions").one, undefined);
  assert.deepEqual(Object.keys(f.state.read("units")), ["A", "B"]);
  assert.equal((await f.post("/api/auth/login", { username: "owner", password: "own-password" })).status, 401);
});
