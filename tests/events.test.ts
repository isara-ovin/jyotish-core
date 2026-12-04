import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GRAHAS,
  ashtamaShani,
  degreeHits,
  sadeSati,
  signStays,
  signals,
  siderealLongitude,
  stations,
  transitEvents,
  type ChartPoints,
  type GrahaId,
} from "../src/index.js";
import { goldenTransits } from "./golden/golden.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const deg = (sign: number, d = 15) => sign * 30 + d;
/** Synthetic chart: every graha at 15° of the given sign (default Mesha). */
function chart(lagnaSign: number, signs: Partial<Record<GrahaId, number>>): ChartPoints {
  const longitudes = Object.fromEntries(GRAHAS.map((g) => [g, deg(signs[g] ?? 0)])) as Record<
    GrahaId,
    number
  >;
  return { lagnaSign, longitudes };
}

// ---------- signals ----------

test("7th house signal: sign, lord, occupants and aspects", () => {
  // Mesha lagna: 7th is Tula (6), lord Shukra.
  const s = signals(chart(0, { Ve: 9, Sa: 6, Ju: 6, Ma: 3, Ra: 2, Ke: 8, Mo: 4 }));
  assert.equal(s.seventh.signIndex, 6);
  assert.equal(s.seventh.lord, "Ve");
  assert.equal(s.seventh.lordHouse, 10);
  assert.deepEqual(s.seventh.occupants, ["Ju", "Sa"]);
  assert.deepEqual(s.seventh.benefics, ["Ju"]);
  assert.deepEqual(s.seventh.malefics, ["Sa"]);
  // Kuja in Karka (3) aspects the 4th from it (6, Tula) with its special drishti.
  assert.ok(s.seventh.aspectedBy.includes("Ma"));
  assert.ok(!s.seventh.aspectedBy.includes("Sa"), "occupants are not counted as aspecting");
});

test("7th lord with Shani: conjunct, aspected, or Shani is the lord", () => {
  // Mesha lagna, Shukra (7th lord) with Shani in Makara.
  const conj = signals(chart(0, { Ve: 9, Sa: 9 }));
  assert.equal(conj.seventhLordConjunctSaturn, true);
  assert.equal(conj.seventhLordAspectedBySaturn, false);
  // Shani in Mesha aspects the 3rd, 7th and 10th: Mithuna, Tula, Makara.
  const asp = signals(chart(0, { Ve: 9, Sa: 0 }));
  assert.equal(asp.seventhLordConjunctSaturn, false);
  assert.equal(asp.seventhLordAspectedBySaturn, true);
  // Karka lagna: the 7th is Makara, ruled by Shani.
  const own = signals(chart(3, { Sa: 9 }));
  assert.equal(own.seventh.lord, "Sa");
  assert.equal(own.seventhLordIsSaturn, true);
  assert.equal(own.seventhLordConjunctSaturn, false);
  assert.equal(own.seventhLordAspectedBySaturn, false);
});

test("5th–7th lord link and 10th lord in the 7th", () => {
  // Mesha lagna: 5th lord Surya, 7th lord Shukra, 10th lord Shani.
  assert.equal(signals(chart(0, { Su: 4, Ve: 4 })).fifthSeventhLordLink, true, "conjunct");
  assert.equal(
    signals(chart(0, { Su: 4, Ve: 10 })).fifthSeventhLordLink,
    true,
    "mutual 7th aspect",
  );
  assert.equal(signals(chart(0, { Su: 6, Ve: 4 })).fifthSeventhLordLink, true, "sign exchange");
  assert.equal(signals(chart(0, { Su: 4, Ve: 5 })).fifthSeventhLordLink, false);
  assert.equal(signals(chart(0, { Sa: 6 })).tenthLordInSeventh, true);
  assert.equal(signals(chart(0, { Sa: 5 })).tenthLordInSeventh, false);
});

