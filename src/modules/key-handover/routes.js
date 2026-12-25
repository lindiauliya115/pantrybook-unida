const {
  parseJakartaDate,
  sessionLabelForBooking,
  todayInJakarta,
} = require("../../schedule");

const PAGE_SIZE = 10;
const RETURN_CHECKLIST_FIELDS = Object.freeze([
  "key_received",
  "stove_off",
  "sink_clean",
  "trash_disposed",
]);
const CHECKLIST_FIELDS = RETURN_CHECKLIST_FIELDS;

// Simplified return validation: only require identity and booking code verification.
// The full physical checklist (key_received, stove_off, sink_clean, trash_disposed)
// is no longer mandatory for verification; admin verifies condition directly.
const RETURN_VERIFICATION_FIELDS = Object.freeze(["identity_and_booking_code_verified"]);
const ACTIVE_ALLOCATION_STATUSES = Object.freeze(["reserved", "borrowed", "return_pending"]);

class KeyActionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parsePositiveInteger(value, fallback, maximum) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= maximum ? parsed : null;
}

function resolveKeyListQuery(query = {}, today = todayInJakarta()) {
  const date = query.date === undefined ? today : parseJakartaDate(query.date);
  if (!date) return { error: "Tanggal harus berformat YYYY-MM-DD dan valid" };

  const search = query.search === undefined ? "" : query.search;
  if (typeof search !== "string" || search.length > 100) {
    return { error: "Kata pencarian maksimal 100 karakter" };
  }

  let locationId = null;
  if (query.locationId !== undefined && query.locationId !== "" && query.locationId !== "all") {
    locationId = parsePositiveInteger(query.locationId, null, Number.MAX_SAFE_INTEGER);
    if (locationId === null) return { error: "Filter lokasi pantry tidak valid" };
  }

  const status = query.status === undefined ? "all" : query.status;
  if (!["all", "reserved", "borrowed", "returned", "overdue"].includes(status)) {
    return { error: "Filter status kunci tidak valid" };
  }

  const page = parsePositiveInteger(query.page, 1, 1000000);
  const pageSize = parsePositiveInteger(query.pageSize, PAGE_SIZE, 50);
  if (page === null || pageSize === null) {
    return { error: "Nomor halaman atau ukuran halaman tidak valid" };
  }

  return { value: { date, search: search.trim(), locationId, status, page, pageSize } };
}

function timeToSeconds(value) {
  if (typeof value !== "string") return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d+))?)?$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
}

function isPickupAllowed(booking, hasKeyLog) {
  return booking.status === "approved" && !hasKeyLog;
}

function calculateLateMinutes(bookingDate, endTime, returnedAt) {
  if (!parseJakartaDate(bookingDate) || timeToSeconds(endTime) === null) return null;
  const endAt = new Date(`${bookingDate}T${endTime}+07:00`);
  const actualReturn = returnedAt instanceof Date ? returnedAt : new Date(returnedAt);
  if (Number.isNaN(endAt.getTime()) || Number.isNaN(actualReturn.getTime())) return null;
  const graceDeadline = endAt.getTime() + 10 * 60 * 1000;
  return Math.max(0, Math.ceil((actualReturn.getTime() - graceDeadline) / 60000));
}

function validatePickupConfirmation(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Konfirmasi pemeriksaan identitas dan kode booking wajib dilakukan" };
  }
  if (body.verified !== true) {
    return { error: "Konfirmasi pemeriksaan identitas dan kode booking wajib dilakukan" };
  }
  return { value: { verified: true } };
}

function validateReturnRequest(body) {
  // Simplified return: accept empty body, {verified: true}, or {identity_and_booking_code_verified: true}
  // Admin only needs to verify identity and booking code; SOP checklist proves cleaning was done.
  if (
    body === undefined
    || body === null
    || (typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0)
    || (typeof body === "object" && !Array.isArray(body)
      && (body.verified === true || body.identity_and_booking_code_verified === true))
  ) {
    return {
      value: {
        simplified: true,
        checklist: {},
        outcome: "returned",
        notes: "",
      },
    };
  }
  return validateReturnChecklist(body);
}

function validateReturnChecklist(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Checklist pemeriksaan pengembalian tidak valid" };
  }
  // Only require identity and booking code verification.
  // Physical condition (key_received, stove_off, sink_clean, trash_disposed) is
  // verified directly by admin and no longer requires checkbox validation.
  const hasIdentityVerification = body.identity_and_booking_code_verified === true
    || body.verified === true;
  if (!hasIdentityVerification) {
    return { error: "Cocokkan identitas dan kode pemesanan sebelum memverifikasi pengembalian" };
  }
  const outcome = ["returned", "damaged", "lost"].includes(body.outcome) ? body.outcome : "returned";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (outcome !== "returned" && (notes.length < 5 || notes.length > 500)) {
    return { error: "Catatan kondisi wajib diisi (5–500 karakter) jika ada masalah" };
  }
  return {
    value: {
      simplified: true,
      checklist: {},
      outcome,
      notes,
    },
  };
}

function latestKeyLogCte() {
  return `WITH latest_key_logs AS (
    SELECT DISTINCT ON (booking_id)
           id, booking_id, key_id, handover_time, returned_time, return_outcome,
           handed_over_by, received_by, return_received_by,
           condition_before, condition_after, notes
    FROM pantrybook_data.key_handover_logs
    WHERE archived_at IS NULL
    ORDER BY booking_id, id DESC
  ), latest_key_allocations AS (
    SELECT DISTINCT ON (booking_id)
           booking_id, key_id, status, allocated_at, handed_over_at, resolved_at
    FROM pantrybook_data.booking_key_allocations
    ORDER BY booking_id, allocated_at DESC
  )`;
}

