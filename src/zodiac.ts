import { degreeLabel, norm360 } from "./angles.js";
import {
  NAKSHATRAS,
  NAKSHATRA_SPAN,
  PADA_SPAN,
  SIGNS,
  SIGN_LORDS,
  SIGN_SPAN,
  VIMSHOTTARI_ORDER,
  type GrahaId,
  type Nakshatra,
  type Sign,
} from "./constants.js";

export type ZodiacPlacement = {
  /** Sidereal longitude, degrees [0, 360). */
  longitude: number;
  signIndex: number;
  sign: Sign;
  signLord: GrahaId;
  /** Degrees within the sign [0, 30). */
  degreeInSign: number;
  degreeLabel: string;
  nakshatraIndex: number;
  nakshatra: Nakshatra;
  nakshatraLord: GrahaId;
  /** 1–4. */
  pada: number;
};

export function signIndexOf(longitude: number): number {
  return Math.floor(norm360(longitude) / SIGN_SPAN) % 12;
}

export function placement(longitude: number): ZodiacPlacement {
  const lon = norm360(longitude);
  const signIndex = signIndexOf(lon);
  const nakshatraIndex = Math.floor(lon / NAKSHATRA_SPAN) % 27;
  const pada = (Math.floor(lon / PADA_SPAN) % 4) + 1;
  const degreeInSign = lon - signIndex * SIGN_SPAN;
  return {
    longitude: lon,
    signIndex,
    sign: SIGNS[signIndex]!,
    signLord: SIGN_LORDS[signIndex]!,
    degreeInSign,
    degreeLabel: degreeLabel(degreeInSign),
    nakshatraIndex,
    nakshatra: NAKSHATRAS[nakshatraIndex]!,
    nakshatraLord: VIMSHOTTARI_ORDER[nakshatraIndex % 9]!,
    pada,
  };
}

/** Whole-sign house (1–12) of a sign counted from the lagna sign. */
export function wholeSignHouse(signIndex: number, lagnaSignIndex: number): number {
  return ((signIndex - lagnaSignIndex + 12) % 12) + 1;
}