test("yogakarakas follow the lagna", () => {
  // Vrishabha and Tula lagna: Shani; Karka and Simha: Kuja; Makara and Kumbha: Shukra.
  assert.deepEqual(signals(chart(1, {})).yogakarakas, ["Sa"]);
  assert.deepEqual(signals(chart(6, {})).yogakarakas, ["Sa"]);
  assert.deepEqual(signals(chart(3, {})).yogakarakas, ["Ma"]);
  assert.deepEqual(signals(chart(4, {})).yogakarakas, ["Ma"]);
  assert.deepEqual(signals(chart(9, {})).yogakarakas, ["Ve"]);
  assert.deepEqual(signals(chart(10, {})).yogakarakas, ["Ve"]);
  assert.deepEqual(signals(chart(0, {})).yogakarakas, []);
});

test("Kuja dosha flags come from kujaDosha", () => {
  // Mesha lagna, Kuja in Tula (7th from lagna), Chandra in Simha (Kuja 3rd from it).
  const s = signals(chart(0, { Ma: 6, Mo: 4, Ve: 4, Ju: 1 }));
  assert.equal(s.kujaDoshaFromLagna, true);
  assert.equal(s.kujaDoshaFromMoon, false);
  assert.equal(s.kujaDoshaEffective, true);
});

test("Kala Sarpa: all seven planets on one side of the nodal axis", () => {
  const base: ChartPoints = {
    lagnaSign: 0,
    longitudes: { Su: 20, Mo: 50, Ma: 80, Me: 100, Ju: 120, Ve: 150, Sa: 170, Ra: 10, Ke: 190 },
  };
  const s = signals(base);
  assert.equal(s.kalaSarpa, true);
  assert.equal(s.kalaSarpaSide, "rahu_to_ketu");
  const other = signals({ ...base, longitudes: { ...base.longitudes, Ra: 190, Ke: 10 } });
  assert.equal(other.kalaSarpaSide, "ketu_to_rahu");
  const broken = signals({ ...base, longitudes: { ...base.longitudes, Sa: 200 } });
  assert.equal(broken.kalaSarpa, false);
  const onAxis = signals({ ...base, longitudes: { ...base.longitudes, Su: 10 } });
  assert.equal(onAxis.kalaSarpa, false, "a planet exactly on Rahu breaks it");
});

// ---------- stations and ingresses against Swiss Ephemeris ----------

const gFrom = new Date(goldenTransits.from);
const gTo = new Date(goldenTransits.to);

test("stations match Swiss Ephemeris (1990–2030) within 30 minutes", () => {
  for (const body of ["Ma", "Me", "Ju", "Ve", "Sa"] as const) {
    const ref = goldenTransits.stations.filter((s) => s.body === body);
    const ours = stations(body, gFrom, gTo);
    assert.equal(ours.length, ref.length, `${body} station count`);
    ref.forEach((r, i) => {
      const o = ours[i]!;
      assert.equal(o.kind, r.kind, `${body} #${i} kind`);
      const err = Math.abs(o.at.getTime() - Date.parse(r.utc));
      assert.ok(err < 0.5 * HOUR, `${body} ${r.utc}: off by ${(err / HOUR).toFixed(2)} h`);
      assert.ok(Math.abs(o.longitude - r.lon) < 0.01, `${body} ${r.utc} longitude`);
    });
  }
});

test("Guru and Shani ingresses match Swiss Ephemeris within 3 hours", () => {
  for (const body of ["Ju", "Sa"] as const) {
    const ref = goldenTransits.ingresses.filter((s) => s.body === body);
    const ours = signStays(body, gFrom, gTo).slice(1);
    assert.equal(ours.length, ref.length, `${body} ingress count`);
    ref.forEach((r, i) => {
      assert.equal(ours[i]!.signIndex, r.signIndex);
      const err = Math.abs(ours[i]!.start.getTime() - Date.parse(r.utc));
      assert.ok(err < 3 * HOUR, `${body} ${r.utc}: off by ${(err / HOUR).toFixed(2)} h`);
    });
  }
});

// ---------- degree hits ----------

