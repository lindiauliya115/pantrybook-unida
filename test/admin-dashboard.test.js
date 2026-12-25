const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildAdminDashboard,
  dashboardContext,
  parseSearchQuery,
  sessionIsActive,
} = require("../src/modules/admin-dashboard/routes");

const NOW = new Date("2025-03-10T05:30:00.000Z");
const TODAY = "2025-03-10";

test("dashboard context uses Jakarta date and current time", () => {
  assert.deepEqual(dashboardContext(NOW), {
    today: TODAY,
    currentTime: "12:30:00",
    week: { period: "week", from: "2025-03-10", to: "2025-03-16" },
  });
});

test("session activity excludes upcoming, finished, and non-approved bookings", () => {
  const booking = {
    booking_date: TODAY,
    booking_status: "approved",
    start_time: "12:00:00",
    end_time: "13:00:00",
  };
  assert.equal(sessionIsActive(booking, TODAY, "12:30:00"), true);
  assert.equal(sessionIsActive({ ...booking, start_time: "12:30:00" }, TODAY, "12:30:00"), true);
  assert.equal(sessionIsActive({ ...booking, start_time: "13:00:00" }, TODAY, "12:30:00"), false);
  assert.equal(sessionIsActive({ ...booking, end_time: "12:30:00" }, TODAY, "12:30:00"), false);
  assert.equal(sessionIsActive({ ...booking, booking_status: "cancelled" }, TODAY, "12:30:00"), false);
  assert.equal(sessionIsActive({ ...booking, booking_status: "rejected" }, TODAY, "12:30:00"), false);
  assert.equal(sessionIsActive({ ...booking, booking_status: "completed" }, TODAY, "12:30:00"), false);
  assert.equal(sessionIsActive({ ...booking, booking_date: "2025-03-11" }, TODAY, "12:30:00"), false);
});

test("dashboard aggregates live workflow states from dashboard query results", async () => {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes("AS active_sessions") && sql.includes("pending_key_returns")) {
        return { rows: [{
          active_sessions: 1,
          pending_key_pickups: 1,
          pending_sop_verification: 1,
          pending_key_returns: 1,
        }] };
      }
      if (sql.includes("SELECT p.id, p.name, p.is_active")) {
        return { rows: [
          { id: 1, name: "Pantry Asrama Siti Aminah", is_active: true, active_sessions: 1 },
          { id: 2, name: "Pantry Asrama Uzbekistan", is_active: false, active_sessions: 0 },
        ] };
      }
      if (sql.includes("AS attention_type")) return { rows: [] };
      if (sql.includes("LIMIT $3")) return { rows: [{
        id: 8,
        booking_code: "PB-TEST-8",
        booking_date: TODAY,
        start_time: "12:00:00",
        end_time: "13:00:00",
        booking_status: "approved",
        allocation_status: "return_pending",
        student_name: "Mahasiswi",
        nim: "NIM-8",
        room_number: "12",
        pantry_name: "Pantry Siti Aminah",
        stove_name: "Kompor 1",
        stove_number: 1,
        handover_time: "2025-03-10T04:00:00.000Z",
        returned_time: null,
      }] };
      if (sql.includes("AS weekly_donations")) {
        return { rows: [{ cash_balance: "250000", weekly_donations: "40000" }] };
      }
      if (sql.includes("ft.amount::text AS amount")) return { rows: [] };
      throw new Error("Unexpected dashboard query");
    },
  };

  const dashboard = await buildAdminDashboard(pool, NOW);
  assert.equal(dashboard.today, TODAY);
  assert.equal(dashboard.currentTime, "12:30:00");
  assert.equal(dashboard.summary.activeSessions, 1);
  assert.equal(dashboard.summary.pendingKeyPickups, 1);
  assert.equal(dashboard.summary.pendingSopVerification, 1);
  assert.equal(dashboard.summary.pendingKeyReturns, 1);
  assert.equal(dashboard.summary.pendingVerification, 2);
  assert.equal(dashboard.summary.cashBalance, "250000");
  assert.equal(dashboard.summary.weeklyDonations, "40000");
  assert.equal(dashboard.upcomingBookings.length, 1);
  assert.equal(dashboard.upcomingBookings[0].student_name, "Mahasiswi");
  assert.equal(dashboard.upcomingBookings[0].nim, "NIM-8");
  assert.equal(dashboard.upcomingBookings[0].pantry_name, "Pantry Siti Aminah");
  assert.equal(dashboard.upcomingBookings[0].stove_number, 1);
  assert.equal(dashboard.upcomingBookings[0].booking_status, "approved");
  assert.equal(dashboard.upcomingBookings[0].key_status, "return_pending");
  assert.equal(dashboard.activeLocationCount, 1);
  assert.deepEqual(dashboard.activeSessionDistribution, [
    { name: "Pantry Asrama Siti Aminah", activeSessions: 1 },
    { name: "Pantry Asrama Uzbekistan", activeSessions: 0 },
  ]);
  assert.equal(calls.length, 6);
  const activeQuery = calls.find(({ sql }) => sql.includes("AS active_sessions"));
  assert.match(activeQuery.sql, /b\.start_time <= \$2::time/);
  assert.match(activeQuery.sql, /b\.end_time > \$2::time/);
  assert.match(activeQuery.sql, /booking_key_allocations/);
  assert.match(activeQuery.sql, /booking_sop_submissions/);
  assert.match(activeQuery.sql, /kh\.key_id = ka\.key_id/);
  assert.doesNotMatch(activeQuery.sql, /booking_sop_checks/);
  const upcomingQuery = calls.find(({ sql }) => sql.includes("LIMIT $3"));
  assert.match(upcomingQuery.sql, /b\.status = 'approved'/);
  assert.match(upcomingQuery.sql, /b\.deleted_at IS NULL/);
  assert.match(upcomingQuery.sql, /b\.start_time <= \$2::time AND b\.end_time > \$2::time/);
});

