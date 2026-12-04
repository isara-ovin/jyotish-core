/**
 * A first set of classical yogas and doshas, detected from whole-sign
 * placements. Each result names the grahas involved and a short rule note so
 * explanations can cite exactly why it was found.
 */
import { BODY_LABELS, GRAHAS, SIGN_LORDS, type GrahaId } from "./constants.js";
import { dignity } from "./dignity.js";
import { aspectedSigns, houseFrom, houseLord, isKendra } from "./houses.js";

export type ChartPoints = {
  lagnaSign: number;
  /** Sidereal longitudes of the nine grahas. */
  longitudes: Record<GrahaId, number>;
};

export type YogaKind =
  "raja" | "dhana" | "mahapurusha" | "lunar" | "solar" | "viparita" | "neecha_bhanga" | "dosha";

export type Yoga = {
  id: string;
  name: string;
  kind: YogaKind;
  grahas: GrahaId[];
  /** Whether a classical cancellation applies (doshas and Kemadruma). */
  cancelled?: boolean;
  note: string;
};

const signOf = (lon: number) => Math.floor((((lon % 360) + 360) % 360) / 30) % 12;
const L = (g: GrahaId) => BODY_LABELS[g];
/** 1 → "1st", 2 → "2nd", 3 → "3rd", 11 → "11th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen
    ? "th"
    : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th");
  return `${n}${suffix}`;
}

export function signsOf(points: ChartPoints): Record<GrahaId, number> {
  return Object.fromEntries(GRAHAS.map((g) => [g, signOf(points.longitudes[g])])) as Record<
    GrahaId,
    number
  >;
}

/**
 * How two grahas are associated: conjunct (same sign), in mutual aspect, or in
 * sign exchange (parivartana); `null` if none applies or `a === b`.
 */
export function associated(a: GrahaId, b: GrahaId, signs: Record<GrahaId, number>): string | null {
  if (a === b) return null;
  if (signs[a] === signs[b]) return "conjunct";
  if (
    aspectedSigns(a, signs[a]).includes(signs[b]) &&
    aspectedSigns(b, signs[b]).includes(signs[a])
  )
    return "in mutual aspect";
  if (SIGN_LORDS[signs[a]] === b && SIGN_LORDS[signs[b]] === a) return "in sign exchange";
  return null;
}

const MAHAPURUSHA: Partial<Record<GrahaId, string>> = {
  Ma: "Ruchaka",
  Me: "Bhadra",
  Ju: "Hamsa",
  Ve: "Malavya",
  Sa: "Sasa",
};

