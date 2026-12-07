"""Rapid Rail station boards from the published GTFS service calendar and trip patterns."""
import csv
import io
import logging
import threading
import time
import zipfile
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx

SOURCE = "https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl"
SNAPSHOT = Path(__file__).with_name("rapid_rail_board.zip")
KL = ZoneInfo("Asia/Kuala_Lumpur")
PILOT = {
    "klcc": {"KJ10"},
    "tun_razak_exchange": {"KG20", "PY23"},
    "putrajaya_sentral": {"PY41"},
    "subang_jaya": {"KJ28"},
    "pasar_seni": {"KJ14", "KG16"},
    "kl_sentral": {"KJ15", "MR1"},
}
WEEK = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def seconds(clock):
    h, m, s = map(int, clock.split(":"))
    return h * 3600 + m * 60 + s


@dataclass(frozen=True)
class Pattern:
    service: str
    line: str
    towards: str
    start: int
    end: int
    headway: int
    exact: bool


def parse_feed(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        def rows(name):
            with archive.open(name + ".txt") as file:
                return list(csv.DictReader(io.TextIOWrapper(file, encoding="utf-8-sig", newline="")))

        calendar = {r["service_id"]: r for r in rows("calendar")} if "calendar.txt" in archive.namelist() else {}
        exceptions = {(r["service_id"], r["date"]): r["exception_type"] for r in rows("calendar_dates")} if "calendar_dates.txt" in archive.namelist() else {}
        lines = {r["route_id"]: r["route_long_name"] for r in rows("routes")}
        times = defaultdict(list)
        for row in rows("stop_times"):
            times[row["trip_id"]].append(row)
        periods = defaultdict(list)
        if "frequencies.txt" in archive.namelist():
            for row in rows("frequencies"):
                periods[row["trip_id"]].append(row)
        station_for = {stop: station for station, stops in PILOT.items() for stop in stops}
        patterns = defaultdict(list)
        for trip in rows("trips"):
            trip_id = trip["trip_id"]
            stops = sorted(times[trip_id], key=lambda r: int(r["stop_sequence"]))
            if len(stops) < 2:
                continue
            # A terminating train has no onward departure at its final stop.
            for stop in stops[:-1]:
                station = station_for.get(stop["stop_id"])
                if not station or stop.get("pickup_type") == "1":
                    continue
                departure = seconds(stop["departure_time"])
                base = (trip["service_id"], lines[trip["route_id"]], trip["trip_headsign"].split(" to ")[-1])
                if not periods[trip_id]:
                    patterns[station].append(Pattern(*base, departure, departure + 1, 0, True))
                for period in periods[trip_id]:
                    offset = departure - seconds(stops[0]["departure_time"])
                    headway = int(period["headway_secs"])
                    if headway <= 0:
                        raise ValueError("Invalid frequency")
                    patterns[station].append(Pattern(*base, seconds(period["start_time"]) + offset,
                        seconds(period["end_time"]) + offset, headway, period.get("exact_times") == "1"))
        if not (calendar or exceptions) or set(patterns) != set(PILOT):
            raise ValueError("Incomplete pilot timetable")
        return calendar, exceptions, patterns


def serves(service, day, calendar, exceptions):
    key = day.strftime("%Y%m%d")
    override = exceptions.get((service, key))
    if override is not None:
        return override == "1"
    row = calendar.get(service)
    return bool(row and row["start_date"] <= key <= row["end_date"] and row[WEEK[day.weekday()]] == "1")


def make_board(feed, now):
    calendar, exceptions, patterns = feed
    current = now.astimezone(KL)
    today = current.date()
    elapsed = current.hour * 3600 + current.minute * 60 + current.second
    boards = {}
    for station, schedule in patterns.items():
        directions = defaultdict(list)
        valid_today = any(serves(p.service, today, calendar, exceptions) for p in schedule)
        for day_offset in (-1, 0, 1):
            day = today + timedelta(days=day_offset)
            for p in schedule:
                if not serves(p.service, day, calendar, exceptions):
                    continue
                start, end = p.start + day_offset * 86400, p.end + day_offset * 86400
                if end <= elapsed:
                    continue
                first = start
                if p.exact and start < elapsed and p.headway:
                    first += ((elapsed - start + p.headway - 1) // p.headway) * p.headway
                if first >= end:
                    continue
                directions[(p.line, p.towards)].append((first, end, p))
        rows = []
        midnight = datetime.combine(today, datetime.min.time(), KL)
        for (line, towards), windows in sorted(directions.items()):
            windows.sort(key=lambda w: w[0])
            start, end, p = windows[0]
            def stamp(t):
                return (midnight + timedelta(seconds=t)).isoformat()
            if p.exact:
                departures = sorted({t for a, b, pattern in windows if pattern.exact
                                     for t in range(a, min(b, a + 2 * max(1, pattern.headway)), max(1, pattern.headway))})[:2]
            else:
                departures = []
            rows.append({"line": line, "towards": towards, "start": stamp(start), "end": stamp(end),
                         "headwaySeconds": p.headway, "exact": p.exact, "departures": [stamp(t) for t in departures]})
        boards[station] = {"valid": valid_today or bool(rows), "directions": rows}
    return boards


_lock = threading.Lock()
_feed = None
_cached = False
_refresh_at = 0.0


def station_boards():
    global _feed, _cached, _refresh_at
    with _lock:
        if time.monotonic() >= _refresh_at:
            try:
                response = httpx.get(SOURCE, timeout=5, follow_redirects=True)
                response.raise_for_status()
                _feed = parse_feed(response.content)
                _cached = False
                _refresh_at = time.monotonic() + 86400
            except (httpx.HTTPError, ValueError, OSError, KeyError, zipfile.BadZipFile, csv.Error):
                logging.getLogger(__name__).warning("Rapid Rail timetable refresh failed, using last available timetable")
                if _feed is None:
                    _feed = parse_feed(SNAPSHOT.read_bytes())
                _cached = True
                _refresh_at = time.monotonic() + 300
        feed, cached = _feed, _cached
    now = datetime.now(KL)
    return {"asOf": now.isoformat(), "cached": cached, "stations": make_board(feed, now)}
