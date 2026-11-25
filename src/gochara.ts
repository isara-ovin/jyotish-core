/**
 * Gochara: transit results counted from the natal Moon sign (Phaladeepika
 * rules), with vedha (obstruction) and Chandra bala. A favourable transit is
 * obstructed when another graha transits its vedha house, except between
 * Surya and Shani, and Chandra and Budha (father–son pairs).
 */
import type { GrahaId } from "./constants.js";
import { houseFrom } from "./houses.js";

/** Favourable house from the Moon → its vedha house, per graha. */
export const GOCHARA: Record<GrahaId, Record<number, number>> = {
  Su: { 3: 9, 6: 12, 10: 4, 11: 5 },
  Mo: { 1: 5, 3: 9, 6: 12, 7: 2, 10: 4, 11: 8 },
  Ma: { 3: 12, 6: 9, 11: 5 },
  Me: { 2: 5, 4: 3, 6: 9, 8: 1, 10: 8, 11: 12 },
  Ju: { 2: 12, 5: 4, 7: 3, 9: 10, 11: 8 },
  Ve: { 1: 8, 2: 7, 3: 1, 4: 10, 5: 9, 8: 5, 9: 11, 11: 6, 12: 3 },
  Sa: { 3: 12, 6: 9, 11: 5 },
  Ra: { 3: 12, 6: 9, 11: 5 },
  Ke: { 3: 12, 6: 9, 11: 5 },
};

const NO_VEDHA: [GrahaId, GrahaId][] = [
  ["Su", "Sa"],
  ["Mo", "Me"],
];
const exempt = (a: GrahaId, b: GrahaId) =>
  NO_VEDHA.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export type GocharaResult = {
  graha: GrahaId;
  /** Transit house counted from the natal Moon sign. */
  houseFromMoon: number;
  favourable: boolean;
  /** Graha in the vedha house that cancels a favourable result. */
  obstructedBy: GrahaId | null;
  result: "good" | "obstructed" | "difficult";
};

/** Gochara for every graha whose current sign is given. */
export function gochara(
  natalMoonSign: number,
  transitSigns: Partial<Record<GrahaId, number>>,
): GocharaResult[] {
  const entries = Object.entries(transitSigns) as [GrahaId, number][];
  return entries.map(([graha, sign]) => {
    const h = houseFrom(natalMoonSign, sign);
    const vedhaHouse = GOCHARA[graha][h];
    const favourable = vedhaHouse !== undefined;
    const obstructedBy = favourable
      ? (entries.find(
          ([other, s]) =>
            other !== graha && !exempt(graha, other) && houseFrom(natalMoonSign, s) === vedhaHouse,
        )?.[0] ?? null)
      : null;
    return {
      graha,
      houseFromMoon: h,
      favourable,
      obstructedBy,
      result: !favourable ? "difficult" : obstructedBy ? "obstructed" : "good",
    };
  });
}

/** Chandra bala: the transiting Moon in the 1st, 3rd, 6th, 7th, 10th or 11th from the natal Moon. */
export const chandraBala = (natalMoonSign: number, moonSign: number) =>
  [1, 3, 6, 7, 10, 11].includes(houseFrom(natalMoonSign, moonSign));
