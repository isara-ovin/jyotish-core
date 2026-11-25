import { norm360 } from "./angles.js";

/**
 * Divisional charts (Parashara).
 * - D1 rashi; D9 navamsha (marriage, dharma).
 * - D7 saptamsha (children): 7 parts of 4°17′; odd signs count from the sign
 *   itself, even signs from the 7th sign.
 * - D10 dashamsha (career): 10 parts of 3°; odd signs from the sign itself,
 *   even signs from the 9th sign.
 * - D24 chaturvimshamsha (education): 24 parts of 1°15′; odd signs from Simha,
 *   even signs from Kataka.
 * "Odd" means Mesha, Mithuna, ... (index 0, 2, ...).
 */
export type VargaId = "D1" | "D9" | "D7" | "D10" | "D24";
export const VARGAS: readonly VargaId[] = ["D1", "D9", "D7", "D10", "D24"];

function division(lon: number, parts: number, start: (sign: number, odd: boolean) => number) {
  const l = norm360(lon);
  const sign = Math.floor(l / 30) % 12;
  const within = l - sign * 30;
  const size = 30 / parts;
  const part = Math.min(parts - 1, Math.floor(within / size));
  const frac = (within - part * size) / size;
  const target = (start(sign, sign % 2 === 0) + part) % 12;
  return norm360(target * 30 + frac * 30);
}

/** Longitude of a point within a divisional chart. */
export function vargaLongitude(siderealLongitude: number, varga: VargaId): number {
  switch (varga) {
    case "D1":
      return norm360(siderealLongitude);
    case "D9":
      // Counting from Mesha across the whole zodiac reproduces the element rule.
      return norm360(siderealLongitude * 9);
    case "D7":
      return division(siderealLongitude, 7, (s, odd) => (odd ? s : s + 6));
    case "D10":
      return division(siderealLongitude, 10, (s, odd) => (odd ? s : s + 8));
    case "D24":
      return division(siderealLongitude, 24, (_s, odd) => (odd ? 4 : 3));
  }
}

/** Sign index (Mesha = 0) of a point in a divisional chart. */
export const vargaSign = (siderealLongitude: number, varga: VargaId) =>
  Math.floor(vargaLongitude(siderealLongitude, varga) / 30) % 12;
