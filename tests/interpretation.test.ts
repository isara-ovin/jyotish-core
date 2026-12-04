import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AV_GRAHAS,
  GANA,
  GRAHAS,
  NADI,
  RAJJU,
  VEDHA_GROUPS,
  YONI,
  aspectedSigns,
  ashtakavarga,
  chandraBala,
  computeChart,
  detectYogas,
  ordinal,
  dignity,
  gochara,
  houseLord,
  housesRuled,
  isCombust,
  kujaDosha,
  naturalRelation,
  porondam,
  vargaSign,
  type ChartPoints,
  type GrahaId,
} from "../src/index.js";

const deg = (sign: number, d = 15) => sign * 30 + d;
/** Synthetic chart: every graha at 15° of the given sign (default Mesha). */
function chart(lagnaSign: number, signs: Partial<Record<GrahaId, number>>): ChartPoints {
  const longitudes = Object.fromEntries(GRAHAS.map((g) => [g, deg(signs[g] ?? 0)])) as Record<
    GrahaId,
    number
  >;
  return { lagnaSign, longitudes };
}

test("vargas D7, D10 and D24 follow the odd/even sign rules", () => {
  assert.equal(vargaSign(0.5, "D7"), 0); // Mesha (odd) starts from itself
  assert.equal(vargaSign(29.9, "D7"), 6); // last saptamsha of Mesha → Thula
  assert.equal(vargaSign(30.5, "D7"), 7); // Vrishabha (even) starts from the 7th: Vrischika
  assert.equal(vargaSign(30.5, "D10"), 9); // Vrishabha starts from the 9th: Makara
  assert.equal(vargaSign(3.5, "D10"), 1);
  assert.equal(vargaSign(0.5, "D24"), 4); // odd signs from Simha
  assert.equal(vargaSign(30.5, "D24"), 3); // even signs from Kataka
  assert.equal(vargaSign(29.9, "D24"), 3); // 24th part of Mesha: Simha + 23 → Kataka
  assert.equal(vargaSign(100, "D9"), Math.floor(((100 * 9) % 360) / 30));
  const c = computeChart({
    date: "1994-08-19",
    time: "06:42",
    timezone: "Asia/Colombo",
    latitude: 7.2906,
    longitude: 80.6337,
  });
  assert.deepEqual(Object.keys(c.vargas).sort(), ["D1", "D10", "D24", "D7", "D9"]);
});

test("dignity: exaltation, debilitation, moolatrikona, own and relationships", () => {
  assert.equal(dignity("Su", deg(0, 10)), "exalted");
  assert.equal(dignity("Su", deg(6)), "debilitated");
  assert.equal(dignity("Su", deg(4, 5)), "moolatrikona");
  assert.equal(dignity("Su", deg(4, 25)), "own");
  assert.equal(dignity("Ju", deg(9)), "debilitated");
  assert.equal(dignity("Sa", deg(9)), "own");
  assert.equal(naturalRelation("Su", "Ve"), "enemy");
  assert.equal(naturalRelation("Mo", "Sa"), "neutral");
  assert.equal(naturalRelation("Ra", "Ve"), "friend"); // Rahu acts like Shani
  // Mars in Mithuna (lord Budha, natural enemy); Budha 2 signs away → temporary friend → neutral.
  assert.equal(dignity("Ma", deg(2), { Me: 3 }), "neutral");
  assert.equal(dignity("Ma", deg(2), { Me: 8 }), "great_enemy");
  assert.ok(isCombust("Me", 105, 100));
  assert.ok(!isCombust("Me", 113, 100, true));
  assert.ok(!isCombust("Ra", 100, 100));
});

