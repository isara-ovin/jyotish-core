/**
 * Named yes/no chart signals, evaluated from whole-sign placements before any
 * explanation is written, so rules and language models read flags instead of
 * re-deriving geometry. Each flag is a plain function of `ChartPoints`.
 *
 * Conventions (same as `houses.ts` and `yogas.ts`):
 * - Whole-sign houses from the lagna sign; signs are indices, Mesha = 0.
 * - Natural benefics: Guru, Shukra, Chandra, Budha. Natural malefics: Surya,
 *   Kuja, Shani, Rahu, Ketu.
 * - "Aspected by" means full graha drishti (`DRISHTI`); a graha in the same sign
 *   is conjunct, not aspecting.
 * - Two lords are "linked" when they are conjunct, in mutual aspect or in sign
 *   exchange (`associated`).
 */
import { GRAHAS, type GrahaId } from "./constants.js";
import {
  aspectedSigns,
  houseFrom,
  houseLord,
  NATURAL_BENEFICS,
  NATURAL_MALEFICS,
  signAt,
} from "./houses.js";
import { associated, kujaDosha, signsOf, type ChartPoints } from "./yogas.js";

export type HouseSignal = {
  house: number;
  signIndex: number;
  lord: GrahaId;
  /** House the lord occupies, counted from the lagna. */
  lordHouse: number;
  /** Grahas in the house, in `GRAHAS` order. */
  occupants: GrahaId[];
  benefics: GrahaId[];
  malefics: GrahaId[];
  /** Grahas that aspect the house sign with full drishti (occupants excluded). */
  aspectedBy: GrahaId[];
};

export type Signals = {
  lagnaSign: number;
  lagnaLord: GrahaId;
  moonSign: number;
  /** House of the Moon from the lagna. */
  moonHouse: number;
  /** Placement of each graha, counted from the lagna. */
  houses: Record<GrahaId, number>;
  seventh: HouseSignal;
  /** Shani is the 7th lord itself (Karka and Simha lagna); the two flags below are then false. */
  seventhLordIsSaturn: boolean;
  seventhLordConjunctSaturn: boolean;
  seventhLordAspectedBySaturn: boolean;
  /** Lords of the 5th and 7th are conjunct, in mutual aspect or in sign exchange. */
  fifthSeventhLordLink: boolean;
  tenthLordInSeventh: boolean;
  /** Grahas ruling both a kendra (4th, 7th, 10th) and a trikona (5th, 9th). */
  yogakarakas: GrahaId[];
  /** Kuja in the 1st, 2nd, 4th, 7th, 8th or 12th from the lagna (before cancellations). */
  kujaDoshaFromLagna: boolean;
  /** Same houses counted from the Moon (before cancellations). */
  kujaDoshaFromMoon: boolean;
  /** Kuja dosha indicated from lagna, Moon or Venus and not cancelled (see `kujaDosha`). */
  kujaDoshaEffective: boolean;
  /**
   * Kala Sarpa: all seven planets lie strictly within one half of the zodiac
   * bounded by Rahu and Ketu (longitudes, not signs). A planet exactly on the
   * axis breaks it.
   */
  kalaSarpa: boolean;
  /** Which half: from Rahu forward to Ketu, or from Ketu forward to Rahu. */
  kalaSarpaSide: "rahu_to_ketu" | "ketu_to_rahu" | null;
};

const PLANETS: readonly GrahaId[] = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"];
const norm = (d: number) => ((d % 360) + 360) % 360;

export function houseSignal(points: ChartPoints, house: number): HouseSignal {
  const signs = signsOf(points);
  const lagna = points.lagnaSign;
  const signIndex = signAt(lagna, house);
  const lord = houseLord(lagna, house);
  const occupants = GRAHAS.filter((g) => signs[g] === signIndex);
  return {
    house,
    signIndex,
    lord,
    lordHouse: houseFrom(lagna, signs[lord]),
    occupants,
    benefics: occupants.filter((g) => NATURAL_BENEFICS.includes(g)),
    malefics: occupants.filter((g) => NATURAL_MALEFICS.includes(g)),
    aspectedBy: GRAHAS.filter(
      (g) => signs[g] !== signIndex && aspectedSigns(g, signs[g]).includes(signIndex),
    ),
  };
}

function kalaSarpa(points: ChartPoints): Signals["kalaSarpaSide"] {
  const rahu = points.longitudes.Ra;
  // Offsets measured forward from Rahu: (0, 180) is Rahu→Ketu, (180, 360) Ketu→Rahu.
  const offsets = PLANETS.map((g) => norm(points.longitudes[g] - rahu));
  if (offsets.every((o) => o > 0 && o < 180)) return "rahu_to_ketu";
  if (offsets.every((o) => o > 180 && o < 360)) return "ketu_to_rahu";
  return null;
}

export function signals(points: ChartPoints): Signals {
  const signs = signsOf(points);
  const lagna = points.lagnaSign;
  const lord = (h: number) => houseLord(lagna, h);
  const houses = Object.fromEntries(GRAHAS.map((g) => [g, houseFrom(lagna, signs[g])])) as Record<
    GrahaId,
    number
  >;
  const seventh = houseSignal(points, 7);
  const l7 = seventh.lord;
  const l7IsSa = l7 === "Sa";
  const kuja = kujaDosha(points);
  const yogakarakas = PLANETS.filter(
    (g) => [4, 7, 10].some((k) => lord(k) === g) && [5, 9].some((t) => lord(t) === g),
  );
  const side = kalaSarpa(points);
  return {
    lagnaSign: lagna,
    lagnaLord: lord(1),
    moonSign: signs.Mo,
    moonHouse: houses.Mo,
    houses,
    seventh,
    seventhLordIsSaturn: l7IsSa,
    seventhLordConjunctSaturn: !l7IsSa && signs.Sa === signs[l7],
    seventhLordAspectedBySaturn: !l7IsSa && aspectedSigns("Sa", signs.Sa).includes(signs[l7]),
    fifthSeventhLordLink: associated(lord(5), l7, signs) !== null,
    tenthLordInSeventh: houses[lord(10)] === 7,
    yogakarakas,
    kujaDoshaFromLagna: kuja.fromLagna,
    kujaDoshaFromMoon: kuja.fromMoon,
    kujaDoshaEffective: kuja.effective,
    kalaSarpa: side !== null,
    kalaSarpaSide: side,
  };
}