async function allocateKeyForBooking(client, booking, adminAppUserId) {
  const candidate = await client.query(
    `SELECT k.id, k.key_code
     FROM pantrybook_data.pantry_keys k
     WHERE k.pantry_location_id = $1
       AND k.status = 'available'
       AND NOT EXISTS (
         SELECT 1
         FROM pantrybook_data.booking_key_allocations active
         WHERE active.key_id = k.id
           AND active.status IN ('borrowed', 'return_pending')
       )
       AND NOT EXISTS (
         SELECT 1
         FROM pantrybook_data.booking_key_allocations scheduled
         WHERE scheduled.key_id = k.id
           AND scheduled.status IN ('reserved', 'borrowed', 'return_pending')
           AND tsrange(scheduled.scheduled_start, scheduled.scheduled_end, '[)')
               && tsrange(($2::date + $3::time), ($2::date + $4::time), '[)')
       )
     ORDER BY k.id
     FOR UPDATE OF k SKIP LOCKED
     LIMIT 1`,
    [booking.pantry_location_id, booking.booking_date, booking.start_time, booking.end_time],
  );
  if (!candidate.rows.length) {
    throw new KeyActionError(409, "Tidak ada kunci pantry yang tersedia untuk jadwal ini; daftarkan atau periksa inventaris kunci.");
  }
  const key = candidate.rows[0];
  await client.query(
    `INSERT INTO pantrybook_data.booking_key_allocations
       (booking_id, key_id, scheduled_start, scheduled_end, status, allocated_by)
     VALUES ($1, $2, ($3::date + $4::time), ($3::date + $5::time), 'reserved', $6)`,
    [booking.id, key.id, booking.booking_date, booking.start_time, booking.end_time, adminAppUserId],
  );
  return key;
}

function validateKeyRegistration(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Data kunci tidak valid" };
  }
  const keyCode = typeof body.keyCode === "string" ? body.keyCode.trim() : "";
  const locationId = parsePositiveInteger(
    typeof body.locationId === "number" ? String(body.locationId) : body.locationId,
    null,
    Number.MAX_SAFE_INTEGER,
  );
  const status = body.status === undefined ? "available" : body.status;
  if (Object.keys(body).some((key) => !["keyCode", "locationId", "status", "notes"].includes(key))) {
    return { error: "Data kunci memuat kolom yang tidak diizinkan" };
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/.test(keyCode)) {
    return { error: "Kode kunci wajib 2–40 karakter dan hanya boleh memakai huruf, angka, titik, garis bawah, atau tanda hubung" };
  }
  if (!locationId) return { error: "Lokasi pantry tidak valid" };
  if (!["available", "maintenance", "unavailable"].includes(status)) {
    return { error: "Status inventaris kunci tidak valid" };
  }
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (notes.length > 500) return { error: "Catatan kunci maksimal 500 karakter" };
  return { value: { keyCode, locationId, status, notes } };
}

