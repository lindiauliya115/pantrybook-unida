const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createApp } = require("../src/app");

const root = path.join(__dirname, "..");

test("all student and admin pages wire unified live notification triggers", () => {
  const pages = [
    "dashboard.html",
    "booking.html",
    "bookings.html",
    "profile.html",
    "admin.html",
    "admin-dashboard.html",
    "admin-bookings.html",
    "admin-finance.html",
    "admin-keys.html",
    "admin-profile.html",
    "admin-reports.html",
    "admin-schedule.html",
  ];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, "views", page), "utf8");
    assert.match(html, /data-notifications-trigger/, `${page} should have a live notification trigger`);
    assert.doesNotMatch(html, /Fitur notifikasi belum tersedia/, `${page} must not have disabled notification stub`);
    assert.doesNotMatch(html, /Belum ada notifikasi baru\./, `${page} must not use fake static notice stub`);
  }
});

test("admin user management sends all profile fields, validates email links, and uses confirmation modals", () => {
  const html = fs.readFileSync(path.join(root, "views", "admin.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
  const app = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");

  for (const field of ["full_name", "email", "nim", "program_study", "semester", "faculty", "dormitory_name", "room_number", "whatsapp_number"]) {
    assert.match(html, new RegExp(`name="${field}"`), `admin.html should expose ${field}`);
  }
  assert.doesNotMatch(script, /const payload = editingUserId \? \{ full_name: values\.full_name \} : values;/);
  assert.doesNotMatch(script, /field\.hidden = index > 1/);
  assert.doesNotMatch(script, /'[^']*data-resolve-correction="\$\{item\.id\}"/);
  assert.match(script, /function showConfirmModal\(/);
  assert.match(app, /Email akun yang sudah terhubung dengan autentikasi tidak dapat diubah/);
  assert.match(app, /app\.delete\("\/api\/admin\/users\/:id"/);
  assert.match(app, /app\.delete\("\/api\/admin\/bookings\/:id"/);
  assert.match(app, /app\.post\("\/api\/admin\/corrections\/:id\/review"/);
  assert.match(app, /app\.delete\("\/api\/admin\/corrections\/:id"/);
  assert.match(app, /app\.delete\("\/api\/bookings\/:id"/);
  assert.doesNotMatch(html, /VERIFIKASI PROFIL|Lihat Detail|Pengajuan Koreksi Profil/);
  assert.match(html, /PENGAJUAN KOREKSI/);
  assert.match(html, /Kelola pengajuan perubahan data profil mahasiswa yang perlu ditinjau oleh admin\./);
  assert.match(script, /Apakah Anda yakin ingin menghapus data ini\? Data yang sudah dihapus tidak dapat dikembalikan\./);
  assert.doesNotMatch(script, /data-open-correction/);
});

test("key inventory delete and history archive routes enforce audit safety", () => {
  const keyRoutes = fs.readFileSync(path.join(root, "src", "modules", "key-handover", "routes.js"), "utf8");
  const keysHtml = fs.readFileSync(path.join(root, "views", "admin-keys.html"), "utf8");

  assert.match(keyRoutes, /app\.delete\("\/api\/admin\/keys\/:keyId"/);
  assert.match(keyRoutes, /masih digunakan atau terhubung dengan peminjaman aktif/);
  assert.match(keyRoutes, /memiliki riwayat transaksi historis/);
  assert.match(keyRoutes, /app\.post\("\/api\/admin\/keys\/history\/:logId\/archive"/);
  assert.match(keyRoutes, /SET archived_at = now\(\)/);
  assert.match(keyRoutes, /SET archived_at = NULL, archived_by = NULL/);
  assert.match(keysHtml, /id="keyHistoryToggleArchived"/);
});

test("new notification, delete, and archive endpoints reject anonymous visitors", async (t) => {
  const app = createApp({
    config: {
      nodeEnv: "development",
      sessionSecret: "a-session-secret-with-at-least-32-bytes",
      adminEmails: "admin@example.test",
    },
    pool: { async query() { return { rows: [] }; } },
    supabaseForRequest: () => {
      throw new Error("Supabase should not be called for anonymous requests");
    },
  });
  const server = app.listen(0);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await app.locals.closeSessionStore();
  });
  await new Promise((resolve) => server.once("listening", resolve));

  const baseUrl = `http://localhost:${server.address().port}`;
  const endpoints = [
    ["POST", "/api/notifications/read-all"],
    ["DELETE", "/api/notifications/1"],
    ["DELETE", "/api/notifications"],
    ["GET", "/api/admin/notifications"],
    ["POST", "/api/admin/notifications/read-all"],
    ["POST", "/api/admin/notifications/1/read"],
    ["DELETE", "/api/admin/notifications/1"],
    ["DELETE", "/api/admin/notifications"],
    ["DELETE", "/api/admin/users/1"],
    ["DELETE", "/api/admin/bookings/1"],
    ["DELETE", "/api/bookings/1"],
    ["POST", "/api/admin/corrections/1/review"],
    ["DELETE", "/api/admin/corrections/1"],
    ["DELETE", "/api/admin/keys/1"],
    ["POST", "/api/admin/keys/history/1/archive"],
  ];

  for (const [method, endpoint] of endpoints) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers: method === "GET" ? {} : { "Content-Type": "application/json" },
      body: method === "GET" || method === "DELETE" ? undefined : "{}",
    });
    assert.equal(response.status, 401, `${method} ${endpoint} must require authentication`);
  }
});
