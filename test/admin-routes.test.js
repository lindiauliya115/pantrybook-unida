const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

test("all admin pages and APIs reject anonymous requests", async (t) => {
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
  const adminRoutes = [
    ["GET", "/admin"],
    ["GET", "/admin/operasional"],
    ["GET", "/admin/bookings"],
    ["GET", "/admin/finance"],
    ["GET", "/admin/reports"],
    ["GET", "/admin/keys"],
    ["GET", "/admin/profile"],
    ["GET", "/admin/schedule"],
    ["GET", "/api/admin"],
    ["GET", "/api/admin/dashboard"],
    ["GET", "/api/admin/dashboard/search?q=kompor"],
    ["GET", "/api/admin/users"],
    ["POST", "/api/admin/users"],
    ["PUT", "/api/admin/users/1"],
    ["GET", "/api/admin/corrections"],
    ["GET", "/api/admin/profile"],
    ["PUT", "/api/admin/profile"],
    ["POST", "/api/admin/profile/photo"],
    ["GET", "/api/admin/schedule?date=2025-01-01"],
    ["GET", "/api/admin/finance"],
    ["GET", "/api/admin/finance/export.csv"],
    ["POST", "/api/admin/finance/transactions"],
    ["GET", "/api/admin/reports?period=month"],
    ["GET", "/api/admin/reports/export.csv?period=month"],
    ["GET", "/api/admin/keys"],
    ["POST", "/api/admin/keys/1/pickup"],
    ["POST", "/api/admin/keys/1/return"],
    ["GET", "/api/admin/bookings"],
    ["GET", "/api/admin/bookings/1"],
    ["POST", "/api/admin/bookings/1/status"],
  ];

  for (const [method, route] of adminRoutes) {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: method === "GET" ? {} : { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : "{}",
    });
    assert.equal(response.status, 401, `${method} ${route} must require authentication`);
    assert.deepEqual(await response.json(), { error: "Authentication required" });
  }

  const browserNavigation = await fetch(`${baseUrl}/admin/schedule`, {
    headers: { Accept: "text/html" },
    redirect: "manual",
  });
  assert.equal(browserNavigation.status, 302);
  assert.equal(browserNavigation.headers.get("location"), "/");

  const dashboardScript = await fetch(`${baseUrl}/admin-dashboard.js`);
  assert.equal(dashboardScript.status, 200);
  assert.match(await dashboardScript.text(), /loadDashboard/);
});
