/**
 * Porondam (horoscope matching) as practised in Sri Lanka and South India.
 *
 * Implemented: the ten primary porondam (Dina/Nakshatra, Gana, Mahendra,
 * Stree Deergha, Yoni, Rashi, Rashyadhipathi, Vashya, Rajju, Vedha), plus
 * Varna, Nadi, Kuja dosha balance and Papa samya. Traditional sets of 20 add
 * further checks (Pakshi, Vruksha, Bhoota, Ayu, Gotra, ...) whose tables vary
 * between lineages; add them only once a jyotishi has signed off a table.
 *
 * Counts are "from the bride's star/sign to the groom's", inclusive, as in the
 * tradition. For couples where these roles don't apply, the caller picks an
 * order and the directional checks are evaluated both ways (see `porondam`).
 */
import { NAKSHATRAS, SIGNS, SIGN_LORDS, type GrahaId } from "./constants.js";
import { naturalRelation } from "./dignity.js";
import { houseFrom } from "./houses.js";
import { kujaDosha, signsOf, type ChartPoints } from "./yogas.js";

const NAK_SPAN = 360 / 27;

// ---------------------------------------------------------------- tables (index = nakshatra)

export type Gana = "deva" | "manushya" | "rakshasa";
export const GANA: readonly Gana[] = [
  "deva", "manushya", "rakshasa", "manushya", "deva", "manushya", "deva", "deva", "rakshasa",
  "rakshasa", "manushya", "manushya", "deva", "rakshasa", "deva", "rakshasa", "deva", "rakshasa",
  "rakshasa", "manushya", "manushya", "deva", "rakshasa", "rakshasa", "manushya", "manushya", "deva",
]; // prettier-ignore

export type Animal =
  | "horse" | "elephant" | "sheep" | "serpent" | "dog" | "cat" | "rat" | "cow" | "buffalo"
  | "tiger" | "deer" | "monkey" | "mongoose" | "lion"; // prettier-ignore
export const YONI: readonly { animal: Animal; male: boolean }[] = [
  { animal: "horse", male: true }, { animal: "elephant", male: true },
  { animal: "sheep", male: false }, { animal: "serpent", male: true },
  { animal: "serpent", male: false }, { animal: "dog", male: false },
  { animal: "cat", male: false }, { animal: "sheep", male: true },
  { animal: "cat", male: true }, { animal: "rat", male: true },
  { animal: "rat", male: false }, { animal: "cow", male: true },
  { animal: "buffalo", male: false }, { animal: "tiger", male: false },
  { animal: "buffalo", male: true }, { animal: "tiger", male: true },
  { animal: "deer", male: false }, { animal: "deer", male: true },
  { animal: "dog", male: true }, { animal: "monkey", male: true },
  { animal: "mongoose", male: true }, { animal: "monkey", male: false },
  { animal: "lion", male: false }, { animal: "horse", male: false },
  { animal: "lion", male: true }, { animal: "cow", male: false },
  { animal: "elephant", male: false },
]; // prettier-ignore
const YONI_ENEMIES: [Animal, Animal][] = [
  ["horse", "buffalo"],
  ["elephant", "lion"],
  ["sheep", "monkey"],
  ["serpent", "mongoose"],
  ["dog", "deer"],
  ["cat", "rat"],
  ["cow", "tiger"],
];

export type Rajju = "pada" | "kati" | "nabhi" | "kantha" | "shiro";
export const RAJJU: readonly Rajju[] = [
  "pada", "kati", "nabhi", "kantha", "shiro", "kantha", "nabhi", "kati", "pada",
  "pada", "kati", "nabhi", "kantha", "shiro", "kantha", "nabhi", "kati", "pada",
  "pada", "kati", "nabhi", "kantha", "shiro", "kantha", "nabhi", "kati", "pada",
]; // prettier-ignore

export type Nadi = "adi" | "madhya" | "antya";
export const NADI: readonly Nadi[] = [
  "adi", "madhya", "antya", "antya", "madhya", "adi", "adi", "madhya", "antya",
  "antya", "madhya", "adi", "adi", "madhya", "antya", "antya", "madhya", "adi",
  "adi", "madhya", "antya", "antya", "madhya", "adi", "adi", "madhya", "antya",
]; // prettier-ignore

/** Mutually obstructing (vedha) nakshatra groups. */
export const VEDHA_GROUPS: readonly number[][] = [
  [0, 17], [1, 16], [2, 15], [3, 14], [5, 21], [6, 20], [7, 19], [8, 18],
  [9, 26], [10, 25], [11, 24], [12, 23], [4, 13, 22],
]; // prettier-ignore