test("houses: lords, rulership and graha drishti", () => {
  assert.equal(houseLord(0, 10), "Sa"); // Mesha lagna: 10th is Makara
  assert.deepEqual(housesRuled(3, "Ma"), [5, 10]); // Kataka lagna: Kuja is yogakaraka
  assert.deepEqual(aspectedSigns("Ju", 0), [4, 6, 8]);
  assert.deepEqual(aspectedSigns("Sa", 0), [2, 6, 9]);
  assert.deepEqual(aspectedSigns("Ma", 11), [2, 5, 6]);
});

test("ashtakavarga totals are fixed: BAV 48/49/39/54/56/52/39 and SAV 337", () => {
  const expected = { Su: 48, Mo: 49, Ma: 39, Me: 54, Ju: 56, Ve: 52, Sa: 39 };
  for (const signs of [
    { Su: 0, Mo: 0, Ma: 0, Me: 0, Ju: 0, Ve: 0, Sa: 0, La: 0 },
    { Su: 4, Mo: 1, Ma: 9, Me: 5, Ju: 3, Ve: 11, Sa: 6, La: 7 },
  ]) {
    const av = ashtakavarga(signs);
    for (const g of AV_GRAHAS)
      assert.equal(
        av.bav[g].reduce((a, b) => a + b, 0),
        expected[g],
        g,
      );
    assert.equal(
      av.sav.reduce((a, b) => a + b, 0),
      337,
    );
    assert.ok(av.sav.every((v) => v >= 0 && v <= 56));
  }
});

test("yogas: Gaja Kesari, Hamsa, Raja yoga, Viparita and Kemadruma", () => {
  // Kataka lagna; Guru exalted in Kataka (Hamsa); Chandra in Thula → Guru 10th from Chandra.
  const c = chart(3, { Ju: 3, Mo: 6, Ma: 6, Su: 1, Me: 1, Ve: 2, Sa: 10, Ra: 5, Ke: 11 });
  const ids = detectYogas(c).map((y) => y.id);
  assert.ok(ids.includes("gaja_kesari"));
  assert.ok(ids.includes("mahapurusha_hamsa"));
  assert.ok(ids.includes("yogakaraka_ma")); // Kuja rules the 5th and 10th for Kataka
  // Mesha lagna, Budha (lord of 6th) in the 8th → Harsha.
  const v = chart(0, { Me: 7, Mo: 3, Ju: 4, Ve: 2, Sa: 10, Ma: 1 });
  assert.ok(detectYogas(v).some((y) => y.id === "viparita_harsha"));
  // Everyone in Mesha except a lone Chandra in Thula: Kemadruma (cancelled: grahas in a kendra).
  const k = chart(0, { Mo: 6 });
  const kem = detectYogas(k).find((y) => y.id === "kemadruma");
  assert.ok(kem);
  assert.equal(kem.cancelled, true);
});

test("Kuja dosha: houses from Lagna, Chandra, Shukra and cancellations", () => {
  const plain = kujaDosha(chart(0, { Ma: 6, Mo: 3, Ve: 3, Ju: 3 })); // 7th from Lagna
  assert.ok(plain.indicated && plain.fromLagna && plain.effective);
  const own = kujaDosha(chart(1, { Ma: 7, Mo: 1, Ve: 1, Ju: 2 })); // own sign Vrischika
  assert.ok(own.indicated && own.cancelled && !own.effective);
  const none = kujaDosha(chart(0, { Ma: 2, Mo: 0, Ve: 0, Ju: 5 }));
  assert.equal(none.indicated, false);
});

test("gochara: favourable houses from the Moon, vedha and Chandra bala", () => {
  // Natal Moon in Mesha; Guru in Simha = 5th (favourable, vedha house 4 = Kataka).
  let r = gochara(0, { Ju: 4, Sa: 9 });
  assert.equal(r.find((x) => x.graha === "Ju")!.result, "good");
  r = gochara(0, { Ju: 4, Ma: 3 });
  assert.deepEqual(r.find((x) => x.graha === "Ju")!.obstructedBy, "Ma");
  // Surya in 3rd (vedha 9th) is not obstructed by Shani in the 9th.
  r = gochara(0, { Su: 2, Sa: 8 });
  assert.equal(r.find((x) => x.graha === "Su")!.result, "good");
  assert.equal(r.find((x) => x.graha === "Sa")!.result, "difficult");
  assert.ok(chandraBala(0, 2));
  assert.ok(!chandraBala(0, 7));
});

