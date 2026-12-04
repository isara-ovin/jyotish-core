import { test } from "node:test";
import assert from "node:assert/strict";
import { JyotishError, localDate, resolveMoment } from "../src/index.js";
import { goldenTimezones } from "./golden/golden.js";

test("local birth time → UTC matches Python zoneinfo, including DST gaps and overlaps", () => {
  for (const c of goldenTimezones) {
    const r = resolveMoment(c);
    const label = `${c.timezone} ${c.date} ${c.time}`;
    assert.equal(r.utc.toISOString(), c.utc, label);
    assert.equal(r.ambiguous, c.ambiguous, `${label} ambiguous`);
    assert.equal(r.nonexistent, c.nonexistent, `${label} nonexistent`);
  }
});

test("Sri Lanka's 1996–2006 offsets are applied", () => {
  const at = (date: string) =>
    resolveMoment({ date, time: "12:00", timezone: "Asia/Colombo" }).offsetMinutes;
  assert.equal(at("1995-01-01"), 330);
  assert.equal(at("1996-07-01"), 390);
  assert.equal(at("2000-07-01"), 360);
  assert.equal(at("2010-07-01"), 330);
});

test("an explicit UTC offset overrides the zone rules", () => {
  const r = resolveMoment({
    date: "1950-01-01",
    time: "06:00",
    timezone: "Asia/Colombo",
    utcOffsetMinutes: 319, // Colombo local mean time is ~+5:19
  });
  assert.equal(r.utc.toISOString(), "1950-01-01T00:41:00.000Z");
});

test("invalid input is rejected with a field", () => {
  const bad = [
    { date: "1899-12-31", time: "00:00", timezone: "UTC", field: "date" },
    { date: "2201-01-01", time: "00:00", timezone: "UTC", field: "date" },
    { date: "2023-02-29", time: "00:00", timezone: "UTC", field: "date" },
    { date: "2023-01-01", time: "24:00", timezone: "UTC", field: "time" },
    { date: "2023-01-01", time: "7:5", timezone: "UTC", field: "time" },
    { date: "2023-01-01", time: "07:05", timezone: "Mars/Olympus", field: "timezone" },
  ];
  for (const { field, ...input } of bad)
    assert.throws(
      () => resolveMoment(input),
      (e: unknown) => e instanceof JyotishError && e.code === "VALIDATION" && e.field === field,
      JSON.stringify(input),
    );
});

test("localDate formats an instant in the given zone", () => {
  const t = new Date("2026-11-18T20:00:00Z");
  assert.equal(localDate(t, "Asia/Colombo"), "2026-11-19");
  assert.equal(localDate(t, "America/New_York"), "2026-11-18");
});

test("fold picks the first or second occurrence of a repeated local time", () => {
  // London, 2021-10-31: 01:30 happened at 00:30 UTC (BST) and again at 01:30 UTC (GMT).
  const base = { date: "2021-10-31", time: "01:30", timezone: "Europe/London" };
  const earlier = resolveMoment(base);
  const later = resolveMoment({ ...base, fold: "later" });
  assert.equal(earlier.utc.toISOString(), "2021-10-31T00:30:00.000Z");
  assert.equal(earlier.offsetMinutes, 60);
  assert.equal(later.utc.toISOString(), "2021-10-31T01:30:00.000Z");
  assert.equal(later.offsetMinutes, 0);
  assert.ok(earlier.ambiguous && later.ambiguous);
  assert.deepEqual(resolveMoment({ ...base, fold: "earlier" }), earlier);
  // Unambiguous times ignore fold.
  const noon = { date: "2021-10-31", time: "12:00", timezone: "Europe/London" };
  assert.deepEqual(resolveMoment({ ...noon, fold: "later" }), resolveMoment(noon));
});
