"""End-to-end analysis on synthetic detections (no video, no models)."""
import numpy as np

from pipeline.detect import Detections
from pipeline.run import analyze_detections, build_match
from pipeline.video import VideoInfo


def synthetic_detections(keypoints_for, n=90, court_visible=True):
    kp = keypoints_for([6, 7, 10, 11, 12, 13, 14, 15, 16, 17]) if court_visible else np.zeros((18, 3), np.float32)
    det = Detections(fps=30.0, size=(1280, 720))
    for f in range(n):
        players = np.array([[300 + 60 * i + f, 420, 350 + 60 * i + f, 560, 0.9] for i in range(6)], np.float32)
        det.players.append(players)
        det.colors.append(np.array([[235, 128, 128] if i < 3 else [40, 140, 100] for i in range(6)], np.float32))
        # ball carried by player 0 (inside its box) for the whole clip
        det.ball.append(np.array([[320 + f, 470, 332 + f, 482, 0.9]], np.float32))
        det.keypoints.append(kp)
    return det


def test_match_json_contract(keypoints_for):
    det = synthetic_detections(keypoints_for)
    res = analyze_detections(det)
    info = VideoInfo("clip.mp4", 30.0, 90, 1280, 720)
    m = build_match(info, res, "clip", "Clip")
    for key in ["schema_version", "teams", "quality", "team_summary", "players", "events", "series", "frames"]:
        assert key in m
    assert len(m["frames"]) == 90 and len(m["series"]["possession_team"]) == 90
    assert m["quality"]["court_mapped_pct"] == 100.0
    assert {p["team"] for p in m["players"]} == {1, 2}
    # all players drift right at 1 px/frame: small, plausible speeds only
    assert max(p["top_speed_kmh"] or 0 for p in m["players"]) < 10
    # the team whose player holds the ball has all the possession
    holder_team = m["series"]["possession_team"][-1]
    assert m["team_summary"][str(holder_team)]["possession_pct"] == 100.0


def test_frames_carry_live_speed_and_running_distance(keypoints_for):
    """The film room counts stats up with the video; the running distance must end on the total."""
    det = synthetic_detections(keypoints_for)
    m = build_match(VideoInfo("clip.mp4", 30.0, 90, 1280, 720), analyze_detections(det), "clip", "Clip")
    last, prev = {}, {}
    for fr in m["frames"]:
        for pid, _x, _y, _team, kmh, run in fr["p"]:
            assert kmh is None or kmh >= 0
            assert run >= prev.get(pid, 0.0)  # never goes backwards
            prev[pid] = last[pid] = run
    for p in m["players"]:
        assert abs(last[p["id"]] - p["distance_m"]) <= 0.1


def test_no_court_means_no_positions_but_no_crash(keypoints_for):
    det = synthetic_detections(keypoints_for, court_visible=False)
    res = analyze_detections(det)
    assert res["quality"]["court_mapped_pct"] == 0.0
    assert all(p["distance_m"] == 0 for p in res["stats"]["players"])


def test_ball_moving_between_teammates_is_one_pass(keypoints_for):
    det = synthetic_detections(keypoints_for)
    for f in range(45, 90):   # second half: the ball sits in player 1's box (same team as player 0)
        det.ball[f] = np.array([[380 + f, 470, 392 + f, 482, 0.9]], np.float32)
    res = analyze_detections(det)
    passes = [e for e in res["stats"]["events"] if e["type"] == "pass"]
    assert len(passes) == 1
    assert passes[0]["team"] == res["team_of"][passes[0]["from"]] == res["team_of"][passes[0]["to"]]
    assert not [e for e in res["stats"]["events"] if e["type"] == "interception"]
