/**
 * Dated transit events for timing work: retrograde and direct stations, exact
 * degree hits of a transiting body on natal points, Ashtama Shani, and one
 * merged, sorted event list (`transitEvents`) labelled with the house from the
 * natal lagna and Moon.
 *
 * All positions are sidereal (the same `siderealLongitude` as `signStays`).
 * A station is where the sidereal longitude stops moving: the sidereal speed
 * changes sign. Searches step through time and bisect each change; results are
 * accurate to about `RESOLUTION_MS`. Pure: callers pass every instant.
 */
import { angleDiff, norm360 } from "./angles.js";
import { SIGNS, type BodyId, type GrahaId, type Sign } from "./constants.js";
import { houseFrom } from "./houses.js";
import {
  checkRange,
  eclipses,
  signStays,
  siderealLongitude,
  type Eclipse,
  type SignStay,
  type TransitBody,
} from "./transits.js";
import { signIndexOf } from "./zodiac.js";
import type { ChartPoints } from "./yogas.js";
import type { ChartOptions } from "./chart.js";

type Opts = Pick<ChartOptions, "ayanamsa" | "ephemeris" | "node">;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Bisection stops once the bracket is this narrow. */
export const RESOLUTION_MS = 10 * 60_000;
/** Default orb for an exact degree hit, in degrees. */
export const DEFAULT_HIT_ORB = 2;

/** Bodies that make stations (the Sun and Moon never do; the nodes are not tracked). */
export type StationBody = "Ma" | "Me" | "Ju" | "Ve" | "Sa";

const DEFAULT_STEP_DAYS: Record<TransitBody, number> = {
  Su: 1,
  Mo: 0.1,
  Ma: 1,
  Me: 0.5,
  Ve: 1,
  Ju: 2,
  Sa: 2,
  Ra: 2,
  Ke: 2,
};

/** Sidereal speed in degrees per day (central difference over ±1 hour). */
export function siderealSpeed(body: TransitBody, utc: Date, options: Opts = {}): number {
  const t = utc.getTime();
  const before = siderealLongitude(body, new Date(t - HOUR_MS), options);
  const after = siderealLongitude(body, new Date(t + HOUR_MS), options);
  return angleDiff(after, before) / (2 / 24);
}

