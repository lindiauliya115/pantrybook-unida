const {
  sessionLabelForBooking,
  todayInJakarta,
} = require("../../schedule");
const { resolveFinancePeriod } = require("../financial-transactions/routes");
const {
  calculateLateMinutes,
  timeToSeconds,
} = require("../key-handover/routes");

const FOLLOW_UP_LIMIT = 8;
const UPCOMING_LIMIT = 6;
const SEARCH_LIMIT = 8;

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function jakartaTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.hour}:${values.minute}:${values.second}`;
}

function dashboardContext(now = new Date()) {
  const today = todayInJakarta(now);
  const week = resolveFinancePeriod({ period: "week" }, today);
  if (!week) throw new Error("Periode minggu berjalan tidak dapat ditentukan");
  return { today, currentTime: jakartaTime(now), week };
}

function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sessionIsActive(booking, today, currentTime) {
  const nowSeconds = timeToSeconds(currentTime);
  const startSeconds = timeToSeconds(booking.start_time);
  const endSeconds = timeToSeconds(booking.end_time);
  return booking.booking_date === today
    && booking.booking_status === "approved"
    && nowSeconds !== null
    && startSeconds !== null
    && endSeconds !== null
    && startSeconds <= nowSeconds
    && nowSeconds < endSeconds;
}

function followUpPriority(booking, today) {
  if (booking.key_status === "borrowed" && booking.late_minutes > 0) return 0;
  if (booking.key_status === "return_pending" && booking.late_minutes > 0) return 0;
  if (booking.key_status === "borrowed" && booking.is_session_active) return 1;
  if (booking.attention_type === "sop_pending") return 2;
  if (booking.key_status === "return_pending") return 3;
  if (booking.key_status === "borrowed") return 3;
  if (booking.is_session_active) return 4;
  if (booking.booking_date === today) return 5;
  return 6;
}

function mapDashboardBooking(row, context, now) {
  const keyStatus = row.returned_time || row.allocation_status === "returned"
    ? "returned"
    : row.allocation_status === "damaged" || row.allocation_status === "lost"
      ? row.allocation_status
      : row.allocation_status === "return_pending"
        ? "return_pending"
        : row.handover_time || row.allocation_status === "borrowed"
          ? "borrowed"
          : row.allocation_status === "reserved" ? "not_picked_up" : "not_allocated";
  const lateMinutes = keyStatus === "borrowed" || keyStatus === "returned"
    ? calculateLateMinutes(row.booking_date, row.end_time, row.returned_time || now)
    : 0;
  const booking = {
    ...row,
    key_status: keyStatus,
    late_minutes: lateMinutes ?? 0,
    session_label: sessionLabelForBooking(row.start_time, row.end_time),
  };
  booking.is_session_active = sessionIsActive(booking, context.today, context.currentTime);
  return booking;
}

async function buildAdminDashboard(pool, now = new Date()) {
  const context = dashboardContext(now);
  const dateValues = [context.today, context.currentTime];
  const weekValues = [context.week.from, context.today];
  const [metricsResult, locationsResult, followUpsResult, upcomingResult, financeResult, expenseResult] = await Promise.all([
    pool.query(
      `SELECT
         (SELECT COUNT(*)::int
          FROM pantrybook_data.bookings b
          WHERE b.booking_date = $1::date
            AND b.status = 'approved'
            AND b.deleted_at IS NULL
            AND b.start_time <= $2::time
            AND b.end_time > $2::time) AS active_sessions,
         (SELECT COUNT(*)::int
          FROM pantrybook_data.bookings b
          JOIN pantrybook_data.booking_key_allocations ka ON ka.booking_id = b.id
          WHERE b.status = 'approved'
            AND b.deleted_at IS NULL
            AND ka.status = 'reserved'
            AND (b.booking_date > $1::date
                 OR (b.booking_date = $1::date AND b.end_time > $2::time))
            AND NOT EXISTS (
              SELECT 1
              FROM pantrybook_data.key_handover_logs kh
              WHERE kh.booking_id = b.id AND kh.handover_time IS NOT NULL
            )) AS pending_key_pickups,
         (SELECT COUNT(*)::int
          FROM pantrybook_data.booking_sop_submissions sub
          JOIN pantrybook_data.bookings b ON b.id = sub.booking_id
          WHERE sub.review_status = 'pending'
            AND b.status = 'awaiting_sop_review'
            AND b.deleted_at IS NULL) AS pending_sop_verification,
         (SELECT COUNT(*)::int
          FROM pantrybook_data.booking_key_allocations ka
          JOIN pantrybook_data.bookings b ON b.id = ka.booking_id
          WHERE ka.status = 'return_pending'
            AND b.status IN ('awaiting_sop_review', 'awaiting_key_return')
            AND b.deleted_at IS NULL
            AND EXISTS (
              SELECT 1
              FROM pantrybook_data.key_handover_logs kh
              WHERE kh.booking_id = b.id
                AND kh.key_id = ka.key_id
                AND kh.handover_time IS NOT NULL
                AND kh.returned_time IS NULL
                AND kh.archived_at IS NULL
            )) AS pending_key_returns`,
      dateValues,
    ),
    pool.query(
      `SELECT p.id, p.name, p.is_active,
              COUNT(b.id)::int AS active_sessions
       FROM pantrybook_data.pantry_locations p
       LEFT JOIN pantrybook_data.bookings b
         ON b.pantry_location_id = p.id
        AND b.booking_date = $1::date
        AND b.status = 'approved'
        AND b.start_time <= $2::time
        AND b.end_time > $2::time
        AND b.deleted_at IS NULL
       GROUP BY p.id, p.name, p.is_active
       ORDER BY p.name, p.id`,
      dateValues,
    ),
    pool.query(
      `WITH latest_key_logs AS (
         SELECT DISTINCT ON (booking_id)
                booking_id, key_id, handover_time, returned_time
         FROM pantrybook_data.key_handover_logs
         WHERE archived_at IS NULL
         ORDER BY booking_id, id DESC
       )
       SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
              b.start_time::text AS start_time, b.end_time::text AS end_time,
              b.status AS booking_status, ka.status AS allocation_status,
              u.full_name AS student_name, u.nim, u.dormitory_name, u.room_number,
              p.name AS pantry_name, s.stove_name, s.stove_number,
              kh.handover_time, kh.returned_time,
              (sub.id IS NOT NULL) AS sop_pending,
              CASE
                WHEN sub.id IS NOT NULL THEN 'sop_pending'
                WHEN ka.status = 'return_pending' THEN 'key_return_pending'
                WHEN ka.status = 'borrowed' THEN 'key_borrowed'
                ELSE 'key_not_picked_up'
              END AS attention_type
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.app_users u ON u.id = b.user_id
       JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
       JOIN pantrybook_data.stove_units s
         ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
       LEFT JOIN pantrybook_data.booking_key_allocations ka ON ka.booking_id = b.id
       LEFT JOIN latest_key_logs kh ON kh.booking_id = b.id
       LEFT JOIN LATERAL (
         SELECT id
         FROM pantrybook_data.booking_sop_submissions
         WHERE booking_id = b.id AND review_status = 'pending'
         LIMIT 1
       ) sub ON true
       WHERE b.deleted_at IS NULL
         AND (
           (b.status = 'approved'
            AND b.booking_date = $1::date
            AND b.end_time > $2::time
            AND ka.status = 'reserved'
            AND NOT EXISTS (
              SELECT 1 FROM pantrybook_data.key_handover_logs handed
              WHERE handed.booking_id = b.id AND handed.handover_time IS NOT NULL
            ))
           OR (b.status = 'approved'
               AND ka.status IN ('borrowed', 'return_pending')
               AND kh.handover_time IS NOT NULL AND kh.returned_time IS NULL)
           OR (b.status = 'awaiting_sop_review' AND sub.id IS NOT NULL)
           OR (b.status = 'awaiting_key_return'
               AND ka.status = 'return_pending'
               AND kh.handover_time IS NOT NULL AND kh.returned_time IS NULL)
         )
       ORDER BY CASE
         WHEN ka.status = 'return_pending' THEN 0
         WHEN sub.id IS NOT NULL THEN 1
         WHEN ka.status = 'borrowed' THEN 2
         ELSE 3
       END, b.booking_date, b.start_time, b.id
       LIMIT 40`,
      dateValues,
    ),
    pool.query(
      `WITH latest_key_logs AS (
         SELECT DISTINCT ON (booking_id)
                booking_id, handover_time, returned_time
         FROM pantrybook_data.key_handover_logs
         WHERE archived_at IS NULL
         ORDER BY booking_id, id DESC
       )
       SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
              b.start_time::text AS start_time, b.end_time::text AS end_time,
              b.status AS booking_status, ka.status AS allocation_status,
              u.full_name AS student_name, u.nim, u.room_number,
              p.name AS pantry_name, s.stove_name, s.stove_number,
              kh.handover_time, kh.returned_time
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.app_users u ON u.id = b.user_id
       JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
       JOIN pantrybook_data.stove_units s
         ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
       LEFT JOIN pantrybook_data.booking_key_allocations ka ON ka.booking_id = b.id
       LEFT JOIN latest_key_logs kh ON kh.booking_id = b.id
       WHERE b.status = 'approved'
         AND b.deleted_at IS NULL
         AND (b.booking_date > $1::date
              OR (b.booking_date = $1::date AND b.end_time > $2::time))
       ORDER BY CASE
                  WHEN b.booking_date = $1::date
                   AND b.start_time <= $2::time AND b.end_time > $2::time THEN 0
                  ELSE 1
                END, b.booking_date, b.start_time, b.id
       LIMIT $3`,
      [context.today, context.currentTime, UPCOMING_LIMIT],
    ),
    pool.query(
      `SELECT
         COALESCE(SUM(
           CASE WHEN transaction_type = 'donation' THEN amount ELSE -amount END
         ), 0)::text AS cash_balance,
         COALESCE(SUM(amount) FILTER (
           WHERE transaction_type = 'donation'
             AND transaction_date BETWEEN $1::date AND $2::date
         ), 0)::text AS weekly_donations
       FROM pantrybook_data.financial_transactions`,
      weekValues,
    ),
    pool.query(
      `SELECT ft.amount::text AS amount, ft.category,
              ft.transaction_date::text AS transaction_date,
              p.name AS pantry_name
       FROM pantrybook_data.financial_transactions ft
       LEFT JOIN pantrybook_data.pantry_locations p ON p.id = ft.pantry_location_id
       WHERE ft.transaction_type = 'expense'
       ORDER BY ft.transaction_date DESC, ft.created_at DESC, ft.id DESC
       LIMIT 1`,
    ),
  ]);

  const metrics = metricsResult.rows[0] || {};
  const locations = locationsResult.rows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    isActive: row.is_active === true,
    activeSessions: numberValue(row.active_sessions),
  }));
  const activeLocations = locations.filter((location) => location.isActive);
  const upcomingBookings = upcomingResult.rows.map((row) => mapDashboardBooking(row, context, now));
  const followUps = followUpsResult.rows
    .map((row) => {
      const booking = mapDashboardBooking(row, context, now);
      booking.attention_type = row.attention_type;
      booking.sop_pending = row.sop_pending === true;
      booking.priority = followUpPriority(booking, context.today);
      return booking;
    })
    .sort((left, right) => left.priority - right.priority
      || left.booking_date.localeCompare(right.booking_date)
      || left.start_time.localeCompare(right.start_time))
    .slice(0, FOLLOW_UP_LIMIT);
  const summaryRow = financeResult.rows[0] || {};
  const pendingKeyReturns = numberValue(metrics.pending_key_returns);
  const pendingSopVerification = numberValue(metrics.pending_sop_verification);
  const pendingVerificationCount = pendingSopVerification + pendingKeyReturns;
  const latestExpense = expenseResult.rows[0] || null;

  return {
    generatedAt: now.toISOString(),
    today: context.today,
    currentTime: context.currentTime,
    summary: {
      activeSessions: numberValue(metrics.active_sessions),
      pendingKeyPickups: numberValue(metrics.pending_key_pickups),
      pendingVerification: pendingVerificationCount,
      pendingSopVerification,
      pendingKeyReturns,
      cashBalance: summaryRow.cash_balance || "0",
      weeklyDonations: summaryRow.weekly_donations || "0",
    },
    locations,
    activeLocationCount: activeLocations.length,
    totalLocationCount: locations.length,
    activeSessionDistribution: locations.map(({ name, activeSessions }) => ({ name, activeSessions })),
    followUps,
    upcomingBookings,
    latestExpense,
    week: { from: context.week.from, to: context.today },
  };
}

function parseSearchQuery(query) {
  const search = query.q === undefined ? "" : query.q;
  if (typeof search !== "string" || search.length > 100) {
    return { error: "Pencarian maksimal 100 karakter" };
  }
  const value = search.trim();
  if (value.length < 2) return { error: "Masukkan minimal 2 karakter untuk mencari" };
  return { value };
}

async function searchDashboardBookings(pool, search, today) {
  const result = await pool.query(
    `WITH latest_key_logs AS (
       SELECT DISTINCT ON (booking_id)
              booking_id, handover_time, returned_time
       FROM pantrybook_data.key_handover_logs
       ORDER BY booking_id, id DESC
     )
     SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
            b.start_time::text AS start_time, b.end_time::text AS end_time,
            b.status AS booking_status,
            u.full_name AS student_name, u.nim, u.room_number,
            p.name AS pantry_name, s.stove_name, s.stove_number,
            kh.handover_time, kh.returned_time,
            CASE
              WHEN kh.returned_time IS NOT NULL THEN 'returned'
              WHEN kh.handover_time IS NOT NULL THEN 'borrowed'
              ELSE 'not_picked_up'
            END AS key_status
     FROM pantrybook_data.bookings b
     JOIN pantrybook_data.app_users u ON u.id = b.user_id
     JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
     JOIN pantrybook_data.stove_units s
       ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
     LEFT JOIN latest_key_logs kh ON kh.booking_id = b.id
     WHERE b.deleted_at IS NULL
       AND (
       b.status IN ('approved', 'completed')
       OR (kh.handover_time IS NOT NULL AND kh.returned_time IS NULL)
     )
       AND (strpos(lower(COALESCE(u.full_name, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(u.nim, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(b.booking_code, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(s.stove_name, '')), lower($1)) > 0
         OR strpos(lower(s.stove_number::text), lower($1)) > 0)
     ORDER BY (b.booking_date >= $2::date) DESC, b.booking_date, b.start_time
     LIMIT $3`,
    [search, today, SEARCH_LIMIT],
  );
  return result.rows.map((row) => ({
    ...row,
    session_label: sessionLabelForBooking(row.start_time, row.end_time),
  }));
}

function registerAdminDashboardRoutes(app, {
  pool,
  requireDatabaseReady,
  authenticateAdmin,
  requireAdmin,
  dashboardViewPath,
  operationalViewPath,
}) {
  app.get("/admin", authenticateAdmin, requireAdmin, (_req, res) => {
    res.sendFile(dashboardViewPath);
  });

  app.get("/admin/operasional", authenticateAdmin, requireAdmin, (_req, res) => {
    res.sendFile(operationalViewPath);
  });

  app.get("/api/admin/dashboard", authenticateAdmin, requireAdmin, asyncRoute(async (_req, res) => {
    await requireDatabaseReady();
    res.set("Cache-Control", "no-store");
    return res.json({ dashboard: await buildAdminDashboard(pool) });
  }));

  app.get("/api/admin/dashboard/search", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const query = parseSearchQuery(req.query);
    if (query.error) return res.status(400).json({ error: query.error });
    const today = todayInJakarta();
    return res.json({
      matches: await searchDashboardBookings(pool, query.value, today),
      today,
    });
  }));
}

module.exports = {
  FOLLOW_UP_LIMIT,
  SEARCH_LIMIT,
  UPCOMING_LIMIT,
  buildAdminDashboard,
  dashboardContext,
  parseSearchQuery,
  registerAdminDashboardRoutes,
  searchDashboardBookings,
  sessionIsActive,
};
