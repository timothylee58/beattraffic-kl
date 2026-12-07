from datetime import datetime
from itertools import permutations

from app.transit.board import KL, PILOT, SNAPSHOT, Pattern, make_board, parse_feed
from app.transit.build_graph import build_network
from app.transit.routing import plan, verify_route


def at(clock):
    return datetime.fromisoformat(clock).replace(tzinfo=KL)


def test_published_board_and_terminus():
    board = make_board(parse_feed(SNAPSHOT.read_bytes()), at("2026-12-07T08:00"))
    assert set(board) == set(PILOT)
    assert all(s["valid"] and s["directions"] for s in board.values())
    assert [r["towards"] for r in board["putrajaya_sentral"]["directions"]] == ["Kwasa Damansara"]
    klcc = {r["towards"]: r for r in board["klcc"]["directions"]}
    assert set(klcc) == {"Gombak", "Putra Heights"}
    assert klcc["Putra Heights"]["headwaySeconds"] == 240
    assert all(not r["departures"] and not r["exact"] for r in klcc.values())


def test_snapshot_expires_and_overnight_services_use_the_correct_calendar():
    schedule = parse_feed(SNAPSHOT.read_bytes())
    assert not any(s["valid"] for s in make_board(schedule, at("2027-01-02T08:00")).values())
    day = {"s": dict(start_date="20261207", end_date="20261207", monday="1")}
    schedule = (day, {}, {"station": [Pattern("s", "Line", "End", 85500, 90000, 600, True)]})
    rows = make_board(schedule, at("2026-12-08T00:01"))["station"]["directions"]
    assert [s[11:16] for s in rows[0]["departures"]] == ["00:05", "00:15"]
    schedule[1][("s", "20261207")] = "2"
    assert not make_board(schedule, at("2026-12-08T00:01"))["station"]["valid"]


def test_every_pilot_pair_has_a_verified_route():
    graph = build_network()
    for origin, dest in permutations(PILOT, 2):
        route = plan(graph, origin, dest)
        assert verify_route(graph, route, origin=origin, dest=dest) == []