export function detectYogas(points: ChartPoints): Yoga[] {
  const signs = signsOf(points);
  const lagna = points.lagnaSign;
  const house = (g: GrahaId) => houseFrom(lagna, signs[g]);
  const dig = (g: GrahaId) => dignity(g, points.longitudes[g], signs);
  const out: Yoga[] = [];

  // Gaja Kesari: Guru in a kendra from Chandra.
  if (isKendra(houseFrom(signs.Mo, signs.Ju)))
    out.push({
      id: "gaja_kesari",
      name: "Gaja Kesari Yoga",
      kind: "lunar",
      grahas: ["Ju", "Mo"],
      note: `Guru is in the ${ordinal(houseFrom(signs.Mo, signs.Ju))} house from Chandra (a kendra).`,
    });

  // Pancha Mahapurusha: Ma/Me/Ju/Ve/Sa in own or exalted sign in a kendra from Lagna.
  for (const [g, name] of Object.entries(MAHAPURUSHA) as [GrahaId, string][]) {
    const d = dig(g);
    if ((d === "own" || d === "exalted" || d === "moolatrikona") && isKendra(house(g)))
      out.push({
        id: `mahapurusha_${name.toLowerCase()}`,
        name: `${name} Yoga`,
        kind: "mahapurusha",
        grahas: [g],
        note: `${L(g)} is ${d === "exalted" ? "exalted" : "in its own sign"} in the ${ordinal(house(g))} house, a kendra.`,
      });
  }

  // Budhaditya: Surya and Budha together.
  if (signs.Su === signs.Me)
    out.push({
      id: "budhaditya",
      name: "Budhaditya Yoga",
      kind: "solar",
      grahas: ["Su", "Me"],
      note: "Surya and Budha occupy the same sign.",
    });

  // Chandra-Mangala: Chandra and Kuja together.
  if (signs.Mo === signs.Ma)
    out.push({
      id: "chandra_mangala",
      name: "Chandra-Mangala Yoga",
      kind: "dhana",
      grahas: ["Mo", "Ma"],
      note: "Chandra and Kuja occupy the same sign.",
    });

  // Raja yoga: a kendra lord associated with a trikona lord; yogakaraka: one graha rules both.
  const lord = (h: number) => houseLord(lagna, h);
  const seen = new Set<string>();
  for (const k of [1, 4, 7, 10])
    for (const t of [5, 9]) {
      const a = lord(k);
      const b = lord(t);
      if (a === b && k !== 1) {
        const key = `karaka_${a}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({
            id: `yogakaraka_${a.toLowerCase()}`,
            name: "Yogakaraka",
            kind: "raja",
            grahas: [a],
            note: `${L(a)} rules both the ${ordinal(k)} (kendra) and ${ordinal(t)} (trikona) houses.`,
          });
        }
        continue;
      }
      const how = associated(a, b, signs);
      const key = [a, b].sort().join("_");
      if (how && !seen.has(key)) {
        seen.add(key);
        out.push({
          id: `raja_${key.toLowerCase()}`,
          name: "Raja Yoga",
          kind: "raja",
          grahas: [a, b],
          note: `${L(a)} (lord of the ${ordinal(k)}) and ${L(b)} (lord of the ${ordinal(t)}) are ${how}.`,
        });
      }
    }

  // Dhana yoga: a lord of the 2nd or 11th associated with a lord of the 1st, 5th or 9th.
  for (const w of [2, 11])
    for (const t of [1, 5, 9]) {
      const a = lord(w);
      const b = lord(t);
      const how = associated(a, b, signs);
      const key = `dhana_${[a, b].sort().join("_")}`;
      if (how && !seen.has(key)) {
        seen.add(key);
        out.push({
          id: key.toLowerCase(),
          name: "Dhana Yoga",
          kind: "dhana",
          grahas: [a, b],
          note: `${L(a)} (lord of the ${ordinal(w)}) and ${L(b)} (lord of the ${ordinal(t)}) are ${how}.`,
        });
      }
    }

  // Viparita Raja yoga: lord of a dusthana placed in another dusthana.
  const VIPARITA: Record<number, string> = { 6: "Harsha", 8: "Sarala", 12: "Vimala" };
  for (const d of [6, 8, 12]) {
    const g = lord(d);
    if ([6, 8, 12].includes(house(g)) && house(g) !== d)
      out.push({
        id: `viparita_${VIPARITA[d]!.toLowerCase()}`,
        name: `${VIPARITA[d]} Yoga (Viparita Raja)`,
        kind: "viparita",
        grahas: [g],
        note: `${L(g)}, lord of the ${ordinal(d)}, is in the ${ordinal(house(g))} house: difficulty that turns to gain.`,
      });
  }

  // Neecha Bhanga: a debilitated graha whose debilitation is cancelled.
  for (const g of ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"] as GrahaId[]) {
    if (dig(g) !== "debilitated") continue;
    const dispositor = SIGN_LORDS[signs[g]]!;
    const exaltLord = SIGN_LORDS[(signs[g] + 6) % 12]!;
    const helpers = [dispositor, exaltLord].filter(
      (h) => h !== g && (isKendra(house(h)) || isKendra(houseFrom(signs.Mo, signs[h]))),
    );
    if (helpers.length)
      out.push({
        id: `neecha_bhanga_${g.toLowerCase()}`,
        name: "Neecha Bhanga Raja Yoga",
        kind: "neecha_bhanga",
        grahas: [g, ...new Set(helpers)],
        note: `${L(g)} is debilitated, but ${[...new Set(helpers)].map(L).join(" and ")} in a kendra cancels the weakness.`,
      });
  }

  // Kemadruma: no graha (other than Surya, Rahu, Ketu) in the 2nd or 12th from Chandra.
  const flank = (["Ma", "Me", "Ju", "Ve", "Sa"] as GrahaId[]).filter((g) =>
    [2, 12].includes(houseFrom(signs.Mo, signs[g])),
  );
  if (!flank.length) {
    const kendraFromMoon = (["Ma", "Me", "Ju", "Ve", "Sa"] as GrahaId[]).some(
      (g) => isKendra(houseFrom(signs.Mo, signs[g])) && signs[g] !== signs.Mo,
    );
    const kendraFromLagna = (["Mo", "Ma", "Me", "Ju", "Ve", "Sa"] as GrahaId[]).some((g) =>
      isKendra(house(g)),
    );
    out.push({
      id: "kemadruma",
      name: "Kemadruma Yoga",
      kind: "dosha",
      grahas: ["Mo"],
      cancelled: kendraFromMoon || kendraFromLagna,
      note:
        "No graha occupies the 2nd or 12th from Chandra" +
        (kendraFromMoon || kendraFromLagna ? "; cancelled by grahas in kendras." : "."),
    });
  }

  const kuja = kujaDosha(points);
  if (kuja.indicated)
    out.push({
      id: "kuja_dosha",
      name: "Kuja Dosha",
      kind: "dosha",
      grahas: ["Ma"],
      cancelled: kuja.cancelled,
      note: kuja.note,
    });

  return out;
}

const KUJA_HOUSES = [1, 2, 4, 7, 8, 12];

export type KujaDosha = {
  indicated: boolean;
  fromLagna: boolean;
  fromMoon: boolean;
  fromVenus: boolean;
  cancelled: boolean;
  /** Indicated and not cancelled. */
  effective: boolean;
  note: string;
};

/**
 * Kuja (Mangala) dosha: Kuja in the 1st, 2nd, 4th, 7th, 8th or 12th from the
 * Lagna, Chandra or Shukra. Common cancellations applied: Kuja in its own sign
 * (Mesha, Vrischika) or exalted (Makara), or aspected by / conjunct Guru.
 */
export function kujaDosha(points: ChartPoints): KujaDosha {
  const signs = signsOf(points);
  const ma = signs.Ma;
  const fromLagna = KUJA_HOUSES.includes(houseFrom(points.lagnaSign, ma));
  const fromMoon = KUJA_HOUSES.includes(houseFrom(signs.Mo, ma));
  const fromVenus = KUJA_HOUSES.includes(houseFrom(signs.Ve, ma));
  const indicated = fromLagna || fromMoon || fromVenus;
  const reasons: string[] = [];
  if ([0, 7].includes(ma)) reasons.push("Kuja is in its own sign");
  if (ma === 9) reasons.push("Kuja is exalted");
  if (signs.Ju === ma || aspectedSigns("Ju", signs.Ju).includes(ma))
    reasons.push("Guru joins or aspects Kuja");
  const cancelled = indicated && reasons.length > 0;
  const from = [fromLagna && "Lagna", fromMoon && "Chandra", fromVenus && "Shukra"].filter(
    Boolean,
  ) as string[];
  return {
    indicated,
    fromLagna,
    fromMoon,
    fromVenus,
    cancelled,
    effective: indicated && !cancelled,
    note: !indicated
      ? "Kuja is not in a dosha house from Lagna, Chandra or Shukra."
      : `Kuja is in a dosha house counted from ${from.join(", ")}` +
        (cancelled ? `; cancelled because ${reasons.join(" and ")}.` : "."),
  };
}
