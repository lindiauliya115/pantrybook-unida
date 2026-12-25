const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const fs = require("node:fs");
const path = require("node:path");
const {
  ROLES,
  requireRole,
} = require("../src/authorization");
const { todayInJakarta } = require("../src/schedule");
const {
  calculateLateMinutes,
  isPickupAllowed,
  registerKeyHandoverRoutes,
  resolveKeyListQuery,
  validatePickupConfirmation,
  validateReturnChecklist,
} = require("../src/modules/key-handover/routes");

function createPool({ existingLogs = [], activeLogs = [], physicalKeyStatus = "available" } = {}) {
  const state = {
    existingLogs,
    activeLogs,
    inserted: null,
    updated: null,
    statements: [],
    connections: 0,
    listParameters: null,
    listQueries: 0,
    booking: {
      id: 41,
      booking_code: "PB-TEST-41",
      user_id: 22,
      pantry_location_id: 3,
      booking_date: todayInJakarta(),
      start_time: "19:30:00",
      end_time: "23:59:59",
      status: "approved",
    },
  };
  const client = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g, " ").trim();
      state.statements.push(statement);
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement)) return { rows: [] };
      if (statement.includes("FROM pantrybook_data.bookings") && statement.includes("FOR UPDATE")) {
        return { rows: [state.booking] };
      }
      if (statement.includes("FROM pantrybook_data.app_users") && statement.includes("auth_user_id")) {
        return { rows: [{ id: 901 }] };
      }
      if (statement.startsWith("SELECT booking_id, key_id, status FROM pantrybook_data.booking_key_allocations")) {
        return { rows: [{ booking_id: 41, key_id: 7, status: ["awaiting_key_return", "awaiting_sop_review"].includes(state.booking.status) ? "return_pending" : "reserved" }] };
      }
      if (statement.startsWith("SELECT id, key_code, status FROM pantrybook_data.pantry_keys")) {
        return { rows: [{ id: 7, key_code: "KEY-7", status: physicalKeyStatus }] };
      }
      if (statement.includes("FROM pantrybook_data.key_handover_logs") && statement.includes("returned_time IS NULL")) {
        return { rows: state.activeLogs };
      }
      if (statement.includes("FROM pantrybook_data.key_handover_logs")) {
        return { rows: state.existingLogs };
      }
      if (statement.startsWith("INSERT INTO pantrybook_data.key_handover_logs")) {
        state.inserted = { values, row: { id: 72, handover_time: new Date() } };
        return { rows: [state.inserted.row] };
      }
      if (statement.startsWith("INSERT INTO pantrybook_data.audit_logs")) return { rows: [] };
      if (statement.startsWith("UPDATE pantrybook_data.booking_sop_submissions")) return { rows: [] };
      if (statement.startsWith("UPDATE pantrybook_data.booking_key_allocations")) return { rows: [{ key_id: 7 }] };
      if (statement.startsWith("UPDATE pantrybook_data.pantry_keys")) return { rows: [{ id: 7 }] };
      if (statement.startsWith("UPDATE pantrybook_data.bookings")) return { rows: [{ id: 41 }] };
      if (statement.startsWith("INSERT INTO pantrybook_data.user_notifications")) return { rows: [] };
      if (statement.startsWith("UPDATE pantrybook_data.key_handover_logs")) {
        const activeLog = state.activeLogs[0];
        state.updated = { values };
        state.activeLogs = [];
        return {
          rows: [{
            id: values[4],
            handover_time: activeLog.handover_time,
            returned_time: values[0],
            return_received_by: values[1],
            condition_after: values[2],
            notes: values[3],
          }],
        };
      }
      throw new Error(`Unexpected SQL in test: ${statement}`);
    },
    release() {},
  };
  const pool = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g, " ").trim();
      state.listQueries += 1;
      if (statement.includes("SELECT b.id, b.booking_code")) {
        state.listParameters = values;
        return {
          rows: [{
            id: 41,
            booking_code: "PB-TEST-41",
            booking_date: state.booking.booking_date,
            start_time: "19:30:00",
            end_time: "23:59:59",
            booking_status: "approved",
            student_name: "Santriwati Uji",
            dormitory_name: "Asrama Siti Aminah",
            room_number: "7",
            pantry_location_id: 1,
            pantry_name: "Pantry Siti Aminah",
            stove_name: "Kompor",
            stove_number: 1,
            key_log_id: null,
            handover_time: null,
            returned_time: null,
            condition_after: null,
            key_notes: null,
            handed_over_admin: null,
            return_received_admin: null,
          }],
        };
      }
      if (statement.startsWith("SELECT id, name FROM pantrybook_data.pantry_locations")) {
        return { rows: [{ id: 1, name: "Pantry Siti Aminah" }] };
      }
      if (statement.includes("FROM key_events")) {
        return { rows: statement.includes("COUNT(*)") ? [{ total: 0 }] : [] };
      }
      if (statement.includes("AS awaiting_pickup") && statement.includes("AS overdue")) {
        return { rows: [{ awaiting_pickup: 3, borrowed: 2, returned: 8, overdue: 1 }] };
      }
      if (statement.includes("SELECT COUNT(*)") && statement.includes("JOIN pantrybook_data.app_users u")) {
        return { rows: [{ total: 1 }] };
      }
      if (statement.includes("SELECT COUNT(*)")) return { rows: [{ total: 1 }] };
      if (statement.includes("FROM pantrybook_data.pantry_keys k")) return { rows: [] };
      throw new Error(`Unexpected pool SQL in test: ${statement}`);
    },
    async connect() {
      state.connections += 1;
      return client;
    },
    state,
  };
  return pool;
}

