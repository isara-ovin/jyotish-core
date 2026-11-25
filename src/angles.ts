export const DEG = Math.PI / 180;

/** Normalise an angle to [0, 360). */
export function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r === 360 ? 0 : r;
}

/** Signed smallest difference a − b in (−180, 180]. */
export function angleDiff(a: number, b: number): number {
  const d = norm360(a - b);
  return d > 180 ? d - 360 : d;
}

/**
 * Format degrees within a 30° sign as `14°22′`.
 * Minutes are truncated (not rounded) so a body never displays as `30°00′`.
 */
export function degreeLabel(degInSign: number): string {
  const totalMinutes = Math.floor(degInSign * 60 + 1e-9);
  const d = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${d}°${String(m).padStart(2, "0")}′`;
}

/** Distance in degrees from `lon` to the nearest multiple of `span`. */
export function distanceToBoundary(lon: number, span: number): number {
  const r = norm360(lon) % span;
  return Math.min(r, span - r);
}
