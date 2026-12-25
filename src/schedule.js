const COOKING_SESSIONS = Object.freeze([
  Object.freeze({ code: "morning", label: "Sesi Pagi", startTime: "05:30", endTime: "07:00", sortOrder: 1 }),
  Object.freeze({ code: "midday", label: "Sesi Siang", startTime: "11:00", endTime: "13:00", sortOrder: 2 }),
  Object.freeze({ code: "afternoon", label: "Sesi Sore", startTime: "16:30", endTime: "18:00", sortOrder: 3 }),
  Object.freeze({ code: "evening", label: "Sesi Malam", startTime: "19:30", endTime: "21:00", sortOrder: 4 }),
]);

const SESSION_LOCATIONS = Object.freeze([
  "Asrama Siti Aminah",
  "Asrama Uzbekistan",
]);

function capacityForGroups(occupiedGroups, capacity = 2) {
  const maxCapacity = Math.max(0, Math.trunc(Number(capacity) || 0));
  const occupied = Math.max(0, Math.trunc(Number(occupiedGroups) || 0));
  const remaining = Math.max(0, maxCapacity - occupied);
  let status;
  if (maxCapacity === 0) status = "unavailable";
  else if (remaining === 0) status = "full";
  else if (occupied === 0) status = "available";
  else status = "one_group";
  return { occupied, remaining, capacity: maxCapacity, status };
}

function sessionLabelForBooking(startTime, endTime) {
  const toMinutes = (time) => {
    if (typeof time !== "string") return null;
    const match = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(time);
    if (!match) return null;
    const [, hourText, minuteText, secondText = "00"] = match;
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    if (hour > 23 || minute > 59 || second > 59) return null;
    return hour * 60 + minute;
  };
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (start === null || end === null || end <= start) return "Di luar sesi";

  const matches = COOKING_SESSIONS.filter((session) => {
    const sessionStart = toMinutes(session.startTime);
    const sessionEnd = toMinutes(session.endTime);
    return start < sessionEnd && end > sessionStart;
  });
  if (matches.length === 1) return matches[0].label;
  return matches.length > 1 ? "Melintasi sesi" : "Di luar sesi";
}

function parseJakartaDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
    ? value
    : null;
}

function todayInJakarta(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

module.exports = {
  COOKING_SESSIONS,
  SESSION_LOCATIONS,
  capacityForGroups,
  parseJakartaDate,
  sessionLabelForBooking,
  todayInJakarta,
};
