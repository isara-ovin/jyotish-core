import * as Astronomy from "astronomy-engine";
import { DEG, angleDiff, norm360 } from "./angles.js";
import { deltaT } from "./delta-t.js";

// astronomy-engine keeps ΔT as process-wide state; install ours once on load.
Astronomy.SetDeltaTFunction(deltaT);

/** Physical bodies whose positions come from an ephemeris (nodes are derived). */
export type PlanetId = "Su" | "Mo" | "Ma" | "Me" | "Ju" | "Ve" | "Sa";

export type EclipticPosition = {
  /** Apparent geocentric longitude, true ecliptic and equinox of date, degrees. */
  lon: number;
  /** Ecliptic latitude, degrees. */
  lat: number;
  /** Longitude rate, degrees per day (negative = retrograde). */
  speed: number;
};

/**
 * Astronomy back end. All angles are tropical (true equinox of date); the
 * sidereal conversion happens in `ayanamsa.ts`. Implemented today by
 * astronomy-engine (MIT); a Swiss Ephemeris adapter can implement the same
 * interface if a professional licence is obtained.
 */
export interface Ephemeris {
  readonly id: string;
  readonly version: string;
  planet(body: PlanetId, utc: Date): EclipticPosition;
  /** Osculating (true) lunar ascending node. */
  trueNode(utc: Date): EclipticPosition;
  /** Mean lunar ascending node (mean orbit, but true equinox of date like everything else). */
  meanNode(utc: Date): EclipticPosition;
  /** Nutation in longitude Δψ, degrees. */
  nutationLongitude(utc: Date): number;
  /** True obliquity of the ecliptic, degrees. */
  trueObliquity(utc: Date): number;
  /** Greenwich apparent sidereal time, degrees. */
  gast(utc: Date): number;
  /** Julian centuries of TT since J2000.0. */
  julianCenturiesTT(utc: Date): number;
}

const BODY: Record<PlanetId, Astronomy.Body> = {
  Su: Astronomy.Body.Sun,
  Mo: Astronomy.Body.Moon,
  Ma: Astronomy.Body.Mars,
  Me: Astronomy.Body.Mercury,
  Ju: Astronomy.Body.Jupiter,
  Ve: Astronomy.Body.Venus,
  Sa: Astronomy.Body.Saturn,
};

/** Half-width of the central difference used for speeds, in days. */
const SPEED_STEP_DAYS = 1 / 24;
const DAY_MS = 86_400_000;

function shift(utc: Date, days: number): Date {
  return new Date(utc.getTime() + days * DAY_MS);
}

function withSpeed(utc: Date, f: (t: Date) => { lon: number; lat: number }): EclipticPosition {
  const now = f(utc);
  const before = f(shift(utc, -SPEED_STEP_DAYS)).lon;
  const after = f(shift(utc, SPEED_STEP_DAYS)).lon;
  return {
    lon: now.lon,
    lat: now.lat,
    speed: angleDiff(after, before) / (2 * SPEED_STEP_DAYS),
  };
}

function apparentPlanet(body: PlanetId, utc: Date) {
  const time = Astronomy.MakeTime(utc);
  // GeoVector corrects for light time; aberration=true gives the apparent direction.
  const ecl = Astronomy.Ecliptic(Astronomy.GeoVector(BODY[body], time, true));
  return { lon: norm360(ecl.elon), lat: ecl.elat };
}

/** Osculating ascending node from the Moon's geocentric state vector. */
function osculatingNode(utc: Date) {
  const time = Astronomy.MakeTime(utc);
  const state = Astronomy.RotateState(
    Astronomy.Rotation_EQJ_ECT(time),
    Astronomy.GeoMoonState(time),
  );
  // Orbit normal h = r × v; the ascending node points along ẑ × h.
  const hx = state.y * state.vz - state.z * state.vy;
  const hy = state.z * state.vx - state.x * state.vz;
  return { lon: norm360(Math.atan2(hx, -hy) / DEG), lat: 0 };
}

/** Meeus, Astronomical Algorithms (2nd ed.) eq. 47.7, mean equinox of date. */
function meanNodeLon(T: number): number {
  return norm360(
    125.0445479 -
      1934.1362891 * T +
      0.0020754 * T * T +
      (T * T * T) / 467441 -
      (T * T * T * T) / 60616000,
  );
}

function centuriesTT(utc: Date): number {
  return Astronomy.MakeTime(utc).tt / 36525;
}

export const astronomyEngineEphemeris: Ephemeris = {
  id: "astronomy-engine",
  version: "2.1.19",
  planet: (body, utc) => withSpeed(utc, (t) => apparentPlanet(body, t)),
  trueNode: (utc) => withSpeed(utc, osculatingNode),
  meanNode: (utc) =>
    withSpeed(utc, (t) => ({
      lon: norm360(
        meanNodeLon(centuriesTT(t)) + Astronomy.e_tilt(Astronomy.MakeTime(t)).dpsi / 3600,
      ),
      lat: 0,
    })),
  nutationLongitude: (utc) => Astronomy.e_tilt(Astronomy.MakeTime(utc)).dpsi / 3600,
  trueObliquity: (utc) => Astronomy.e_tilt(Astronomy.MakeTime(utc)).tobl,
  gast: (utc) => Astronomy.SiderealTime(utc) * 15,
  julianCenturiesTT: centuriesTT,
};
