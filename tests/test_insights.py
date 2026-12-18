"""Team shape, transitions, matchups and highlights on hand-built court positions (metres)."""
import numpy as np

from pipeline import insights

FPS = 30


def frames(n, fn):
    """positions[f] = {tid: (x, y)} and assignment[f] = {tid: team} from fn(f) -> {tid: (x, y, team)}."""
    pos, asg = [], []
    for f in range(n):
        d = fn(f)
        pos.append({t: (x, y) for t, (x, y, _) in d.items()})
        asg.append({t: team for t, (_, _, team) in d.items()})
    return pos, asg


def test_team_running_up_the_floor_is_a_transition():
    # Team 1 (ids 1-4) runs right at 4 m/s for 1.5 s; team 2 stands still.
    pos, asg = frames(60, lambda f: {**{i: (5 + 4 * f / FPS, 2 + 3 * i, 1) for i in range(1, 5)},
                                     **{i: (20, 3 * (i - 4), 2) for i in range(5, 9)}})
    shape, vx = insights.team_shape(pos, asg, FPS)
    runs = insights.transitions(vx, FPS)
    assert len(runs) == 1 and runs[0]["team"] == 1 and runs[0]["direction"] == "right"
    assert abs(runs[0]["peak_mps"] - 4.0) < 0.2
    assert shape[1][0][2] == 9.0        # width: y from 5 to 14


def test_matchup_is_the_opponent_closest_most_of_the_time():
    pos, asg = frames(90, lambda f: {1: (10, 7, 1), 2: (11, 7, 2), 3: (20, 2, 2)})
    nearest = insights.nearest_opponents(pos, asg)
    speed = [{} for _ in range(90)]
    dist = [{} for _ in range(90)]
    extra = insights.player_extras(1, pos, speed, dist, nearest, FPS)
    assert extra["matchup"] == {"opponent": 2, "seconds": 3.0, "avg_distance_m": 1.0}
    assert extra["space_m"] == 1.0


def test_paint_entry_counted_once_per_visit():
    # in the paint, out for a second, back in again
    path = lambda f: (3, 7.5) if f < 30 or f >= 75 else (10, 7.5)
    pos, asg = frames(120, lambda f: {1: (*path(f), 1)})
    nearest = insights.nearest_opponents(pos, asg)
    extra = insights.player_extras(1, pos, [{} for _ in range(120)], [{} for _ in range(120)], nearest, FPS)
    assert extra["paint_touches"] == 2


def test_interception_is_the_top_highlight_with_its_reason():
    n = 150
    pos, asg = frames(n, lambda f: {1: (10, 7, 1), 2: (12, 7, 2)})
    speed = [{1: 5.0, 2: 5.0} for _ in range(n)]
    vx = {1: [None] * n, 2: [None] * n}
    events = [{"frame": 100, "t": 100 / FPS, "type": "interception", "team": 2, "from": 1, "to": 2}]
    moments, curve = insights.highlights(pos, speed, vx, events, FPS)
    assert moments and moments[0]["title"] == "Steal" and "Interception by #2" in moments[0]["reasons"]
    assert moments[0]["start_t"] <= 100 / FPS <= moments[0]["end_t"]
    assert len(curve) == n // 15


def test_quiet_clip_has_no_highlights():
    n = 90
    pos, asg = frames(n, lambda f: {1: (10, 7, 1), 2: (14, 7, 2)})
    moments, curve = insights.highlights(pos, [{1: 3.0, 2: 3.0}] * n, {1: [None] * n, 2: [None] * n}, [], FPS)
    assert moments == [] and max(v for _, v in curve) < 5


def test_ball_follows_holder_and_flies_between_holders():
    pos, asg = frames(40, lambda f: {1: (5, 5, 1), 2: (15, 5, 1)})
    holder = [1] * 10 + [-1] * 20 + [2] * 10          # a pass from #1 to #2 over 20 frames
    ball = insights.ball_on_court(pos, holder, [None] * 40, [None] * 40, FPS, None)
    assert ball[0] == (5, 5, insights.BALL_HELD) and ball[39] == (15, 5, insights.BALL_HELD)
    mid = ball[20]
    assert mid[2] == insights.BALL_AIR and 9 < mid[0] < 11      # halfway through the flight
    stats = insights.ball_stats(ball, FPS)
    assert stats["on_court_pct"] == 100.0 and abs(stats["travel_m"] - 10) < 0.01


def test_ball_not_bridged_across_long_gaps():
    pos, asg = frames(200, lambda f: {1: (5, 5, 1), 2: (15, 5, 1)})
    holder = [1] * 10 + [-1] * 180 + [2] * 10          # 6 s apart: nobody knows where it went
    ball = insights.ball_on_court(pos, holder, [None] * 200, [None] * 200, FPS, None)
    assert ball[100] is None


def test_court_control_splits_the_floor():
    # Team 1 packed into the left corner, team 2 spread across the court: team 2 controls more.
    pos, asg = frames(3, lambda f: {1: (1, 1, 1), 2: (2, 1, 1), 3: (1, 2, 1),
                                    4: (8, 7, 2), 5: (20, 4, 2), 6: (20, 11, 2)})
    series, owned = insights.court_control(pos, asg)
    assert series[1][0] + series[2][0] == 100.0
    assert series[2][0] > 80
    assert owned[5] > owned[1]


def test_court_control_needs_three_per_team():
    pos, asg = frames(2, lambda f: {1: (1, 1, 1), 2: (8, 7, 2), 3: (20, 4, 2), 4: (20, 11, 2)})
    series, _ = insights.court_control(pos, asg)
    assert series[1][0] is None


def test_on_ball_pressure_is_distance_to_nearest_defender():
    pos, asg = frames(2, lambda f: {1: (10, 7, 1), 2: (12, 7, 2), 3: (20, 7, 2)})
    assert insights.on_ball_pressure(pos, asg, [1, -1]) == [(1, 2.0), None]


def test_burst_is_counted_once():
    speed = [{1: 5.0} for _ in range(30)] + [{1: 16.0} for _ in range(30)]
    assert insights.bursts(1, speed, FPS) == 1
    assert insights.bursts(1, [{1: 15.0}] * 60, FPS) == 0
