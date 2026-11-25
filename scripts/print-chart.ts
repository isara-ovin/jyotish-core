/**
 * Print a chart for manual checking against Jagannatha Hora or similar.
 * Usage: yarn chart <YYYY-MM-DD> <HH:mm> <IANA zone> <lat> <lon>
 */
import { activeDashas, birthTimeSensitivity, computeChart, localDate } from "../src/index.js";

const [date, time, timezone, lat, lon] = process.argv.slice(2);
if (!date || !time || !timezone || !lat || !lon) {
  console.error("Usage: yarn chart <YYYY-MM-DD> <HH:mm> <IANA zone> <lat> <lon>");
  process.exit(1);
}
const input = { date, time, timezone, latitude: Number(lat), longitude: Number(lon) };
const chart = computeChart(input);

console.log(`${chart.method.label}  (engine ${chart.method.engineVersion})`);
console.log(
  `UTC ${chart.moment.utc.toISOString()}  offset ${chart.moment.offsetMinutes} min` +
    `  ayanamsa ${chart.ayanamsa.toFixed(6)}°`,
);
console.log();
for (const b of chart.bodies) {
  const d9 = chart.vargas.D9.bodies.find((v) => v.id === b.id)!;
  console.log(
    [
      b.label.padEnd(8),
      b.longitude.toFixed(4).padStart(9),
      `${b.sign} ${b.degreeLabel}`.padEnd(18),
      `${b.nakshatra} ${b.pada}`.padEnd(20),
      `H${chart.vargas.D1.bodies.find((v) => v.id === b.id)!.house}`.padEnd(4),
      b.retrograde ? "R" : " ",
      `D9 ${d9.sign}`,
    ].join(" "),
  );
}
console.log();
console.log("Summary:", chart.summary);
console.log(
  `Dasha balance at birth: ${chart.dasha.birthLord} ${chart.dasha.balanceYears.toFixed(3)} years`,
);
for (const md of chart.dasha.periods)
  console.log(
    `  ${md.lordLabel.padEnd(8)} ${localDate(md.start, timezone)} → ${localDate(md.end, timezone)}`,
  );
const now = activeDashas(chart.dasha.periods, new Date());
console.log("Running now:", now.map((p) => p.lordLabel).join(" / "));
if (chart.warnings.length) console.log("Warnings:", chart.warnings);
const s = birthTimeSensitivity(input, 15);
console.log(
  "±15 min lagna:",
  s.samples.map((x) => `${x.offsetMinutes}: ${x.lagna.sign} ${x.lagna.degreeLabel}`).join(", "),
);
if (s.changes.length) console.log("Changes:", s.changes);