function bisect(lo: number, hi: number, sameAsLo: (t: number) => boolean): number {
  while (hi - lo > RESOLUTION_MS) {
    const mid = (lo + hi) / 2;
    if (sameAsLo(mid)) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export type Station = {
  body: StationBody;
  kind: "retrograde" | "direct";
  at: Date;
  /** Sidereal longitude at the station. */
  longitude: number;
  signIndex: number;
  sign: Sign;
};

/** Retrograde and direct stations of one body with times inside the range. */
export function stations(
  body: StationBody,
  from: Date,
  to: Date,
  options: Opts & { stepDays?: number } = {},
): Station[] {
  checkRange(from, to);
  const step = (options.stepDays ?? DEFAULT_STEP_DAYS[body]) * DAY_MS;
  const forward = (t: number) => siderealSpeed(body, new Date(t), options) >= 0;
  const out: Station[] = [];
  const end = to.getTime();
  let prevT = from.getTime();
  let prev = forward(prevT);
  while (prevT < end) {
    const t = Math.min(prevT + step, end);
    const cur = forward(t);
    if (cur !== prev) {
      const at = new Date(bisect(prevT, t, (x) => forward(x) === prev));
      const longitude = siderealLongitude(body, at, options);
      const signIndex = signIndexOf(longitude);
      out.push({
        body,
        kind: prev ? "retrograde" : "direct",
        at,
        longitude,
        signIndex,
        sign: SIGNS[signIndex]!,
      });
    }
    prev = cur;
    prevT = t;
  }
  return out;
}

export type HitTarget = { id: BodyId | string; longitude: number };

export type DegreeHit = {
  body: TransitBody;
  target: string;
  /** Natal longitude that was hit. */
  targetLongitude: number;
  /** Start and end of the stay within the orb (clipped to the range). */
  start: Date;
  end: Date;
  /** Moments the transiting body crosses the exact degree (0–3 with retrogression). */
  exact: Date[];
  /** Closest approach inside the window and the separation then, degrees. */
  closestAt: Date;
  closestOrb: number;
};

/**
 * Windows in which `body` is within `orb` degrees (conjunction) of each target.
 * One window can contain several exact crossings when the body stations nearby.
 */
export function degreeHits(
  body: TransitBody,
  targets: readonly HitTarget[],
  from: Date,
  to: Date,
  options: Opts & { orb?: number; stepDays?: number } = {},
): DegreeHit[] {
  checkRange(from, to);
  const orb = options.orb ?? DEFAULT_HIT_ORB;
  const step = (options.stepDays ?? DEFAULT_STEP_DAYS[body]) * DAY_MS;
  const lonAt = (t: number) => siderealLongitude(body, new Date(t), options);
  const sepAt = (t: number, target: number) => angleDiff(lonAt(t), target);
  const end = to.getTime();

  type Open = { start: number; exact: number[]; bestT: number; best: number };
  const open: (Open | null)[] = targets.map(() => null);
  const out: DegreeHit[] = [];
  const close = (i: number, endT: number) => {
    const w = open[i]!;
    const target = targets[i]!;
    out.push({
      body,
      target: String(target.id),
      targetLongitude: norm360(target.longitude),
      start: new Date(w.start),
      end: new Date(endT),
      exact: w.exact.map((x) => new Date(x)),
      closestAt: new Date(w.bestT),
      closestOrb: w.best,
    });
    open[i] = null;
  };

  let prevT = from.getTime();
  let prevLon = lonAt(prevT);
  targets.forEach((tg, i) => {
    const s = angleDiff(prevLon, tg.longitude);
    if (Math.abs(s) <= orb) open[i] = { start: prevT, exact: [], bestT: prevT, best: Math.abs(s) };
  });
  while (prevT < end) {
    const t = Math.min(prevT + step, end);
    const lon = lonAt(t);
    targets.forEach((tg, i) => {
      const a = angleDiff(prevLon, tg.longitude);
      const b = angleDiff(lon, tg.longitude);
      const inA = Math.abs(a) <= orb;
      const inB = Math.abs(b) <= orb;
      // Entering: bisect the orb edge.
      if (!inA && inB) {
        const s = bisect(prevT, t, (x) => Math.abs(sepAt(x, tg.longitude)) > orb);
        open[i] = { start: s, exact: [], bestT: t, best: Math.abs(b) };
      }
      // A zero crossing between samples (never across the ±180° wrap).
      if (Math.sign(a) !== Math.sign(b) && Math.abs(a - b) < 90) {
        const x = bisect(prevT, t, (m) => Math.sign(sepAt(m, tg.longitude)) === Math.sign(a));
        if (!open[i]) open[i] = { start: x, exact: [], bestT: x, best: 0 };
        open[i]!.exact.push(x);
        open[i]!.bestT = x;
        open[i]!.best = Math.abs(sepAt(x, tg.longitude));
      } else if (open[i] && Math.abs(b) < open[i]!.best) {
        open[i]!.best = Math.abs(b);
        open[i]!.bestT = t;
      }
      // Leaving: bisect the orb edge and close the window.
      if (open[i] && !inB) {
        const e = bisect(prevT, t, (x) => Math.abs(sepAt(x, tg.longitude)) <= orb);
        close(i, e);
      }
    });
    prevLon = lon;
    prevT = t;
  }
  open.forEach((w, i) => {
    if (w) close(i, end);
  });
  return out.sort((x, y) => x.start.getTime() - y.start.getTime());
}

export type AshtamaShani = { start: Date; end: Date; signIndex: number; sign: Sign };

/** Shani transiting the 8th sign from the natal Moon sign. */
export function ashtamaShani(
  natalMoonSignIndex: number,
  from: Date,
  to: Date,
  options: Opts & { stays?: SignStay[] } = {},
): AshtamaShani[] {
  return (options.stays ?? signStays("Sa", from, to, options))
    .filter((s) => houseFrom(natalMoonSignIndex, s.signIndex) === 8)
    .map((s) => ({ start: s.start, end: s.end, signIndex: s.signIndex, sign: s.sign }));
}

export type TransitEventKind =
  "ingress" | "retrograde_station" | "direct_station" | "degree_hit" | "eclipse";

export type TransitEvent = {
  at: Date;
  kind: TransitEventKind;
  /** Transiting body; for eclipses "Su" (solar) or "Mo" (lunar). */
  body: TransitBody;
  /** Sign the event happens in (for an ingress, the sign entered). */
  signIndex: number;
  sign: Sign;
  houseFromLagna: number;
  houseFromMoon: number;
  /** Degree hits: the natal point hit and the separation at `at` (≈ 0 at an exact crossing). */
  target?: string;
  orb?: number;
  /** Eclipses only. */
  eclipseKind?: Eclipse["kind"];
};

export type TransitEventOptions = Opts & {
  /** Bodies whose sign changes are reported. Default Shani, Guru, Rahu, Ketu. */
  ingressBodies?: TransitBody[];
  /** Bodies whose stations are reported. Default Shani and Guru. */
  stationBodies?: StationBody[];
  /** Bodies checked for exact hits on natal points. Default Shani, Guru, Rahu, Ketu. */
  hitBodies?: TransitBody[];
  orb?: number;
  includeEclipses?: boolean;
};

/**
 * Merged, date-sorted transit events for one natal chart. Natal targets are
 * the nine grahas plus the lagna when `lagnaLongitude` is given. A degree-hit
 * window with no exact crossing (the body turns inside the orb) is reported
 * once, at its closest approach.
 */
export function transitEvents(
  natal: ChartPoints & { lagnaLongitude?: number },
  from: Date,
  to: Date,
  options: TransitEventOptions = {},
): TransitEvent[] {
  checkRange(from, to);
  const moonSign = signIndexOf(natal.longitudes.Mo);
  const label = (signIndex: number) => ({
    signIndex,
    sign: SIGNS[signIndex]!,
    houseFromLagna: houseFrom(natal.lagnaSign, signIndex),
    houseFromMoon: houseFrom(moonSign, signIndex),
  });
  const events: TransitEvent[] = [];

  for (const body of options.ingressBodies ?? (["Sa", "Ju", "Ra", "Ke"] as TransitBody[])) {
    // The first stay starts at `from` (clipped), not at a sign change.
    for (const stay of signStays(body, from, to, options).slice(1))
      events.push({ at: stay.start, kind: "ingress", body, ...label(stay.signIndex) });
  }

  for (const body of options.stationBodies ?? (["Sa", "Ju"] as StationBody[]))
    for (const s of stations(body, from, to, options))
      events.push({
        at: s.at,
        kind: s.kind === "retrograde" ? "retrograde_station" : "direct_station",
        body,
        ...label(s.signIndex),
      });

  const targets: HitTarget[] = (Object.entries(natal.longitudes) as [GrahaId, number][]).map(
    ([id, longitude]) => ({ id, longitude }),
  );
  if (natal.lagnaLongitude !== undefined)
    targets.push({ id: "La", longitude: natal.lagnaLongitude });
  for (const body of options.hitBodies ?? (["Sa", "Ju", "Ra", "Ke"] as TransitBody[]))
    for (const hit of degreeHits(body, targets, from, to, options)) {
      const moments = hit.exact.length ? hit.exact : [hit.closestAt];
      for (const at of moments) {
        const lon = siderealLongitude(body, at, options);
        events.push({
          at,
          kind: "degree_hit",
          body,
          ...label(signIndexOf(lon)),
          target: hit.target,
          orb: Math.abs(angleDiff(lon, hit.targetLongitude)),
        });
      }
    }

  if (options.includeEclipses ?? true)
    for (const e of eclipses(from, to, options))
      events.push({
        at: e.peak,
        kind: "eclipse",
        body: e.body === "solar" ? "Su" : "Mo",
        ...label(e.moon.signIndex),
        eclipseKind: e.kind,
      });

  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}
