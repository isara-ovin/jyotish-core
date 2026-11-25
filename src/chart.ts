import { DEG, distanceToBoundary, norm360 } from "./angles.js";
import { meanAyanamsa, type AyanamsaId } from "./ayanamsa.js";
import {
  BODY_LABELS,
  GRAHAS,
  NAKSHATRA_SPAN,
  PADA_SPAN,
  SIGN_SPAN,
  type BodyId,
  type GrahaId,
} from "./constants.js";
import { vimshottari, DEFAULT_DASHA_YEAR_DAYS, type Vimshottari } from "./dasha.js";
import { astronomyEngineEphemeris, type Ephemeris, type EclipticPosition } from "./ephemeris.js";
import { JyotishError } from "./errors.js";
import { resolveMoment, type BirthMoment, type ResolvedMoment } from "./time.js";
import { VARGAS, vargaLongitude, type VargaId } from "./vargas.js";
import { placement, wholeSignHouse, type ZodiacPlacement } from "./zodiac.js";

/** Bump when any calculation changes output, so stored snapshots stay traceable. */
export const ENGINE_VERSION = "0.2.0";

export type NodeType = "true" | "mean";
export type HouseSystem = "whole_sign";

export type ChartOptions = {
  ayanamsa?: AyanamsaId;
  node?: NodeType;
  houseSystem?: HouseSystem;
  /** Dasha depth: 1 mahadasha, 2 + antardasha (default), 3 + pratyantardasha. */
  dashaLevels?: number;
  dashaYearDays?: number;
  ephemeris?: Ephemeris;
};

export type Location = { latitude: number; longitude: number };
export type BirthInput = BirthMoment & Location;

export type ChartMethod = {
  id: "parashari";
  label: string;
  engineVersion: string;
  ephemeris: { id: string; version: string };
  ayanamsa: AyanamsaId;
  node: NodeType;
  houseSystem: HouseSystem;
  dashaYearDays: number;
};

export type BodyPosition = ZodiacPlacement & {
  id: BodyId;
  label: string;
  /** Tropical apparent longitude (true equinox of date). */
  tropicalLongitude: number;
  /** Ecliptic latitude, degrees (0 for nodes and lagna). */
  latitude: number;
  /** Longitude rate, degrees per day (0 for the lagna). */
  speed: number;
  /** Nodes are always reported retrograde, as is conventional. */
  retrograde: boolean;
};

export type VargaBody = ZodiacPlacement & { id: BodyId; label: string; house: number };
export type VargaChart = {
  varga: VargaId;
  lagnaSignIndex: number;
  bodies: VargaBody[];
  /** One cell per sign (Mesha = 0) with its house and occupants. */
  cells: { signIndex: number; house: number; bodies: BodyId[] }[];
};

export type ChartWarning =
  | {
      kind: "near_boundary";
      body: BodyId;
      boundary: "sign" | "nakshatra" | "pada";
      /** Arc distance to the boundary, arcminutes. */
      distanceArcmin: number;
    }
  | { kind: "ambiguous_local_time" | "nonexistent_local_time" | "high_latitude" };

export type NatalChart = {
  method: ChartMethod;
  moment: ResolvedMoment;
  location: Location;
  /** True ayanamsa (including nutation) in degrees. */
  ayanamsa: number;
  bodies: BodyPosition[];
  vargas: Record<VargaId, VargaChart>;
  summary: {
    lagna: string;
    lagnaLord: string;
    rashi: string;
    rashiLord: string;
    nakshatra: string;
    nakshatraLord: string;
    pada: number;
  };
  dasha: Vimshottari;
  warnings: ChartWarning[];
};

/**
 * Distance under which a placement is "too close to call": different reference
 * software can disagree at this level, so the UI should say so instead of
 * presenting one side as certain.
 */
export const BOUNDARY_TOLERANCE_DEG = 1 / 60;
export const HIGH_LATITUDE_DEG = 60;

const PLANETS = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"] as const;

function validateLocation(loc: Location) {
  if (!Number.isFinite(loc.latitude) || Math.abs(loc.latitude) > 89.9)
    throw new JyotishError("VALIDATION", "Latitude must be between -89.9 and 89.9.", "latitude");
  if (!Number.isFinite(loc.longitude) || Math.abs(loc.longitude) > 180)
    throw new JyotishError("VALIDATION", "Longitude must be between -180 and 180.", "longitude");
}

/** Tropical ascendant (true equinox of date), degrees. */
export function tropicalAscendant(eph: Ephemeris, utc: Date, loc: Location): number {
  const ramc = (eph.gast(utc) + loc.longitude) * DEG;
  const eps = eph.trueObliquity(utc) * DEG;
  const phi = loc.latitude * DEG;
  return norm360(
    Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) /
      DEG,
  );
}

/** True ayanamsa (mean + nutation in longitude), degrees. */
export function trueAyanamsa(eph: Ephemeris, utc: Date, id: AyanamsaId = "lahiri"): number {
  return meanAyanamsa(eph.julianCenturiesTT(utc), id) + eph.nutationLongitude(utc);
}

/** Sidereal lagna for an instant and place. */
export function siderealAscendant(
  utc: Date,
  loc: Location,
  options: Pick<ChartOptions, "ayanamsa" | "ephemeris"> = {},
): number {
  const eph = options.ephemeris ?? astronomyEngineEphemeris;
  return norm360(tropicalAscendant(eph, utc, loc) - trueAyanamsa(eph, utc, options.ayanamsa));
}

function methodLabel(m: Omit<ChartMethod, "label">): string {
  return [
    "Parashari",
    m.ayanamsa === "lahiri" ? "Lahiri" : m.ayanamsa,
    "whole sign",
    `${m.node} node`,
  ].join(" · ");
}

