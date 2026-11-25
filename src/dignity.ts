/**
 * Planetary dignity and relationships (Parashara / BPHS conventions).
 * Signs are indices, Mesha = 0. Rahu and Ketu follow "Shanivat Rahu, Kujavat
 * Ketu": Rahu behaves like Shani and Ketu like Kuja for friendship.
 */
import { angleDiff, norm360 } from "./angles.js";
import { SIGN_LORDS, type GrahaId } from "./constants.js";

/** Exaltation sign and deepest-exaltation degree within it. Debilitation is the opposite sign. */
export const EXALTATION: Record<GrahaId, { sign: number; degree: number }> = {
  Su: { sign: 0, degree: 10 },
  Mo: { sign: 1, degree: 3 },
  Ma: { sign: 9, degree: 28 },
  Me: { sign: 5, degree: 15 },
  Ju: { sign: 3, degree: 5 },
  Ve: { sign: 11, degree: 27 },
  Sa: { sign: 6, degree: 20 },
  Ra: { sign: 1, degree: 20 },
  Ke: { sign: 7, degree: 20 },
};

/** Moolatrikona sign and degree range [from, to). */
export const MOOLATRIKONA: Partial<Record<GrahaId, { sign: number; from: number; to: number }>> = {
  Su: { sign: 4, from: 0, to: 20 },
  Mo: { sign: 1, from: 3, to: 30 },
  Ma: { sign: 0, from: 0, to: 12 },
  Me: { sign: 5, from: 15, to: 20 },
  Ju: { sign: 8, from: 0, to: 10 },
  Ve: { sign: 6, from: 0, to: 15 },
  Sa: { sign: 10, from: 0, to: 20 },
};

export type Relation = "friend" | "neutral" | "enemy";

const NATURAL_BASE: Record<
  "Su" | "Mo" | "Ma" | "Me" | "Ju" | "Ve" | "Sa",
  { friends: GrahaId[]; enemies: GrahaId[] }
> = {
  Su: { friends: ["Mo", "Ma", "Ju"], enemies: ["Ve", "Sa"] },
  Mo: { friends: ["Su", "Me"], enemies: [] },
  Ma: { friends: ["Su", "Mo", "Ju"], enemies: ["Me"] },
  Me: { friends: ["Su", "Ve"], enemies: ["Mo"] },
  Ju: { friends: ["Su", "Mo", "Ma"], enemies: ["Me", "Ve"] },
  Ve: { friends: ["Me", "Sa"], enemies: ["Su", "Mo"] },
  Sa: { friends: ["Me", "Ve"], enemies: ["Su", "Mo", "Ma"] },
};
const PROXY: Record<GrahaId, keyof typeof NATURAL_BASE> = {
  Su: "Su",
  Mo: "Mo",
  Ma: "Ma",
  Me: "Me",
  Ju: "Ju",
  Ve: "Ve",
  Sa: "Sa",
  Ra: "Sa",
  Ke: "Ma",
};

/** Permanent (naisargika) relationship of `of` towards `to`. */
export function naturalRelation(of: GrahaId, to: GrahaId): Relation {
  const a = PROXY[of];
  const b = PROXY[to];
  if (a === b) return "friend";
  const t = NATURAL_BASE[a];
  return t.friends.includes(b) ? "friend" : t.enemies.includes(b) ? "enemy" : "neutral";
}

/** Temporary (tatkalika) relationship: friends when 2, 3, 4, 10, 11 or 12 signs apart. */
export function temporaryRelation(fromSign: number, toSign: number): "friend" | "enemy" {
  const h = ((toSign - fromSign + 12) % 12) + 1;
  return [2, 3, 4, 10, 11, 12].includes(h) ? "friend" : "enemy";
}

export type CompoundRelation = "great_friend" | "friend" | "neutral" | "enemy" | "great_enemy";

export function compoundRelation(
  natural: Relation,
  temporary: "friend" | "enemy",
): CompoundRelation {
  if (natural === "friend") return temporary === "friend" ? "great_friend" : "neutral";
  if (natural === "enemy") return temporary === "friend" ? "neutral" : "great_enemy";
  return temporary === "friend" ? "friend" : "enemy";
}

export type Dignity =
  | "exalted"
  | "moolatrikona"
  | "own"
  | "great_friend"
  | "friend"
  | "neutral"
  | "enemy"
  | "great_enemy"
  | "debilitated";

/** Score used to rank dignity: +4 exalted ... -4 debilitated. */
export const DIGNITY_SCORE: Record<Dignity, number> = {
  exalted: 4,
  moolatrikona: 3,
  own: 3,
  great_friend: 2,
  friend: 1,
  neutral: 0,
  enemy: -1,
  great_enemy: -2,
  debilitated: -4,
};

/**
 * Dignity of `graha` at sidereal `longitude`. `signs` (each graha's sign) is
 * needed for the temporary part of the relationship with the sign lord.
 */
export function dignity(
  graha: GrahaId,
  longitude: number,
  signs?: Partial<Record<GrahaId, number>>,
): Dignity {
  const lon = norm360(longitude);
  const sign = Math.floor(lon / 30) % 12;
  const deg = lon - sign * 30;
  const ex = EXALTATION[graha];
  if (sign === ex.sign) return "exalted";
  if (sign === (ex.sign + 6) % 12) return "debilitated";
  const mt = MOOLATRIKONA[graha];
  if (mt && sign === mt.sign && deg >= mt.from && deg < mt.to) return "moolatrikona";
  const lord = SIGN_LORDS[sign]!;
  if (lord === graha) return "own";
  if (graha === "Ra" && sign === 10) return "own";
  if (graha === "Ke" && sign === 7) return "own";
  const natural = naturalRelation(graha, lord);
  const lordSign = signs?.[lord];
  if (lordSign === undefined) return natural;
  return compoundRelation(natural, temporaryRelation(sign, lordSign));
}

/** Combustion orbs in degrees from the Sun (retrograde Me/Ve use the smaller value). */
const COMBUST_ORB: Partial<Record<GrahaId, number>> = {
  Mo: 12,
  Ma: 17,
  Me: 14,
  Ju: 11,
  Ve: 10,
  Sa: 15,
};

export function isCombust(
  graha: GrahaId,
  longitude: number,
  sunLongitude: number,
  retrograde = false,
): boolean {
  let orb = COMBUST_ORB[graha];
  if (orb === undefined) return false;
  if (retrograde && graha === "Me") orb = 12;
  if (retrograde && graha === "Ve") orb = 8;
  return Math.abs(angleDiff(longitude, sunLongitude)) <= orb;
}
