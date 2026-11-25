import { siderealAscendant, siderealBodies, type BirthInput, type ChartOptions } from "./chart.js";
import { astronomyEngineEphemeris } from "./ephemeris.js";
import { JyotishError } from "./errors.js";
import { resolveMoment } from "./time.js";
import { vargaLongitude } from "./vargas.js";
import { placement, type ZodiacPlacement } from "./zodiac.js";

export type SensitivitySample = {
  offsetMinutes: number;
  utc: Date;
  lagna: ZodiacPlacement;
  /** Lagna sign in the navamsha (D9). */
  navamshaLagnaSign: string;
};

export type SensitivityChange = {
  /** What changes when the birth time moves across this point. */
  kind: "lagna_sign" | "navamsha_lagna" | "moon_nakshatra";
  /** Minutes from the stated birth time (signed, to the nearest second). */
  offsetMinutes: number;
  from: string;
  to: string;
};

export type BirthTimeSensitivity = {
  uncertaintyMinutes: number;
  samples: SensitivitySample[];
  changes: SensitivityChange[];
  crossesSignBoundary: boolean;
};

type Probe = { lagnaSign: string; d9: string; moonNak: string };

/**
 * How the chart's time-critical factors change if the birth time is off by up
 * to ±`uncertaintyMinutes`. Samples are taken at −w, 0, +w; changes are found
 * by a 1-minute scan refined by bisection to one second.
 */
export function birthTimeSensitivity(
  input: BirthInput,
  uncertaintyMinutes: number,
  options: Pick<ChartOptions, "ayanamsa" | "ephemeris"> = {},
): BirthTimeSensitivity {
  if (!Number.isFinite(uncertaintyMinutes) || uncertaintyMinutes <= 0 || uncertaintyMinutes > 180)
    throw new JyotishError(
      "VALIDATION",
      "Uncertainty must be 1–180 minutes.",
      "uncertaintyMinutes",
    );
  const eph = options.ephemeris ?? astronomyEngineEphemeris;
  const base = resolveMoment(input).utc.getTime();
  const at = (min: number) => new Date(base + min * 60_000);

  const lagnaAt = (min: number) =>
    placement(siderealAscendant(at(min), input, { ...options, ephemeris: eph }));
  const probe = (min: number): Probe => {
    const lagnaLon = siderealAscendant(at(min), input, { ...options, ephemeris: eph });
    const moon = siderealBodies(at(min), input, { ...options, ephemeris: eph }).bodies.find(
      (b) => b.id === "Mo",
    )!;
    return {
      lagnaSign: placement(lagnaLon).sign,
      d9: placement(vargaLongitude(lagnaLon, "D9")).sign,
      moonNak: moon.nakshatra,
    };
  };

  const w = uncertaintyMinutes;
  const samples: SensitivitySample[] = [-w, 0, w].map((offsetMinutes) => {
    const lagna = lagnaAt(offsetMinutes);
    return {
      offsetMinutes,
      utc: at(offsetMinutes),
      lagna,
      navamshaLagnaSign: placement(vargaLongitude(lagna.longitude, "D9")).sign,
    };
  });

  const keys: [keyof Probe, SensitivityChange["kind"]][] = [
    ["lagnaSign", "lagna_sign"],
    ["d9", "navamsha_lagna"],
    ["moonNak", "moon_nakshatra"],
  ];
  const changes: SensitivityChange[] = [];
  let prevMin = -w;
  let prev = probe(prevMin);
  const steps = Math.ceil(2 * w);
  for (let i = 1; i <= steps; i++) {
    const min = Math.min(-w + i, w);
    const cur = probe(min);
    for (const [key, kind] of keys) {
      if (cur[key] === prev[key]) continue;
      let lo = prevMin;
      let hi = min;
      while (hi - lo > 1 / 60) {
        const mid = (lo + hi) / 2;
        if (probe(mid)[key] === prev[key]) lo = mid;
        else hi = mid;
      }
      changes.push({
        kind,
        offsetMinutes: Math.round(hi * 60) / 60,
        from: prev[key],
        to: cur[key],
      });
    }
    prev = cur;
    prevMin = min;
  }
  changes.sort((a, b) => a.offsetMinutes - b.offsetMinutes);
  return {
    uncertaintyMinutes: w,
    samples,
    changes,
    crossesSignBoundary: changes.some((c) => c.kind === "lagna_sign"),
  };
}
