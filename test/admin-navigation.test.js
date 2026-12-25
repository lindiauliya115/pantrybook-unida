const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const adminPages = [
  "admin.html",
  "admin-dashboard.html",
  "admin-bookings.html",
  "admin-finance.html",
  "admin-keys.html",
  "admin-reports.html",
  "admin-schedule.html",
  "admin-profile.html",
];

test("all role pages mount a shared sidebar component with role-safe menu templates", () => {
  for (const page of adminPages) {
    const html = fs.readFileSync(path.join(root, "views", page), "utf8");
    assert.match(html, /<aside class="dashboard-sidebar"[^>]*><\/aside>/, `${page} should use the shared sidebar slot`);
    assert.doesNotMatch(html, /Pemesanan Baru/, `${page} must not contain a sidebar booking CTA`);
  }
  for (const page of ["dashboard.html", "booking.html", "bookings.html", "profile.html"]) {
    const html = fs.readFileSync(path.join(root, "views", page), "utf8");
    assert.match(html, /<aside class="dashboard-sidebar"[^>]*><\/aside>/, `${page} should use the shared sidebar slot`);
    assert.doesNotMatch(html, /<a class="bookings-new-button"/, `${page} must not add a sidebar CTA`);
  }

  const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
  assert.match(script, /function mountSharedRoleSidebar\(\)/);
  assert.match(script, /\["\/booking\/new", "Pemesanan Pantry"/);
  assert.match(script, /\["\/admin\/bookings", "Kelola Pemesanan"/);
  assert.doesNotMatch(script, /Bantuan &amp; FAQ/);
  assert.doesNotMatch(script, /Pengaturan Profil/);
  assert.match(script, /initializeRoleNavigation\(\)/);
  assert.match(script, /header\.replaceChildren\(identity, context, tools\)/);
  assert.match(script, /pantrybook-sidebar-open/);

  const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(styles, /\.dashboard-sidebar\s*\{[^}]*overflow-y:\s*auto/s);
});

test("all student and admin pages use the shared header and omit academic placeholders", () => {
  const pages = [...adminPages, "dashboard.html", "booking.html", "bookings.html", "profile.html"];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, "views", page), "utf8");
    const headers = html.match(/<header class="(?:dashboard-topbar|admin-profile-topbar|admin-control-topbar)"[^>]*>[\s\S]*?<\/header>/gi) || [];
    assert.equal(headers.length, 1, `${page} should have one global header slot`);
    assert.doesNotMatch(headers[0], /semester|tahun akademik/i, `${page} must not show academic placeholders in its header`);
    assert.match(html, /<script src="\/script\.js" defer><\/script>/, `${page} should mount the shared header`);
  }
});
