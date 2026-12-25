const test = require("node:test");
const assert = require("node:assert/strict");
const {
  financialTransactionsCsv,
  registerFinancialTransactionRoutes,
  resolveFinancePeriod,
  validateTransactionInput,
} = require("../src/modules/financial-transactions/routes");
const { ROLES, requireRole } = require("../src/authorization");
const { todayInJakarta } = require("../src/schedule");

test("finance periods use the Asia/Jakarta date and a Monday-to-Sunday week", () => {
  assert.deepEqual(resolveFinancePeriod({ period: "today" }, "2026-12-10"), {
    period: "today",
    from: "2026-12-10",
    to: "2026-12-10",
  });
  assert.deepEqual(resolveFinancePeriod({ period: "week" }, "2026-12-10"), {
    period: "week",
    from: "2026-12-07",
    to: "2026-12-13",
  });
  assert.deepEqual(resolveFinancePeriod({ period: "month" }, "2026-12-10"), {
    period: "month",
    from: "2026-12-01",
    to: "2026-12-31",
  });
  assert.deepEqual(resolveFinancePeriod({
    period: "custom",
    from: "2026-02-28",
    to: "2026-03-01",
  }), {
    period: "custom",
    from: "2026-02-28",
    to: "2026-03-01",
  });
  assert.equal(resolveFinancePeriod({ period: "custom", from: "2026-02-30", to: "2026-03-01" }), null);
  assert.equal(resolveFinancePeriod({ period: "custom", from: "2026-03-02", to: "2026-03-01" }), null);
});

test("transaction validation binds categories to type and requires a positive Rupiah amount and description", () => {
  const validDonation = validateTransactionInput({
    transaction_type: "donation",
    amount: "150000.50",
    transaction_date: "2026-12-10",
    description: "Penghitungan infaq dapur",
    category: "Pengambilan/Penghitungan Infak",
    pantry_location_id: "2",
  }, "2026-12-10");
  assert.deepEqual(validDonation.value, {
    transactionType: "donation",
    amount: "150000.50",
    transactionDate: "2026-12-10",
    description: "Penghitungan infaq dapur",
    category: "Pengambilan/Penghitungan Infak",
    pantryLocationId: 2,
  });

  const validExpense = validateTransactionInput({
    transaction_type: "expense",
    amount: "35000,00",
    transaction_date: "2026-12-10",
    description: "Refill gas LPG",
    category: "Pembelian Gas LPG",
  }, "2026-12-10");
  assert.equal(validExpense.value.amount, "35000.00");

  for (const amount of ["0", "-1", "1.234", "1000000000000", "abc"]) {
    assert.ok(validateTransactionInput({
      transaction_type: "expense",
      amount,
      transaction_date: "2026-12-10",
      description: "Biaya gas",
      category: "Pembelian Gas LPG",
    }, "2026-12-10").error, `amount ${amount} should be rejected`);
  }
  assert.match(validateTransactionInput({
    transaction_type: "donation",
    amount: "1000",
    transaction_date: "2026-12-10",
    description: "Keterangan",
    category: "Pembelian Gas LPG",
  }, "2026-12-10").error, /Kategori/);
  assert.match(validateTransactionInput({
    transaction_type: "expense",
    amount: "1000",
    transaction_date: "2026-12-11",
    description: "Biaya operasional",
    category: "Pengeluaran Operasional",
  }, "2026-12-10").error, /masa depan/);
  assert.match(validateTransactionInput({
    transaction_type: "expense",
    amount: "1000",
    transaction_date: "2026-12-10",
    description: "   ",
    category: "Pengeluaran Operasional",
  }, "2026-12-10").error, /Keterangan/);
});

test("CSV export escapes text, includes location and keeps Rupiah amounts numeric for Indonesian Excel", () => {
  const csv = financialTransactionsCsv([{
    transaction_date: "2026-12-10",
    transaction_type: "expense",
    category: "Pembelian Gas LPG",
    description: '=HYPERLINK("https://example.invalid"; "catatan")',
    pantry_name: "Asrama Siti Aminah",
    amount: "35000.50",
  }]);

  assert.ok(csv.startsWith("\uFEFFsep=;"));
  assert.match(csv, /"Tanggal";"Jenis Transaksi";"Kategori";"Keterangan";"Lokasi Pantry";"Nominal \(Rp\)";"Tipe Pemasukan\/Pengeluaran"/);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid""; ""catatan""\)"/);
  assert.match(csv, /"Asrama Siti Aminah";35000,50;"Pengeluaran"/);

  const emptyCsv = financialTransactionsCsv([]);
  assert.equal(emptyCsv.split("\r\n").length, 3);
});

