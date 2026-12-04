# @nekath/jyotish-core

Deterministic Vedic (sidereal) chart calculations for the Nekath backend. It is pure TypeScript with no native code, so it runs on Cloud Functions as is.

**Calculation first, language second:** this package produces the facts (positions, lagna, nakshatras, vargas, dashas), and AI layers elsewhere only explain them.

## Method

| Choice    | Value                                                                                                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ephemeris | [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT, VSOP87/NOVAS-based), apparent geocentric positions, true equinox of date                                                   |
| ΔT        | Espenak–Meeus before 2000, IERS values 2000–2028, Swiss Ephemeris 2.10 extrapolation after (`src/delta-t.ts`)                                                                                 |
| Ayanamsa  | Lahiri (Chitrapaksha), anchored at J2000 to Swiss Ephemeris `SE_SIDM_LAHIRI`, carried by IAU 2006 precession                                                                                  |
| Nodes     | True (osculating) Rahu by default, mean optional; Ketu = Rahu + 180°; nodes always reported retrograde                                                                                        |
| Houses    | Whole sign                                                                                                                                                                                    |
| Vargas    | D1, D9                                                                                                                                                                                        |
| Dasha     | Vimshottari, 365.25-day year, up to 3 levels                                                                                                                                                  |
| Panchanga | Tithi, nakshatra, yoga, karana from sidereal Sun/Moon; sunrise/sunset (upper limb, standard refraction); Rahu Kalam, Yamaganda, Gulika, Abhijit; tara bala, Chandrashtama                     |
| Transits  | Sign stays (step + bisection to 1 h), Sade Sati and Ashtama Shani windows, global solar/lunar eclipses, sidereal stations, exact degree hits on natal points (2° orb), merged `transitEvents` |
| Time      | IANA tzdata (historical offsets, e.g. Sri Lanka 1996–2006); ambiguous/nonexistent local times flagged                                                                                         |

Every chart carries `method` (including `engineVersion`), so stored snapshots stay reproducible. Bump `ENGINE_VERSION` in `src/chart.ts` whenever output changes.

## Accuracy

Checked against Swiss Ephemeris 2.10 on 329 charts (1900–2100, latitudes ±66°, including boundary edge cases). These are the worst errors observed:

| Quantity             | Worst error                                    |
| -------------------- | ---------------------------------------------- |
| Ayanamsa             | 0.3″                                           |
| Sun / Moon           | 2″ / 3″                                        |
| Mars–Saturn          | 15″                                            |
| True Rahu            | 15″                                            |
| Mean Rahu            | 0.1″                                           |
| Lagna                | 6″                                             |
| Dasha dates          | < 1 day                                        |
| Stations             | 10 min (490 stations of Kuja–Shani, 1990–2030) |
| Guru/Shani ingresses | 1.3 h                                          |

A pada is 3°20′, so these errors only matter right at a boundary. In that case the chart carries a `near_boundary` warning (within 1′), and `birthTimeSensitivity` shows what changes if the birth time is uncertain.

## Usage

```ts
import { computeChart, birthTimeSensitivity } from "@nekath/jyotish-core";

const chart = computeChart({
  date: "1994-08-19",
  time: "06:42",
  timezone: "Asia/Colombo",
  latitude: 7.2906,
  longitude: 80.6337,
});
chart.summary; // { lagna: "Simha", rashi: "Makara", nakshatra: "Uttara Ashadha", ... }
chart.vargas.D9.cells; // navamsha chart
chart.dasha.periods; // Vimshottari mahadashas → antardashas
```

## Development

```sh
corepack yarn install
yarn check                 # typecheck + lint + tests + prettier
yarn test
yarn tsx --test tests/golden.test.ts
yarn chart 1994-08-19 06:42 Asia/Colombo 7.2906 80.6337   # print a chart
yarn tsx scripts/compare-oracle.ts                         # worst-case error vs golden data
```

### Regenerating golden data

`tests/golden/*.json` is generated by `tools/oracle/generate.py` (pyswisseph and Python `zoneinfo`). Swiss Ephemeris is AGPL, so it is used **only as an offline oracle**: we commit its numeric output, and none of its code ships. See the docstring in `generate.py` for setup.
