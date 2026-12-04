"""
Generate golden reference data for jyotish-core from Swiss Ephemeris:
charts.json (positions, ascendant, dasha), timezones.json and transits.json
(sidereal stations and Guru/Shani sign ingresses).

Dev-only. Swiss Ephemeris (AGPL) is used here as an *oracle*: only its numeric
output is committed under tests/golden/. No Swiss Ephemeris code ships.

Setup (once):
    python3 -m venv tools/oracle/.venv
    tools/oracle/.venv/bin/pip install pyswisseph
    mkdir -p tools/oracle/ephe && cd tools/oracle/ephe && \
      curl -sSfLO https://raw.githubusercontent.com/aloistr/swisseph/master/ephe/sepl_18.se1 && \
      curl -sSfLO https://raw.githubusercontent.com/aloistr/swisseph/master/ephe/semo_18.se1
Run:
    tools/oracle/.venv/bin/python -I tools/oracle/generate.py
"""

import json
import os
import random
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import swisseph as swe

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "tests", "golden")
SEED = 20261119

swe.set_ephe_path(os.path.join(HERE, "ephe"))
swe.set_sid_mode(swe.SIDM_LAHIRI)
FLAGS = swe.FLG_SWIEPH | swe.FLG_SPEED | swe.FLG_SIDEREAL

BODIES = {
    "Su": swe.SUN,
    "Mo": swe.MOON,
    "Ma": swe.MARS,
    "Me": swe.MERCURY,
    "Ju": swe.JUPITER,
    "Ve": swe.VENUS,
    "Sa": swe.SATURN,
}
NAK = 360 / 27
VIM_ORDER = ["Ke", "Ve", "Su", "Mo", "Ma", "Ra", "Ju", "Sa", "Me"]
VIM_YEARS = {"Ke": 7, "Ve": 20, "Su": 6, "Mo": 10, "Ma": 7, "Ra": 18, "Ju": 16, "Sa": 19, "Me": 17}
YEAR_DAYS = 365.25


def jd_of(dt: datetime) -> float:
    dt = dt.astimezone(timezone.utc)
    h = dt.hour + dt.minute / 60 + (dt.second + dt.microsecond / 1e6) / 3600
    return swe.julday(dt.year, dt.month, dt.day, h, swe.GREG_CAL)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


def sid_asc(jd: float, lat: float, lon: float) -> float:
    return swe.houses_ex(jd, lat, lon, b"W", swe.FLG_SIDEREAL)[1][0]


def moon_sid(jd: float) -> float:
    return swe.calc_ut(jd, swe.MOON, FLAGS)[0][0]


