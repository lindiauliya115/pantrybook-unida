const {
  parseJakartaDate,
  todayInJakarta,
} = require("../../schedule");

const REPORT_VERSION = "1.0";

function firstOfMonth(date) {
  return `${date.slice(0, 7)}-01`;
}

function addDays(date, days) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function lastOfMonth(date) {
  const first = new Date(`${firstOfMonth(date)}T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + 1);
  first.setUTCDate(0);
  return first.toISOString().slice(0, 10);
}

function resolveReportPeriod(query = {}, today = todayInJakarta()) {
  const selected = query.period === undefined ? "month" : query.period;
  if (typeof selected !== "string") return null;

  if (selected === "month") {
    return { period: selected, from: firstOfMonth(today), to: lastOfMonth(today) };
  }
  if (selected === "previous-month") {
    const previousEnd = addDays(firstOfMonth(today), -1);
    return { period: selected, from: firstOfMonth(previousEnd), to: previousEnd };
  }
  if (selected === "year") {
    return { period: selected, from: `${today.slice(0, 4)}-01-01`, to: today };
  }
  if (selected === "custom") {
    const from = parseJakartaDate(query.from);
    const to = parseJakartaDate(query.to);
    if (!from || !to || from > to) return null;
    return { period: selected, from, to };
  }
  return null;
}

function reportPeriodLabel(period) {
  const labels = {
    month: "Bulan ini",
    "previous-month": "Bulan sebelumnya",
    year: "Tahun ini hingga hari ini",
    custom: "Rentang tanggal khusus",
  };
  return labels[period] || "Periode laporan";
}

function reportSopNote(usage) {
  if (usage.activeSopTemplates === 0) {
    return "Belum ada template SOP aktif; kepatuhan SOP tidak dapat dihitung.";
  }
  if (usage.completedSessions === 0) {
    return "Belum ada sesi berstatus selesai pada periode ini untuk dinilai terhadap checklist SOP.";
  }
  if (usage.completedSessionsWithoutFullSop > 0) {
    return `${usage.completedSessionsWithoutFullSop} dari ${usage.completedSessions} sesi selesai belum memiliki seluruh checklist SOP aktif yang tercatat lengkap.`;
  }
  return `Seluruh ${usage.completedSessions} sesi berstatus selesai memiliki checklist SOP aktif yang lengkap.`;
}

async function buildReport(pool, period, generatedAt = new Date()) {
  const parameters = [period.from, period.to];
  const [usageResult, locationsResult, financeResult, expenseCategoriesResult] = await Promise.all([
    pool.query(
      `WITH active_template_count AS (
         SELECT COUNT(*)::int AS total
         FROM pantrybook_data.sop_checklist_templates
         WHERE is_active = true
       ),
       booking_metrics AS (
         SELECT b.id, b.status, b.pantry_location_id,
                COUNT(sc.id) FILTER (
                  WHERE t.is_active = true AND sc.is_completed = true
                )::int AS completed_sop_items,
                COUNT(sc.id) FILTER (WHERE t.is_active = true)::int AS recorded_sop_items
         FROM pantrybook_data.bookings b
         LEFT JOIN pantrybook_data.booking_sop_checks sc ON sc.booking_id = b.id
         LEFT JOIN pantrybook_data.sop_checklist_templates t ON t.id = sc.sop_template_id
         WHERE b.booking_date BETWEEN $1::date AND $2::date
           AND b.deleted_at IS NULL
         GROUP BY b.id
       )
       SELECT
         COUNT(*) FILTER (WHERE status IN ('approved', 'completed'))::int AS valid_reservations,
         COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_sessions,
         COUNT(*) FILTER (
           WHERE status = 'completed'
             AND active_template_count.total > 0
             AND completed_sop_items = active_template_count.total
         )::int AS completed_sop_sessions,
         COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_sessions,
         COUNT(*) FILTER (WHERE status = 'approved')::int AS scheduled_sessions,
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_sessions,
         COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_sessions,
         COUNT(*) FILTER (
           WHERE status = 'completed'
             AND (
               active_template_count.total = 0
               OR completed_sop_items < active_template_count.total
             )
         )::int AS completed_sessions_without_full_sop,
         active_template_count.total AS active_sop_templates
       FROM active_template_count
       LEFT JOIN booking_metrics ON true
       GROUP BY active_template_count.total`,
      parameters,
    ),
    pool.query(
      `SELECT p.id AS pantry_location_id, p.name AS pantry_name,
              COUNT(b.id)::int AS reservation_count
       FROM pantrybook_data.pantry_locations p
       LEFT JOIN pantrybook_data.bookings b
         ON b.pantry_location_id = p.id
        AND b.booking_date BETWEEN $1::date AND $2::date
        AND b.status IN ('approved', 'completed')
       GROUP BY p.id, p.name
       ORDER BY p.name, p.id`,
      parameters,
    ),
    pool.query(
      `SELECT
         COALESCE(SUM(amount) FILTER (
           WHERE transaction_type = 'donation'
             AND transaction_date BETWEEN $1::date AND $2::date
         ), 0)::text AS period_income,
         COALESCE(SUM(amount) FILTER (
           WHERE transaction_type = 'expense'
             AND transaction_date BETWEEN $1::date AND $2::date
         ), 0)::text AS period_expenses,
         COALESCE(SUM(
           CASE WHEN transaction_type = 'donation' THEN amount ELSE -amount END
         ) FILTER (WHERE transaction_date <= $2::date), 0)::text AS closing_balance
       FROM pantrybook_data.financial_transactions`,
      parameters,
    ),
    pool.query(
      `WITH category_totals AS (
         SELECT COALESCE(NULLIF(BTRIM(category), ''), 'Belum dikategorikan') AS category,
                SUM(amount) AS amount
         FROM pantrybook_data.financial_transactions
         WHERE transaction_type = 'expense'
           AND transaction_date BETWEEN $1::date AND $2::date
         GROUP BY COALESCE(NULLIF(BTRIM(category), ''), 'Belum dikategorikan')
       ),
       period_total AS (
         SELECT COALESCE(SUM(amount), 0) AS amount
         FROM category_totals
       )
       SELECT category_totals.category, category_totals.amount::text AS amount,
              CASE WHEN period_total.amount > 0
                THEN ROUND(category_totals.amount * 100 / NULLIF(period_total.amount, 0), 1)::text
                ELSE NULL
              END AS percentage
       FROM category_totals
       CROSS JOIN period_total
       ORDER BY category_totals.amount DESC, category_totals.category`,
      parameters,
    ),
  ]);

  const usageRow = usageResult.rows[0] || {};
  const usage = {
    totalReservations: Number(usageRow.valid_reservations) || 0,
    completedSessions: Number(usageRow.completed_sessions) || 0,
    completedSopSessions: Number(usageRow.completed_sop_sessions) || 0,
    completedSessionsWithoutFullSop: Number(usageRow.completed_sessions_without_full_sop) || 0,
    cancelledSessions: Number(usageRow.cancelled_sessions) || 0,
    scheduledSessions: Number(usageRow.scheduled_sessions) || 0,
    pendingSessions: Number(usageRow.pending_sessions) || 0,
    rejectedSessions: Number(usageRow.rejected_sessions) || 0,
    activeSopTemplates: Number(usageRow.active_sop_templates) || 0,
  };
  usage.sopNote = reportSopNote(usage);

  const distribution = locationsResult.rows.map((row) => {
    const count = Number(row.reservation_count) || 0;
    return {
      pantryLocationId: Number(row.pantry_location_id),
      pantryName: row.pantry_name,
      reservationCount: count,
      percentage: usage.totalReservations > 0
        ? Number(((count / usage.totalReservations) * 100).toFixed(1))
        : null,
    };
  });

  return {
    period: {
      ...period,
      label: reportPeriodLabel(period.period),
    },
    generatedAt: generatedAt.toISOString(),
    version: REPORT_VERSION,
    usage: {
      ...usage,
      distribution,
    },
    finance: {
      periodIncome: financeResult.rows[0]?.period_income || "0",
      periodExpenses: financeResult.rows[0]?.period_expenses || "0",
      closingBalance: financeResult.rows[0]?.closing_balance || "0",
      expenseCategories: expenseCategoriesResult.rows.map((row) => ({
        category: row.category,
        amount: row.amount,
        percentage: row.percentage === null ? null : Number(row.percentage),
      })),
    },
  };
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safeText = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function csvAmount(value) {
  const match = /^(-?\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? "0"));
  if (!match) return "0,00";
  return `${match[1]},${(match[2] || "").padEnd(2, "0")}`;
}

function csvPercentage(value) {
  return value === null || value === undefined
    ? csvCell("Belum ada data")
    : `${String(value).replace(".", ",")}%`;
}

function formatReportDate(value) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(`${value}T12:00:00+07:00`));
}

function formatReportTimestamp(value) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function adminReportCsv(report) {
  const textRow = (values) => values.map(csvCell).join(";");
  const rows = [
    textRow(["PantryBook UNIDA", "Laporan Penggunaan Pantry dan Keuangan"]),
    textRow(["Institusi", "PantryBook UNIDA · Kampus Putri Mantingan"]),
    textRow(["Periode", `${formatReportDate(report.period.from)} – ${formatReportDate(report.period.to)}`]),
    textRow(["Dibuat pada", `${formatReportTimestamp(report.generatedAt)} WIB`]),
    "",
    textRow(["Ringkasan Penggunaan Pantry", "Nilai"]),
    textRow(["Total reservasi valid (disetujui/selesai)", report.usage.totalReservations]),
    textRow(["Sesi selesai dengan SOP lengkap", report.usage.completedSopSessions]),
    textRow(["Sesi dibatalkan", report.usage.cancelledSessions]),
    textRow(["Sesi disetujui/terjadwal", report.usage.scheduledSessions]),
    textRow(["Menunggu persetujuan (dikecualikan)", report.usage.pendingSessions]),
    textRow(["Ditolak (dikecualikan)", report.usage.rejectedSessions]),
    textRow(["Catatan data SOP", report.usage.sopNote]),
    "",
    textRow(["Distribusi Penggunaan Lokasi", "Reservasi", "Persentase"]),
    ...report.usage.distribution.map((location) => [
      csvCell(location.pantryName),
      String(location.reservationCount),
      csvPercentage(location.percentage),
    ].join(";")),
    "",
    textRow(["Ringkasan Keuangan", "Nominal (Rp)"]),
    `\"Total pemasukan pada periode\";${csvAmount(report.finance.periodIncome)}`,
    `\"Total pengeluaran pada periode\";${csvAmount(report.finance.periodExpenses)}`,
    `\"Saldo kas kumulatif sampai akhir periode\";${csvAmount(report.finance.closingBalance)}`,
    "",
    textRow(["Alokasi Pengeluaran", "Nominal (Rp)", "Persentase"]),
    ...report.finance.expenseCategories.map((category) => [
      csvCell(category.category),
      csvAmount(category.amount),
      csvPercentage(category.percentage),
    ].join(";")),
    textRow(["Catatan", "Saldo akhir adalah seluruh pemasukan dikurangi pengeluaran dengan tanggal sampai akhir periode."]),
    textRow(["Catatan", "Status booking mengikuti status terkini; satu booking dihitung sebagai satu sesi."]),
    textRow(["Catatan", "Data SOP dibandingkan dengan template aktif saat laporan dibuat; riwayat versi template tidak tersedia."]),
    textRow(["Versi laporan", report.version]),
  ];
  return `\uFEFFsep=;\r\n${rows.join("\r\n")}\r\n`;
}

function registerAdminReportRoutes(app, {
  pool,
  requireDatabaseReady,
  authenticateAdmin,
  requireAdmin,
  viewPath,
}) {
  app.get("/admin/reports", authenticateAdmin, requireAdmin, (_req, res) => {
    res.sendFile(viewPath);
  });

  app.get("/api/admin/reports", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const period = resolveReportPeriod(req.query);
    if (!period) {
      return res.status(400).json({ error: "Periode atau rentang tanggal laporan tidak valid" });
    }
    return res.json({ report: await buildReport(pool, period) });
  }));

  app.get("/api/admin/reports/export.csv", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const period = resolveReportPeriod(req.query);
    if (!period) {
      return res.status(400).json({ error: "Periode atau rentang tanggal laporan tidak valid" });
    }
    const report = await buildReport(pool, period);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="laporan-pantrybook-${period.from}-${period.to}.csv"`,
    );
    return res.send(adminReportCsv(report));
  }));
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

module.exports = {
  REPORT_VERSION,
  adminReportCsv,
  buildReport,
  registerAdminReportRoutes,
  reportPeriodLabel,
  resolveReportPeriod,
};