/** Signs that are vashya (controllable) to each sign. */
export const VASHYA: readonly number[][] = [
  [4, 7], [3, 6], [5], [7, 8], [6], [2, 11], [5, 9], [3], [11], [0, 10], [0], [9],
]; // prettier-ignore

/** Varna rank by sign: 4 Brahmin, 3 Kshatriya, 2 Vaishya, 1 Shudra. */
export const VARNA: readonly number[] = [3, 2, 1, 4, 3, 2, 1, 4, 3, 2, 1, 4];

// ---------------------------------------------------------------- types

export type CheckResult = "pass" | "partial" | "fail";
export type PorondamId =
  | "dina" | "gana" | "mahendra" | "stree_deergha" | "yoni" | "rashi" | "rashyadhipathi"
  | "vashya" | "rajju" | "vedha" | "varna" | "nadi" | "kuja" | "papa_samya"; // prettier-ignore

export type PorondamCheck = {
  id: PorondamId;
  name: string;
  result: CheckResult;
  points: number;
  max: number;
  /** "major" checks (Rajju, Vedha, Nadi, Kuja) weigh most in traditional advice. */
  severity: "major" | "minor";
  /** What each person contributes, e.g. "Bride Rohini, groom Hasta". */
  basis: string;
  note: string;
};

export type Porondam = {
  checks: PorondamCheck[];
  total: number;
  max: number;
  /** A major check failed (Rajju, Vedha, Nadi or Kuja imbalance). */
  majorFailure: boolean;
  verdict: "excellent" | "good" | "average" | "needs_care";
};

export type MatchPerson = { points: ChartPoints };

// ---------------------------------------------------------------- helpers

const nakOf = (lon: number) => Math.floor((((lon % 360) + 360) % 360) / NAK_SPAN) % 27;
/** Inclusive count from star a to star b (same star = 1). */
const starCount = (a: number, b: number) => ((b - a + 27) % 27) + 1;
const MALEFICS: GrahaId[] = ["Su", "Ma", "Sa", "Ra", "Ke"];
const PAPA_HOUSES = [1, 2, 4, 7, 8, 12];

function check(
  id: PorondamId,
  name: string,
  result: CheckResult,
  severity: PorondamCheck["severity"],
  basis: string,
  note: string,
  max = 1,
): PorondamCheck {
  const points = result === "pass" ? max : result === "partial" ? max / 2 : 0;
  return { id, name, result, points, max, severity, basis, note };
}

/** Malefics in the 1st, 2nd, 4th, 7th, 8th and 12th from Lagna and Chandra. */
export function papaPoints(points: ChartPoints): number {
  const signs = signsOf(points);
  let n = 0;
  for (const ref of [points.lagnaSign, signs.Mo])
    for (const g of MALEFICS) if (PAPA_HOUSES.includes(houseFrom(ref, signs[g]))) n++;
  return n;
}

// ---------------------------------------------------------------- main

/**
 * Matches two charts. `bride` and `groom` set the traditional direction of the
 * counted checks; pass `{ symmetric: true }` to take the better of both
 * directions (for couples where those roles don't apply).
 */
