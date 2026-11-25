/**
 * Ashtakavarga (BPHS). For each of the seven grahas, eight contributors (the
 * seven grahas and the Lagna) give one bindu to the signs at fixed house
 * counts from themselves. Bhinnashtakavarga (BAV) totals are fixed: Su 48,
 * Mo 49, Ma 39, Me 54, Ju 56, Ve 52, Sa 39; Sarvashtakavarga (SAV) = 337.
 * Transit strength reads the bindus of the sign a planet transits.
 */
import type { GrahaId } from "./constants.js";
import { signAt } from "./houses.js";

export type AvGraha = "Su" | "Mo" | "Ma" | "Me" | "Ju" | "Ve" | "Sa";
export type AvContributor = AvGraha | "La";
export const AV_GRAHAS: readonly AvGraha[] = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"];
const CONTRIBUTORS: readonly AvContributor[] = [...AV_GRAHAS, "La"];

/** BENEFIC_HOUSES[planet][contributor] = houses from the contributor that receive a bindu. */
export const BENEFIC_HOUSES: Record<AvGraha, Record<AvContributor, number[]>> = {
  Su: {
    Su: [1, 2, 4, 7, 8, 9, 10, 11],
    Mo: [3, 6, 10, 11],
    Ma: [1, 2, 4, 7, 8, 9, 10, 11],
    Me: [3, 5, 6, 9, 10, 11, 12],
    Ju: [5, 6, 9, 11],
    Ve: [6, 7, 12],
    Sa: [1, 2, 4, 7, 8, 9, 10, 11],
    La: [3, 4, 6, 10, 11, 12],
  },
  Mo: {
    Su: [3, 6, 7, 8, 10, 11],
    Mo: [1, 3, 6, 7, 10, 11],
    Ma: [2, 3, 5, 6, 9, 10, 11],
    Me: [1, 3, 4, 5, 7, 8, 10, 11],
    Ju: [1, 4, 7, 8, 10, 11, 12],
    Ve: [3, 4, 5, 7, 9, 10, 11],
    Sa: [3, 5, 6, 11],
    La: [3, 6, 10, 11],
  },
  Ma: {
    Su: [3, 5, 6, 10, 11],
    Mo: [3, 6, 11],
    Ma: [1, 2, 4, 7, 8, 10, 11],
    Me: [3, 5, 6, 11],
    Ju: [6, 10, 11, 12],
    Ve: [6, 8, 11, 12],
    Sa: [1, 4, 7, 8, 9, 10, 11],
    La: [1, 3, 6, 10, 11],
  },
  Me: {
    Su: [5, 6, 9, 11, 12],
    Mo: [2, 4, 6, 8, 10, 11],
    Ma: [1, 2, 4, 7, 8, 9, 10, 11],
    Me: [1, 3, 5, 6, 9, 10, 11, 12],
    Ju: [6, 8, 11, 12],
    Ve: [1, 2, 3, 4, 5, 8, 9, 11],
    Sa: [1, 2, 4, 7, 8, 9, 10, 11],
    La: [1, 2, 4, 6, 8, 10, 11],
  },
  Ju: {
    Su: [1, 2, 3, 4, 7, 8, 9, 10, 11],
    Mo: [2, 5, 7, 9, 11],
    Ma: [1, 2, 4, 7, 8, 10, 11],
    Me: [1, 2, 4, 5, 6, 9, 10, 11],
    Ju: [1, 2, 3, 4, 7, 8, 10, 11],
    Ve: [2, 5, 6, 9, 10, 11],
    Sa: [3, 5, 6, 12],
    La: [1, 2, 4, 5, 6, 7, 9, 10, 11],
  },
  Ve: {
    Su: [8, 11, 12],
    Mo: [1, 2, 3, 4, 5, 8, 9, 11, 12],
    Ma: [3, 5, 6, 9, 11, 12],
    Me: [3, 5, 6, 9, 11],
    Ju: [5, 8, 9, 10, 11],
    Ve: [1, 2, 3, 4, 5, 8, 9, 10, 11],
    Sa: [3, 4, 5, 8, 9, 10, 11],
    La: [1, 2, 3, 4, 5, 8, 9, 11],
  },
  Sa: {
    Su: [1, 2, 4, 7, 8, 10, 11],
    Mo: [3, 6, 11],
    Ma: [3, 5, 6, 10, 11, 12],
    Me: [6, 8, 9, 10, 11, 12],
    Ju: [5, 6, 11, 12],
    Ve: [6, 11, 12],
    Sa: [3, 5, 6, 11],
    La: [1, 3, 4, 6, 10, 11],
  },
};

export type Ashtakavarga = {
  /** Bindus per sign (index 0 = Mesha) for each graha. */
  bav: Record<AvGraha, number[]>;
  /** Sum of the seven BAVs per sign. */
  sav: number[];
};

/** `signs` must hold the sign index of the seven grahas and the Lagna ("La"). */
export function ashtakavarga(signs: Record<AvContributor, number>): Ashtakavarga {
  const bav = {} as Record<AvGraha, number[]>;
  const sav = Array<number>(12).fill(0);
  for (const planet of AV_GRAHAS) {
    const row = Array<number>(12).fill(0);
    for (const c of CONTRIBUTORS)
      for (const h of BENEFIC_HOUSES[planet][c]) row[signAt(signs[c], h)]! += 1;
    bav[planet] = row;
    row.forEach((v, i) => (sav[i]! += v));
  }
  return { bav, sav };
}

/** Classical reading of SAV bindus in a sign: 28 is average. */
export function savStrength(bindus: number): "strong" | "average" | "weak" {
  return bindus >= 30 ? "strong" : bindus >= 25 ? "average" : "weak";
}

export const isAvGraha = (g: GrahaId): g is AvGraha => (AV_GRAHAS as readonly string[]).includes(g);
