/**
 * Vocabulary shared with the Nekath frontend (`jyothisya/mobile/src/reference.json`).
 * Spellings must stay identical: the app renders these strings directly.
 */

export const SIGNS = [
  "Mesha",
  "Vrishabha",
  "Mithuna",
  "Kataka",
  "Simha",
  "Kanya",
  "Thula",
  "Vrischika",
  "Dhanu",
  "Makara",
  "Kumbha",
  "Meena",
] as const;
export type Sign = (typeof SIGNS)[number];

export const GRAHAS = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Ra", "Ke"] as const;
export type GrahaId = (typeof GRAHAS)[number];
/** Bodies that appear in a chart: the nine grahas plus the Lagna (ascendant). */
export type BodyId = GrahaId | "La";

export const BODY_LABELS: Record<BodyId, string> = {
  Su: "Surya",
  Mo: "Chandra",
  Ma: "Kuja",
  Me: "Budha",
  Ju: "Guru",
  Ve: "Shukra",
  Sa: "Shani",
  Ra: "Rahu",
  Ke: "Ketu",
  La: "Lagna",
};

/** Lord of each sign, indexed by sign (Mesha = 0). */
export const SIGN_LORDS: readonly GrahaId[] = [
  "Ma",
  "Ve",
  "Me",
  "Mo",
  "Su",
  "Me",
  "Ve",
  "Ma",
  "Ju",
  "Sa",
  "Sa",
  "Ju",
];

export const NAKSHATRAS = [
  "Ashwini",
  "Bharani",
  "Krittika",
  "Rohini",
  "Mrigashira",
  "Ardra",
  "Punarvasu",
  "Pushya",
  "Ashlesha",
  "Magha",
  "Purva Phalguni",
  "Uttara Phalguni",
  "Hasta",
  "Chitra",
  "Swati",
  "Vishakha",
  "Anuradha",
  "Jyeshtha",
  "Mula",
  "Purva Ashadha",
  "Uttara Ashadha",
  "Shravana",
  "Dhanishta",
  "Shatabhisha",
  "Purva Bhadrapada",
  "Uttara Bhadrapada",
  "Revati",
] as const;
export type Nakshatra = (typeof NAKSHATRAS)[number];

/** Vimshottari order; nakshatra `i` is ruled by `VIMSHOTTARI_ORDER[i % 9]`. */
export const VIMSHOTTARI_ORDER: readonly GrahaId[] = [
  "Ke",
  "Ve",
  "Su",
  "Mo",
  "Ma",
  "Ra",
  "Ju",
  "Sa",
  "Me",
];
export const VIMSHOTTARI_YEARS: Record<GrahaId, number> = {
  Ke: 7,
  Ve: 20,
  Su: 6,
  Mo: 10,
  Ma: 7,
  Ra: 18,
  Ju: 16,
  Sa: 19,
  Me: 17,
};
export const VIMSHOTTARI_TOTAL_YEARS = 120;

export const SIGN_SPAN = 30;
export const NAKSHATRA_SPAN = 360 / 27; // 13°20′
export const PADA_SPAN = NAKSHATRA_SPAN / 4; // 3°20′ (also one navamsha)