test("every financial page and API route rejects a student role before touching the database", () => {
  const registeredRoutes = [];
  const app = {
    get(route, ...handlers) {
      registeredRoutes.push({ method: "GET", route, handlers });
    },
    post(route, ...handlers) {
      registeredRoutes.push({ method: "POST", route, handlers });
    },
  };
  registerFinancialTransactionRoutes(app, {
    pool: { async query() { throw new Error("Finance queries must not run for students"); } },
    requireDatabaseReady: async () => { throw new Error("Database must not be accessed for students"); },
    authenticateAdmin: (_req, _res, next) => next(),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: "admin-finance.html",
  });

  assert.equal(registeredRoutes.length, 4);
  for (const route of registeredRoutes) {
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

    assert.equal(res.statusCode, 403, `${route.method} ${route.route} should forbid students`);
    assert.equal(res.body.error, "Insufficient permissions");
    assert.equal(passedAdminGuard, false);
  }
});

test("donation and expense inserts are audited atomically", async () => {
  for (const [index, transaction] of [
    {
      transaction_type: "donation",
      amount: "180000",
      transaction_date: todayInJakarta(),
      description: "Penghitungan kotak infaq Asrama Siti Aminah",
      category: "Pengambilan/Penghitungan Infak",
      pantry_location_id: "1",
    },
    {
      transaction_type: "expense",
      amount: "35000",
      transaction_date: todayInJakarta(),
      description: "Isi ulang tabung gas LPG",
      category: "Pembelian Gas LPG",
      pantry_location_id: "2",
    },
  ].entries()) {
    const calls = [];
    let insertedTransaction;
    const client = {
      async query(sql, params = []) {
        calls.push({ sql, params });
        if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
        if (sql.includes("FROM pantrybook_data.app_users")) return { rows: [{ id: 700 }] };
        if (sql.includes("FROM pantrybook_data.pantry_locations")) return { rows: [{ id: Number(params[0]) }] };
        if (sql.includes("INSERT INTO pantrybook_data.financial_transactions")) {
          insertedTransaction = {
            id: index + 10,
            transaction_type: params[0],
            amount: params[1],
            transaction_date: params[2],
            description: params[3],
            category: params[4],
            recorded_by: params[5],
            pantry_location_id: params[6],
          };
          return { rows: [insertedTransaction] };
        }
        if (sql.includes("INSERT INTO pantrybook_data.audit_logs")) return { rows: [] };
        throw new Error(`Unexpected SQL in test: ${sql}`);
      },
      release() {},
    };
    const pool = { async connect() { return client; } };
    const registeredRoutes = [];
    const app = {
      get(route, ...handlers) {
        registeredRoutes.push({ method: "GET", route, handlers });
      },
      post(route, ...handlers) {
        registeredRoutes.push({ method: "POST", route, handlers });
      },
    };
    registerFinancialTransactionRoutes(app, {
      pool,
      requireDatabaseReady: async () => {},
      authenticateAdmin: (_req, _res, next) => next(),
      requireAdmin: requireRole(ROLES.ADMIN),
      viewPath: "admin-finance.html",
    });
    const createRoute = registeredRoutes.find((route) => route.method === "POST");
    assert.ok(createRoute);

    const req = {
      session: { user: { id: "verified-admin", role: ROLES.ADMIN } },
      body: transaction,
    };
    const result = await new Promise((resolve, reject) => {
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
      const handlers = createRoute.handlers;
      handlers[0](req, res, () => {
        handlers[1](req, res, () => {
          handlers[2](req, res, reject);
        });
      });
    });

    assert.equal(result.status, 201);
    assert.equal(result.body.transaction.transaction_type, transaction.transaction_type);
    assert.equal(result.body.transaction.category, transaction.category);
    assert.equal(insertedTransaction.recorded_by, 700);
    assert.equal(insertedTransaction.pantry_location_id, Number(transaction.pantry_location_id));
    assert.equal(calls[0].sql, "BEGIN");
    assert.ok(calls.some((call) => call.sql.includes("INSERT INTO pantrybook_data.audit_logs")));
    assert.equal(calls[calls.length - 1].sql, "COMMIT");
  }
});
