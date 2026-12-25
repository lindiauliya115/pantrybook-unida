const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("guided booking page has valid section navigation and required wizard controls", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "booking.html"), "utf8");
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
  const fragmentTargets = [...html.matchAll(/\bhref="#([^"]+)"/g)].map((match) => match[1]);

  assert.deepEqual(fragmentTargets.filter((target) => !ids.has(target)), []);
  for (const id of [
    "booking-location",
    "booking-date",
    "booking-time",
    "booking-group",
    "booking-summary",
    "booking-guide",
  ]) {
    assert.ok(ids.has(id), `Expected booking section #${id}`);
  }
  assert.match(html, /id="bookingForm"/);
  assert.match(html, /data-booking-calendar-days/);
  assert.match(html, /data-booking-submit-note/);
  assert.match(html, /name="groupName"/);
  assert.match(html, /name="sopAgreement" form="bookingForm" required/);
  assert.match(html, /class="booking-confirm-button" type="submit" form="bookingForm" disabled/);
  assert.match(html, /data-booking-agreement-note/);
  assert.doesNotMatch(html, /Pemesanan belum ada|data belum dikirim atau disimpan|status kompor dan jadwal belum diambil/);
});

test("student dashboard calendar and nearest booking use authenticated booking and schedule data", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "dashboard.html"), "utf8");
  const bookingHtml = fs.readFileSync(path.join(__dirname, "..", "views", "booking.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");

  assert.equal((html.match(/data-calendar-day/g) || []).length, 7);
  assert.match(html, /href="\/booking\/new\?calendar=1"/);
  assert.match(html, /data-next-booking-container/);
  assert.match(html, /Kebersihan sebagian dari iman\./);
  assert.equal(html.includes("\u00ef\u00bf\u00bd?"), false);
  assert.equal(html.includes("\ufffd?"), false);
  assert.match(bookingHtml, /data-booking-month-prev/);
  assert.match(bookingHtml, /data-booking-month-next/);
  assert.match(bookingHtml, /data-booking-today/);
  assert.match(bookingHtml, /data-booking-schedule-sessions/);
  assert.match(script, /fetch\("\/api\/bookings"/);
  assert.match(script, /fetch\(`\/api\/schedule\?from=/);
  assert.match(script, /data-pick-calendar-session/);
  assert.match(script, /data-booking-month-prev/);
  assert.match(script, /booking=\$\{encodeURIComponent\(booking\.id\)\}/);
  assert.match(app, /reserved\.booking_date = d\.booking_date/);
  assert.match(app, /WHERE b\.user_id = \$1/);
  assert.match(app, /Rentang kalender maksimal 31 hari/);
});

test("booking confirmation is gated by the external required agreement checkbox", () => {
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

  assert.match(script, /document\.querySelector\("\[name='sopAgreement'\]\[form='bookingForm'\]"\)/);
  assert.match(script, /confirmButton\.disabled = !agreed/);
  assert.match(script, /if \(!agreementCheckbox\?\.checked\)/);
});

test("my bookings page includes filters, detail panel, and SOP controls", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "bookings.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");

  assert.match(html, /Pemesanan Saya/);
  assert.match(html, /data-filter="all"/);
  assert.match(html, /data-filter="active"/);
  assert.match(html, /data-filter="pending"/);
  assert.match(html, /data-filter="completed"/);
  assert.match(html, /data-booking-list/);
  assert.match(html, /data-booking-detail/);
  assert.match(script, /Checklist SOP Kebersihan Mandiri/);
  assert.match(script, /Kirim Checklist SOP/);
  assert.match(script, /completed === sop\.length && booking\.handover_time \? "" : " disabled"/);
  assert.match(script, /detailPanel\.addEventListener\("change", \(event\) =>/);
  assert.match(script, /inputs\.some\(\(input\) => !input\.checked\)/);
  assert.match(script, /String\(value\)\.slice\(0, 10\)/);
  assert.match(app, /b\.booking_date::text AS booking_date/);
  assert.match(html, /bookings-footer/);
});
