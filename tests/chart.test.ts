import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GRAHAS,
  SIGNS,
  VIMSHOTTARI_TOTAL_YEARS,
  activeDashas,
  angleDiff,
  birthTimeSensitivity,
  computeChart,
  degreeLabel,
  placement,
  resolveMoment,
  siderealAscendant,
  vargaLongitude,
  vimshottari,
  wholeSignHouse,
} from "../src/index.js";

const KANDY = {
  date: "1994-08-19",
  time: "06:42",
  timezone: "Asia/Colombo",
  latitude: 7.2906,
  longitude: 80.6337,
};

test("degree labels truncate minutes and never show 30°", () => {
  assert.equal(degreeLabel(14.3667), "14°22′");
  assert.equal(degreeLabel(29.99999), "29°59′");
  assert.equal(degreeLabel(0), "0°00′");
});

test("placement: signs, nakshatras, padas and lords", () => {
  const p = placement(0);
  assert.equal(p.sign, "Mesha");
  assert.equal(p.nakshatra, "Ashwini");
  assert.equal(p.nakshatraLord, "Ke");
  assert.equal(p.pada, 1);
  const rohini = placement(40 + 1); // Rohini spans 40°–53°20′
  assert.equal(rohini.nakshatra, "Rohini");
  assert.equal(rohini.nakshatraLord, "Mo");
  assert.equal(rohini.sign, "Vrishabha");
  assert.equal(rohini.signLord, "Ve");
  const revati = placement(359.99);
  assert.equal(revati.nakshatra, "Revati");
  assert.equal(revati.pada, 4);
  assert.equal(revati.sign, "Meena");
  assert.equal(placement(-0.5).sign, "Meena");
});

test("navamsha follows the classical starting signs", () => {
  const d9 = (lon: number) => placement(vargaLongitude(lon, "D9")).sign;
  assert.equal(d9(1), "Mesha"); // fire signs start at Mesha
  assert.equal(d9(30 + 1), "Makara"); // earth signs start at Makara
  assert.equal(d9(60 + 1), "Thula"); // air signs start at Thula
  assert.equal(d9(90 + 1), "Kataka"); // water signs start at Kataka
  assert.equal(d9(29.9), "Dhanu"); // last navamsha of Mesha
  assert.equal(d9(359.9), "Meena"); // last navamsha of Meena
});

test("whole-sign houses count from the lagna sign", () => {
  assert.equal(wholeSignHouse(4, 4), 1);
  assert.equal(wholeSignHouse(3, 4), 12);
  assert.equal(wholeSignHouse(10, 4), 7);
});

test("computeChart produces a consistent chart for the frontend sample", () => {
  const c = computeChart(KANDY);
  assert.equal(c.moment.utc.toISOString(), "1994-08-19T01:12:00.000Z");
  assert.equal(c.method.label, "Parashari · Lahiri · whole sign · true node");
  assert.deepEqual(
    c.bodies.map((b) => b.id),
    [...GRAHAS, "La"],
  );
  const id = (x: string) => c.bodies.find((b) => b.id === x)!;
  // Rahu and Ketu are exactly opposite and always retrograde.
  assert.ok(Math.abs(angleDiff(id("Ra").longitude + 180, id("Ke").longitude)) < 1e-9);
  assert.ok(id("Ra").retrograde && id("Ke").retrograde);
  assert.ok(!id("Su").retrograde && !id("Mo").retrograde);
  // Summary agrees with positions.
  assert.equal(c.summary.lagna, id("La").sign);
  assert.equal(c.summary.rashi, id("Mo").sign);
  assert.equal(c.summary.nakshatra, id("Mo").nakshatra);
  // Every graha appears exactly once in each varga's cells; the lagna sign is house 1.
  for (const v of [c.vargas.D1, c.vargas.D9]) {
    assert.deepEqual(v.cells.flatMap((x) => x.bodies).sort(), [...GRAHAS].sort());
    assert.equal(v.cells[v.lagnaSignIndex]!.house, 1);
    assert.equal(v.cells.length, 12);
  }
  // Stable output for the sample (values verified against Swiss Ephemeris).
  assert.equal(c.summary.lagna, "Simha");
  assert.equal(c.summary.rashi, "Makara");
  assert.equal(c.summary.nakshatra, "Uttara Ashadha");
  assert.equal(c.dasha.birthLord, "Su");
});

