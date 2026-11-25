/**
 * Lahiri (Chitrapaksha) ayanamsa.
 *
 * Defined by the Indian Calendar Reform Committee (1955) as 23°15′00.658″
 * (true, i.e. including nutation) on 1956-03-21. We anchor the *mean* value at
 * J2000.0 to the figure produced by Swiss Ephemeris `SE_SIDM_LAHIRI`, the
 * de facto reference used by Jagannatha Hora and most Vedic software, and
 * carry it to other dates with the IAU 2006 general precession in longitude
 * (Capitaine et al. 2003). Across 1900–2100 this reproduces Swiss Ephemeris
 * to ~0.01″ (see tests/golden.test.ts).
 *
 * Sidereal longitude = tropical apparent longitude − (mean ayanamsa + Δψ).
 * Subtracting the "true" ayanamsa (with nutation) from a true-equinox
 * longitude is the same as working entirely in the mean equinox.
 */

export type AyanamsaId = "lahiri";

/** Mean Lahiri ayanamsa at J2000.0 TT, degrees. */
const LAHIRI_MEAN_J2000 = 23.857092353;

/** IAU 2006 general precession in longitude p_A, arcseconds (T in TT centuries). */
export function generalPrecession(T: number): number {
  return (
    ((((-0.0000000383 * T - 0.000023857) * T + 0.00007964) * T + 1.1054348) * T + 5028.796195) * T
  );
}

/** Mean ayanamsa in degrees for Julian centuries TT since J2000. */
export function meanAyanamsa(T: number, id: AyanamsaId = "lahiri"): number {
  switch (id) {
    case "lahiri":
      return LAHIRI_MEAN_J2000 + generalPrecession(T) / 3600;
  }
}