export function porondam(
  bride: MatchPerson,
  groom: MatchPerson,
  options: { symmetric?: boolean } = {},
): Porondam {
  if (options.symmetric) {
    const ab = porondam(bride, groom);
    const ba = porondam(groom, bride);
    const checks = ab.checks.map((c, i) => {
      const other = ba.checks[i]!;
      return other.points > c.points ? other : c;
    });
    return summarise(checks);
  }
  const bLon = bride.points.longitudes.Mo;
  const gLon = groom.points.longitudes.Mo;
  const bn = nakOf(bLon);
  const gn = nakOf(gLon);
  const bs = signsOf(bride.points).Mo;
  const gs = signsOf(groom.points).Mo;
  const B = NAKSHATRAS[bn]!;
  const G = NAKSHATRAS[gn]!;
  const stars = `Bride ${B}, groom ${G}`;
  const rashis = `Bride ${SIGNS[bs]}, groom ${SIGNS[gs]}`;
  const n = starCount(bn, gn);
  const checks: PorondamCheck[] = [];

  // 1. Dina (Nakshatra): count from bride's star to groom's; remainder after
  // dividing by 9 of 2, 4, 6, 8 or 0 is good.
  const rem = n % 9;
  checks.push(
    check(
      "dina",
      "Nakshatra (Dina)",
      bn === gn ? "partial" : [0, 2, 4, 6, 8].includes(rem) ? "pass" : "fail",
      "minor",
      stars,
      bn === gn
        ? "Both share one birth star, accepted with care in tradition."
        : `Counting ${n} stars gives remainder ${rem} after nines; ${[0, 2, 4, 6, 8].includes(rem) ? "favourable for health and harmony" : "traditionally less favourable for day-to-day harmony"}.`,
    ),
  );

  // 2. Gana: temperament.
  const bg = GANA[bn]!;
  const gg = GANA[gn]!;
  const gana: CheckResult =
    bg === gg
      ? "pass"
      : bg !== "rakshasa" && gg !== "rakshasa"
        ? "pass"
        : bg === "rakshasa"
          ? "fail"
          : "partial";
  checks.push(
    check(
      "gana",
      "Gana",
      gana,
      "minor",
      `Bride ${bg}, groom ${gg} gana`,
      gana === "pass"
        ? "Temperaments are compatible."
        : gana === "partial"
          ? "Temperaments differ; patience and understanding bridge the gap."
          : "Temperaments differ strongly; tradition advises extra care.",
    ),
  );

  // 3. Mahendra: prosperity and progeny.
  const mahendra = [4, 7, 10, 13, 16, 19, 22, 25].includes(n);
  checks.push(
    check(
      "mahendra",
      "Mahendra",
      mahendra ? "pass" : "fail",
      "minor",
      stars,
      mahendra
        ? "Supports prosperity, children and the growth of the family."
        : "Not present; read with the other checks.",
    ),
  );

  // 4. Stree Deergha: wellbeing of the bride; the groom's star should be well beyond hers.
  const sd: CheckResult = n > 13 ? "pass" : n > 7 ? "partial" : "fail";
  checks.push(
    check(
      "stree_deergha",
      "Stree Deergha",
      sd,
      "minor",
      stars,
      sd === "pass"
        ? "Favourable for lasting wellbeing and prosperity."
        : "The stars are close together; traditionally a minor concern.",
    ),
  );

  // 5. Yoni: physical and intimate compatibility.
  const by = YONI[bn]!;
  const gy = YONI[gn]!;
  const enemies = YONI_ENEMIES.some(
    ([a, b]) => (a === by.animal && b === gy.animal) || (a === gy.animal && b === by.animal),
  );
  const yoni: CheckResult =
    by.animal === gy.animal
      ? by.male !== gy.male
        ? "pass"
        : "partial"
      : enemies
        ? "fail"
        : "partial";
  checks.push(
    check(
      "yoni",
      "Yoni",
      yoni,
      "minor",
      `Bride ${by.animal}, groom ${gy.animal}`,
      yoni === "pass"
        ? "Strong natural attraction and physical harmony."
        : yoni === "fail"
          ? "Natural instincts differ; affection grows through patience and care."
          : "Moderate physical compatibility.",
    ),
  );

  // 6. Rashi: sign relationship (2/12 and 6/8 are avoided, 5/9 is mixed).
  const r = houseFrom(bs, gs);
  const rashi: CheckResult = [2, 12, 6, 8].includes(r)
    ? "fail"
    : [5, 9].includes(r)
      ? "partial"
      : "pass";
  checks.push(
    check(
      "rashi",
      "Rashi",
      rashi,
      "minor",
      rashis,
      `The groom's Moon sign is ${r}${r === 1 ? "st" : r === 2 ? "nd" : r === 3 ? "rd" : "th"} from the bride's; ` +
        (rashi === "pass"
          ? "a supportive relationship of minds."
          : rashi === "partial"
            ? "a workable relationship with some differences."
            : "a placement tradition reads as friction to work through."),
    ),
  );

  // 7. Rashyadhipathi: friendship of the Moon-sign lords.
  const bl = SIGN_LORDS[bs]!;
  const gl = SIGN_LORDS[gs]!;
  const rel = [naturalRelation(bl, gl), naturalRelation(gl, bl)];
  const lords: CheckResult =
    bl === gl || rel.every((x) => x === "friend")
      ? "pass"
      : rel.includes("enemy")
        ? rel.every((x) => x === "enemy")
          ? "fail"
          : "partial"
        : "partial";
  checks.push(
    check(
      "rashyadhipathi",
      "Rashyadhipathi",
      lords,
      "minor",
      `Lords ${bl} and ${gl}`,
      lords === "pass"
        ? "The ruling planets of both Moon signs are friendly."
        : lords === "fail"
          ? "The ruling planets are mutually unfriendly; outlooks may clash."
          : "The ruling planets are neutral towards each other.",
    ),
  );

  // 8. Vashya: mutual attraction and influence.
  const vashya = VASHYA[bs]!.includes(gs) || VASHYA[gs]!.includes(bs) || bs === gs;
  checks.push(
    check(
      "vashya",
      "Vashya",
      vashya ? "pass" : "fail",
      "minor",
      rashis,
      vashya
        ? "Natural mutual attraction and influence."
        : "Not present; attraction rests on other factors.",
    ),
  );

  // 9. Rajju: same rajju is the most serious traditional concern.
  const rajju = RAJJU[bn] !== RAJJU[gn];
  checks.push(
    check(
      "rajju",
      "Rajju",
      rajju ? "pass" : "fail",
      "major",
      `Bride ${RAJJU[bn]}, groom ${RAJJU[gn]} rajju`,
      rajju
        ? "Different rajju, as tradition requires for a long and secure union."
        : "Both stars share one rajju, which tradition treats seriously; consult an astrologer about remedies and the full charts.",
      2,
    ),
  );

  // 10. Vedha: mutually obstructing stars.
  const vedha = VEDHA_GROUPS.some((g) => bn !== gn && g.includes(bn) && g.includes(gn));
  checks.push(
    check(
      "vedha",
      "Vedha",
      vedha ? "fail" : "pass",
      "major",
      stars,
      vedha
        ? "The two stars obstruct each other, a traditional cause for caution."
        : "No obstruction between the stars.",
      2,
    ),
  );

  // 11. Varna: spiritual compatibility, groom's varna equal or higher.
  const varna = VARNA[gs]! >= VARNA[bs]!;
  checks.push(
    check(
      "varna",
      "Varna",
      varna ? "pass" : "partial",
      "minor",
      rashis,
      varna
        ? "Compatible spiritual temperament."
        : "Different spiritual temperaments; a minor factor.",
    ),
  );

  // 12. Nadi: constitution; the same nadi is avoided.
  checks.push(
    check(
      "nadi",
      "Nadi",
      NADI[bn] !== NADI[gn] ? "pass" : bn === gn ? "partial" : "fail",
      "major",
      `Bride ${NADI[bn]}, groom ${NADI[gn]} nadi`,
      NADI[bn] !== NADI[gn]
        ? "Different nadis, favoured for health and children."
        : "Both share one nadi (Nadi dosha); tradition advises reviewing the full charts.",
    ),
  );

  // 13. Kuja dosha balance.
  const bk = kujaDosha(bride.points).effective;
  const gk = kujaDosha(groom.points).effective;
  checks.push(
    check(
      "kuja",
      "Kuja dosha",
      bk === gk ? "pass" : "fail",
      "major",
      `Bride ${bk ? "has" : "has no"} effective Kuja dosha, groom ${gk ? "has" : "has no"}`,
      bk === gk
        ? bk
          ? "Both charts carry Kuja dosha, which balances out."
          : "Neither chart carries an effective Kuja dosha."
        : "Only one chart carries Kuja dosha; tradition recommends remedies or careful review.",
    ),
  );

  // 14. Papa samya: the groom's malefic weight should equal or exceed the bride's.
  const bp = papaPoints(bride.points);
  const gp = papaPoints(groom.points);
  checks.push(
    check(
      "papa_samya",
      "Papa samya",
      gp >= bp ? "pass" : gp + 2 >= bp ? "partial" : "fail",
      "minor",
      `Malefic points: bride ${bp}, groom ${gp}`,
      gp >= bp
        ? "Challenging influences are balanced between the charts."
        : "The bride's chart carries more challenging influences; patience and mutual support help.",
    ),
  );

  return summarise(checks);
}

function summarise(checks: PorondamCheck[]): Porondam {
  const total = checks.reduce((s, c) => s + c.points, 0);
  const max = checks.reduce((s, c) => s + c.max, 0);
  const majorFailure = checks.some((c) => c.severity === "major" && c.result === "fail");
  const ratio = total / max;
  const verdict = majorFailure
    ? "needs_care"
    : ratio >= 0.8
      ? "excellent"
      : ratio >= 0.65
        ? "good"
        : ratio >= 0.5
          ? "average"
          : "needs_care";
  return { checks, total, max, majorFailure, verdict };
}
