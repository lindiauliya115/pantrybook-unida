const test = require("node:test");
const assert = require("node:assert/strict");
const {
  adminReportCsv,
  buildReport,
  registerAdminReportRoutes,
  resolveReportPeriod,
} = require("../src/modules/reports/routes");
const { ROLES, requireRole } = require("../src/authorization");

test("report periods use Asia/Jakarta calendar dates and validate custom ranges", () => {
  assert.deepEqual(resolveReportPeriod({ period: "month" }, "2026-01-03"), {
    period: "month",
    from: "2026-01-01",
    to: "2026-01-31",
  });
  assert.deepEqual(resolveReportPeriod({ period: "previous-month" }, "2026-01-03"), {
    period: "previous-month",
    from: "2025-12-01",
    to: "2025-12-31",
  });
  assert.deepEqual(resolveReportPeriod({ period: "year" }, "2026-12-10"), {
    period: "year",
    from: "2026-01-01",
    to: "2026-12-10",
  });
  assert.deepEqual(resolveReportPeriod({
    period: "custom",
    from: "2026-02-28",
    to: "2026-03-01",
  }), {
    period: "custom",
    from: "2026-02-28",
    to: "2026-03-01",
  });
  assert.equal(resolveReportPeriod({ period: "custom", from: "2026-02-30", to: "2026-03-01" }), null);
  assert.equal(resolveReportPeriod({ period: "custom", from: "2026-03-02", to: "2026-03-01" }), null);
  assert.equal(resolveReportPeriod({ period: "other" }, "2026-01-03"), null);
});

test("report aggregates one booking per session and calculates money and location shares", async () => {
  const queries = [];
  const pool = {
    async query(sql, parameters) {
      queries.push({ sql, parameters });
      if (sql.includes("WITH active_template_count")) {
        return { rows: [{
          valid_reservations: 3,
          completed_sessions: 2,
          completed_sop_sessions: 1,
          completed_sessions_without_full_sop: 1,
          cancelled_sessions: 1,
          scheduled_sessions: 1,
          pending_sessions: 2,
          rejected_sessions: 1,
          active_sop_templates: 5,
        }] };
      }
      if (sql.includes("FROM pantrybook_data.pantry_locations")) {
        return { rows: [
          { pantry_location_id: "1", pantry_name: "Asrama Siti Aminah", reservation_count: 2 },
          { pantry_location_id: "2", pantry_name: "Asrama Uzbekistan", reservation_count: 1 },
        ] };
      }
      if (sql.includes("period_income")) {
        return { rows: [{ period_income: "120000.00", period_expenses: "40000.00", closing_balance: "180000.00" }] };
      }
      if (sql.includes("WITH category_totals")) {
        return { rows: [
          { category: "Pembelian Gas LPG", amount: "30000.00", percentage: "75.0" },
          { category: "Perlengkapan Kebersihan Pantry", amount: "10000.00", percentage: "25.0" },
        ] };
      }
      throw new Error(`Unexpected report query: ${sql}`);
    },
  };
  const period = { period: "custom", from: "2026-10-01", to: "2026-10-31" };
  const report = await buildReport(pool, period, new Date("2026-12-10T07:39:35.186Z"));

  assert.equal(report.usage.totalReservations, 3);
  assert.equal(report.usage.completedSopSessions, 1);
  assert.equal(report.usage.cancelledSessions, 1);
  assert.equal(report.usage.scheduledSessions, 1);
  assert.equal(report.usage.pendingSessions, 2);
  assert.equal(report.usage.rejectedSessions, 1);
  assert.equal(report.usage.sopNote, "1 dari 2 sesi selesai belum memiliki seluruh checklist SOP aktif yang tercatat lengkap.");
  assert.deepEqual(report.usage.distribution.map((location) => location.percentage), [66.7, 33.3]);
  assert.equal(report.finance.periodIncome, "120000.00");
  assert.equal(report.finance.periodExpenses, "40000.00");
  assert.equal(report.finance.closingBalance, "180000.00");
  assert.deepEqual(report.finance.expenseCategories.map((category) => category.percentage), [75, 25]);
  assert.equal(report.generatedAt, "2026-12-10T07:39:35.186Z");
  assert.equal(queries.length, 4);
  for (const query of queries) assert.deepEqual(query.parameters, [period.from, period.to]);
  const usageQuery = queries.find((query) => query.sql.includes("WITH active_template_count")).sql;
  const locationsQuery = queries.find((query) => query.sql.includes("FROM pantrybook_data.pantry_locations")).sql;
  const financeQuery = queries.find((query) => query.sql.includes("period_income")).sql;
  const allocationQuery = queries.find((query) => query.sql.includes("WITH category_totals")).sql;
  assert.match(usageQuery, /GROUP BY b\.id/);
  assert.match(usageQuery, /FROM active_template_count\s+LEFT JOIN booking_metrics ON true/);
  assert.match(usageQuery, /completed_sop_items = active_template_count\.total/);
  assert.match(locationsQuery, /b\.status IN \('approved', 'completed'\)/);
  assert.match(financeQuery, /transaction_date <= \$2::date/);
  assert.match(allocationQuery, /NULLIF\(period_total\.amount, 0\)/);
});

