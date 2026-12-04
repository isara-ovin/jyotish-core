import { IANAZone } from "luxon";
import { JyotishError } from "./errors.js";

export type BirthMoment = {
  /** Local civil date, `YYYY-MM-DD`. */
  date: string;
  /** Local civil time, `HH:mm` or `HH:mm:ss`. */
  time: string;
  /** IANA zone, e.g. `Asia/Colombo`. Historical offsets come from tzdata. */
  timezone: string;
  /**
   * Explicit UTC offset in minutes (east positive). Overrides the zone's rules
   * when the user knows the clock offset in force (e.g. wartime or local mean time).
   */
  utcOffsetMinutes?: number;
  /**
   * For a local time that occurred twice (clocks went back): the first or the
   * second occurrence. Defaults to the earlier one. Ignored otherwise.
   */
  fold?: "earlier" | "later";
};

export type ResolvedMoment = {
  utc: Date;
  /** Offset actually applied, minutes east of UTC. */
  offsetMinutes: number;
  /** Local time occurred twice (clocks went back); `fold` picked the instant (earlier by default). */
  ambiguous: boolean;
  /** Local time never occurred (clocks went forward); it was moved forward by the gap. */
  nonexistent: boolean;
};

export const MIN_YEAR = 1900;
export const MAX_YEAR = 2200;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

function parseLocal(date: string, time: string): number {
  const d = DATE_RE.exec(date);
  const t = TIME_RE.exec(time);
  if (!d) throw new JyotishError("VALIDATION", "Date must be YYYY-MM-DD.", "date");
  if (!t) throw new JyotishError("VALIDATION", "Time must be HH:mm.", "time");
  const [y, mo, da] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [h, mi, s] = [Number(t[1]), Number(t[2]), Number(t[3] ?? 0)];
  if (y < MIN_YEAR || y > MAX_YEAR)
    throw new JyotishError("VALIDATION", `Year must be ${MIN_YEAR}–${MAX_YEAR}.`, "date");
  if (h > 23 || mi > 59 || s > 59)
    throw new JyotishError("VALIDATION", "Time does not exist.", "time");
  const ms = Date.UTC(y, mo - 1, da, h, mi, s);
  const check = new Date(ms);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== da)
    throw new JyotishError("VALIDATION", "Date does not exist.", "date");
  return ms;
}

/**
 * Convert a local civil birth time to a UTC instant using historical tz rules.
 * Ambiguous times resolve to the instant `fold` names (the earlier by default); nonexistent times are moved
 * forward by the gap. Both cases are flagged so the caller can ask the user.
 */
export function resolveMoment(m: BirthMoment): ResolvedMoment {
  const localAsUtc = parseLocal(m.date, m.time);
  if (m.utcOffsetMinutes !== undefined) {
    if (!Number.isFinite(m.utcOffsetMinutes) || Math.abs(m.utcOffsetMinutes) > 18 * 60)
      throw new JyotishError("VALIDATION", "UTC offset is out of range.", "utcOffsetMinutes");
    return {
      utc: new Date(localAsUtc - m.utcOffsetMinutes * 60_000),
      offsetMinutes: m.utcOffsetMinutes,
      ambiguous: false,
      nonexistent: false,
    };
  }
  const zone = IANAZone.create(m.timezone);
  if (!zone.isValid) throw new JyotishError("VALIDATION", "Unknown time zone.", "timezone");

  // Every offset the zone used within a day of this local time.
  const candidates = new Set<number>();
  for (let h = -36; h <= 36; h += 3) candidates.add(zone.offset(localAsUtc + h * 3_600_000));
  const valid = [...candidates]
    .map((off) => localAsUtc - off * 60_000)
    .filter((utc) => zone.offset(utc) * 60_000 === localAsUtc - utc)
    .sort((a, b) => a - b);

  if (valid.length > 0) {
    const utc = m.fold === "later" ? valid[valid.length - 1]! : valid[0]!;
    return {
      utc: new Date(utc),
      offsetMinutes: (localAsUtc - utc) / 60_000,
      ambiguous: valid.length > 1,
      nonexistent: false,
    };
  }
  // In a gap: apply the offset in force just before the transition, which moves
  // the wall-clock time forward by the length of the gap (same as tz libraries).
  const before = zone.offset(localAsUtc - 12 * 3_600_000);
  const utc = localAsUtc - before * 60_000;
  return {
    utc: new Date(utc),
    offsetMinutes: zone.offset(utc),
    ambiguous: false,
    nonexistent: true,
  };
}

/** Local calendar date (`YYYY-MM-DD`) of an instant in a zone. */
export function localDate(instant: Date, timezone: string): string {
  const zone = IANAZone.create(timezone);
  if (!zone.isValid) throw new JyotishError("VALIDATION", "Unknown time zone.", "timezone");
  const shifted = new Date(instant.getTime() + zone.offset(instant.getTime()) * 60_000);
  return shifted.toISOString().slice(0, 10);
}