test("porondam tables are complete and internally consistent", () => {
  for (const t of [GANA, YONI, RAJJU, NADI]) assert.equal(t.length, 27);
  for (const g of ["deva", "manushya", "rakshasa"])
    assert.equal(GANA.filter((x) => x === g).length, 9);
  for (const n of ["adi", "madhya", "antya"]) assert.equal(NADI.filter((x) => x === n).length, 9);
  assert.equal(RAJJU.filter((r) => r === "shiro").length, 3);
  const inVedha = VEDHA_GROUPS.flat();
  assert.equal(inVedha.length, 27);
  assert.equal(new Set(inVedha).size, 27);
  // Every yoni animal except the mongoose has one male and one female star.
  const animals = new Map<string, boolean[]>();
  for (const y of YONI) animals.set(y.animal, [...(animals.get(y.animal) ?? []), y.male]);
  for (const [a, sexes] of animals)
    if (a !== "mongoose") assert.deepEqual(sexes.sort(), [false, true], a);
});

const star = (n: number) => (n * 360) / 27 + 1; // a degree inside nakshatra n
function person(moonStar: number, lagnaSign = 0, signs: Partial<Record<GrahaId, number>> = {}) {
  const c = chart(lagnaSign, { Ma: 2, Ve: 2, Ju: 5, ...signs });
  c.longitudes.Mo = star(moonStar);
  return { points: c };
}

test("porondam: classic checks and verdicts", () => {
  // Bride Ashwini, groom Bharani: Dina count 2 (good), different rajju, no vedha.
  const good = porondam(person(0), person(1));
  const by = Object.fromEntries(good.checks.map((c) => [c.id, c]));
  assert.equal(by.dina!.result, "pass");
  assert.equal(by.rajju!.result, "pass");
  assert.equal(by.vedha!.result, "pass");
  assert.equal(good.checks.length, 14);
  assert.ok(good.total <= good.max);

  // Ashwini and Magha share Pada rajju: a major failure.
  const rajju = porondam(person(0), person(9));
  assert.equal(rajju.checks.find((c) => c.id === "rajju")!.result, "fail");
  assert.equal(rajju.verdict, "needs_care");

  // Rohini and Swati are a vedha pair.
  const vedha = porondam(person(3), person(14));
  assert.equal(vedha.checks.find((c) => c.id === "vedha")!.result, "fail");

  // Ashwini (horse) and Hasta (buffalo) are yoni enemies.
  const yoni = porondam(person(0), person(12));
  assert.equal(yoni.checks.find((c) => c.id === "yoni")!.result, "fail");

  // Symmetric mode never scores lower than either direction.
  const sym = porondam(person(5), person(20), { symmetric: true });
  const ab = porondam(person(5), person(20));
  const ba = porondam(person(20), person(5));
  assert.ok(sym.total >= Math.max(ab.total, ba.total));
});

test("yoga notes use proper ordinals (1st, 2nd, 3rd, 11th), never 1th or 2th", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 21, 22].map(ordinal), [
    "1st",
    "2nd",
    "3rd",
    "4th",
    "11th",
    "12th",
    "21st",
    "22nd",
  ]);
  for (let i = 0; i < 360; i += 7) {
    const longitudes = Object.fromEntries(
      GRAHAS.map((g, k) => [g, (i * (k + 3) + k * 41) % 360]),
    ) as Record<(typeof GRAHAS)[number], number>;
    for (const y of detectYogas({ lagnaSign: i % 12, longitudes }))
      assert.ok(!/\b(1|2|3)th\b/.test(y.note), y.note);
  }
});