async function createTestServer(pool) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = {
      user: {
        id: "trusted-auth-user",
        role: req.get("x-test-role") || ROLES.ADMIN,
      },
    };
    next();
  });
  registerKeyHandoverRoutes(app, {
    pool,
    requireDatabaseReady: async () => {},
    authenticateAdmin: (_req, _res, next) => next(),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: path.resolve(__dirname, "../views/admin-keys.html"),
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("key-list filters validate Jakarta dates and bounded pagination", () => {
  const today = "2026-06-18";
  assert.deepEqual(resolveKeyListQuery({}, today).value, {
    date: today,
    search: "",
    locationId: null,
    status: "all",
    page: 1,
    pageSize: 10,
  });
  assert.equal(resolveKeyListQuery({ date: "2026-02-30" }, today).error, "Tanggal harus berformat YYYY-MM-DD dan valid");
  assert.equal(resolveKeyListQuery({ pageSize: "100" }, today).error, "Nomor halaman atau ukuran halaman tidak valid");
  assert.equal(resolveKeyListQuery({ locationId: "0" }, today).error, "Filter lokasi pantry tidak valid");
  assert.equal(resolveKeyListQuery({ status: "tampered" }, today).error, "Filter status kunci tidak valid");
});

test("key management page is served to admins and denied to students", async (t) => {
  const pool = createPool();
  const server = await createTestServer(pool);
  t.after(server.close);
  const adminResponse = await fetch(`${server.baseUrl}/admin/keys`);
  assert.equal(adminResponse.status, 200);
  assert.match(await adminResponse.text(), /Pengelolaan Kunci/);
  const studentResponse = await fetch(`${server.baseUrl}/admin/keys`, {
    headers: { "x-test-role": "mahasiswa" },
  });
  assert.equal(studentResponse.status, 403);
  assert.equal(pool.state.listQueries, 0);
});

test("key pickup eligibility has no booking-date or session-time restriction", () => {
  const now = new Date("2026-03-01T04:30:00.000Z");
  const booking = {
    status: "approved",
    booking_date: "2026-02-20",
    start_time: "12:00:00",
    end_time: "13:00:00",
  };
  assert.equal(isPickupAllowed(booking, false), true);
  assert.equal(isPickupAllowed({ ...booking, booking_date: "2026-03-01", start_time: "23:59:59", end_time: "00:00:00" }, false), true);
  assert.equal(isPickupAllowed({ ...booking, booking_date: "2026-03-02" }, false), true);
  assert.equal(isPickupAllowed({ ...booking, status: "completed" }, false), false);
  assert.equal(isPickupAllowed(booking, true), false);
});

test("admin key pickup UI does not gate the action by time or show an early-reason form", () => {
  const script = fs.readFileSync(path.resolve(__dirname, "../script.js"), "utf8");
  const routes = fs.readFileSync(path.resolve(__dirname, "../src/modules/key-handover/routes.js"), "utf8");
  const html = fs.readFileSync(path.resolve(__dirname, "../views/admin-keys.html"), "utf8");
  assert.match(script, /row\.key_status === "reserved"[\s\S]{0,180}row\.booking_status === "approved"/);
  assert.doesNotMatch(script, /row\.pickup_allowed|physical_key_status|pickupIsEarly|earlyPickupReason/);
  assert.doesNotMatch(routes, /key\.rows\[0\]\.status !== "available"/);
  assert.doesNotMatch(html, /keyPickupEarly|Alasan penyerahan lebih awal|Penyerahan sebelum jadwal/);
});

test("submitted SOP bookings expose review action and avoid false incomplete-handover warnings", () => {
  const script = fs.readFileSync(path.resolve(__dirname, "../script.js"), "utf8");
  assert.match(script, /row\.booking_status === "awaiting_sop_review"[\s\S]{0,260}Verifikasi SOP/);
  assert.match(script, /row\.key_log_id && !row\.handover_time/);
});

test("key-list API applies date, search, location, and pagination filters", async (t) => {
  const pool = createPool();
  const server = await createTestServer(pool);
  t.after(server.close);
  const date = todayInJakarta();
  const response = await fetch(
    `${server.baseUrl}/api/admin/keys?date=${date}&search=Kamar%207&locationId=1&status=borrowed&page=1&pageSize=8`,
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(pool.state.listParameters, [date, "Kamar 7", 1, "borrowed", 8, 0]);
  assert.equal(result.keyHandover.dateTotal, 1);
  assert.equal(result.keyHandover.bookings[0].key_status, "unallocated");
  assert.equal(result.keyHandover.bookings[0].pickup_allowed, false);
  assert.equal(result.keyHandover.locations[0].name, "Pantry Siti Aminah");
  assert.deepEqual(result.keyHandover.summary, { awaiting_pickup: 3, borrowed: 2, returned: 8, overdue: 1 });
});

test("key transaction history is admin-only and is loaded from durable handover logs", async (t) => {
  const pool = createPool();
  const server = await createTestServer(pool);
  t.after(server.close);
  const response = await fetch(`${server.baseUrl}/api/admin/keys/history?page=1&pageSize=20`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).history.events, []);
  assert.ok(pool.state.listQueries >= 2);
  const studentResponse = await fetch(`${server.baseUrl}/api/admin/keys/history`, {
    headers: { "x-test-role": "mahasiswa" },
  });
  assert.equal(studentResponse.status, 403);
});

test("late-return calculation allows ten minutes and rounds later returns up", () => {
  assert.equal(calculateLateMinutes("2026-03-01", "18:00:00", "2026-03-01T11:10:00.000Z"), 0);
  assert.equal(calculateLateMinutes("2026-03-01", "18:00:00", "2026-03-01T11:10:01.000Z"), 1);
  assert.equal(calculateLateMinutes("2026-03-01", "18:00:00", "2026-03-01T11:11:00.000Z"), 1);
  assert.equal(calculateLateMinutes("2026-02-30", "18:00:00", new Date()), null);
});

test("pickup and return validations support simplified one-click verification and reject missing identity confirmation", () => {
  assert.deepEqual(validatePickupConfirmation({ verified: true }).value, { verified: true });
  assert.ok(validatePickupConfirmation({ verified: false }).error);
  assert.deepEqual(validatePickupConfirmation({ verified: true, earlyReason: "" }).value, { verified: true });
  assert.deepEqual(validatePickupConfirmation({ verified: true, earlyReason: "abc" }).value, { verified: true });
  assert.equal(validateReturnChecklist({
    identity_and_booking_code_verified: true,
    outcome: "returned",
    notes: "",
  }).value.outcome, "returned");
  assert.ok(validateReturnChecklist({
    key_received: true,
    stove_off: true,
    sink_clean: true,
    trash_disposed: false,
  }).error);
  assert.ok(validateReturnChecklist({
    identity_and_booking_code_verified: false,
    outcome: "returned",
    notes: "",
  }).error);
});

test("pickup stores both identities in one key-handover log and blocks duplicate pickup", async (t) => {
  const pool = createPool();
  pool.state.booking.start_time = "00:00:00";
  const server = await createTestServer(pool);
  t.after(server.close);

  const response = await fetch(`${server.baseUrl}/api/admin/keys/41/pickup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verified: true }),
  });
  assert.equal(response.status, 201);
  assert.deepEqual(pool.state.inserted.values.slice(0, 4), [41, 7, 901, 22]);
  assert.match(pool.state.inserted.values[5], /identity_and_booking_code_verified/);
  assert.ok(pool.state.statements.includes("COMMIT"));

  pool.state.existingLogs = [{ id: 72, handover_time: new Date(), returned_time: null }];
  const duplicateResponse = await fetch(`${server.baseUrl}/api/admin/keys/41/pickup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verified: true }),
  });
  assert.equal(duplicateResponse.status, 409);
  assert.match((await duplicateResponse.json()).error, /sudah tercatat/i);
});

