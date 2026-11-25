/**
 * Cross-checks jyotish-core against Swiss Ephemeris reference output
 * (tests/golden/*.json, regenerated with tools/oracle/generate.py).
 *
 * Tolerances are ~2–4× the worst error observed over 1900–2100, so a
 * regression in any model (ephemeris, ΔT, ayanamsa, nodes, ascendant) fails.
 * They are far inside what jyotish needs (a pada is 3°20′).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOUNDARY_TOLERANCE_DEG,
  NAKSHATRA_SPAN,
  PADA_SPAN,
  SIGN_SPAN,
  activeDashas,
  angleDiff,
  astronomyEngineEphemeris,
  boundaryWarnings,
  distanceToBoundary,
  siderealBodies,
  trueAyanamsa,
  vimshottari,
  type BodyId,
  type BodyPosition,
} from "../src/index.js";
import { goldenCharts, type GoldenChart } from "./golden/golden.js";

const ARCSEC = 1 / 3600;
const TOL = {
  ayanamsa: 1 * ARCSEC,
  sunMoon: 10 * ARCSEC,
  planets: 45 * ARCSEC,
  trueNode: 45 * ARCSEC,
  meanNode: 1 * ARCSEC,
  lagna: 20 * ARCSEC,
  speedDegPerDay: 0.005,
  dashaDays: 1,
};

type Computed = { trueBodies: BodyPosition[]; meanBodies: BodyPosition[]; ayanamsa: number };
const computed = new Map<string, Computed>();
function compute(c: GoldenChart): Computed {
  let r = computed.get(c.name);
  if (!r) {
    const utc = new Date(c.utc);
    const loc = { latitude: c.latitude, longitude: c.longitude };
    r = {
      trueBodies: siderealBodies(utc, loc).bodies,
      meanBodies: siderealBodies(utc, loc, { node: "mean" }).bodies,
      ayanamsa: trueAyanamsa(astronomyEngineEphemeris, utc),
    };
    computed.set(c.name, r);
  }
  return r;
}
const body = (bodies: BodyPosition[], id: BodyId) => bodies.find((b) => b.id === id)!;
function reference(c: GoldenChart, id: BodyId, node: "true" | "mean" = "true"): number {
  if (id === "La") return c.ascendant;
  const rahu = node === "true" ? c.trueNode.lon : c.meanNode.lon;
  if (id === "Ra") return rahu;
  if (id === "Ke") return (rahu + 180) % 360;
  return c.bodies[id].lon;
}
function assertClose(actual: number, expected: number, tol: number, what: string) {
  const d = Math.abs(angleDiff(actual, expected));
  assert.ok(
    d <= tol,
    `${what}: off by ${(d * 3600).toFixed(2)}″ (limit ${(tol * 3600).toFixed(0)}″)`,
  );
}

test("golden data is present and covers the intended range", () => {
  assert.ok(goldenCharts.length >= 300);
  for (const tag of ["sample", "random", "boundary", "high_latitude"])
    assert.ok(
      goldenCharts.some((c) => c.tags.includes(tag)),
      `missing ${tag} cases`,
    );
});

test("Lahiri ayanamsa matches Swiss Ephemeris within 1″", () => {
  for (const c of goldenCharts) assertClose(compute(c).ayanamsa, c.ayanamsa, TOL.ayanamsa, c.name);
});

test("sidereal positions and speeds match Swiss Ephemeris", () => {
  for (const c of goldenCharts) {
    const { trueBodies, meanBodies } = compute(c);
    for (const id of ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"] as const) {
      const b = body(trueBodies, id);
      const tol = id === "Su" || id === "Mo" ? TOL.sunMoon : TOL.planets;
      assertClose(b.longitude, c.bodies[id].lon, tol, `${c.name} ${id}`);
      assert.ok(
        Math.abs(b.speed - c.bodies[id].speed) <= TOL.speedDegPerDay,
        `${c.name} ${id} speed ${b.speed} vs ${c.bodies[id].speed}`,
      );
      // Retrograde must agree except within a hair of a station.
      if (id !== "Su" && id !== "Mo" && Math.abs(c.bodies[id].speed) > TOL.speedDegPerDay)
        assert.equal(b.retrograde, c.bodies[id].speed < 0, `${c.name} ${id} retrograde`);
    }
    assertClose(body(trueBodies, "Ra").longitude, c.trueNode.lon, TOL.trueNode, `${c.name} Ra`);
    assertClose(body(trueBodies, "Ke").longitude, reference(c, "Ke"), TOL.trueNode, `${c.name} Ke`);
    assertClose(
      body(meanBodies, "Ra").longitude,
      c.meanNode.lon,
      TOL.meanNode,
      `${c.name} mean Ra`,
    );
    assertClose(body(trueBodies, "La").longitude, c.ascendant, TOL.lagna, `${c.name} La`);
  }
});

test("sign, nakshatra and pada agree, or the engine warns the value is on a boundary", () => {
  for (const c of goldenCharts) {
    const { trueBodies } = compute(c);
    const warnings = boundaryWarnings(trueBodies);
    for (const b of trueBodies) {
      const ref = reference(c, b.id);
      for (const span of [SIGN_SPAN, NAKSHATRA_SPAN, PADA_SPAN]) {
        if (Math.floor(ref / span) === Math.floor(b.longitude / span)) continue;
        assert.ok(
          distanceToBoundary(ref, span) < BOUNDARY_TOLERANCE_DEG,
          `${c.name} ${b.id}: disagrees by more than the boundary tolerance`,
        );
        assert.ok(
          warnings.some((w) => w.kind === "near_boundary" && w.body === b.id),
          `${c.name} ${b.id}: disagreement at a boundary without a warning`,
        );
      }
    }
  }
});

test("boundary fixtures raise near_boundary warnings", () => {
  for (const c of goldenCharts.filter((g) => g.tags.includes("boundary"))) {
    const id: BodyId = c.tags.includes("lagna_sign") ? "La" : "Mo";
    const span = id === "La" ? SIGN_SPAN : NAKSHATRA_SPAN;
    const ref = reference(c, id);
    const warnings = boundaryWarnings(compute(c).trueBodies);
    if (distanceToBoundary(ref, span) < BOUNDARY_TOLERANCE_DEG * 0.9)
      assert.ok(
        warnings.some((w) => w.kind === "near_boundary" && w.body === id),
        `${c.name}: expected a boundary warning for ${id}`,
      );
  }
});

test("Vimshottari dates match the reference within a day", () => {
  const DAY = 86_400_000;
  for (const c of goldenCharts) {
    const moon = body(compute(c).trueBodies, "Mo");
    const v = vimshottari(moon.longitude, new Date(c.utc), { levels: 2 });
    assert.equal(v.periods.length, c.dasha.length);
    v.periods.forEach((md, i) => {
      const ref = c.dasha[i]!;
      assert.equal(md.lord, ref.lord, `${c.name} MD ${i}`);
      assert.ok(Math.abs(md.start.getTime() - Date.parse(ref.start)) <= TOL.dashaDays * DAY);
      md.children.forEach((ad, j) => {
        const r = ref.antardashas[j]!;
        assert.equal(ad.lord, r.lord, `${c.name} AD ${i}.${j}`);
        assert.ok(
          Math.abs(ad.start.getTime() - Date.parse(r.start)) <= TOL.dashaDays * DAY,
          `${c.name} AD ${i}.${j} start`,
        );
      });
    });
    // The period running at birth is always the birth nakshatra lord's.
    assert.equal(activeDashas(v.periods, new Date(c.utc))[0]?.lord, c.dasha[0]!.lord);
  }
});
