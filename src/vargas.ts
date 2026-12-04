import { norm360 } from "./angles.js";

export type VargaId = "D1" | "D9";

/**
 * Longitude of a point within a divisional chart.
 *
 * D9 (navamsha): each sign is split into nine parts of 3°20′. Counting from
 * Mesha for the whole zodiac gives the classical rule (fire signs start at
 * Mesha, earth at Makara, air at Thula, water at Kataka), so the navamsha
 * longitude is simply `9 × λ mod 360`.
 */
export function vargaLongitude(siderealLongitude: number, varga: VargaId): number {
  switch (varga) {
    case "D1":
      return norm360(siderealLongitude);
    case "D9":
      return norm360(siderealLongitude * 9);
  }
}