function buildVarga(varga: VargaId, bodies: BodyPosition[]): VargaChart {
  const vb: VargaBody[] = bodies.map((b) => ({
    ...placement(vargaLongitude(b.longitude, varga)),
    id: b.id,
    label: b.label,
    house: 0,
  }));
  const lagnaSignIndex = vb.find((b) => b.id === "La")!.signIndex;
  for (const b of vb) b.house = wholeSignHouse(b.signIndex, lagnaSignIndex);
  return {
    varga,
    lagnaSignIndex,
    bodies: vb,
    cells: Array.from({ length: 12 }, (_, signIndex) => ({
      signIndex,
      house: wholeSignHouse(signIndex, lagnaSignIndex),
      bodies: vb.filter((b) => b.signIndex === signIndex && b.id !== "La").map((b) => b.id),
    })),
  };
}

export function boundaryWarnings(bodies: BodyPosition[]): ChartWarning[] {
  const out: ChartWarning[] = [];
  for (const b of bodies) {
    // Pada boundaries include every nakshatra and sign boundary; report the coarsest one hit.
    const checks: ["sign" | "nakshatra" | "pada", number][] = [
      ["sign", SIGN_SPAN],
      ["nakshatra", NAKSHATRA_SPAN],
      ["pada", PADA_SPAN],
    ];
    for (const [boundary, span] of checks) {
      const d = distanceToBoundary(b.longitude, span);
      if (d < BOUNDARY_TOLERANCE_DEG) {
        out.push({ kind: "near_boundary", body: b.id, boundary, distanceArcmin: d * 60 });
        break;
      }
    }
  }
  return out;
}

/**
 * Sidereal positions of the nine grahas and the lagna at an instant.
 * Also used for moment charts (tathkala) and transits.
 */
export function siderealBodies(
  utc: Date,
  loc: Location,
  options: Pick<ChartOptions, "ayanamsa" | "node" | "ephemeris"> = {},
): { ayanamsa: number; bodies: BodyPosition[] } {
  const eph = options.ephemeris ?? astronomyEngineEphemeris;
  const ayanamsa = trueAyanamsa(eph, utc, options.ayanamsa);
  const toBody = (id: BodyId, pos: EclipticPosition, retrograde: boolean): BodyPosition => ({
    ...placement(pos.lon - ayanamsa),
    id,
    label: BODY_LABELS[id],
    tropicalLongitude: pos.lon,
    latitude: pos.lat,
    speed: pos.speed,
    retrograde,
  });
  const bodies: BodyPosition[] = PLANETS.map((id) => {
    const pos = eph.planet(id, utc);
    return toBody(id, pos, id !== "Su" && id !== "Mo" && pos.speed < 0);
  });
  const rahu = (options.node ?? "true") === "true" ? eph.trueNode(utc) : eph.meanNode(utc);
  bodies.push(toBody("Ra", rahu, true));
  bodies.push(toBody("Ke", { ...rahu, lon: norm360(rahu.lon + 180) }, true));
  bodies.push(toBody("La", { lon: tropicalAscendant(eph, utc, loc), lat: 0, speed: 0 }, false));
  // Keep the canonical order Su…Ke, La used by the app.
  const order: BodyId[] = [...GRAHAS, "La"];
  bodies.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { ayanamsa, bodies };
}

export function computeChart(input: BirthInput, options: ChartOptions = {}): NatalChart {
  validateLocation(input);
  const eph = options.ephemeris ?? astronomyEngineEphemeris;
  const moment = resolveMoment(input);
  const location = { latitude: input.latitude, longitude: input.longitude };
  const base = {
    id: "parashari" as const,
    engineVersion: ENGINE_VERSION,
    ephemeris: { id: eph.id, version: eph.version },
    ayanamsa: options.ayanamsa ?? "lahiri",
    node: options.node ?? "true",
    houseSystem: options.houseSystem ?? "whole_sign",
    dashaYearDays: options.dashaYearDays ?? DEFAULT_DASHA_YEAR_DAYS,
  };
  const method: ChartMethod = { ...base, label: methodLabel(base) };

  const { ayanamsa, bodies } = siderealBodies(moment.utc, location, {
    ayanamsa: method.ayanamsa,
    node: method.node,
    ephemeris: eph,
  });
  const byId = (id: BodyId) => bodies.find((b) => b.id === id)!;
  const lagna = byId("La");
  const moon = byId("Mo");

  const warnings: ChartWarning[] = [];
  if (moment.ambiguous) warnings.push({ kind: "ambiguous_local_time" });
  if (moment.nonexistent) warnings.push({ kind: "nonexistent_local_time" });
  if (Math.abs(location.latitude) > HIGH_LATITUDE_DEG) warnings.push({ kind: "high_latitude" });
  warnings.push(...boundaryWarnings(bodies));

  const label = (id: GrahaId) => BODY_LABELS[id];
  return {
    method,
    moment,
    location,
    ayanamsa,
    bodies,
    vargas: Object.fromEntries(VARGAS.map((v) => [v, buildVarga(v, bodies)])) as Record<
      VargaId,
      VargaChart
    >,
    summary: {
      lagna: lagna.sign,
      lagnaLord: label(lagna.signLord),
      rashi: moon.sign,
      rashiLord: label(moon.signLord),
      nakshatra: moon.nakshatra,
      nakshatraLord: label(moon.nakshatraLord),
      pada: moon.pada,
    },
    dasha: vimshottari(moon.longitude, moment.utc, {
      levels: options.dashaLevels ?? 2,
      yearDays: method.dashaYearDays,
    }),
    warnings,
  };
}