test("admin can hand over an allocated key regardless of date or inventory availability status", async (t) => {
  const offsets = [-1, 0, 1];
  for (const offset of offsets) {
    const pool = createPool({ physicalKeyStatus: "maintenance" });
    const date = new Date(Date.now() + offset * 24 * 60 * 60 * 1000);
    pool.state.booking.booking_date = todayInJakarta(date);
    pool.state.booking.start_time = "12:00:00";
    pool.state.booking.end_time = "13:00:00";
    const server = await createTestServer(pool);
    t.after(server.close);

    const response = await fetch(`${server.baseUrl}/api/admin/keys/41/pickup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verified: true }),
    });
    assert.equal(response.status, 201, `booking date offset ${offset} should be accepted`);
    const result = await response.json();
    assert.equal(result.keyHandover.status, "borrowed");
    assert.ok(Number.isFinite(new Date(result.keyHandover.handoverTime).getTime()));
    assert.equal(pool.state.inserted.values[0], 41);
    assert.equal(pool.state.inserted.values[2], 901);
    assert.doesNotMatch(pool.state.inserted.values[5], /handover_early|early_reason/);
    assert.ok(pool.state.statements.some((statement) => statement.includes("WHERE id = $1 AND pantry_location_id = $2")));
    assert.ok(pool.state.statements.includes("COMMIT"));
  }
});

test("return requires all checks, preserves notes, and records the receiving admin", async (t) => {
  const pool = createPool({
    activeLogs: [{
      id: 72,
      handover_time: new Date(Date.now() - 60000),
      returned_time: null,
      notes: "pickup verification",
    }],
  });
  pool.state.booking.status = "awaiting_key_return";
  const server = await createTestServer(pool);
  t.after(server.close);

  const incompleteResponse = await fetch(`${server.baseUrl}/api/admin/keys/41/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key_received: true,
      stove_off: true,
      sink_clean: true,
      trash_disposed: false,
    }),
  });
  assert.equal(incompleteResponse.status, 400);
  assert.equal(pool.state.connections, 0);

  const response = await fetch(`${server.baseUrl}/api/admin/keys/41/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key_received: true,
      stove_off: true,
      sink_clean: true,
      trash_disposed: true,
      identity_and_booking_code_verified: true,
      outcome: "returned",
      notes: "",
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(pool.state.updated.values[1], 901);
  assert.match(pool.state.updated.values[2], /diverifikasi pengembaliannya oleh admin/);
  assert.match(pool.state.updated.values[3], /pickup verification/);
  assert.match(pool.state.updated.values[3], /"late_minutes":0/);
  assert.ok(pool.state.statements.includes("COMMIT"));
  assert.ok(pool.state.statements.some((statement) => statement.includes("'key_handover.return'")));

  const duplicateResponse = await fetch(`${server.baseUrl}/api/admin/keys/41/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key_received: true,
      stove_off: true,
      sink_clean: true,
      trash_disposed: true,
      identity_and_booking_code_verified: true,
      outcome: "returned",
      notes: "",
    }),
  });
  assert.equal(duplicateResponse.status, 409);
});

