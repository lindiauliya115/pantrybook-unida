const test = require("node:test");
const assert = require("node:assert/strict");
const {
  COOKING_SESSIONS,
  SESSION_LOCATIONS,
  capacityForGroups,
  parseJakartaDate,
  sessionLabelForBooking,
  todayInJakarta,
} = require("../src/schedule");

test("schedule configuration covers the requested sessions and pantry locations", () => {
  assert.deepEqual(COOKING_SESSIONS.map(({ startTime, endTime }) => [startTime, endTime]), [
    ["05:30", "07:00"],
    ["11:00", "13:00"],
    ["16:30", "18:00"],
    ["19:30", "21:00"],
  ]);
  assert.deepEqual(SESSION_LOCATIONS, ["Asrama Siti Aminah", "Asrama Uzbekistan"]);
});

test("capacity status and remaining groups reflect zero, one, and two occupied groups", () => {
  assert.deepEqual(capacityForGroups(0), {
    occupied: 0,
    remaining: 2,
    capacity: 2,
    status: "available",
  });
  assert.deepEqual(capacityForGroups(1), {
    occupied: 1,
    remaining: 1,
    capacity: 2,
    status: "one_group",
  });
  assert.deepEqual(capacityForGroups(2), {
    occupied: 2,
    remaining: 0,
    capacity: 2,
    status: "full",
  });
  assert.equal(capacityForGroups(3).remaining, 0);
  assert.deepEqual(capacityForGroups(1, 1), {
    occupied: 1,
    remaining: 0,
    capacity: 1,
    status: "full",
  });
  assert.deepEqual(capacityForGroups(0, 0), {
    occupied: 0,
    remaining: 0,
    capacity: 0,
    status: "unavailable",
  });
});

test("date parsing rejects malformed and impossible calendar dates", () => {
  assert.equal(parseJakartaDate("2025-02-28"), "2025-02-28");
  assert.equal(parseJakartaDate("2025-02-29"), null);
  assert.equal(parseJakartaDate("2025-13-01"), null);
  assert.equal(parseJakartaDate("0001-01-01"), "0001-01-01");
  assert.equal(parseJakartaDate("0000-01-01"), null);
  assert.equal(parseJakartaDate("not-a-date"), null);
});

test("today is calculated in the Asia/Jakarta time zone", () => {
  assert.equal(todayInJakarta(new Date("2025-01-01T18:00:00.000Z")), "2025-01-02");
});

test("booking times map to configured session labels", () => {
  assert.equal(sessionLabelForBooking("05:30:00", "07:00:00"), "Sesi Pagi");
  assert.equal(sessionLabelForBooking("16:45:00", "17:45:00"), "Sesi Sore");
  assert.equal(sessionLabelForBooking("06:30:00", "11:30:00"), "Melintasi sesi");
  assert.equal(sessionLabelForBooking("08:00:00", "09:00:00"), "Di luar sesi");
  assert.equal(sessionLabelForBooking("11:00:00", "10:00:00"), "Di luar sesi");
});
