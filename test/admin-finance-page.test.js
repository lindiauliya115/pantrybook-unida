const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("admin finance page provides the financial workflows without implying automatic synchronization", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "admin-finance.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");

  assert.match(html, /Keuangan Pantry/);
  assert.match(html, /Amanah Kotak Infaq Sukarela Fisik/);
  assert.match(html, /Tidak ada pungutan wajib atau tarif sewa kompor/);
  assert.match(html, /Belum tersinkron otomatis dengan bendahara/);
  assert.match(html, /name="transaction_date"/);
  assert.match(html, /name="transaction_type"/);
  assert.match(html, /name="category"/);
  assert.match(html, /name="amount"/);
  assert.match(html, /name="description"/);
  assert.match(html, /name="pantry_location_id"/);
  assert.match(html, /Unduh Rekap/);
  assert.match(script, /\/api\/admin\/finance\/transactions/);
  assert.match(script, /\/api\/admin\/finance\/export\.csv/);
  assert.match(app, /registerFinancialTransactionRoutes/);
});