test("one-click return verification completes booking, releases key, and blocks duplicates", async (t) => {
  const pool = createPool({
    activeLogs: [{
      id: 72,
      handover_time: new Date(Date.now() - 60000),
      returned_time: null,
      notes: "pickup verification",
    }],
  });
  pool.state.booking.status = "awaiting_sop_review";
  const server = await createTestServer(pool);
  t.after(server.close);

  const response = await fetch(`${server.baseUrl}/api/admin/keys/41/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.keyHandover.status, "returned");
  assert.equal(result.keyHandover.bookingStatus, "completed");
  assert.equal(result.keyHandover.keyStatus, "available");
  assert.equal(pool.state.updated.values[1], 901);
  assert.match(pool.state.updated.values[2], /diverifikasi pengembaliannya oleh admin/);
  assert.ok(pool.state.statements.some((s) => s.includes("UPDATE pantrybook_data.booking_sop_submissions")));
  assert.ok(pool.state.statements.some((s) => s.includes("UPDATE pantrybook_data.pantry_keys")));
  assert.ok(pool.state.statements.some((s) => s.includes("'key_handover.return'")));
  assert.ok(pool.state.statements.some((s) => s.includes("'booking_completed'")));
  assert.ok(pool.state.statements.includes("COMMIT"));

  const duplicate = await fetch(`${server.baseUrl}/api/admin/keys/41/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(duplicate.status, 409);
});

test("full single-booking lifecycle transitions approved -> borrowed -> return_pending -> completed with key available", async (t) => {
  const db = {
    booking: {
      id: 77,
      booking_code: "PB-E2E-77",
      user_id: 12,
      pantry_location_id: 1,
      booking_date: todayInJakarta(),
      start_time: "06:00:00",
      end_time: "23:59:59",
      status: "approved",
    },
    allocation: { booking_id: 77, key_id: 5, status: "reserved", resolved_at: null },
    key: { id: 5, key_code: "SA-K01", status: "available", notes: null },
    logs: [],
    submissions: [{ id: 1, booking_id: 77, review_status: "pending" }],
    audits: [],
    notifications: [],
  };
  const client = {
    async query(sql, values = []) {
      const s = sql.replace(/\s+/g, " ").trim();
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(s)) return { rows: [] };
      if (s.includes("FROM pantrybook_data.bookings") && s.includes("FOR UPDATE")) return { rows: [{ ...db.booking }] };
      if (s.includes("FROM pantrybook_data.app_users") && s.includes("auth_user_id")) return { rows: [{ id: 901 }] };
      if (s.startsWith("SELECT booking_id, key_id, status FROM pantrybook_data.booking_key_allocations")) return { rows: [{ ...db.allocation }] };
      if (s.startsWith("SELECT id, key_code, status FROM pantrybook_data.pantry_keys")) return { rows: [{ ...db.key }] };
      if (s.includes("FROM pantrybook_data.key_handover_logs") && s.includes("returned_time IS NULL")) {
        return { rows: db.logs.filter((l) => l.returned_time === null) };
      }
      if (s.includes("FROM pantrybook_data.key_handover_logs")) return { rows: [...db.logs] };
      if (s.startsWith("UPDATE pantrybook_data.booking_key_allocations SET status = 'borrowed'")) {
        if (db.allocation.status !== "reserved") return { rows: [] };
        db.allocation.status = "borrowed";
        return { rows: [{ key_id: db.allocation.key_id }] };
      }
      if (s.startsWith("INSERT INTO pantrybook_data.key_handover_logs")) {
        const log = { id: 100 + db.logs.length, booking_id: values[0], key_id: values[1], handed_over_by: values[2], received_by: values[3], handover_time: values[4], returned_time: null, notes: values[5] };
        db.logs.push(log);
        return { rows: [log] };
      }
      if (s.startsWith("UPDATE pantrybook_data.booking_sop_submissions")) {
        for (const sub of db.submissions) {
          if (sub.booking_id === values[2] && sub.review_status === "pending") sub.review_status = "approved";
        }
        return { rows: [] };
      }
      if (s.startsWith("UPDATE pantrybook_data.key_handover_logs")) {
        const log = db.logs.find((l) => l.id === values[5] && l.returned_time === null);
        if (!log) return { rows: [] };
        log.returned_time = values[0];
        log.return_received_by = values[1];
        log.condition_after = values[2];
        log.notes = values[3];
        log.return_outcome = values[4];
        return { rows: [{ ...log }] };
      }
      if (s.startsWith("UPDATE pantrybook_data.booking_key_allocations SET status = $1")) {
        if (db.allocation.status !== "return_pending") return { rows: [] };
        db.allocation.status = values[0];
        db.allocation.resolved_at = values[4];
        return { rows: [{ key_id: db.allocation.key_id }] };
      }
      if (s.startsWith("UPDATE pantrybook_data.pantry_keys")) {
        db.key.status = values[0];
        db.key.notes = values[0] === "available" ? null : values[1];
        return { rows: [{ id: db.key.id }] };
      }
      if (s.startsWith("UPDATE pantrybook_data.bookings SET status = 'completed'")) {
        if (!["awaiting_key_return", "awaiting_sop_review"].includes(db.booking.status)) return { rows: [] };
        db.booking.status = "completed";
        return { rows: [{ id: db.booking.id }] };
      }
      if (s.startsWith("INSERT INTO pantrybook_data.audit_logs")) {
        const actionMatch = /VALUES \(\$1, '([^']+)'/.exec(s);
        db.audits.push(actionMatch ? actionMatch[1] : values[1]);
        return { rows: [] };
      }
      if (s.startsWith("INSERT INTO pantrybook_data.user_notifications")) {
        const typeMatch = /VALUES \(\$1, \$2, '([^']+)'/.exec(s);
        db.notifications.push(typeMatch ? typeMatch[1] : values[2]);
        return { rows: [] };
      }
      throw new Error(`Unexpected lifecycle SQL: ${s}`);
    },
    release() {},
  };
  const server = await createTestServer({ async connect() { return client; }, async query() { return { rows: [] }; } });
  t.after(server.close);

  // Return before pickup must fail
  db.booking.status = "awaiting_sop_review";
  const earlyReturn = await fetch(`${server.baseUrl}/api/admin/keys/77/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(earlyReturn.status, 409);

  // Step 1: pickup from approved
  db.booking.status = "approved";
  const pickup = await fetch(`${server.baseUrl}/api/admin/keys/77/pickup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verified: true }),
  });
  assert.equal(pickup.status, 201);
  assert.equal(db.allocation.status, "borrowed");
  assert.equal(db.logs.length, 1);

  // Step 2: simulate student SOP submission committing awaiting_sop_review + return_pending
  db.booking.status = "awaiting_sop_review";
  db.allocation.status = "return_pending";

  // Step 3: admin clicks single "Verifikasi Kunci Dikembalikan" button
  const ret = await fetch(`${server.baseUrl}/api/admin/keys/77/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(ret.status, 200);
  assert.equal(db.booking.status, "completed");
  assert.equal(db.allocation.status, "returned");
  assert.equal(db.key.status, "available");
  assert.equal(db.submissions[0].review_status, "approved");
  assert.ok(db.logs[0].returned_time);
  assert.equal(db.logs[0].return_received_by, 901);
  assert.deepEqual(db.audits, ["key_handover.pickup", "key_handover.return"]);
  assert.ok(db.notifications.includes("key_returned"));
  assert.ok(db.notifications.includes("booking_completed"));

  // Step 4: duplicate return must fail
  const duplicateRet = await fetch(`${server.baseUrl}/api/admin/keys/77/return`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(duplicateRet.status, 409);
  assert.equal(db.logs.length, 1);
});

test("key actions reject non-admin accounts before opening a database transaction", async (t) => {
  const pool = createPool();
  const server = await createTestServer(pool);
  t.after(server.close);
  const response = await fetch(`${server.baseUrl}/api/admin/keys/41/pickup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-test-role": "mahasiswa" },
    body: JSON.stringify({ verified: true }),
  });
  assert.equal(response.status, 403);
  assert.equal(pool.state.connections, 0);
});
