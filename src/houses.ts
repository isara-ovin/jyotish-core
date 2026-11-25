/**
 * Whole-sign house helpers, lordships, significators (karakas) and graha
 * drishti. Signs are indices with Mesha = 0; houses are 1–12.
 */
import { SIGN_LORDS, type GrahaId } from "./constants.js";

/** House of `sign` counted from `fromSign` (the reference sign is the 1st). */
export const houseFrom = (fromSign: number, sign: number) => ((sign - fromSign + 12) % 12) + 1;
/** Sign that is the `house`-th from `fromSign`. */
export const signAt = (fromSign: number, house: number) => (fromSign + house - 1 + 120) % 12;

export const houseLord = (lagnaSign: number, house: number): GrahaId =>
  SIGN_LORDS[signAt(lagnaSign, house)]!;

/** Houses ruled by `graha` for a lagna (Rahu and Ketu rule none). */
export function housesRuled(lagnaSign: number, graha: GrahaId): number[] {
  const out: number[] = [];
  for (let h = 1; h <= 12; h++) if (houseLord(lagnaSign, h) === graha) out.push(h);
  return out;
}

export const KENDRA = [1, 4, 7, 10] as const;
export const TRIKONA = [1, 5, 9] as const;
export const DUSTHANA = [6, 8, 12] as const;
export const UPACHAYA = [3, 6, 10, 11] as const;
export const isKendra = (h: number) => (KENDRA as readonly number[]).includes(h);
export const isTrikona = (h: number) => (TRIKONA as readonly number[]).includes(h);
export const isDusthana = (h: number) => (DUSTHANA as readonly number[]).includes(h);

/** Natural significators of each house. */
export const HOUSE_KARAKAS: Record<number, GrahaId[]> = {
  1: ["Su"],
  2: ["Ju"],
  3: ["Ma"],
  4: ["Mo", "Ve"],
  5: ["Ju"],
  6: ["Ma", "Sa"],
  7: ["Ve"],
  8: ["Sa"],
  9: ["Ju", "Su"],
  10: ["Su", "Me", "Ju", "Sa"],
  11: ["Ju"],
  12: ["Sa", "Ke"],
};

/** Natural benefics and malefics (the Moon and Mercury are treated as benefic here). */
export const NATURAL_BENEFICS: readonly GrahaId[] = ["Ju", "Ve", "Mo", "Me"];
export const NATURAL_MALEFICS: readonly GrahaId[] = ["Su", "Ma", "Sa", "Ra", "Ke"];

/**
 * Houses (counted from the graha's own sign) that a graha aspects with full
 * drishti. Every graha aspects the 7th; Kuja also the 4th and 8th, Guru the
 * 5th and 9th, Shani the 3rd and 10th. Rahu and Ketu are given the 7th only.
 */
export const DRISHTI: Record<GrahaId, number[]> = {
  Su: [7],
  Mo: [7],
  Ma: [4, 7, 8],
  Me: [7],
  Ju: [5, 7, 9],
  Ve: [7],
  Sa: [3, 7, 10],
  Ra: [7],
  Ke: [7],
};

/** Signs aspected by `graha` standing in `fromSign`. */
export const aspectedSigns = (graha: GrahaId, fromSign: number) =>
  DRISHTI[graha].map((h) => signAt(fromSign, h));

/** Grahas aspecting `targetSign`, given each graha's sign. */
export function aspectsOn(signs: Partial<Record<GrahaId, number>>, targetSign: number): GrahaId[] {
  return (Object.entries(signs) as [GrahaId, number][])
    .filter(([g, s]) => aspectedSigns(g, s).includes(targetSign))
    .map(([g]) => g);
}
