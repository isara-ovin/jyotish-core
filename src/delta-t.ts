import { DeltaT_EspenakMeeus } from "astronomy-engine";

/**
 * ΔT = TT − UT, seconds.
 *
 * - Before 2000: Espenak & Meeus (2006) polynomials (within ~1 s of observed
 *   values over 1900–2000, i.e. < 0.5″ of Moon motion).
 * - 2000–2028: observed/predicted IERS values (1 January of each year).
 * - After 2028: ΔT cannot be known in advance. We follow the extrapolation used
 *   by Swiss Ephemeris 2.10, so future charts agree with mainstream jyotish
 *   software. astronomy-engine's built-in polynomial runs ~100 s high by 2100,
 *   which would move the Moon by ~1′.
 */
const KNOTS: readonly [year: number, seconds: number][] = [
  [2000, 63.83],
  [2001, 64.09],
  [2002, 64.3],
  [2003, 64.47],
  [2004, 64.57],
  [2005, 64.69],
  [2006, 64.85],
  [2007, 65.15],
  [2008, 65.46],
  [2009, 65.78],
  [2010, 66.07],
  [2011, 66.32],
  [2012, 66.6],
  [2013, 66.91],
  [2014, 67.28],
  [2015, 67.64],
  [2016, 68.1],
  [2017, 68.59],
  [2018, 68.97],
  [2019, 69.22],
  [2020, 69.36],
  [2021, 69.36],
  [2022, 69.29],
  [2023, 69.18],
  [2024, 69.1],
  [2025, 69.0],
  [2026, 68.9],
  [2027, 68.8],
  [2028, 68.8],
  [2029, 69.04],
  [2030, 69.28],
  [2035, 70.51],
  [2040, 71.8],
  [2050, 74.58],
  [2060, 77.64],
  [2075, 82.81],
  [2100, 93.18],
  [2125, 106.06],
  [2150, 121.66],
  [2200, 163.0],
];

const DAYS_PER_YEAR = 365.2425;

/** `ut` is days since J2000.0 (astronomy-engine convention). */
export function deltaT(ut: number): number {
  const year = 2000 + ut / DAYS_PER_YEAR;
  const first = KNOTS[0]!;
  if (year < first[0]) return DeltaT_EspenakMeeus(ut);
  for (let i = 1; i < KNOTS.length; i++) {
    const [y1, v1] = KNOTS[i]!;
    if (year <= y1) {
      const [y0, v0] = KNOTS[i - 1]!;
      return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
    }
  }
  // Beyond the table: continue the last slope.
  const [y0, v0] = KNOTS[KNOTS.length - 2]!;
  const [y1, v1] = KNOTS[KNOTS.length - 1]!;
  return v1 + ((v1 - v0) * (year - y1)) / (y1 - y0);
}