test("dashboard query rejects short, malformed, and oversized search terms", () => {
  assert.deepEqual(parseSearchQuery({ q: " kompor " }), { value: "kompor" });
  assert.deepEqual(parseSearchQuery({ q: "a" }), { error: "Masukkan minimal 2 karakter untuk mencari" });
  assert.deepEqual(parseSearchQuery({ q: "x".repeat(101) }), { error: "Pencarian maksimal 100 karakter" });
  assert.deepEqual(parseSearchQuery({ q: ["nama", "lain"] }), { error: "Pencarian maksimal 100 karakter" });
});

test("dashboard follow-up and location SQL queries have balanced parentheses and consistent parameter types", async () => {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes("AS active_sessions") && sql.includes("pending_key_returns")) {
        return { rows: [{ active_sessions: 0, pending_key_pickups: 0, pending_sop_verification: 0, pending_key_returns: 0 }] };
      }
      if (sql.includes("SELECT p.id, p.name, p.is_active")) return { rows: [] };
      if (sql.includes("AS attention_type")) return { rows: [] };
      if (sql.includes("LIMIT $3")) return { rows: [] };
      if (sql.includes("AS weekly_donations")) return { rows: [{ cash_balance: "0", weekly_donations: "0" }] };
      if (sql.includes("ft.amount::text AS amount")) return { rows: [] };
      throw new Error("Unexpected dashboard query");
    },
  };

  await buildAdminDashboard(pool, NOW);
  const locationQuery = calls.find(({ sql }) => sql.includes("SELECT p.id, p.name, p.is_active"));
  assert.match(locationQuery.sql, /AND b\.deleted_at IS NULL/);
  assert.match(locationQuery.sql, /AND b\.start_time <= \$2::time/);

  for (const { sql } of calls) {
    const cleaned = sql.replace(/'(?:''|[^'])*'/g, "''");
    let depth = 0;
    for (const ch of cleaned) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      assert.ok(depth >= 0, `Unexpected closing parenthesis in SQL: ${sql}`);
    }
    assert.equal(depth, 0, `Unclosed parenthesis in SQL: ${sql}`);

    const paramTypes = new Map();
    for (const match of cleaned.matchAll(/\$(\d+)::([a-z0-9_[\]]+)/gi)) {
      const idx = match[1];
      const type = match[2].toLowerCase();
      if (!paramTypes.has(idx)) paramTypes.set(idx, new Set());
      paramTypes.get(idx).add(type);
    }
    for (const [idx, types] of paramTypes.entries()) {
      assert.equal(types.size, 1, `Conflicting casts for $${idx}: ${[...types].join(", ")}`);
    }
  }
});