test("a degree hit window contains the exact crossing", () => {
  const at = new Date("2021-03-01T00:00:00Z");
  const target = siderealLongitude("Ju", at);
  const hits = degreeHits(
    "Ju",
    [{ id: "Mo", longitude: target }],
    new Date("2020-06-01Z"),
    new Date("2022-01-01Z"),
  );
  assert.equal(hits.length, 1);
  const h = hits[0]!;
  assert.equal(h.target, "Mo");
  assert.ok(h.start < at && at < h.end);
  assert.ok(h.exact.some((x) => Math.abs(x.getTime() - at.getTime()) < HOUR));
  assert.ok(h.closestOrb < 0.01);
  // Guru moves ~0.2°/day, so a 2° orb lasts a few weeks.
  const days = (h.end.getTime() - h.start.getTime()) / DAY;
  assert.ok(days > 10 && days < 60, `window ${days.toFixed(1)} days`);
  // Edges sit on the orb.
  for (const edge of [h.start, h.end]) {
    const sep = Math.abs(siderealLongitude("Ju", edge) - target);
    assert.ok(Math.abs(sep - 2) < 0.01, `edge separation ${sep}`);
  }
});

test("retrograde passes over one point give up to three crossings in order", () => {
  // Shani stationed retrograde in mid-2024; pick the degree it held a month before.
  const st = stations("Sa", new Date("2024-01-01Z"), new Date("2025-01-01Z"));
  const rx = st.find((s) => s.kind === "retrograde")!;
  const target = siderealLongitude("Sa", new Date(rx.at.getTime() - 40 * DAY));
  const hits = degreeHits(
    "Sa",
    [{ id: "Su", longitude: target }],
    new Date("2023-06-01Z"),
    new Date("2026-01-01Z"),
    { orb: 0.5 },
  );
  const crossings = hits.flatMap((h) => h.exact);
  assert.equal(crossings.length, 3);
  for (let i = 1; i < crossings.length; i++) assert.ok(crossings[i - 1]! < crossings[i]!);
  for (const c of crossings) assert.ok(Math.abs(siderealLongitude("Sa", c) - target) < 0.001);
});

// ---------- Ashtama Shani ----------

test("Ashtama Shani: Shani in the 8th from the Moon", () => {
  const from = new Date("2022-01-01Z");
  const to = new Date("2026-01-01Z");
  const stays = signStays("Sa", from, to);
  // Shani was in Kumbha (10) from early 2023 to early 2025: Ashtama for a Karka (3) Moon.
  const windows = ashtamaShani(3, from, to, { stays });
  const kumbha = windows.filter((w) => w.signIndex === 10);
  assert.ok(kumbha.length >= 1);
  for (const w of windows) assert.equal(w.signIndex, (3 + 7) % 12);
  // Does not overlap Sade Sati for the same Moon.
  const ss = sadeSati(3, from, to, { stays });
  for (const w of windows) for (const s of ss) assert.ok(w.end <= s.start || w.start >= s.end);
});

// ---------- merged events ----------

test("transitEvents: sorted, labelled from lagna and Moon, every kind present", () => {
  const natal = chart(0, { Mo: 3, Su: 10, Sa: 10, Ju: 1 });
  const events = transitEvents(
    { ...natal, lagnaLongitude: 5 },
    new Date("2024-01-01Z"),
    new Date("2027-01-01Z"),
  );
  for (let i = 1; i < events.length; i++) assert.ok(events[i - 1]!.at <= events[i]!.at);
  const kinds = new Set(events.map((e) => e.kind));
  for (const k of ["ingress", "retrograde_station", "direct_station", "degree_hit", "eclipse"])
    assert.ok(kinds.has(k as never), `missing ${k}`);
  for (const e of events) {
    assert.equal(e.houseFromLagna, ((e.signIndex - 0 + 12) % 12) + 1);
    assert.equal(e.houseFromMoon, ((e.signIndex - 3 + 12) % 12) + 1);
  }
  const hits = events.filter((e) => e.kind === "degree_hit");
  for (const h of hits) {
    assert.ok(h.target);
    assert.ok(h.orb! <= 2 + 1e-9);
  }
  // No ingress is reported at the start of the range (that stay is clipped, not entered).
  assert.ok(
    events
      .filter((e) => e.kind === "ingress")
      .every((e) => e.at.getTime() > Date.parse("2024-01-01Z")),
  );
});
