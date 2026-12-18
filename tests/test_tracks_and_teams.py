import numpy as np

from pipeline import teams, tracking

WHITE = np.array([235, 128, 128], np.float32)    # Lab
NAVY = np.array([40, 140, 100], np.float32)


def box_at(x, y=600, h=160):
    return [x - 30, y - h, x + 30, y]


def test_broken_track_is_rejoined():
    # Player 1 visible frames 0-39, lost behind a screen, reappears as id 7 at frame 50 nearby.
    tracks = [{1: box_at(300 + 3 * f)} for f in range(40)] + [{} for _ in range(10)] + \
             [{7: box_at(300 + 3 * f)} for f in range(50, 90)]
    new, mapping = tracking.merge_tracklets(tracks, {1: 1, 7: 1}, frame_width=1280, fps=30)
    assert mapping[7] == 1
    assert {tid for f in new for tid in f} == {1}


def test_no_merge_across_teams_or_far_away():
    base = [{1: box_at(300)} for _ in range(40)] + [{} for _ in range(10)]
    other_team = base + [{7: box_at(310)} for _ in range(40)]
    _, m = tracking.merge_tracklets(other_team, {1: 1, 7: 2}, frame_width=1280, fps=30)
    assert m[7] == 7
    far = base + [{7: box_at(1200)} for _ in range(40)]
    _, m = tracking.merge_tracklets(far, {1: 1, 7: 1}, frame_width=1280, fps=30)
    assert m[7] == 7


def test_overlapping_tracks_are_never_merged():
    tracks = [{1: box_at(300), 2: box_at(330)} for _ in range(30)]
    _, m = tracking.merge_tracklets(tracks, {1: 1, 2: 1}, frame_width=1280, fps=30)
    assert m == {1: 1, 2: 2}


def test_bytetrack_keeps_identity_for_a_moving_player():
    boxes = [np.array([[100 + 4 * f, 400, 160 + 4 * f, 560, 0.9]], np.float32) for f in range(60)]
    out = tracking.run_bytetrack(boxes, fps=30)
    ids = {tid for frame in out for tid in frame}
    assert len(ids) == 1


def test_teams_split_by_jersey_colour_lighter_is_team_1():
    rng = np.random.default_rng(1)
    samples = {}
    for tid in range(1, 6):
        samples[tid] = [WHITE + rng.normal(0, 6, 3) for _ in range(10)]
    for tid in range(6, 11):
        samples[tid] = [NAVY + rng.normal(0, 6, 3) for _ in range(10)]
    samples[11] = [np.full(3, np.nan, np.float32)]      # crop too small: no colour, no team
    team_of, info = teams.assign_teams(samples)
    assert all(team_of[t] == 1 for t in range(1, 6))
    assert all(team_of[t] == 2 for t in range(6, 11))
    assert 11 not in team_of
    assert info[1]["agreement"] > 0.95
