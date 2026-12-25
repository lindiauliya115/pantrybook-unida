const {
  parseJakartaDate,
  todayInJakarta,
} = require("../../schedule");

const TRANSACTION_CATEGORIES = Object.freeze({
  donation: Object.freeze(["Pengambilan/Penghitungan Infak", "Koreksi Transaksi"]),
  expense: Object.freeze([
    "Pengeluaran Operasional",
    "Pembelian Gas LPG",
    "Perlengkapan Kebersihan Pantry",
    "Pengeluaran Lain",
    "Koreksi Transaksi",
  ]),
});
const TRANSACTION_TYPES = Object.freeze({
  donation: "Pemasukan",
  expense: "Pengeluaran",
});
const PAGE_SIZE = 10;

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function addDays(date, count) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

function dateMonthStart(date) {
  return `${date.slice(0, 7)}-01`;
}

function dateMonthEnd(date) {
  const value = new Date(`${dateMonthStart(date)}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + 1);
  value.setUTCDate(0);
  return value.toISOString().slice(0, 10);
}

function resolveFinancePeriod(query = {}, today = todayInJakarta()) {
  const period = query.period === undefined ? "month" : query.period;
  if (!["today", "week", "month", "custom"].includes(period)) return null;

  if (period === "today") return { period, from: today, to: today };
  if (period === "week") {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const daysSinceMonday = (weekday + 6) % 7;
    const from = addDays(today, -daysSinceMonday);
    return { period, from, to: addDays(from, 6) };
  }
  if (period === "month") {
    return { period, from: dateMonthStart(today), to: dateMonthEnd(today) };
  }

  const from = parseJakartaDate(query.from);
  const to = parseJakartaDate(query.to);
  if (!from || !to || from > to) return null;
  return { period, from, to };
}

function validateTransactionInput(body, today = todayInJakarta()) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Data transaksi tidak valid" };
  }
  const allowedFields = new Set([
    "transaction_type",
    "amount",
    "transaction_date",
    "description",
    "category",
    "pantry_location_id",
  ]);
  if (Object.keys(body).some((key) => !allowedFields.has(key))) {
    return { error: "Data transaksi memuat kolom yang tidak diizinkan" };
  }

  const transactionType = body.transaction_type;
  if (!Object.hasOwn(TRANSACTION_CATEGORIES, transactionType)) {
    return { error: "Jenis transaksi tidak valid" };
  }
  if (!TRANSACTION_CATEGORIES[transactionType].includes(body.category)) {
    return { error: "Kategori tidak sesuai dengan jenis transaksi" };
  }

  const transactionDate = parseJakartaDate(body.transaction_date);
  if (!transactionDate || transactionDate > today) {
    return { error: "Tanggal transaksi tidak valid atau berada di masa depan" };
  }

  const amountInput = typeof body.amount === "number" ? String(body.amount) : body.amount;
  if (typeof amountInput !== "string" || !/^\d{1,12}(?:[.,]\d{1,2})?$/.test(amountInput.trim())) {
    return { error: "Nominal harus berupa Rupiah positif dengan maksimal dua angka desimal" };
  }
  const amount = amountInput.trim().replace(",", ".");
  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return { error: "Nominal harus lebih besar dari nol" };
  }

  if (typeof body.description !== "string") {
    return { error: "Keterangan wajib diisi" };
  }
  const description = body.description.trim();
  if (!description || description.length > 500) {
    return { error: "Keterangan wajib diisi dan maksimal 500 karakter" };
  }

  let pantryLocationId = null;
  if (body.pantry_location_id !== undefined && body.pantry_location_id !== null && body.pantry_location_id !== "") {
    const value = String(body.pantry_location_id);
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
      return { error: "Lokasi pantry tidak valid" };
    }
    pantryLocationId = Number(value);
  }

  return {
    value: {
      transactionType,
      amount,
      transactionDate,
      description,
      category: body.category,
      pantryLocationId,
    },
  };
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safeText = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function csvAmount(value) {
  const [whole, fraction = ""] = String(value).split(".");
  return `${whole},${fraction.padEnd(2, "0").slice(0, 2)}`;
}

function financialTransactionsCsv(rows) {
  const header = [
    "Tanggal",
    "Jenis Transaksi",
    "Kategori",
    "Keterangan",
    "Lokasi Pantry",
    "Nominal (Rp)",
    "Tipe Pemasukan/Pengeluaran",
  ];
  const lines = rows.map((row) => {
    const typeLabel = TRANSACTION_TYPES[row.transaction_type] || row.transaction_type;
    return [
      csvCell(row.transaction_date),
      csvCell(`${typeLabel} - ${row.category}`),
      csvCell(row.category),
      csvCell(row.description),
      csvCell(row.pantry_name),
      csvAmount(row.amount),
      csvCell(typeLabel),
    ].join(";");
  });
  const content = [header.map(csvCell).join(";"), ...lines].join("\r\n");
  return `\uFEFFsep=;\r\n${content}\r\n`;
}

function registerFinancialTransactionRoutes(app, {
  pool,
  requireDatabaseReady,
  authenticateAdmin,
  requireAdmin,
  viewPath,
}) {
  app.get("/admin/finance", authenticateAdmin, requireAdmin, (_req, res) => {
    res.sendFile(viewPath);
  });

  app.get("/api/admin/finance", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const period = resolveFinancePeriod(req.query);
    if (!period) {
      return res.status(400).json({ error: "Periode atau rentang tanggal tidak valid" });
    }
    const pageText = req.query.page === undefined ? "1" : req.query.page;
    if (typeof pageText !== "string" || !/^[1-9]\d*$/.test(pageText) || Number(pageText) > 1000000) {
      return res.status(400).json({ error: "Nomor halaman tidak valid" });
    }
    const page = Number(pageText);
    const offset = (page - 1) * PAGE_SIZE;
    const [transactionsResult, countResult, summaryResult, locationsResult] = await Promise.all([
      pool.query(
        `SELECT ft.id, ft.transaction_type, ft.amount::text AS amount,
                ft.transaction_date::text AS transaction_date,
                ft.description, ft.category, ft.pantry_location_id,
                p.name AS pantry_name
         FROM pantrybook_data.financial_transactions ft
         LEFT JOIN pantrybook_data.pantry_locations p ON p.id = ft.pantry_location_id
         WHERE ft.transaction_date BETWEEN $1::date AND $2::date
         ORDER BY ft.transaction_date DESC, ft.created_at DESC, ft.id DESC
         LIMIT $3 OFFSET $4`,
        [period.from, period.to, PAGE_SIZE, offset],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM pantrybook_data.financial_transactions
         WHERE transaction_date BETWEEN $1::date AND $2::date`,
        [period.from, period.to],
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN transaction_type = 'donation' THEN amount ELSE -amount END), 0)::text AS cash_balance,
           COALESCE(SUM(amount) FILTER (
             WHERE transaction_type = 'donation'
               AND transaction_date BETWEEN $1::date AND $2::date
           ), 0)::text AS period_donations,
           COALESCE(SUM(amount) FILTER (
             WHERE transaction_type = 'expense'
               AND transaction_date BETWEEN $1::date AND $2::date
           ), 0)::text AS period_expenses
         FROM pantrybook_data.financial_transactions`,
        [period.from, period.to],
      ),
      pool.query(
        `SELECT id, name
         FROM pantrybook_data.pantry_locations
         ORDER BY name`,
      ),
    ]);

    const total = Number(countResult.rows[0].total);
    return res.json({
      period,
      today: todayInJakarta(),
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
      summary: summaryResult.rows[0],
      transactions: transactionsResult.rows,
      locations: locationsResult.rows,
      categories: TRANSACTION_CATEGORIES,
    });
  }));

  app.get("/api/admin/finance/export.csv", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const period = resolveFinancePeriod(req.query);
    if (!period) return res.status(400).json({ error: "Periode atau rentang tanggal tidak valid" });

    const result = await pool.query(
      `SELECT ft.transaction_type, ft.amount::text AS amount,
              ft.transaction_date::text AS transaction_date,
              ft.description, ft.category, p.name AS pantry_name
       FROM pantrybook_data.financial_transactions ft
       LEFT JOIN pantrybook_data.pantry_locations p ON p.id = ft.pantry_location_id
       WHERE ft.transaction_date BETWEEN $1::date AND $2::date
       ORDER BY ft.transaction_date, ft.created_at, ft.id`,
      [period.from, period.to],
    );
    const filename = `rekap-keuangan-pantry-${period.from}-${period.to}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send(financialTransactionsCsv(result.rows));
  }));

  app.post("/api/admin/finance/transactions", authenticateAdmin, requireAdmin, asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const validation = validateTransactionInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const transaction = validation.value;
    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const userResult = await client.query(
        `SELECT id
         FROM pantrybook_data.app_users
         WHERE auth_user_id = $1
         FOR SHARE`,
        [req.session.user.id],
      );
      if (!userResult.rows.length) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(403).json({ error: "Profil admin tidak ditemukan" });
      }

      if (transaction.pantryLocationId !== null) {
        const locationResult = await client.query(
          "SELECT id FROM pantrybook_data.pantry_locations WHERE id = $1",
          [transaction.pantryLocationId],
        );
        if (!locationResult.rows.length) {
          await client.query("ROLLBACK");
          transactionStarted = false;
          return res.status(400).json({ error: "Lokasi pantry tidak ditemukan" });
        }
      }

      const insertResult = await client.query(
        `INSERT INTO pantrybook_data.financial_transactions
           (transaction_type, amount, transaction_date, description, category, recorded_by, pantry_location_id)
         VALUES ($1, $2::numeric, $3::date, $4, $5, $6, $7)
         RETURNING id, transaction_type, amount::text AS amount,
                   transaction_date::text AS transaction_date,
                   description, category, pantry_location_id`,
        [
          transaction.transactionType,
          transaction.amount,
          transaction.transactionDate,
          transaction.description,
          transaction.category,
          userResult.rows[0].id,
          transaction.pantryLocationId,
        ],
      );
      const saved = insertResult.rows[0];
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'create', 'financial_transaction', $2, $3)`,
        [
          userResult.rows[0].id,
          String(saved.id),
          `Pencatatan ${TRANSACTION_TYPES[saved.transaction_type].toLowerCase()} ${saved.category}, nominal Rp${saved.amount}, tanggal ${saved.transaction_date}`,
        ],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.status(201).json({ transaction: saved });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      if (error.code === "23503") {
        return res.status(400).json({ error: "Lokasi pantry atau profil admin tidak lagi tersedia" });
      }
      throw error;
    } finally {
      client.release();
    }
  }));
}

module.exports = {
  PAGE_SIZE,
  TRANSACTION_CATEGORIES,
  financialTransactionsCsv,
  registerFinancialTransactionRoutes,
  resolveFinancePeriod,
  validateTransactionInput,
};