async function loadKeyHandoverPage(pool, filter, now = new Date()) {
  const { date, search, locationId, status, page, pageSize } = filter;
  const filterValues = [date, search, locationId, status];
  const whereClause = `b.deleted_at IS NULL
    AND (
      (b.booking_date = $1::date
       AND (ka.booking_id IS NOT NULL OR kh.id IS NOT NULL))
      OR ka.status IN ('borrowed', 'return_pending')
      OR (kh.handover_time IS NOT NULL AND kh.returned_time IS NULL)
    )
    AND ($2::text = ''
      OR strpos(lower(b.booking_code), lower($2)) > 0
      OR strpos(lower(COALESCE(u.full_name, '')), lower($2)) > 0
      OR strpos(lower(COALESCE(u.dormitory_name, '')), lower($2)) > 0
      OR strpos(lower(COALESCE(u.room_number, '')), lower($2)) > 0)
    AND ($3::bigint IS NULL OR b.pantry_location_id = $3)
    AND (
      $4::text = 'all'
      OR ($4 = 'reserved' AND ka.status = 'reserved')
      OR ($4 = 'borrowed' AND ka.status IN ('borrowed', 'return_pending'))
      OR ($4 = 'returned' AND (ka.status = 'returned' OR kh.returned_time IS NOT NULL))
      OR ($4 = 'overdue'
          AND ka.status IN ('borrowed', 'return_pending')
          AND now() > ((b.booking_date + b.end_time + interval '10 minutes') AT TIME ZONE 'Asia/Jakarta'))
    )`;

  const [bookingsResult, countResult, dayCountResult, keysResult, locationsResult, summaryResult] = await Promise.all([
    pool.query(
      `${latestKeyLogCte()}
       SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
              b.start_time::text AS start_time, b.end_time::text AS end_time,
              b.status AS booking_status,
              u.full_name AS student_name, u.dormitory_name, u.room_number,
              p.id AS pantry_location_id, p.name AS pantry_name,
              s.stove_name, s.stove_number,
              ka.key_id, key.key_code, ka.status AS allocation_status,
              kh.id AS key_log_id, kh.handover_time, kh.returned_time,
              kh.return_outcome, kh.condition_after, kh.notes AS key_notes,
              sop.submitted_at AS sop_submitted_at,
              sop.review_status AS sop_review_status,
              handed_admin.full_name AS handed_over_admin,
              return_admin.full_name AS return_received_admin
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.app_users u ON u.id = b.user_id
       JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
       JOIN pantrybook_data.stove_units s
         ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
       LEFT JOIN latest_key_logs kh ON kh.booking_id = b.id
       LEFT JOIN latest_key_allocations ka ON ka.booking_id = b.id
       LEFT JOIN pantrybook_data.pantry_keys key ON key.id = ka.key_id
       LEFT JOIN LATERAL (
         SELECT submitted_at, review_status
         FROM pantrybook_data.booking_sop_submissions
         WHERE booking_id = b.id
         ORDER BY submission_no DESC
         LIMIT 1
       ) sop ON true
       LEFT JOIN pantrybook_data.app_users handed_admin ON handed_admin.id = kh.handed_over_by
       LEFT JOIN pantrybook_data.app_users return_admin ON return_admin.id = kh.return_received_by
       WHERE ${whereClause}
       ORDER BY CASE WHEN kh.handover_time IS NOT NULL AND kh.returned_time IS NULL THEN 0 ELSE 1 END,
                b.booking_date DESC, b.start_time, b.id
       LIMIT $5 OFFSET $6`,
      [...filterValues, pageSize, (page - 1) * pageSize],
    ),
    pool.query(
      `${latestKeyLogCte()}
       SELECT COUNT(*)::int AS total
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.app_users u ON u.id = b.user_id
       LEFT JOIN latest_key_logs kh ON kh.booking_id = b.id
      LEFT JOIN latest_key_allocations ka ON ka.booking_id = b.id
       WHERE ${whereClause}`,
      filterValues,
    ),
    pool.query(
      `${latestKeyLogCte()}
       SELECT COUNT(*)::int AS total
       FROM pantrybook_data.bookings b
       LEFT JOIN latest_key_logs kh ON kh.booking_id = b.id
       LEFT JOIN latest_key_allocations ka ON ka.booking_id = b.id
       WHERE b.booking_date = $1::date
         AND (ka.booking_id IS NOT NULL OR kh.id IS NOT NULL)`,
      [date],
    ),
    pool.query(
      `SELECT k.id, k.key_code, k.status AS asset_status, k.notes,
              p.id AS pantry_location_id, p.name AS pantry_name,
              active.booking_id, active.booking_code, active.booking_date::text AS booking_date,
              active.student_name, active.allocation_status
       FROM pantrybook_data.pantry_keys k
       JOIN pantrybook_data.pantry_locations p ON p.id = k.pantry_location_id
       LEFT JOIN LATERAL (
         SELECT a.booking_id, a.status AS allocation_status, b.booking_code,
                b.booking_date, u.full_name AS student_name
         FROM pantrybook_data.booking_key_allocations a
         JOIN pantrybook_data.bookings b ON b.id = a.booking_id
         JOIN pantrybook_data.app_users u ON u.id = b.user_id
         WHERE a.key_id = k.id
           AND a.status IN ('reserved', 'borrowed', 'return_pending')
         ORDER BY CASE a.status WHEN 'return_pending' THEN 0 WHEN 'borrowed' THEN 1 ELSE 2 END,
                  a.scheduled_start
         LIMIT 1
       ) active ON true
       WHERE ($1::bigint IS NULL OR k.pantry_location_id = $1)
         AND ($2::text = '' OR strpos(lower(k.key_code), lower($2)) > 0
              OR strpos(lower(p.name), lower($2)) > 0
              OR strpos(lower(COALESCE(active.booking_code, '')), lower($2)) > 0
              OR strpos(lower(COALESCE(active.student_name, '')), lower($2)) > 0)
       ORDER BY p.name, k.key_code, k.id`,
      [null, ""],
    ),
    pool.query(
      `SELECT id, name
       FROM pantrybook_data.pantry_locations
       ORDER BY name, id`,
    ),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE a.status = 'reserved')::int AS awaiting_pickup,
         COUNT(*) FILTER (WHERE a.status IN ('borrowed', 'return_pending'))::int AS borrowed,
         COUNT(*) FILTER (WHERE a.status IN ('returned', 'damaged'))::int AS returned,
         COUNT(*) FILTER (
           WHERE a.status IN ('borrowed', 'return_pending')
             AND now() > ((a.scheduled_end AT TIME ZONE 'Asia/Jakarta') + interval '10 minutes')
         )::int AS overdue
       FROM pantrybook_data.booking_key_allocations a`,
    ),
  ]);

  const today = todayInJakarta(now);
  const bookings = bookingsResult.rows.map((row) => {
    const state = row.allocation_status
      || (row.return_outcome === "lost" ? "lost"
        : row.return_outcome === "damaged" ? "damaged"
          : row.returned_time ? "returned"
            : row.handover_time ? "borrowed"
              : row.booking_status === "approved" ? "unallocated" : "not_picked_up");
    const lateMinutes = ["borrowed", "return_pending", "returned", "damaged", "lost"].includes(state)
      ? calculateLateMinutes(row.booking_date, row.end_time, row.returned_time || now)
      : 0;
    return {
      ...row,
      key_status: state,
      session_label: sessionLabelForBooking(row.start_time, row.end_time),
      late_minutes: lateMinutes,
      pickup_allowed: state === "reserved"
        && row.key_log_id === null
        && isPickupAllowed({
          status: row.booking_status,
          booking_date: row.booking_date,
          end_time: row.end_time,
        }, false),
    };
  });
  const keys = keysResult.rows.map((row) => ({
    ...row,
    effective_status: row.allocation_status || row.asset_status,
  }));
  const keySummary = {
    total: keys.length,
    available: keys.filter((key) => key.effective_status === "available").length,
    reserved: keys.filter((key) => key.effective_status === "reserved").length,
    borrowed: keys.filter((key) => key.effective_status === "borrowed").length,
    returnPending: keys.filter((key) => key.effective_status === "return_pending").length,
    maintenance: keys.filter((key) => key.effective_status === "maintenance").length,
    unavailable: keys.filter((key) => key.effective_status === "unavailable").length,
  };
  const total = Number(countResult.rows[0]?.total) || 0;
  return {
    date,
    today,
    dateTotal: Number(dayCountResult.rows[0]?.total) || 0,
    bookings,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
    locations: locationsResult.rows,
    keys,
    keySummary,
    summary: summaryResult.rows[0] || { awaiting_pickup: 0, borrowed: 0, returned: 0, overdue: 0 },
  };
}

function parseBookingId(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

async function lockBooking(client, bookingId) {
  const result = await client.query(
    `SELECT id, booking_code, user_id, pantry_location_id, booking_date::text AS booking_date,
            start_time::text AS start_time, end_time::text AS end_time, status
     FROM pantrybook_data.bookings
     WHERE id = $1
     FOR UPDATE`,
    [bookingId],
  );
  return result.rows[0] || null;
}

async function resolveAdminAppUserId(client, authUserId) {
  const result = await client.query(
    `SELECT id
     FROM pantrybook_data.app_users
     WHERE auth_user_id = $1
     FOR SHARE`,
    [authUserId],
  );
  return result.rows[0]?.id || null;
}

async function rollback(client, transaction) {
  if (transaction.started) {
    await client.query("ROLLBACK");
    transaction.started = false;
  }
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function registerKeyHandoverRoutes(app, {
  pool,
  requireDatabaseReady,
  authenticateAdmin,
  requireAdmin,
  viewPath,
}) {
  app.get("/admin/keys", authenticateAdmin, requireAdmin, (_req, res) => {
    res.sendFile(viewPath);
  });

  app.get("/api/admin/keys", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const query = resolveKeyListQuery(req.query);
    if (query.error) return res.status(400).json({ error: query.error });
    return res.json({ keyHandover: await loadKeyHandoverPage(pool, query.value) });
  }));

  app.get("/api/admin/keys/history", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const page = parsePositiveInteger(req.query.page, 1, 1000000);
    const pageSize = parsePositiveInteger(req.query.pageSize, 20, 50);
    const includeArchived = req.query.archived === "1" || req.query.archived === "true";
    if (page === null || pageSize === null) return res.status(400).json({ error: "Nomor halaman riwayat tidak valid" });
    const archiveClause = includeArchived ? "kh.archived_at IS NOT NULL" : "kh.archived_at IS NULL";
    const eventCte = `WITH key_events AS (
      SELECT kh.id * 2 AS event_id, kh.id AS log_id, b.booking_code, u.full_name AS student_name,
             'Penyerahan kunci'::text AS activity, kh.handover_time AS event_time,
             handed.full_name AS admin_name,
             kh.archived_at,
             COALESCE(NULLIF(kh.condition_before, ''), NULLIF(kh.notes, ''), 'Tidak ada catatan') AS notes
      FROM pantrybook_data.key_handover_logs kh
      JOIN pantrybook_data.bookings b ON b.id = kh.booking_id
      JOIN pantrybook_data.app_users u ON u.id = b.user_id
      LEFT JOIN pantrybook_data.app_users handed ON handed.id = kh.handed_over_by
      WHERE kh.handover_time IS NOT NULL AND ${archiveClause}
      UNION ALL
      SELECT kh.id * 2 + 1, kh.id AS log_id, b.booking_code, u.full_name,
             'Pengembalian kunci'::text, kh.returned_time,
             returned.full_name,
             kh.archived_at,
             COALESCE(NULLIF(kh.condition_after, ''), NULLIF(kh.notes, ''), 'Tidak ada catatan')
      FROM pantrybook_data.key_handover_logs kh
      JOIN pantrybook_data.bookings b ON b.id = kh.booking_id
      JOIN pantrybook_data.app_users u ON u.id = b.user_id
      LEFT JOIN pantrybook_data.app_users returned ON returned.id = kh.return_received_by
      WHERE kh.returned_time IS NOT NULL AND ${archiveClause}
    )`;
    const [events, total] = await Promise.all([
      pool.query(`${eventCte}
        SELECT event_id, log_id, booking_code, student_name, activity, event_time, admin_name, archived_at, notes
        FROM key_events ORDER BY event_time DESC, event_id DESC LIMIT $1 OFFSET $2`,
      [pageSize, (page - 1) * pageSize]),
      pool.query(`${eventCte} SELECT COUNT(*)::int AS total FROM key_events`),
    ]);
    const count = Number(total.rows[0]?.total) || 0;
    return res.json({ history: {
      events: events.rows,
      total: count,
      page,
      pageSize,
      archived: includeArchived,
      totalPages: Math.ceil(count / pageSize),
    } });
  }));

  app.post("/api/admin/keys/history/:logId/archive", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const logId = parseBookingId(req.params.logId);
    if (!logId) return res.status(400).json({ error: "ID riwayat tidak valid" });
    const restore = req.body?.restore === true;
    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const logRes = await client.query(
        `SELECT kh.id, kh.booking_id, kh.returned_time, kh.archived_at, b.booking_code
         FROM pantrybook_data.key_handover_logs kh
         JOIN pantrybook_data.bookings b ON b.id = kh.booking_id
         WHERE kh.id = $1 FOR UPDATE OF kh`,
        [logId],
      );
      if (!logRes.rows.length) throw new KeyActionError(404, "Riwayat serah terima tidak ditemukan");
      const log = logRes.rows[0];
      if (!restore && !log.returned_time) {
        throw new KeyActionError(409, "Riwayat transaksi yang belum selesai (kunci masih dipinjam) tidak dapat diarsipkan");
      }
      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");
      await client.query(
        restore
          ? `UPDATE pantrybook_data.key_handover_logs SET archived_at = NULL, archived_by = NULL WHERE id = $1`
          : `UPDATE pantrybook_data.key_handover_logs SET archived_at = now(), archived_by = $2 WHERE id = $1`,
        restore ? [logId] : [logId, adminAppUserId],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, $2, 'key_handover_log', $3, $4)`,
        [
          adminAppUserId,
          restore ? "key_handover.restored" : "key_handover.archived",
          String(logId),
          restore
            ? `Riwayat serah terima booking ${log.booking_code} dipulihkan dari arsip.`
            : `Riwayat serah terima booking ${log.booking_code} dipindahkan ke arsip.`,
        ],
      );
      await client.query("COMMIT");
      transaction.started = false;
      return res.json({ archived: !restore, logId });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      throw error;
    } finally {
      client.release();
    }
  }));

  app.delete("/api/admin/keys/:keyId", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const keyId = parseBookingId(req.params.keyId);
    if (!keyId) return res.status(400).json({ error: "ID kunci tidak valid" });
    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const keyRes = await client.query(
        `SELECT id, key_code, status FROM pantrybook_data.pantry_keys WHERE id = $1 FOR UPDATE`,
        [keyId],
      );
      if (!keyRes.rows.length) throw new KeyActionError(404, "Kunci tidak ditemukan");
      const usage = await client.query(
        `SELECT
           (SELECT COUNT(*)::int FROM pantrybook_data.booking_key_allocations WHERE key_id = $1 AND status IN ('reserved', 'borrowed', 'return_pending')) AS active_allocations,
           (SELECT COUNT(*)::int FROM pantrybook_data.booking_key_allocations WHERE key_id = $1) AS total_allocations,
           (SELECT COUNT(*)::int FROM pantrybook_data.key_handover_logs WHERE key_id = $1) AS total_logs`,
        [keyId],
      );
      const u = usage.rows[0];
      if (u.active_allocations > 0) {
        throw new KeyActionError(409, `Kunci ${keyRes.rows[0].key_code} masih digunakan atau terhubung dengan peminjaman aktif dan tidak dapat dihapus.`);
      }
      if (u.total_allocations > 0 || u.total_logs > 0) {
        throw new KeyActionError(409, `Kunci ${keyRes.rows[0].key_code} memiliki riwayat transaksi historis sehingga tidak boleh dihapus permanen. Ubah status menjadi "Tidak tersedia".`);
      }
      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");
      await client.query(`DELETE FROM pantrybook_data.pantry_keys WHERE id = $1`, [keyId]);
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'key_inventory.deleted', 'pantry_key', $2, $3)`,
        [adminAppUserId, String(keyId), `Kunci ${keyRes.rows[0].key_code} dihapus dari inventaris.`],
      );
      await client.query("COMMIT");
      transaction.started = false;
      return res.json({ deleted: true, keyCode: keyRes.rows[0].key_code });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      if (error.code === "23503") {
        return res.status(409).json({ error: "Kunci masih terhubung dengan riwayat peminjaman. Ubah status menjadi Tidak tersedia." });
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/admin/keys", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const registration = validateKeyRegistration(req.body);
    if (registration.error) return res.status(400).json({ error: registration.error });
    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const location = await client.query(
        `SELECT id FROM pantrybook_data.pantry_locations
         WHERE id = $1 AND is_active = true
         FOR SHARE`,
        [registration.value.locationId],
      );
      if (!location.rows.length) throw new KeyActionError(404, "Lokasi pantry aktif tidak ditemukan");
      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");
      const inserted = await client.query(
        `INSERT INTO pantrybook_data.pantry_keys
           (pantry_location_id, key_code, status, notes, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, pantry_location_id, key_code, status, notes, created_at`,
        [
          registration.value.locationId,
          registration.value.keyCode,
          registration.value.status,
          registration.value.notes || null,
          adminAppUserId,
        ],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'key_inventory.created', 'pantry_key', $2, $3)`,
        [adminAppUserId, String(inserted.rows[0].id), `Kunci ${registration.value.keyCode} didaftarkan.`],
      );
      await client.query("COMMIT");
      transaction.started = false;
      return res.status(201).json({ key: inserted.rows[0] });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      if (error.code === "23505") {
        return res.status(409).json({ error: "Kode kunci tersebut sudah terdaftar di lokasi pantry ini" });
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  app.put("/api/admin/keys/:keyId/status", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const keyId = parseBookingId(req.params.keyId);
    const body = req.body;
    const allowedStatuses = new Set(["available", "maintenance", "unavailable"]);
    const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
    if (!keyId || !body || typeof body !== "object" || Array.isArray(body)
        || Object.keys(body).some((key) => !["status", "notes"].includes(key))
        || !allowedStatuses.has(body.status)
        || notes.length > 500
        || (body.status !== "available" && notes.length < 5)) {
      return res.status(400).json({ error: "Status atau catatan kondisi kunci tidak valid" });
    }

    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const key = await client.query(
        `SELECT id, key_code, status FROM pantrybook_data.pantry_keys
         WHERE id = $1
         FOR UPDATE`,
        [keyId],
      );
      if (!key.rows.length) throw new KeyActionError(404, "Kunci tidak ditemukan");
      const activeAllocation = await client.query(
        `SELECT booking_id
         FROM pantrybook_data.booking_key_allocations
         WHERE key_id = $1 AND status IN ('reserved', 'borrowed', 'return_pending')
         FOR UPDATE`,
        [keyId],
      );
      if (activeAllocation.rows.length) {
        throw new KeyActionError(409, "Status kunci tidak dapat diubah selama masih dialokasikan atau dipinjam");
      }
      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");
      const updated = await client.query(
        `UPDATE pantrybook_data.pantry_keys
         SET status = $1, notes = $2, updated_at = now()
         WHERE id = $3
         RETURNING id, key_code, status, notes`,
        [body.status, notes || null, keyId],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'key_inventory.status_changed', 'pantry_key', $2, $3)`,
        [
          adminAppUserId,
          String(keyId),
          `Status kunci ${key.rows[0].key_code} diubah dari ${key.rows[0].status} menjadi ${body.status}.`,
        ],
      );
      await client.query("COMMIT");
      transaction.started = false;
      return res.json({ key: updated.rows[0] });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/admin/keys/bookings/:bookingId/allocate", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const bookingId = parseBookingId(req.params.bookingId);
    if (!bookingId || Object.keys(req.body || {}).length) {
      return res.status(400).json({ error: "Permintaan alokasi kunci tidak valid" });
    }
    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const booking = await lockBooking(client, bookingId);
      if (!booking) throw new KeyActionError(404, "Pemesanan tidak ditemukan");
      if (booking.status !== "approved" || booking.booking_date < todayInJakarta()) {
        throw new KeyActionError(409, "Kunci hanya dapat dialokasikan untuk pemesanan disetujui yang belum lewat");
      }
      const existing = await client.query(
        "SELECT key_id FROM pantrybook_data.booking_key_allocations WHERE booking_id = $1 FOR UPDATE",
        [bookingId],
      );
      if (existing.rows.length) throw new KeyActionError(409, "Pemesanan sudah memiliki alokasi kunci");
      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");
      const key = await allocateKeyForBooking(client, booking, adminAppUserId);
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'key_inventory.allocated', 'booking', $2, $3)`,
        [adminAppUserId, String(bookingId), `Kunci ${key.key_code} dialokasikan ke ${booking.booking_code}.`],
      );
      await client.query(
        `INSERT INTO pantrybook_data.user_notifications
           (user_id, booking_id, notification_type, title, message)
         VALUES ($1, $2, 'key_ready', 'Kunci siap diambil', $3)`,
        [booking.user_id, bookingId, `Kunci ${key.key_code} untuk pemesanan ${booking.booking_code} sudah dialokasikan.`],
      );
      await client.query("COMMIT");
      transaction.started = false;
      return res.status(201).json({ allocation: { bookingId, keyId: key.id, keyCode: key.key_code, status: "reserved" } });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      if (error.code === "23P01" || error.code === "23505") {
        return res.status(409).json({ error: "Kunci tersebut sudah dialokasikan ke sesi yang bertabrakan" });
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/admin/keys/:bookingId/pickup", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const bookingId = parseBookingId(req.params.bookingId);
    if (!bookingId) return res.status(400).json({ error: "ID pemesanan tidak valid" });
    const confirmation = validatePickupConfirmation(req.body);
    if (confirmation.error) return res.status(400).json({ error: confirmation.error });

    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const booking = await lockBooking(client, bookingId);
      if (!booking) throw new KeyActionError(404, "Pemesanan tidak ditemukan");
      if (!isPickupAllowed(booking, false)) {
        throw new KeyActionError(409, "Penyerahan hanya dapat dicatat untuk booking yang disetujui");
      }
      const now = new Date();

      const allocation = await client.query(
        `SELECT booking_id, key_id, status
         FROM pantrybook_data.booking_key_allocations
         WHERE booking_id = $1
         FOR UPDATE`,
        [bookingId],
      );
      if (!allocation.rows.length || allocation.rows[0].status !== "reserved") {
        throw new KeyActionError(409, "Kunci belum dialokasikan atau sudah pernah diserahkan");
      }
      const key = await client.query(
        `SELECT id, key_code, status
         FROM pantrybook_data.pantry_keys
         WHERE id = $1 AND pantry_location_id = $2
         FOR UPDATE`,
        [allocation.rows[0].key_id, booking.pantry_location_id],
      );
      if (!key.rows.length) {
        throw new KeyActionError(409, "Kunci pada alokasi tidak ditemukan di lokasi pantry booking");
      }

      const existingLogs = await client.query(
        `SELECT id, handover_time, returned_time
         FROM pantrybook_data.key_handover_logs
         WHERE booking_id = $1
         ORDER BY id DESC
         FOR UPDATE`,
        [bookingId],
      );
      if (existingLogs.rows.length) {
        throw new KeyActionError(409, "Riwayat serah terima untuk pemesanan ini sudah tercatat");
      }

      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");

      const note = JSON.stringify({
        action: "pickup",
        identity_and_booking_code_verified: true,
        actual_handover_time: now.toISOString(),
      });
      const handoverTime = now;
      const allocated = await client.query(
        `UPDATE pantrybook_data.booking_key_allocations
         SET status = 'borrowed', handed_over_by = $1, handed_over_at = $2
         WHERE booking_id = $3 AND status = 'reserved'
         RETURNING key_id`,
        [adminAppUserId, handoverTime.toISOString(), bookingId],
      );
      if (!allocated.rows.length) throw new KeyActionError(409, "Alokasi kunci berubah; muat ulang sebelum mencoba kembali");
      const inserted = await client.query(
        `INSERT INTO pantrybook_data.key_handover_logs
           (booking_id, key_id, handed_over_by, received_by, handover_time, condition_before, notes)
         VALUES ($1, $2, $3, $4, $5, 'Kunci diserahkan dalam kondisi diperiksa admin.', $6)
         RETURNING id, handover_time`,
        [bookingId, key.rows[0].id, adminAppUserId, booking.user_id, handoverTime.toISOString(), note],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'key_handover.pickup', 'key_handover_log', $2, $3)`,
        [adminAppUserId, String(inserted.rows[0].id), `Pengambilan kunci untuk booking ${booking.booking_code} dicatat.`],
      );
      await client.query(
        `INSERT INTO pantrybook_data.user_notifications
           (user_id, booking_id, notification_type, title, message)
         VALUES ($1, $2, 'key_handed_over', 'Kunci telah diserahkan', $3)`,
        [booking.user_id, bookingId, `Kunci ${key.rows[0].key_code} untuk pemesanan ${booking.booking_code} telah diserahkan oleh admin.`],
      );
      await client.query("COMMIT");
      transaction.started = false;
      return res.status(201).json({
        keyHandover: {
          id: inserted.rows[0].id,
          bookingId,
          status: "borrowed",
          handoverTime: inserted.rows[0].handover_time,
          keyId: key.rows[0].id,
          keyCode: key.rows[0].key_code,
          handedOverBy: adminAppUserId,
          receivedBy: booking.user_id,
        },
      });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/admin/keys/:bookingId/return", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const bookingId = parseBookingId(req.params.bookingId);
    if (!bookingId) return res.status(400).json({ error: "ID pemesanan tidak valid" });
    const checklist = validateReturnRequest(req.body);
    if (checklist.error) return res.status(400).json({ error: checklist.error });

    const client = await pool.connect();
    const transaction = { started: false };
    try {
      await client.query("BEGIN");
      transaction.started = true;
      const booking = await lockBooking(client, bookingId);
      if (!booking) throw new KeyActionError(404, "Pemesanan tidak ditemukan");
      if (booking.status === "completed") {
        throw new KeyActionError(409, "Pengembalian kunci untuk pemesanan ini sudah diverifikasi sebelumnya");
      }
      if (!["awaiting_key_return", "awaiting_sop_review"].includes(booking.status)) {
        throw new KeyActionError(409, "Pengembalian kunci hanya dapat diverifikasi setelah mahasiswa mengirim checklist SOP");
      }

      const activeLogs = await client.query(
        `SELECT id, handover_time, returned_time, notes
         FROM pantrybook_data.key_handover_logs
         WHERE booking_id = $1 AND returned_time IS NULL
         ORDER BY id DESC
         FOR UPDATE`,
        [bookingId],
      );
      if (!activeLogs.rows.length) {
        throw new KeyActionError(409, "Belum ada catatan pengambilan aktif untuk pemesanan ini");
      }
      if (activeLogs.rows.length !== 1 || !activeLogs.rows[0].handover_time) {
        throw new KeyActionError(409, "Riwayat kunci perlu diperiksa pengurus sebelum diproses");
      }
      const allocation = await client.query(
        `SELECT booking_id, key_id, status
         FROM pantrybook_data.booking_key_allocations
         WHERE booking_id = $1
         FOR UPDATE`,
        [bookingId],
      );
      if (!allocation.rows.length || allocation.rows[0].status !== "return_pending") {
        throw new KeyActionError(409, "Alokasi kunci tidak sedang menunggu pengembalian");
      }
      const key = await client.query(
        `SELECT id, key_code, status
         FROM pantrybook_data.pantry_keys
         WHERE id = $1
         FOR UPDATE`,
        [allocation.rows[0].key_id],
      );
      if (!key.rows.length) throw new KeyActionError(409, "Inventaris kunci tidak ditemukan");

      const adminAppUserId = await resolveAdminAppUserId(client, req.session.user.id);
      if (!adminAppUserId) throw new KeyActionError(403, "Profil admin tidak ditemukan");

      const returnedAt = new Date();
      if (booking.status === "awaiting_sop_review") {
        await client.query(
          `UPDATE pantrybook_data.booking_sop_submissions
           SET review_status = 'approved',
               reviewed_by = $1,
               reviewed_at = $2,
               inspection_confirmed = true,
               review_note = COALESCE(review_note, 'Diverifikasi bersamaan dengan pengembalian kunci.')
           WHERE booking_id = $3 AND review_status = 'pending'`,
          [adminAppUserId, returnedAt.toISOString(), bookingId],
        );
      }
      const lateMinutes = calculateLateMinutes(booking.booking_date, booking.end_time, returnedAt);
      if (lateMinutes === null) throw new Error("Tanggal atau waktu sesi pada pemesanan tidak valid");
      const inspection = {
        action: checklist.value.simplified ? "return_verified" : "return_inspection",
        identity_and_booking_code_verified: true,
        checklist: checklist.value.checklist,
        outcome: checklist.value.outcome,
        inspection_notes: checklist.value.notes,
        returned_at: returnedAt.toISOString(),
        late_minutes: lateMinutes,
      };
      const notes = [activeLogs.rows[0].notes, JSON.stringify(inspection)]
        .filter((value) => typeof value === "string" && value.trim())
        .join("\n");
      const conditionAfter = checklist.value.outcome === "lost"
        ? `Kunci hilang; catatan admin: ${checklist.value.notes}`
        : checklist.value.outcome === "damaged"
          ? `Kunci diterima dalam kondisi rusak; catatan admin: ${checklist.value.notes}`
          : checklist.value.simplified
            ? "Kunci telah diterima dan diverifikasi pengembaliannya oleh admin."
            : `Kunci diterima; kompor ${checklist.value.checklist.stove_off ? "mati" : "belum mati"}; bak cuci ${checklist.value.checklist.sink_clean ? "bersih" : "perlu dibersihkan"}; sampah ${checklist.value.checklist.trash_disposed ? "dibuang" : "belum dibuang"}.`;
      const updated = await client.query(
        `UPDATE pantrybook_data.key_handover_logs
         SET returned_time = $1,
             return_received_by = $2,
             condition_after = $3,
             notes = $4,
             return_outcome = $5,
             updated_at = $1
         WHERE id = $6 AND returned_time IS NULL
         RETURNING id, handover_time, returned_time, return_received_by,
                   condition_after, notes, return_outcome`,
        [returnedAt.toISOString(), adminAppUserId, conditionAfter, notes, checklist.value.outcome, activeLogs.rows[0].id],
      );
      if (!updated.rows.length) throw new KeyActionError(409, "Pengembalian sudah dicatat oleh admin lain");
      const allocationStatus = checklist.value.outcome === "returned"
        ? "returned"
        : checklist.value.outcome;
      const resolved = await client.query(
        `UPDATE pantrybook_data.booking_key_allocations
         SET status = $1, return_outcome = $2, notes = $3,
             resolved_by = $4, resolved_at = $5
         WHERE booking_id = $6 AND status = 'return_pending'
         RETURNING key_id`,
        [
          allocationStatus,
          checklist.value.outcome,
          checklist.value.notes || null,
          adminAppUserId,
          returnedAt.toISOString(),
          bookingId,
        ],
      );
      if (!resolved.rows.length) throw new KeyActionError(409, "Status alokasi berubah; muat ulang sebelum mencoba kembali");
      const inventoryStatus = checklist.value.outcome === "returned" ? "available" : "unavailable";
      await client.query(
        `UPDATE pantrybook_data.pantry_keys
         SET status = $1,
             notes = CASE WHEN $1 = 'available' THEN NULL ELSE $2 END,
             updated_at = $3
         WHERE id = $4`,
        [inventoryStatus, checklist.value.notes || `Kunci ${checklist.value.outcome}`, returnedAt.toISOString(), key.rows[0].id],
      );
      const completedBooking = await client.query(
        `UPDATE pantrybook_data.bookings
         SET status = 'completed', status_changed_by = $1, updated_at = $2
         WHERE id = $3 AND status IN ('awaiting_key_return', 'awaiting_sop_review')
         RETURNING id`,
        [adminAppUserId, returnedAt.toISOString(), bookingId],
      );
      if (!completedBooking.rows.length) throw new KeyActionError(409, "Status pemesanan berubah sebelum penyelesaian");
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'key_handover.return', 'key_handover_log', $2, $3)`,
        [
          adminAppUserId,
          String(updated.rows[0].id),
          `Pengembalian kunci untuk booking ${booking.booking_code} dicatat; keterlambatan ${lateMinutes} menit.`,
        ],
      );
      const notificationType = checklist.value.outcome === "returned" ? "key_returned" : "key_issue";
      const notificationTitle = checklist.value.outcome === "returned" ? "Kunci berhasil dikembalikan" : "Ada masalah pada kunci";
      const notificationMessage = checklist.value.outcome === "returned"
        ? `Kunci ${key.rows[0].key_code} untuk pemesanan ${booking.booking_code} telah diterima. Pemesanan selesai.`
        : `Kunci ${key.rows[0].key_code} tercatat ${checklist.value.outcome === "lost" ? "hilang" : "rusak"}. Catatan admin: ${checklist.value.notes}`;
      await client.query(
        `INSERT INTO pantrybook_data.user_notifications
           (user_id, booking_id, notification_type, title, message)
         VALUES ($1, $2, $3, $4, $5)`,
        [booking.user_id, bookingId, notificationType, notificationTitle, notificationMessage],
      );
      await client.query(
        `INSERT INTO pantrybook_data.user_notifications
           (user_id, booking_id, notification_type, title, message)
         VALUES ($1, $2, 'booking_completed', 'Pemesanan selesai', $3)`,
        [booking.user_id, bookingId, `Pemesanan ${booking.booking_code} telah selesai setelah pemeriksaan admin.`],
      );

      await client.query("COMMIT");
      transaction.started = false;
      return res.json({
        keyHandover: {
          id: updated.rows[0].id,
          bookingId,
          status: checklist.value.outcome,
          bookingStatus: "completed",
          keyStatus: inventoryStatus,
          handoverTime: updated.rows[0].handover_time,
          returnedTime: updated.rows[0].returned_time,
          returnReceivedBy: adminAppUserId,
          conditionAfter: updated.rows[0].condition_after,
          returnOutcome: updated.rows[0].return_outcome,
          lateMinutes,
        },
      });
    } catch (error) {
      await rollback(client, transaction);
      if (error instanceof KeyActionError) return res.status(error.status).json({ error: error.message });
      throw error;
    } finally {
      client.release();
    }
  }));
}

module.exports = {
  CHECKLIST_FIELDS,
  KeyActionError,
  PAGE_SIZE,
  allocateKeyForBooking,
  calculateLateMinutes,
  isPickupAllowed,
  loadKeyHandoverPage,
  parseBookingId,
  registerKeyHandoverRoutes,
  resolveKeyListQuery,
  timeToSeconds,
  validatePickupConfirmation,
  validateReturnChecklist,
  validateReturnRequest,
};
