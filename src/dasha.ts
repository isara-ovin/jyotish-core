import { norm360 } from "./angles.js";
import {
  BODY_LABELS,
  NAKSHATRA_SPAN,
  VIMSHOTTARI_ORDER,
  VIMSHOTTARI_TOTAL_YEARS,
  VIMSHOTTARI_YEARS,
  type GrahaId,
} from "./constants.js";

/** Length of a dasha year in days. 365.25 (Julian year) is the common default. */
export const DEFAULT_DASHA_YEAR_DAYS = 365.25;
const DAY_MS = 86_400_000;

export type DashaPeriod = {
  lord: GrahaId;
  lordLabel: string;
  /** 1 = mahadasha, 2 = antardasha, 3 = pratyantardasha. */
  level: number;
  start: Date;
  end: Date;
  children: DashaPeriod[];
};

export type Vimshottari = {
  /** Lord of the Moon's birth nakshatra (first mahadasha). */
  birthLord: GrahaId;
  /** Fraction of the birth nakshatra already traversed by the Moon (0–1). */
  elapsedFraction: number;
  /** Remaining years of the first mahadasha at birth. */
  balanceYears: number;
  yearDays: number;
  periods: DashaPeriod[];
};

function subdivide(
  lord: GrahaId,
  start: number,
  durationMs: number,
  level: number,
  maxLevel: number,
): DashaPeriod[] {
  if (level > maxLevel) return [];
  const startIdx = VIMSHOTTARI_ORDER.indexOf(lord);
  const out: DashaPeriod[] = [];
  let t = start;
  for (let i = 0; i < 9; i++) {
    const sub = VIMSHOTTARI_ORDER[(startIdx + i) % 9]!;
    const len = (durationMs * VIMSHOTTARI_YEARS[sub]) / VIMSHOTTARI_TOTAL_YEARS;
    // Snap the last child to the parent's end to avoid floating-point drift.
    const end = i === 8 ? start + durationMs : t + len;
    out.push({
      lord: sub,
      lordLabel: BODY_LABELS[sub],
      level,
      start: new Date(Math.round(t)),
      end: new Date(Math.round(end)),
      children: subdivide(sub, t, end - t, level + 1, maxLevel),
    });
    t = end;
  }
  return out;
}

/**
 * Vimshottari dasha from the Moon's sidereal longitude at birth.
 * The first mahadasha starts before birth (by the elapsed fraction) so every
 * level is subdivided from its true start; `periods` covers one full 120-year
 * cycle from that virtual start.
 */
export function vimshottari(
  moonSiderealLongitude: number,
  birthUtc: Date,
  options: { levels?: number; yearDays?: number } = {},
): Vimshottari {
  const levels = Math.min(Math.max(options.levels ?? 2, 1), 3);
  const yearDays = options.yearDays ?? DEFAULT_DASHA_YEAR_DAYS;
  const yearMs = yearDays * DAY_MS;
  const lon = norm360(moonSiderealLongitude);
  const nakIdx = Math.floor(lon / NAKSHATRA_SPAN) % 27;
  const elapsedFraction = (lon - nakIdx * NAKSHATRA_SPAN) / NAKSHATRA_SPAN;
  const birthLord = VIMSHOTTARI_ORDER[nakIdx % 9]!;
  const firstYears = VIMSHOTTARI_YEARS[birthLord];
  const cycleStart = birthUtc.getTime() - elapsedFraction * firstYears * yearMs;

  const startIdx = VIMSHOTTARI_ORDER.indexOf(birthLord);
  const periods: DashaPeriod[] = [];
  let t = cycleStart;
  for (let i = 0; i < 9; i++) {
    const lord = VIMSHOTTARI_ORDER[(startIdx + i) % 9]!;
    const len = VIMSHOTTARI_YEARS[lord] * yearMs;
    periods.push({
      lord,
      lordLabel: BODY_LABELS[lord],
      level: 1,
      start: new Date(Math.round(t)),
      end: new Date(Math.round(t + len)),
      children: subdivide(lord, t, len, 2, levels),
    });
    t += len;
  }
  return {
    birthLord,
    elapsedFraction,
    balanceYears: firstYears * (1 - elapsedFraction),
    yearDays,
    periods,
  };
}

/** Chain of periods (mahadasha → antardasha → …) running at `at`. */
export function activeDashas(periods: DashaPeriod[], at: Date): DashaPeriod[] {
  const t = at.getTime();
  const p = periods.find((d) => d.start.getTime() <= t && t < d.end.getTime());
  return p ? [p, ...activeDashas(p.children, at)] : [];
}
