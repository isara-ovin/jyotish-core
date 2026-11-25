import * as Astronomy from "astronomy-engine";
import { norm360 } from "./angles.js";
import { NAKSHATRA_SPAN, NAKSHATRAS, type Nakshatra } from "./constants.js";
import { siderealBodies, type ChartOptions, type Location } from "./chart.js";
import "./ephemeris.js"; // installs the project ΔT before any astronomy-engine search runs
import { JyotishError } from "./errors.js";
import { resolveMoment } from "./time.js";

const DAY_MS = 86_400_000;

export const TITHI_NAMES = [
  "Pratipada",
  "Dwitiya",
  "Tritiya",
  "Chaturthi",
  "Panchami",
  "Shashthi",
  "Saptami",
  "Ashtami",
  "Navami",
  "Dashami",
  "Ekadashi",
  "Dwadashi",
  "Trayodashi",
  "Chaturdashi",
] as const;

export const YOGA_NAMES = [
  "Vishkambha",
  "Priti",
  "Ayushman",
  "Saubhagya",
  "Shobhana",
  "Atiganda",
  "Sukarma",
  "Dhriti",
  "Shula",
  "Ganda",
  "Vriddhi",
  "Dhruva",
  "Vyaghata",
  "Harshana",
  "Vajra",
  "Siddhi",
  "Vyatipata",
  "Variyan",
  "Parigha",
  "Shiva",
  "Siddha",
  "Sadhya",
  "Shubha",
  "Shukla",
  "Brahma",
  "Indra",
  "Vaidhriti",
] as const;

const MOVABLE_KARANAS = ["Bava", "Balava", "Kaulava", "Taitila", "Gara", "Vanija", "Vishti"];

export const VARA_NAMES = [
  "Ravivara",
  "Somavara",
  "Mangalavara",
  "Budhavara",
  "Guruvara",
  "Shukravara",
  "Shanivara",
] as const;

export type Panchanga = {
  instant: Date;
  /** 1–30; 1–15 Shukla paksha, 16–30 Krishna paksha. */
  tithiIndex: number;
  paksha: "Shukla" | "Krishna";
  /** e.g. "Shukla Panchami", "Purnima", "Amavasya". */
  tithi: string;
  /** Fraction of the current tithi already elapsed (0–1). */
  tithiElapsed: number;
  nakshatra: Nakshatra;
  nakshatraIndex: number;
  yoga: (typeof YOGA_NAMES)[number];
  karana: string;
  /** Moon − Sun, degrees [0, 360). */
  elongation: number;
  sunLongitude: number;
  moonLongitude: number;
  moonSignIndex: number;
};

function tithiName(index: number): string {
  if (index === 15) return "Purnima";
  if (index === 30) return "Amavasya";
  const paksha = index <= 15 ? "Shukla" : "Krishna";
  return `${paksha} ${TITHI_NAMES[(index - 1) % 15]}`;
}

/** Karana for a half-tithi index 0–59 (0 = first half of Shukla Pratipada). */
function karanaName(half: number): string {
  if (half === 0) return "Kimstughna";
  if (half >= 57) return ["Shakuni", "Chatushpada", "Naga"][half - 57]!;
  return MOVABLE_KARANAS[(half - 1) % 7]!;
}

/** The five-limb calendar values (except vara, which belongs to the civil day) at an instant. */
export function panchanga(
  utc: Date,
  options: Pick<ChartOptions, "ayanamsa" | "ephemeris"> = {},
): Panchanga {
  // Location only affects the lagna, which panchanga does not use.
  const { bodies } = siderealBodies(utc, { latitude: 0, longitude: 0 }, options);
  const sun = bodies.find((b) => b.id === "Su")!;
  const moon = bodies.find((b) => b.id === "Mo")!;
  const elongation = norm360(moon.longitude - sun.longitude);
  const tithiIndex = Math.floor(elongation / 12) + 1;
  const yogaIndex = Math.floor(norm360(sun.longitude + moon.longitude) / NAKSHATRA_SPAN) % 27;
  return {
    instant: utc,
    tithiIndex,
    paksha: tithiIndex <= 15 ? "Shukla" : "Krishna",
    tithi: tithiName(tithiIndex),
    tithiElapsed: (elongation % 12) / 12,
    nakshatra: NAKSHATRAS[moon.nakshatraIndex]!,
    nakshatraIndex: moon.nakshatraIndex,
    yoga: YOGA_NAMES[yogaIndex]!,
    karana: karanaName(Math.floor(elongation / 6)),
    elongation,
    sunLongitude: sun.longitude,
    moonLongitude: moon.longitude,
    moonSignIndex: moon.signIndex,
  };
}