test("computeChart is deterministic", () => {
  assert.deepEqual(computeChart(KANDY), computeChart(KANDY));
});

test("chart warnings: ambiguous time and high latitude", () => {
  const amb = computeChart({ ...KANDY, date: "2006-04-15", time: "00:15" });
  assert.ok(amb.warnings.some((w) => w.kind === "ambiguous_local_time"));
  const gap = computeChart({ ...KANDY, date: "1996-05-25", time: "00:15" });
  assert.ok(gap.warnings.some((w) => w.kind === "nonexistent_local_time"));
  const north = computeChart({
    ...KANDY,
    timezone: "Europe/Oslo",
    latitude: 69.65,
    longitude: 18.96,
  });
  assert.ok(north.warnings.some((w) => w.kind === "high_latitude"));
  assert.throws(() => computeChart({ ...KANDY, latitude: 91 }));
});

test("Vimshottari: 120-year cycle, sub-periods tile their parent", () => {
  const birth = new Date("2000-01-01T00:00:00Z");
  const v = vimshottari(45, birth, { levels: 3 }); // 45° = Rohini (Moon), 5/13.33 elapsed
  assert.equal(v.birthLord, "Mo");
  assert.ok(Math.abs(v.elapsedFraction - 0.375) < 1e-12);
  assert.ok(Math.abs(v.balanceYears - 6.25) < 1e-12);
  const first = v.periods[0]!;
  const last = v.periods[8]!;
  const years = (last.end.getTime() - first.start.getTime()) / (365.25 * 86_400_000);
  assert.ok(Math.abs(years - VIMSHOTTARI_TOTAL_YEARS) < 1e-6);
  for (const md of v.periods) {
    assert.equal(md.children[0]!.lord, md.lord);
    assert.equal(md.children[0]!.start.getTime(), md.start.getTime());
    assert.equal(md.children[8]!.end.getTime(), md.end.getTime());
    for (let i = 1; i < 9; i++)
      assert.equal(md.children[i]!.start.getTime(), md.children[i - 1]!.end.getTime());
    for (const ad of md.children) assert.equal(ad.children.length, 9);
  }
  const chain = activeDashas(v.periods, birth);
  assert.deepEqual(
    chain.map((p) => p.level),
    [1, 2, 3],
  );
  assert.equal(chain[0]!.lord, "Mo");
});

test("birth-time sensitivity finds the exact lagna sign change", () => {
  // Find a moment where the lagna changes sign, then put the "birth" 4 minutes before it.
  const base = resolveMoment(KANDY).utc.getTime();
  const loc = { latitude: KANDY.latitude, longitude: KANDY.longitude };
  const signAt = (min: number) =>
    placement(siderealAscendant(new Date(base + min * 60_000), loc)).signIndex;
  let m = 0;
  while (signAt(m + 1) === signAt(m)) m++;
  const at = (min: number) => {
    const t = new Date(base + min * 60_000).toISOString();
    return { ...KANDY, date: t.slice(0, 10), time: t.slice(11, 19), timezone: "UTC" };
  };
  const input = at(m - 3);
  const s = birthTimeSensitivity(input, 15);
  assert.equal(s.samples.length, 3);
  assert.deepEqual(
    s.samples.map((x) => x.offsetMinutes),
    [-15, 0, 15],
  );
  assert.ok(s.crossesSignBoundary);
  const change = s.changes.find((c) => c.kind === "lagna_sign")!;
  assert.ok(change.offsetMinutes > 2 && change.offsetMinutes <= 4, `${change.offsetMinutes}`);
  assert.equal(change.from, SIGNS[signAt(m)]);
  assert.equal(change.to, SIGNS[signAt(m + 1)]);
  // Within 5 minutes and well away from the boundary nothing changes sign.
  const quiet = birthTimeSensitivity(at(m - 60), 1);
  assert.ok(!quiet.crossesSignBoundary);
  assert.throws(() => birthTimeSensitivity(input, 0));
});