test("empty reports return zero counts without inventing percentages or categories", async () => {
  const pool = {
    async query(sql) {
      if (sql.includes("WITH active_template_count")) {
        return { rows: [{
          valid_reservations: 0,
          completed_sessions: 0,
          completed_sop_sessions: 0,
          completed_sessions_without_full_sop: 0,
          cancelled_sessions: 0,
          scheduled_sessions: 0,
          pending_sessions: 0,
          rejected_sessions: 0,
          active_sop_templates: 0,
        }] };
      }
      if (sql.includes("FROM pantrybook_data.pantry_locations")) {
        return { rows: [{ pantry_location_id: "1", pantry_name: "Asrama Siti Aminah", reservation_count: 0 }] };
      }
      if (sql.includes("period_income")) {
        return { rows: [{ period_income: "0", period_expenses: "0", closing_balance: "0" }] };
      }
      if (sql.includes("WITH category_totals")) return { rows: [] };
      throw new Error(`Unexpected report query: ${sql}`);
    },
  };
  const report = await buildReport(pool, { period: "month", from: "2026-12-01", to: "2026-12-10" });

  assert.equal(report.usage.totalReservations, 0);
  assert.equal(report.usage.distribution[0].percentage, null);
  assert.equal(report.usage.sopNote, "Belum ada template SOP aktif; kepatuhan SOP tidak dapat dihitung.");
  assert.deepEqual(report.finance.expenseCategories, []);
});

test("CSV report includes summary sections, Indonesian amounts, and formula-safe category text", () => {
  const csv = adminReportCsv({
    period: { from: "2026-10-01", to: "2026-10-31" },
    generatedAt: "2026-12-10T07:39:35.186Z",
    version: "1.0",
    usage: {
      totalReservations: 3,
      completedSopSessions: 1,
      cancelledSessions: 1,
      scheduledSessions: 1,
      pendingSessions: 2,
      rejectedSessions: 1,
      sopNote: "Satu sesi selesai belum memiliki checklist SOP lengkap.",
      distribution: [{ pantryName: "Asrama Siti Aminah", reservationCount: 3, percentage: 100 }],
    },
    finance: {
      periodIncome: "120000.00",
      periodExpenses: "40000.00",
      closingBalance: "180000.00",
      expenseCategories: [{
        category: '=HYPERLINK("https://example.invalid")',
        amount: "40000.00",
        percentage: 100,
      }],
    },
  });

  assert.ok(csv.startsWith("\uFEFFsep=;"));
  assert.match(csv, /Total reservasi valid \(disetujui\/selesai\)/);
  assert.match(csv, /Asrama Siti Aminah/);
  assert.match(csv, /\"Total pemasukan pada periode\";120000,00/);
  assert.match(csv, /\"Total pengeluaran pada periode\";40000,00/);
  assert.match(csv, /\"Saldo kas kumulatif sampai akhir periode\";180000,00/);
  assert.match(csv, /\"'=HYPERLINK\(\"\"https:\/\/example\.invalid\"\"\)\"/);
  assert.match(csv, /Versi laporan/);
});

test("report page and APIs reject student roles before database access", () => {
  const routes = [];
  const app = {
    get(route, ...handlers) {
      routes.push({ route, handlers });
    },
  };
  registerAdminReportRoutes(app, {
    pool: { async query() { throw new Error("Report queries must not run for students"); } },
    requireDatabaseReady: async () => { throw new Error("Database must not be accessed for students"); },
    authenticateAdmin: (_req, _res, next) => next(),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: "admin-reports.html",
  });

  assert.deepEqual(routes.map((route) => route.route), [
    "/admin/reports",
    "/api/admin/reports",
    "/api/admin/reports/export.csv",
  ]);
  for (const route of routes) {
    const req = { session: { user: { role: ROLES.STUDENT } }, query: {} };
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    let passedAdminGuard = false;
    route.handlers[0](req, res, () => {
      route.handlers[1](req, res, () => { passedAdminGuard = true; });
    });
    assert.equal(res.statusCode, 403, `${route.route} should forbid students`);
    assert.equal(passedAdminGuard, false);
  }
});

test("report API rejects malformed periods before querying report data", async () => {
  let queryCount = 0;
  const routes = [];
  const app = {
    get(route, ...handlers) {
      routes.push({ route, handlers });
    },
  };
  registerAdminReportRoutes(app, {
    pool: { async query() { queryCount += 1; throw new Error("Report data query must not run"); } },
    requireDatabaseReady: async () => {},
    authenticateAdmin: (_req, _res, next) => next(),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: "admin-reports.html",
  });
  const route = routes.find((entry) => entry.route === "/api/admin/reports");
  const result = await new Promise((resolve, reject) => {
    const req = {
      session: { user: { role: ROLES.ADMIN } },
      query: { period: "custom", from: "2026-02-31", to: "2026-03-01" },
    };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body });
        return this;
      },
    };
    route.handlers[0](req, res, () => {
      route.handlers[1](req, res, () => route.handlers[2](req, res, reject));
    });
  });

  assert.equal(result.status, 400);
  assert.equal(queryCount, 0);
});

test("report page presents data definitions and operational limitations", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "admin-reports.html"), "utf8");

  assert.match(html, /id="reportTotalReservations"/);
  assert.match(html, /id="reportLocationDistribution"/);
  assert.match(html, /id="reportSopCompleted"/);
  assert.match(html, /id="reportClosingBalance"/);
  assert.match(html, /id="reportExpenseAllocation"/);
  assert.match(html, /Reservasi valid adalah booking berstatus disetujui atau selesai/);
  assert.match(html, /Belum ada proses verifikasi bendahara atau pengarsipan otomatis/);
});