export type SunTimes = {
  /** Null when the Sun does not rise on this civil date (polar night or day). */
  sunrise: Date | null;
  sunset: Date | null;
  /** First sunrise after `sunset`, for night-time divisions. */
  nextSunrise: Date | null;
};

/**
 * Sunrise and sunset for a local civil date (upper limb on the horizon with
 * standard refraction, as astronomy-engine defines it).
 */
export function sunTimes(date: string, timezone: string, loc: Location): SunTimes {
  if (!Number.isFinite(loc.latitude) || Math.abs(loc.latitude) > 89.9)
    throw new JyotishError("VALIDATION", "Latitude must be between -89.9 and 89.9.", "latitude");
  const midnight = resolveMoment({ date, time: "00:00", timezone }).utc;
  const observer = new Astronomy.Observer(loc.latitude, loc.longitude, 0);
  const end = midnight.getTime() + DAY_MS;
  const within = (t: Astronomy.AstroTime | null) => (t && t.date.getTime() < end ? t.date : null);
  const sunrise = within(Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, +1, midnight, 1));
  const sunset = within(
    Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, sunrise ?? midnight, 1),
  );
  const next = sunset ? Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, +1, sunset, 2) : null;
  return { sunrise, sunset, nextSunrise: next?.date ?? null };
}

export type DayPeriod = {
  id: "rahu_kalam" | "yamaganda" | "gulika" | "abhijit";
  label: string;
  start: Date;
  end: Date;
};

// Eighth of the daytime (1-based) for each weekday, Sunday first.
const RAHU = [8, 2, 7, 5, 6, 4, 3];
const YAMAGANDA = [5, 4, 3, 2, 1, 7, 6];
const GULIKA = [7, 6, 5, 4, 3, 2, 1];

/**
 * Traditional daytime divisions: Rahu Kalam, Yamaganda and Gulika Kalam (one
 * eighth of sunrise→sunset each), and Abhijit muhurta (the 8th of 15 daytime
 * muhurtas; traditionally not observed on Wednesday, so omitted then).
 * `weekday` is 0 = Sunday.
 */
export function dayPeriods(sunrise: Date, sunset: Date, weekday: number): DayPeriod[] {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6)
    throw new JyotishError("VALIDATION", "Weekday must be 0–6.", "weekday");
  const start = sunrise.getTime();
  const span = sunset.getTime() - start;
  if (!(span > 0)) throw new JyotishError("VALIDATION", "Sunset must follow sunrise.", "sunset");
  const eighth = (n: number) => ({
    start: new Date(Math.round(start + ((n - 1) * span) / 8)),
    end: new Date(Math.round(start + (n * span) / 8)),
  });
  const out: DayPeriod[] = [
    { id: "rahu_kalam", label: "Rahu Kalam", ...eighth(RAHU[weekday]!) },
    { id: "yamaganda", label: "Yamaganda", ...eighth(YAMAGANDA[weekday]!) },
    { id: "gulika", label: "Gulika Kalam", ...eighth(GULIKA[weekday]!) },
  ];
  if (weekday !== 3)
    out.push({
      id: "abhijit",
      label: "Abhijit muhurta",
      start: new Date(Math.round(start + (7 * span) / 15)),
      end: new Date(Math.round(start + (8 * span) / 15)),
    });
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export const TARA_NAMES = [
  "Janma",
  "Sampat",
  "Vipat",
  "Kshema",
  "Pratyak",
  "Sadhana",
  "Naidhana",
  "Mitra",
  "Parama Mitra",
] as const;

/**
 * Tara bala: count from the birth nakshatra to the current one (inclusive),
 * reduced to the nine-tara cycle. Vipat, Pratyak and Naidhana are unfavourable.
 */
export function taraBala(
  birthNakshatraIndex: number,
  currentNakshatraIndex: number,
): { index: number; name: (typeof TARA_NAMES)[number]; favourable: boolean } {
  const index = (((currentNakshatraIndex - birthNakshatraIndex) % 27) + 27) % 9;
  return { index: index + 1, name: TARA_NAMES[index]!, favourable: ![2, 4, 6].includes(index) };
}

/** Chandrashtama: the transiting Moon in the 8th sign from the natal Moon sign. */
export function isChandrashtama(natalMoonSignIndex: number, currentMoonSignIndex: number): boolean {
  return (((currentMoonSignIndex - natalMoonSignIndex) % 12) + 12) % 12 === 7;
}