def vimshottari(moon: float, birth: datetime):
    """Independent reimplementation used only to cross-check dates (±1 day)."""
    idx = int(moon // NAK) % 27
    frac = (moon - idx * NAK) / NAK
    lord = VIM_ORDER[idx % 9]
    start = birth - timedelta(days=frac * VIM_YEARS[lord] * YEAR_DAYS)
    out = []
    i0 = VIM_ORDER.index(lord)
    for i in range(9):
        md = VIM_ORDER[(i0 + i) % 9]
        md_len = VIM_YEARS[md] * YEAR_DAYS
        subs = []
        t = start
        j0 = VIM_ORDER.index(md)
        for j in range(9):
            ad = VIM_ORDER[(j0 + j) % 9]
            subs.append({"lord": ad, "start": iso(t)})
            t = t + timedelta(days=md_len * VIM_YEARS[ad] / 120)
        out.append({"lord": md, "start": iso(start), "antardashas": subs})
        start = start + timedelta(days=md_len)
    return out


def case(name: str, dt: datetime, lat: float, lon: float, tags=()):
    jd = jd_of(dt)
    bodies = {}
    for key, body in BODIES.items():
        x = swe.calc_ut(jd, body, FLAGS)[0]
        bodies[key] = {"lon": x[0], "speed": x[3]}
    tn = swe.calc_ut(jd, swe.TRUE_NODE, FLAGS)[0]
    mn = swe.calc_ut(jd, swe.MEAN_NODE, FLAGS)[0]
    moon = bodies["Mo"]["lon"]
    return {
        "name": name,
        "tags": list(tags),
        "utc": iso(dt),
        "latitude": lat,
        "longitude": lon,
        "ayanamsa": swe.get_ayanamsa_ex_ut(jd, swe.FLG_SWIEPH)[1],
        "bodies": bodies,
        "trueNode": {"lon": tn[0], "speed": tn[3]},
        "meanNode": {"lon": mn[0], "speed": mn[3]},
        "ascendant": sid_asc(jd, lat, lon),
        "dasha": vimshottari(moon, dt),
    }


def bisect(f, lo: datetime, hi: datetime, target_hit) -> datetime:
    """Find time in [lo, hi] where target_hit(f(t)) flips, to ~0.01 s."""
    a = target_hit(f(jd_of(lo)))
    for _ in range(60):
        mid = lo + (hi - lo) / 2
        if target_hit(f(jd_of(mid))) == a:
            lo = mid
        else:
            hi = mid
    return hi


def boundary_case(name, kind, start: datetime, lat, lon, offset_arcmin):
    """A chart whose lagna/Moon sits `offset_arcmin` past a sign/nakshatra boundary."""
    if kind == "lagna_sign":
        f, span = (lambda jd: sid_asc(jd, lat, lon)), 30.0
        step = timedelta(minutes=1)
    else:
        f, span = moon_sid, NAK
        step = timedelta(hours=1)
    seg = lambda v: int(v // span)  # noqa: E731
    t = start
    while seg(f(jd_of(t + step))) == seg(f(jd_of(t))):
        t += step
    edge = bisect(f, t, t + step, seg)
    # Move a little past the boundary by the body's own rate.
    rate = (f(jd_of(edge + timedelta(minutes=1))) - f(jd_of(edge))) % 360  # deg / min
    dt = edge + timedelta(minutes=(offset_arcmin / 60) / rate)
    return case(name, dt, lat, lon, ("boundary", kind))


def timezone_cases():
    zones = [
        ("Asia/Colombo", ["1990-06-01 06:42", "1996-05-25 00:15", "1996-05-25 00:45",
                          "1996-08-01 12:00", "1996-10-26 00:10", "1996-10-26 00:40",
                          "2000-01-01 00:00", "2006-04-14 23:45", "2006-04-15 00:15",
                          "2006-04-15 00:45", "2010-01-01 12:00"]),
        ("Asia/Kolkata", ["1942-09-01 12:00", "1945-10-15 12:00", "1994-08-19 06:42"]),
        ("Europe/London", ["2024-03-31 01:30", "2024-10-27 01:30", "1971-06-01 12:00",
                           "1941-06-01 12:00"]),
        ("America/New_York", ["2025-03-09 02:30", "2025-11-02 01:30", "1900-01-01 00:00"]),
        ("Australia/Melbourne", ["2025-04-06 02:30", "2025-10-05 02:30"]),
        ("Asia/Kathmandu", ["1985-12-31 23:59", "1986-01-01 00:20"]),
    ]
    out = []
    for zone, locals_ in zones:
        tz = ZoneInfo(zone)
        for s in locals_:
            naive = datetime.strptime(s, "%Y-%m-%d %H:%M")
            early = naive.replace(tzinfo=tz, fold=0)
            late = naive.replace(tzinfo=tz, fold=1)
            ambiguous = early.utcoffset() != late.utcoffset()
            # Round trip: a nonexistent wall time does not survive UTC → local.
            back = early.astimezone(timezone.utc).astimezone(tz).replace(tzinfo=None)
            nonexistent = back != naive
            if ambiguous and not nonexistent:
                # fold=0 is the earlier instant for an overlap.
                utc = min(early.astimezone(timezone.utc), late.astimezone(timezone.utc))
            else:
                # In a gap Python applies the pre-transition offset (fold=0) — same policy as ours.
                utc = early.astimezone(timezone.utc)
            out.append({
                "timezone": zone,
                "date": s[:10],
                "time": s[11:],
                "utc": iso(utc),
                "ambiguous": ambiguous and not nonexistent,
                "nonexistent": nonexistent,
            })
    return out


def sid(jd: float, body: int):
    return swe.calc_ut(jd, body, FLAGS)[0]


def scan(body: int, start: datetime, end: datetime, step_days: float, key):
    """Times in [start, end] where key(sid(jd)) changes, bisected to ~0.01 s."""
    out = []
    t = start
    prev = key(sid(jd_of(t), body))
    while t < end:
        nxt = min(t + timedelta(days=step_days), end)
        cur = key(sid(jd_of(nxt), body))
        if cur != prev:
            at = bisect(lambda jd: sid(jd, body), t, nxt, key)
            out.append((at, prev, cur))
        prev, t = cur, nxt
    return out


def transit_cases():
    """Sidereal stations (speed sign change) and sign ingresses, 1990-2030."""
    start = datetime(1990, 1, 1, tzinfo=timezone.utc)
    end = datetime(2030, 1, 1, tzinfo=timezone.utc)
    stations = []
    for name in ["Ma", "Me", "Ju", "Ve", "Sa"]:
        step = 0.5 if name == "Me" else 1
        for at, was_fwd, _ in scan(BODIES[name], start, end, step, lambda x: x[3] >= 0):
            stations.append({"body": name, "kind": "retrograde" if was_fwd else "direct",
                             "utc": iso(at), "lon": sid(jd_of(at), BODIES[name])[0]})
    ingresses = []
    for name in ["Ju", "Sa"]:
        for at, _, sign in scan(BODIES[name], start, end, 2, lambda x: int(x[0] // 30) % 12):
            ingresses.append({"body": name, "utc": iso(at), "signIndex": sign})
    return {"from": iso(start), "to": iso(end), "stations": stations, "ingresses": ingresses}


def main():
    rng = random.Random(SEED)
    cases = []
    cases.append(case("frontend-sample-kandy", datetime(1994, 8, 19, 1, 12, tzinfo=timezone.utc),
                      7.2906, 80.6337, ("sample",)))
    cases.append(case("j2000", datetime(2000, 1, 1, 12, 0, tzinfo=timezone.utc), 0.0, 0.0, ("epoch",)))
    for i in range(300):
        start = datetime(1900, 1, 1, tzinfo=timezone.utc)
        dt = start + timedelta(seconds=rng.randrange(0, 200 * 365 * 86400))
        lat = round(rng.uniform(-60, 60), 4)
        lon = round(rng.uniform(-180, 180), 4)
        cases.append(case(f"random-{i:03d}", dt, lat, lon, ("random",)))
    for i, lat in enumerate([62.0, -62.0, 66.0]):
        dt = datetime(1980 + i, 3 + i, 10, 6, 30, tzinfo=timezone.utc)
        cases.append(case(f"high-latitude-{i}", dt, lat, 25.0, ("high_latitude",)))
    for i in range(12):
        dt = datetime(1950 + 7 * i, 1 + i, 3, 0, 0, tzinfo=timezone.utc)
        lat, lon = round(rng.uniform(-45, 45), 3), round(rng.uniform(-180, 180), 3)
        off = [0.2, -0.2, 1.0, -1.0][i % 4]
        cases.append(boundary_case(f"lagna-boundary-{i:02d}", "lagna_sign", dt, lat, lon, off))
        cases.append(boundary_case(f"moon-boundary-{i:02d}", "moon_nakshatra", dt, lat, lon, off))
    os.makedirs(OUT, exist_ok=True)
    meta = {
        "generator": "tools/oracle/generate.py",
        "swisseph": swe.version,
        "sidMode": "SE_SIDM_LAHIRI",
        "flags": "SEFLG_SWIEPH|SEFLG_SPEED|SEFLG_SIDEREAL",
        "seed": SEED,
    }
    with open(os.path.join(OUT, "charts.json"), "w") as f:
        json.dump({"meta": meta, "cases": cases}, f, indent=1)
    with open(os.path.join(OUT, "timezones.json"), "w") as f:
        json.dump({"meta": {"generator": meta["generator"], "source": "python zoneinfo"},
                   "cases": timezone_cases()}, f, indent=1)
    with open(os.path.join(OUT, "transits.json"), "w") as f:
        json.dump({"meta": meta, **transit_cases()}, f, indent=1)
    print(f"wrote {len(cases)} chart cases")


if __name__ == "__main__":
    main()
