const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const app = fs.readFileSync(path.resolve(__dirname, "../src/app.js"), "utf8");
const keys = fs.readFileSync(path.resolve(__dirname, "../src/modules/key-handover/routes.js"), "utf8");
const script = fs.readFileSync(path.resolve(__dirname, "../script.js"), "utf8");

test("student SOP submission moves a borrowed allocation to return_pending in the same transaction", () => {
  assert.match(app, /INSERT INTO pantrybook_data\.booking_sop_submissions[\s\S]*?UPDATE pantrybook_data\.booking_key_allocations\s+SET status = 'return_pending'\s+WHERE booking_id = \$1 AND status = 'borrowed'[\s\S]*?UPDATE pantrybook_data\.bookings[\s\S]*?COMMIT/);
  assert.match(app, /sop\.submitted/);
});

test("admin SOP review reads the pending submission linked to the awaiting booking", () => {
  assert.match(app, /JOIN pantrybook_data\.booking_sop_submissions sub ON sub\.booking_id = b\.id AND sub\.review_status = 'pending'[\s\S]*WHERE b\.status = 'awaiting_sop_review'/);
  assert.match(app, /sub\.checklist_snapshot/);
  assert.match(script, /row\.booking_status === "awaiting_sop_review"[\s\S]{0,260}Verifikasi SOP/);
});

test("admin SOP approval requires direct inspection, accepts approved only, and preserves return_pending", () => {
  assert.match(app, /if \(decision !== "approved"\)/);
  assert.match(app, /if \(!inspected\)/);
  assert.match(app, /SET status = 'return_pending'[\s\S]*WHERE booking_id = \$1 AND status IN \('borrowed', 'return_pending'\)/);
  assert.match(app, /'sop\.approved'/);
  assert.doesNotMatch(script, /Minta Perbaikan|needs_correction/);
  assert.match(script, /approve\.textContent|SOP Disetujui/);
  assert.match(script, /approve\.disabled = true/);
  assert.match(script, /booking\.review_note/);
  assert.match(script, /booking\.status === "awaiting_key_return" \|\| booking\.status === "awaiting_sop_review"\) currentStage = 4/);
});

test("physical key return supports one-click admin verification before allocation and inventory become returned/available", () => {
  const keysHtml = fs.readFileSync(path.resolve(__dirname, "../views/admin-keys.html"), "utf8");
  assert.match(keys, /validateReturnRequest\(req\.body\)/);
  assert.match(keys, /SET status = \$1, return_outcome = \$2[\s\S]*WHERE booking_id = \$6 AND status = 'return_pending'/);
  assert.match(keys, /const inventoryStatus = checklist\.value\.outcome === "returned" \? "available" : "unavailable"/);
  assert.match(keys, /SET status = 'completed'[\s\S]*WHERE id = \$3 AND status IN \('awaiting_key_return', 'awaiting_sop_review'\)/);
  assert.match(script, /Verifikasi Kunci Dikembalikan/);
  assert.match(script, /Selesai - Kunci Telah Dikembalikan/);
  assert.match(script, /Kirim Checklist SOP/);
  assert.doesNotMatch(keysHtml, /id="keyReturnChecklist"/);
});

test("bookings awaiting key return link directly to filtered key management page", () => {
  const bookingsHtml = fs.readFileSync(path.resolve(__dirname, "../views/admin-bookings.html"), "utf8");
  assert.match(bookingsHtml, /id="verifyKeyReturnLink"[^>]*href="\/admin\/keys"/);
  assert.match(script, /\/admin\/keys\?search=\$\{encodeURIComponent\(booking\.booking_code\)\}/);
  assert.match(script, /new URLSearchParams\(window\.location\.search\)\.get\("search"\)/);
});
