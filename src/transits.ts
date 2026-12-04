import * as Astronomy from "astronomy-engine";
import { norm360 } from "./angles.js";
import { siderealBodies, trueAyanamsa, type ChartOptions } from "./chart.js";
import { SIGNS, type Sign } from "./constants.js";
import { astronomyEngineEphemeris } from "./ephemeris.js";
import { JyotishError } from "./errors.js";
import { placement, signIndexOf, type ZodiacPlacement } from "./zodiac.js";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const ORIGIN = { latitude: 0, longitude: 0 };

type Opts = Pick<ChartOptions, "ayanamsa" | "ephemeris" | "node">;
export type TransitBody = "Su" | "Mo" | "Ma" | "Me" | "Ju" | "Ve" | "Sa" | "Ra" | "Ke";

/** Sidereal longitude of one body (cheaper than `siderealBodies` for scans). */
export function siderealLongitude(body: TransitBody, utc: Date, options: Opts = {}): number {
  const eph = options.ephemeris ?? astronomyEngineEphemeris;
  const ayanamsa = trueAyanamsa(eph, utc, options.ayanamsa);
  if (body === "Ra" || body === "Ke") {
    const node = (options.node ?? "true") === "true" ? eph.trueNode(utc) : eph.meanNode(utc);
    return norm360(node.lon + (body === "Ke" ? 180 : 0) - ayanamsa);
  }
  return norm360(eph.planet(body, utc).lon - ayanamsa);
}

export type SignStay = { signIndex: number; sign: Sign; start: Date; end: Date };

export function checkRange(from: Date, to: Date) {
  if (!(from.getTime() < to.getTime()))
    throw new JyotishError("VALIDATION", "Range start must precede its end.", "from");
  if (to.getTime() - from.getTime() > 400 * 365.25 * DAY_MS)
    throw new JyotishError("VALIDATION", "Range must be at most 400 years.", "to");
}

/**
 * Consecutive sign stays of a body between two instants, found by stepping
 * `stepDays` and bisecting each change to one hour. The first and last stays
 * are clipped to the range. Slow bodies are safe at the default step: a planet
 * near a station moves far less than a sign in a few days.
 */
export function signStays(
  body: TransitBody,
  from: Date,
  to: Date,
  options: Opts & { stepDays?: number } = {},
): SignStay[] {
  checkRange(from, to);
  const step = (options.stepDays ?? (body === "Mo" ? 0.25 : 2)) * DAY_MS;
  const signAt = (t: number) => signIndexOf(siderealLongitude(body, new Date(t), options));
  const out: SignStay[] = [];
  let start = from.getTime();
  let prevT = start;
  let prev = signAt(prevT);
  const end = to.getTime();
  while (prevT < end) {
    const t = Math.min(prevT + step, end);
    const cur = signAt(t);
    if (cur !== prev) {
      let lo = prevT;
      let hi = t;
      while (hi - lo > HOUR_MS) {
        const mid = (lo + hi) / 2;
        if (signAt(mid) === prev) lo = mid;
        else hi = mid;
      }
      out.push({ signIndex: prev, sign: SIGNS[prev]!, start: new Date(start), end: new Date(hi) });
      start = hi;
      // Re-read at the change so a double crossing within one step is not lost.
      prev = signAt(hi);
      prevT = hi;
      continue;
    }
    prevT = t;
  }
  out.push({ signIndex: prev, sign: SIGNS[prev]!, start: new Date(start), end: new Date(end) });
  return out;
}

export type SadeSatiPhase = "rising" | "peak" | "setting";
export type SadeSati = {
  start: Date;
  end: Date;
  /** Saturn's stays inside the window, labelled 12th / 1st / 2nd from the natal Moon. */
  phases: { phase: SadeSatiPhase; sign: Sign; start: Date; end: Date }[];
};

/**
 * Sade Sati: Saturn transiting the 12th, 1st and 2nd signs from the natal Moon
 * sign. Contiguous stays are merged into one window; a retrograde exit and
 * re-entry produces separate windows, as it does in an ephemeris.
 */
export function sadeSati(
  natalMoonSignIndex: number,
  from: Date,
  to: Date,
  options: Opts & { stays?: SignStay[] } = {},
): SadeSati[] {
  const phaseOf = (signIndex: number): SadeSatiPhase | null => {
    const rel = (((signIndex - natalMoonSignIndex) % 12) + 12) % 12;
    return rel === 11 ? "rising" : rel === 0 ? "peak" : rel === 1 ? "setting" : null;
  };
  const out: SadeSati[] = [];
  let current: SadeSati | null = null;
  // Callers that already scanned Saturn (e.g. for other transits) can pass its stays.
  for (const stay of options.stays ?? signStays("Sa", from, to, options)) {
    const phase = phaseOf(stay.signIndex);
    if (!phase) {
      current = null;
      continue;
    }
    const entry = { phase, sign: stay.sign, start: stay.start, end: stay.end };
    if (current) {
      current.end = stay.end;
      current.phases.push(entry);
    } else {
      current = { start: stay.start, end: stay.end, phases: [entry] };
      out.push(current);
    }
  }
  return out;
}

export type Eclipse = {
  body: "solar" | "lunar";
  kind: "partial" | "annular" | "total" | "penumbral";
  peak: Date;
  /** Sidereal placement of the eclipsed luminary's partner: the Moon at the peak. */
  moon: ZodiacPlacement;
};

/**
 * Solar and lunar eclipses with peaks inside the range (global, not local
 * visibility). Penumbral lunar eclipses are omitted unless requested.
 */
export function eclipses(
  from: Date,
  to: Date,
  options: Opts & { includePenumbral?: boolean } = {},
): Eclipse[] {
  checkRange(from, to);
  const end = to.getTime();
  const out: Eclipse[] = [];
  const moonAt = (d: Date) =>
    placement(siderealBodies(d, ORIGIN, options).bodies.find((b) => b.id === "Mo")!.longitude);
  for (let e = Astronomy.SearchGlobalSolarEclipse(from); e.peak.date.getTime() <= end;) {
    out.push({
      body: "solar",
      kind: e.kind as Eclipse["kind"],
      peak: e.peak.date,
      moon: moonAt(e.peak.date),
    });
    e = Astronomy.NextGlobalSolarEclipse(e.peak);
  }
  for (let e = Astronomy.SearchLunarEclipse(from); e.peak.date.getTime() <= end;) {
    if (options.includePenumbral || e.kind !== Astronomy.EclipseKind.Penumbral)
      out.push({
        body: "lunar",
        kind: e.kind as Eclipse["kind"],
        peak: e.peak.date,
        moon: moonAt(e.peak.date),
      });
    e = Astronomy.NextLunarEclipse(e.peak);
  }
  return out.sort((a, b) => a.peak.getTime() - b.peak.getTime());
}
