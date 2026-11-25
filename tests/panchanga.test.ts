import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayPeriods,
  eclipses,
  isChandrashtama,
  panchanga,
  sadeSati,
  signStays,
  sunTimes,
  taraBala,
} from "../src/index.js";

const COLOMBO = { latitude: 6.9271, longitude: 79.8612 };
const minutes = (d: Date | null) => {
  // Local Colombo clock (UTC+05:30) minutes after midnight.
  const t = new Date(d!.getTime() + 330 * 60_000);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
};

test("Colombo sunrise and sunset fall in their known windows", () => {
  const jan = sunTimes("2024-01-01", "Asia/Colombo", COLOMBO);
  // Published values: about 06:20 and 18:05.
  assert.ok(Math.abs(minutes(jan.sunrise) - (6 * 60 + 20)) <= 4, String(jan.sunrise));
  assert.ok(Math.abs(minutes(jan.sunset) - (18 * 60 + 5)) <= 4, String(jan.sunset));
  assert.ok(jan.nextSunrise!.getTime() > jan.sunset!.getTime());
});

test("polar night has no sunrise", () => {
  const t = sunTimes("2024-12-21", "Arctic/Longyearbyen", { latitude: 78.22, longitude: 15.65 });
  assert.equal(t.sunrise, null);
  assert.equal(t.sunset, null);
});

test("tithi is Amavasya at a solar eclipse and Purnima at a lunar eclipse", () => {
  // Total solar eclipse 2024-04-08, peak 18:17 UTC; total lunar eclipse 2025-03-14, peak 06:58 UTC.
  const solar = panchanga(new Date("2024-04-08T18:17:00Z"));
  assert.ok(solar.elongation < 2 || solar.elongation > 358, String(solar.elongation));
  const lunar = panchanga(new Date("2025-03-14T06:58:00Z"));
  assert.ok(Math.abs(lunar.elongation - 180) < 2, String(lunar.elongation));
  assert.ok(["Purnima", "Krishna Pratipada"].includes(lunar.tithi));
});

test("panchanga limbs are internally consistent", () => {
  for (let i = 0; i < 60; i++) {
    const p = panchanga(new Date(Date.UTC(2026, 0, 1) + i * 13 * 3_600_000));
    assert.equal(p.tithiIndex, Math.floor(p.elongation / 12) + 1);
    assert.equal(p.paksha, p.tithiIndex <= 15 ? "Shukla" : "Krishna");
    assert.ok(p.tithiElapsed >= 0 && p.tithiElapsed < 1);
    assert.ok(p.karana.length > 0);
  }
});

test("day periods follow the weekday tables", () => {
  const rise = new Date("2026-01-05T00:30:00Z"); // a Monday, 06:00 Colombo
  const set = new Date("2026-01-05T12:30:00Z"); // 18:00 Colombo
  const periods = dayPeriods(rise, set, 1);
  const rahu = periods.find((p) => p.id === "rahu_kalam")!;
  assert.equal(minutes(rahu.start), 7 * 60 + 30);
  assert.equal(minutes(rahu.end), 9 * 60);
  const abhijit = periods.find((p) => p.id === "abhijit")!;
  assert.equal(minutes(abhijit.start), 11 * 60 + 36);
  assert.equal(minutes(abhijit.end), 12 * 60 + 24);
  assert.ok(!dayPeriods(rise, set, 3).some((p) => p.id === "abhijit"), "no Abhijit on Wednesday");
});

test("tara bala and chandrashtama counting", () => {
  assert.equal(taraBala(3, 3).name, "Janma");
  assert.equal(taraBala(3, 4).name, "Sampat");
  assert.equal(taraBala(3, 5).favourable, false); // Vipat
  assert.equal(taraBala(26, 0).name, "Sampat"); // wraps past Revati
  assert.equal(taraBala(0, 9).name, "Janma"); // second cycle
  assert.equal(isChandrashtama(0, 7), true);
  assert.equal(isChandrashtama(10, 5), true);
  assert.equal(isChandrashtama(0, 8), false);
});

test("Saturn sign stays are contiguous and cover the range", () => {
  const from = new Date("2020-01-01T00:00:00Z");
  const to = new Date("2030-01-01T00:00:00Z");
  const stays = signStays("Sa", from, to);
  assert.equal(stays[0]!.start.getTime(), from.getTime());
  assert.equal(stays.at(-1)!.end.getTime(), to.getTime());
  for (let i = 1; i < stays.length; i++) {
    assert.equal(stays[i]!.start.getTime(), stays[i - 1]!.end.getTime());
    assert.notEqual(stays[i]!.signIndex, stays[i - 1]!.signIndex);
  }
  // Lahiri: Saturn entered Kumbha on 2023-01-17 (Makara before it).
  const kumbha = stays.find((s) => s.sign === "Kumbha" && s.start.getUTCFullYear() === 2023)!;
  assert.ok(
    Math.abs(kumbha.start.getTime() - Date.UTC(2023, 0, 17)) < 3 * 86_400_000,
    String(kumbha.start),
  );
});

test("Sade Sati windows only contain the 12th, 1st and 2nd from the Moon", () => {
  const windows = sadeSati(10, new Date("2018-01-01T00:00:00Z"), new Date("2030-01-01T00:00:00Z"));
  assert.ok(windows.length >= 1);
  for (const w of windows)
    for (const p of w.phases) assert.ok(["Makara", "Kumbha", "Meena"].includes(p.sign));
});

test("eclipses include known 2024–2025 events", () => {
  const list = eclipses(new Date("2024-01-01T00:00:00Z"), new Date("2026-01-01T00:00:00Z"));
  const near = (body: string, iso: string) =>
    list.find((e) => e.body === body && Math.abs(e.peak.getTime() - Date.parse(iso)) < 3_600_000);
  assert.equal(near("solar", "2024-04-08T18:17:00Z")?.kind, "total");
  assert.equal(near("lunar", "2025-03-14T06:58:00Z")?.kind, "total");
  assert.ok(!list.some((e) => e.kind === "penumbral"));
});

test("single-body sidereal longitude matches the full chart pipeline", async () => {
  const { siderealBodies, siderealLongitude } = await import("../src/index.js");
  const t = new Date("2001-05-06T07:08:09Z");
  const { bodies } = siderealBodies(t, { latitude: 0, longitude: 0 });
  for (const id of ["Su", "Mo", "Sa", "Ra", "Ke"] as const)
    assert.ok(
      Math.abs(siderealLongitude(id, t) - bodies.find((b) => b.id === id)!.longitude) < 1e-9,
      id,
    );
});
