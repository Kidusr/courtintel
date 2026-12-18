"""Speed/distance and ball-track behaviour."""
import numpy as np

from pipeline import ball
from speed_and_distance_calculator import SpeedAndDistanceCalculator

FPS = 30


def calc():
    # positions are given in metres, so pixel and metre dimensions are the same
    return SpeedAndDistanceCalculator(28, 15, 28, 15)


def speeds_for(positions):
    c = calc()
    frames = [{1: p} for p in positions]
    s = c.calculate_speed(c.calculate_distance(frames, fps=FPS), fps=FPS)
    return np.array([f[1] for f in s if f.get(1)])


def test_standing_player_with_jitter_is_nearly_stationary():
    rng = np.random.default_rng(0)
    pos = [(10 + rng.normal(0, 0.15), 7 + rng.normal(0, 0.15)) for _ in range(90)]
    assert np.median(speeds_for(pos)) < 3.0


def test_running_player_speed_is_correct():
    v = 5.0  # m/s = 18 km/h
    pos = [(2 + v * i / FPS, 7.5) for i in range(90)]
    s = speeds_for(pos)
    assert abs(np.median(s) - 18.0) < 1.0


def test_teleport_from_id_switch_is_not_counted_as_distance():
    pos = [(5.0, 7.5)] * 30 + [(25.0, 7.5)] * 30       # 20 m jump in one frame
    c = calc()
    d = c.calculate_distance([{1: p} for p in pos], fps=FPS)
    assert sum(f.get(1, 0) for f in d) < 1.0
    assert all(s < 36 for s in speeds_for(pos))


def test_ball_selection_rejects_far_jump_with_low_confidence():
    cands = [np.array([[100 + 5 * i, 300, 112 + 5 * i, 312, 0.8]], np.float32) for i in range(5)]
    cands.append(np.array([[900, 100, 912, 112, 0.55]], np.float32))   # jumps across the frame
    chosen = ball.select_ball(cands, frame_width=1280)
    assert chosen[4] is not None and chosen[5] is None


def test_ball_selection_prefers_candidate_on_trajectory():
    a = np.array([[100, 300, 112, 312, 0.9]], np.float32)
    b = np.array([[104, 300, 116, 312, 0.6], [700, 50, 712, 62, 0.95]], np.float32)
    chosen = ball.select_ball([a, b], frame_width=1280)
    assert chosen[1][0] == 104


def test_only_short_ball_gaps_are_interpolated():
    box = [0.0, 0.0, 10.0, 10.0]
    seq = [box] + [None] * 5 + [box] + [None] * 30 + [box]
    filled, flags = ball.fill_short_gaps(seq, max_gap=8)
    assert all(b is not None for b in filled[:7]) and sum(flags[:7]) == 5
    assert all(b is None for b in filled[7:37])


def test_distance_is_not_bridged_across_long_track_gaps():
    # visible at x=0 for 10 frames, gone for 1 s, then visible at x=8 (likely an ID switch)
    positions = [{1: (0.0, 5.0)} if f < 10 else ({} if f < 40 else {1: (8.0, 5.0)}) for f in range(60)]
    calc = SpeedAndDistanceCalculator(28, 15, 28, 15)
    total = sum(d.get(1, 0) for d in calc.calculate_distance(positions, fps=30))
    assert total < 0.5
