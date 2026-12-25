const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("admin profile uses authenticated identity and only editable contact/photo fields", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "admin-profile.html"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

  assert.match(html, /Profil Admin/);
  assert.match(html, /<aside class="dashboard-sidebar"[^>]*><\/aside>/);
  assert.match(html, /Ketentuan Keamanan Akses/);
  assert.match(html, /Belum diatur/);
  assert.match(app, /app\.get\("\/admin\/profile".*requireRole\(ROLES\.ADMIN\)/);
  assert.match(app, /app\.get\("\/api\/admin\/profile".*requireRole\(ROLES\.ADMIN\)/);
  assert.match(app, /app\.put\("\/api\/admin\/profile".*requireRole\(ROLES\.ADMIN\)/);
  assert.match(app, /app\.post\([\s\S]*"\/api\/admin\/profile\/photo"[\s\S]*requireRole\(ROLES\.ADMIN\)/);
  assert.match(app, /Hanya nomor kontak operasional yang dapat diperbarui/);
  assert.match(app, /googleusercontent\.com/);
  assert.match(html, /data-admin-email/);
  assert.match(html, /data-admin-role/);
  assert.match(script, /\/api\/admin\/profile\/photo/);
  assert.match(script, /"Kelola Pemesanan"/);
  assert.match(script, /"Pengelolaan Kunci"/);
  assert.match(script, /"Keuangan Pantry"/);
  assert.match(script, /"Jadwal dan Lokasi Pantry"/);
});
