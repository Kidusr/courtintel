"""
Turn tracks into the numbers shown in the UIs.

Only quantities the pipeline can actually observe are computed: positions, distance and speed,
court-zone occupancy, team spacing, possession, passes and interceptions. Possession-based
numbers are only as good as ball detection, so coverage figures are reported alongside them.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ball_aquisition import BallAquisitionDetector  # noqa: E402
from pass_and_interception_detector import PassAndInterceptionDetector  # noqa: E402
from speed_and_distance_calculator import SpeedAndDistanceCalculator  # noqa: E402
from analytics.spacing import SpacingAnalyzer  # noqa: E402
from analytics.tactical_zones import TacticalZoneAnalyzer  # noqa: E402

from . import insights  # noqa: E402
from .court import COURT_LENGTH_M, COURT_WIDTH_M, to_court  # noqa: E402

SPEED_BANDS_KMH = {"walk": (0, 7), "jog": (7, 14), "run": (14, 20), "sprint": (20, 99)}
ZONES = ["Rim", "Paint", "Mid_Range", "Corner_3PT", "Above_Break_3PT"]
MIN_PLAYER_SECONDS = 1.0
MIN_POSSESSION_SECONDS = 2.0   # below this much held-ball time a possession split means nothing


def _mean(values):
    return round(float(np.mean(values)), 1) if values else None


def project_tracks(tracks, homographies):
    """Per-frame {id: (x_m, y_m)} from the foot point of each box; players off-court are dropped."""
    out = []
    for frame, H in zip(tracks, homographies):
        if H is None or not frame:
            out.append({})
            continue
        ids = list(frame)
        feet = [((b[0] + b[2]) / 2.0, b[3]) for b in frame.values()]
        pts = to_court(H, feet)
        out.append({tid: (float(p[0]), float(p[1])) for tid, p in zip(ids, pts) if not np.isnan(p[0])})
    return out


def compute(tracks, team_of, homographies, ball_boxes, ball_detected, fps):
    """Return (stats dict, per-frame helpers for rendering/export)."""
    n = len(tracks)
    assignment = [{tid: team_of[tid] for tid in frame if tid in team_of} for frame in tracks]
    positions = project_tracks(tracks, homographies)

    # Distance / speed (positions are already in metres, so the scale is 1).
    calc = SpeedAndDistanceCalculator(COURT_LENGTH_M, COURT_WIDTH_M, COURT_LENGTH_M, COURT_WIDTH_M)
    dist = calc.calculate_distance(positions, fps=fps)
    speed = calc.calculate_speed(dist, fps=fps)

    # Possession, passes, interceptions (image-space boxes).
    player_tracks = [{tid: {"bbox": b} for tid, b in frame.items()} for frame in tracks]
    ball_tracks = [{1: {"bbox": b}} if b is not None else {} for b in ball_boxes]
    holder = BallAquisitionDetector().detect_ball_possession(player_tracks, ball_tracks)
    pid = PassAndInterceptionDetector()
    passes = pid.detect_passes(holder, assignment)
    interceptions = pid.detect_interceptions(holder, assignment)

    events = []
    prev_holder, prev_frame = -1, -1
    for f in range(n):
        h = holder[f]
        if h != -1 and prev_holder != -1 and h != prev_holder and (passes[f] != -1 or interceptions[f] != -1):
            a, b = positions[prev_frame].get(prev_holder), positions[f].get(h)
            d = round(float(np.hypot(a[0] - b[0], a[1] - b[1])), 1) if a and b else None
            kind = "pass" if passes[f] != -1 else "interception"
            events.append({"frame": f, "t": round(f / fps, 2), "type": kind,
                           "team": int(passes[f] if kind == "pass" else interceptions[f]),
                           "from": int(prev_holder), "to": int(h), "distance_m": d})
        if h != -1:
            prev_holder, prev_frame = h, f

    # Team spacing (convex-hull area of each team's mapped players, per frame).
    spacing = SpacingAnalyzer(COURT_LENGTH_M, COURT_WIDTH_M)
    hull = {1: [], 2: []}
    for f in range(n):
        m = spacing.compute_frame_spacing(positions[f], assignment[f])
        for t in (1, 2):
            hull[t].append(m[t]["hull_area_m2"] if m[t]["player_count"] >= 3 else None)

    zones = TacticalZoneAnalyzer(COURT_LENGTH_M, COURT_WIDTH_M)

    shape, team_vx = insights.team_shape(positions, assignment, fps)
    runs = insights.transitions(team_vx, fps)
    nearest = insights.nearest_opponents(positions, assignment)
    ball = insights.ball_on_court(positions, holder, ball_boxes, homographies, fps, to_court)
    control, owned = insights.court_control(positions, assignment)
    pressure = insights.on_ball_pressure(positions, assignment, holder)
    touches = {}
    for f in range(n):
        if holder[f] != -1 and (f == 0 or holder[f - 1] != holder[f]):
            touches[holder[f]] = touches.get(holder[f], 0) + 1

    # Per-player stats.
    seen = {}
    for frame in tracks:
        for tid in frame:
            seen[tid] = seen.get(tid, 0) + 1
    players = []
    for tid, frames_seen in sorted(seen.items()):
        if frames_seen < MIN_PLAYER_SECONDS * fps:
            continue
        sp = np.array([speed[f][tid] for f in range(n) if tid in speed[f]])
        dists = sum(dist[f].get(tid, 0.0) for f in range(n))
        pts = [positions[f][tid] for f in range(n) if tid in positions[f]]
        zone_counts = {z: 0 for z in ZONES}
        for x, y in pts:
            zone_counts[zones.get_zone_for_position(min(max(x, 0), COURT_LENGTH_M), min(max(y, 0), COURT_WIDTH_M))] += 1
        bands = {k: round(float(np.sum((sp >= lo) & (sp < hi)) / fps), 1) for k, (lo, hi) in SPEED_BANDS_KMH.items()}
        step = max(1, len(pts) // 120)
        players.append({
            "id": int(tid),
            "team": team_of.get(tid),
            "seconds_visible": round(frames_seen / fps, 1),
            "seconds_mapped": round(len(pts) / fps, 1),
            "distance_m": round(float(dists), 1),
            "top_speed_kmh": round(float(sp.max()), 1) if len(sp) else None,
            "avg_speed_kmh": round(float(sp.mean()), 1) if len(sp) else None,
            "speed_bands_s": bands,
            "zones_pct": {z: round(100.0 * c / len(pts), 1) if pts else 0.0 for z, c in zone_counts.items()},
            "possession_s": round(sum(1 for h in holder if h == tid) / fps, 1),
            "passes_made": sum(1 for e in events if e["type"] == "pass" and e["from"] == tid),
            "passes_received": sum(1 for e in events if e["type"] == "pass" and e["to"] == tid),
            "interceptions": sum(1 for e in events if e["type"] == "interception" and e["to"] == tid),
            "turnovers": sum(1 for e in events if e["type"] == "interception" and e["from"] == tid),
            "positions": [[round(x, 2), round(y, 2)] for x, y in pts[::step]],
            "speed_series": [[f, round(float(speed[f][tid]), 1)] for f in range(0, n, max(1, int(fps // 5)))
                             if tid in speed[f]],
            **insights.player_extras(tid, positions, speed, dist, nearest, fps),
            "bursts": insights.bursts(tid, speed, fps),
            "space_owned_m2": owned.get(tid),
            "ball_touches": touches.get(tid, 0),
        })

    held = [assignment[f].get(holder[f]) for f in range(n) if holder[f] != -1]
    team_summary = {}
    for t in (1, 2):
        poss_frames = sum(1 for x in held if x == t)
        hulls = [h for h in hull[t] if h is not None]
        team_summary[str(t)] = {
            "possession_s": round(poss_frames / fps, 1),
            "possession_pct": (round(100.0 * poss_frames / len(held), 1)
                               if len(held) >= MIN_POSSESSION_SECONDS * fps else None),
            "passes": sum(1 for e in events if e["type"] == "pass" and e["team"] == t),
            "interceptions": sum(1 for e in events if e["type"] == "interception" and e["team"] == t),
            "distance_m": round(sum(p["distance_m"] for p in players if p["team"] == t), 1),
            "avg_spacing_m2": round(float(np.mean(hulls)), 1) if hulls else None,
            "avg_width_m": _mean([v[2] for v in shape[t] if v]),
            "avg_depth_m": _mean([v[3] for v in shape[t] if v]),
            "transitions": sum(1 for r in runs if r["team"] == t),
            "hi_runs": sum(p["hi_runs"] for p in players if p["team"] == t),
            "paint_touches": sum(p["paint_touches"] for p in players if p["team"] == t),
            "bursts": sum(p["bursts"] for p in players if p["team"] == t),
            "court_control_pct": _mean([v for v in control[t] if v is not None]),
            # Nearest-defender distance to the ball holder: with the ball (space given) / without (pressure applied).
            "space_on_ball_m": _mean([d for x in pressure if x and x[0] == t for d in [x[1]]]),
            "pressure_on_ball_m": _mean([d for x in pressure if x and x[0] != t for d in [x[1]]]),
        }

    moments, excitement = insights.highlights(positions, speed, team_vx, events, fps)

    stats = {
        "team_summary": team_summary,
        "players": players,
        "events": events,
        "series": {
            "possession_team": [assignment[f].get(holder[f], 0) if holder[f] != -1 else 0 for f in range(n)],
            "spacing_m2": {str(t): [None if h is None else round(h, 1) for h in hull[t]] for t in (1, 2)},
            "shape": {str(t): [None if v is None else [round(x, 2) for x in v] for v in shape[t]] for t in (1, 2)},
            "team_vx": {str(t): [None if v is None else round(v, 2) for v in team_vx[t]] for t in (1, 2)},
            "excitement": excitement,
            "court_control_pct": {str(t): control[t] for t in (1, 2)},
            "ball_pressure_m": [None if x is None else x[1] for x in pressure],
        },
        "ball": insights.ball_stats(ball, fps),
        "transitions": runs,
        "highlights": moments,
        "ball_held_pct": round(100.0 * len(held) / n, 1) if n else 0.0,
    }
    helpers = {"positions": positions, "holder": holder, "assignment": assignment, "speed": speed, "dist": dist, "ball": ball}
    return stats, helpers
