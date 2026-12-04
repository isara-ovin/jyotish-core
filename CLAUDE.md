# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`@nekath/jyotish-core` is the deterministic chart engine for the Nekath backend (`../jyothisya-backend`), whose frontend is in `../jyothisya`. Read `README.md` for the method table and accuracy figures.

## Commands

Yarn 4.6 is used through Corepack (`corepack yarn ...`). This is a standalone project with its own `yarn.lock`, not a workspace.

```sh
yarn check                                   # typecheck, lint, tests, prettier (must pass)
yarn tsx --test tests/chart.test.ts          # one file
yarn tsx --test --test-name-pattern="Vimshottari" tests/chart.test.ts
yarn chart <date> <HH:mm> <IANA zone> <lat> <lon>   # print a chart for manual checks
yarn tsx scripts/compare-oracle.ts           # worst-case error vs Swiss Ephemeris golden data
tools/oracle/.venv/bin/python -I tools/oracle/generate.py   # regenerate tests/golden/*.json
```

## Architecture

The pipeline in `src/chart.ts` (`computeChart`) is: `time.ts` (local time to UTC via IANA tzdata) → `ephemeris.ts` (tropical apparent positions, true equinox of date) → subtract the true ayanamsa from `ayanamsa.ts` → `zodiac.ts` placement → `vargas.ts` → `dasha.ts`. `siderealBodies` and `siderealAscendant` are the reusable core for moment charts and transits, and `sensitivity.ts` builds on them. `panchanga.ts` (tithi/yoga/karana, sunrise/sunset, Rahu Kalam etc., tara bala), `transits.ts` (sign stays, Sade Sati, eclipses) and `events.ts` (sidereal stations, exact degree hits on natal points, Ashtama Shani, the merged `transitEvents` list labelled by house from lagna and Moon) serve the backend's daily and timeline views; they call astronomy-engine directly only for rise/set and eclipse searches.

Interpretation primitives are pure, table-driven functions over sign indices (Mesha = 0) and longitudes, independent of the ephemeris: `dignity.ts` (exaltation, moolatrikona, natural/temporary/compound friendship, combustion), `houses.ts` (whole-sign houses from any reference, lords, karakas, graha drishti), `vargas.ts` (D1, D9, D7, D10, D24), `ashtakavarga.ts` (BAV/SAV; totals are invariant and tested), `yogas.ts` (a first set of yogas plus Kuja dosha), `signals.ts` (named yes/no chart flags such as 7th lord with Shani, 5th–7th lord link, yogakarakas, Kala Sarpa, so rules and the LLM read flags instead of re-deriving geometry), `gochara.ts` (transits from the Moon with vedha, Chandra bala), `porondam.ts` (the ten primary porondam plus Varna, Nadi, Kuja balance, Papa samya). Classical tables vary between lineages; change one only with a cited source, and add new porondam (Pakshi, Vruksha, Bhoota, ...) only with a table a jyotishi has signed off.

- **Sidereal convention:** sidereal = tropical (true equinox) − (mean ayanamsa + Δψ). Keep every `Ephemeris` method in the true equinox of date, which is why `meanNode` adds Δψ.
- **`Ephemeris` interface:** this is the swap point for a Swiss Ephemeris adapter if a professional licence is bought. Never add `sweph` as a runtime dependency without one, because it is AGPL.
- **ΔT:** `src/delta-t.ts` installs a process-wide ΔT function into astronomy-engine when `ephemeris.ts` loads. The library's default overshoots after 2005 (about 1′ of Moon error by 2100).
- **Vocabulary:** names in `constants.ts` (signs, nakshatras, `BODY_LABELS`, body IDs `Su…Ke, La`) must stay identical to the frontend's `jyothisya/mobile/src/reference.json`.
- **Stored output:** any change that alters output must bump `ENGINE_VERSION`, because stored snapshots record it.
- **Golden tests:** `tests/golden.test.ts` and `tests/events.test.ts` (stations, ingresses from `transits.json`) compare against Swiss Ephemeris output with tolerances set about 2–4× above observed error. If a change trips them, find the cause rather than loosening the tolerance. Golden JSON is generated, so never hand-edit it.
- **Pure functions:** all functions are pure, and there is no `Date.now()` in `src/` (only in `scripts/`). Callers pass `asOf` and instants explicitly.
