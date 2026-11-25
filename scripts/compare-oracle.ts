/** Print worst-case differences between jyotish-core and the Swiss Ephemeris golden data. */
import { readFileSync } from "node:fs";
import { angleDiff, astronomyEngineEphemeris, siderealBodies, trueAyanamsa } from "../src/index.js";

type Golden = {
  cases: {
    name: string;
    utc: string;
    latitude: number;
    longitude: number;
    ayanamsa: number;
    bodies: Record<string, { lon: number; speed: number }>;
    trueNode: { lon: number; speed: number };
    meanNode: { lon: number; speed: number };
    ascendant: number;
  }[];
};
const golden = JSON.parse(
  readFileSync(new URL("../tests/golden/charts.json", import.meta.url), "utf8"),
) as Golden;
const worst: Record<string, { arcsec: number; name: string }> = {};
const note = (key: string, deg: number, name: string) => {
  const arcsec = Math.abs(deg) * 3600;
  if (!worst[key] || arcsec > worst[key].arcsec) worst[key] = { arcsec, name };
};
for (const c of golden.cases) {
  const utc = new Date(c.utc);
  const loc = { latitude: c.latitude, longitude: c.longitude };
  note("ayanamsa", trueAyanamsa(astronomyEngineEphemeris, utc) - c.ayanamsa, c.name);
  const t = siderealBodies(utc, loc).bodies;
  const m = siderealBodies(utc, loc, { node: "mean" }).bodies;
  for (const b of t) {
    if (b.id === "Ra") note("Ra(true)", angleDiff(b.longitude, c.trueNode.lon), c.name);
    else if (b.id === "La") note("La", angleDiff(b.longitude, c.ascendant), c.name);
    else if (b.id !== "Ke") {
      note(b.id, angleDiff(b.longitude, c.bodies[b.id]!.lon), c.name);
      note(b.id + " speed(°/d)", (b.speed - c.bodies[b.id]!.speed) / 3600, c.name);
    }
  }
  note("Ra(mean)", angleDiff(m.find((b) => b.id === "Ra")!.longitude, c.meanNode.lon), c.name);
}
for (const [k, v] of Object.entries(worst))
  console.log(k.padEnd(18), v.arcsec.toFixed(3).padStart(10), "″ ", v.name);
