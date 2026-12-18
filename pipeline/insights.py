"""
Second-level analytics built on the per-frame court positions and speeds:

- team shape: centroid, width and depth of each team, and how fast the team moves up the floor
- transitions: stretches where a whole team moves towards a basket quickly
- per player: work rate, high-intensity runs, trips into the paint, space to the nearest opponent,
  and the opponent they were closest to most of the time (a rough "matchup")
- highlights: moments ranked by how much is happening, with the reasons spelled out

League highlight systems combine game events (steals, dunks, scoring) with tracking data
(speed, transitions, rim attacks). This is the same idea limited to what a clip shows: there is
no scoring or shot detection, so a "highlight" here means an intense stretch of play, not a made
basket. Each component is reported so the ranking can be checked against the video.
"""
import numpy as np

from .court import COURT_LENGTH_M, COURT_WIDTH_M

HOOPS = ((1.575, COURT_WIDTH_M / 2), (COURT_LENGTH_M - 1.575, COURT_WIDTH_M / 2))
PAINT_DEPTH, PAINT_Y = 5.8, (5.05, 9.95)

HI_SPEED_KMH = 15.0          # "high-intensity running" threshold
HI_MIN_S = 0.5               # a run must last this long to count
TRANSITION_MPS = 2.5         # whole-team speed towards a basket
TRANSITION_MIN_S = 0.8
MATCHUP_MAX_M = 3.0          # nearest opponent closer than this counts towards a matchup

# Highlight components: weight in the combined score, and the label used when it dominates.
HIGHLIGHT_PARTS = {
    "event": (0.9, "Steal"),
    "transition": (0.6, "Fast break"),
    "drive": (0.6, "Drive to the rim"),
    "speed": (0.55, "Sprint"),
    "crowd": (0.35, "Scramble in the paint"),
}


def _clamp01(v):
    return float(min(1.0, max(0.0, v)))


def _in_paint(x, y):
    return PAINT_Y[0] <= y <= PAINT_Y[1] and (x <= PAINT_DEPTH or x >= COURT_LENGTH_M - PAINT_DEPTH)


def _hoop_dist(x, y):
    return min(np.hypot(x - hx, y - hy) for hx, hy in HOOPS)


def _runs(mask, min_len):
    """(start, end_exclusive) of True runs at least min_len long."""
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def team_shape(positions, assignment, fps):
    """Per frame and team: [cx, cy, width, depth] (None with fewer than 3 mapped players) and vx in m/s."""
    n = len(positions)
    shape = {1: [None] * n, 2: [None] * n}
    for f in range(n):
        for t in (1, 2):
            pts = np.array([p for tid, p in positions[f].items() if assignment[f].get(tid) == t])
            if len(pts) >= 3:
                shape[t][f] = [float(pts[:, 0].mean()), float(pts[:, 1].mean()),
                               float(np.ptp(pts[:, 1])), float(np.ptp(pts[:, 0]))]

    # Team speed along the court from per-player displacements (robust to players appearing and
    # disappearing, which would make the centroid jump).
    k = max(1, int(round(fps / 2)))
    vx = {1: [None] * n, 2: [None] * n}
    for f in range(k, n - k):
        a, b = positions[f - k], positions[f + k]
        for t in (1, 2):
            common = [tid for tid in a if tid in b and assignment[f].get(tid) == t]
            if len(common) >= 3:
                vx[t][f] = float(np.mean([b[tid][0] - a[tid][0] for tid in common]) / (2 * k / fps))
    return shape, vx


def transitions(vx, fps):
    out = []
    for t in (1, 2):
        mask = [v is not None and abs(v) >= TRANSITION_MPS for v in vx[t]]
        for s, e in _runs(mask, int(TRANSITION_MIN_S * fps)):
            peak = max(abs(v) for v in vx[t][s:e])
            direction = "right" if np.mean(vx[t][s:e]) > 0 else "left"
            out.append({"team": t, "start": s, "end": e, "t": round(s / fps, 2), "duration_s": round((e - s) / fps, 1),
                        "peak_mps": round(peak, 1), "direction": direction})
    return sorted(out, key=lambda r: r["start"])


def nearest_opponents(positions, assignment):
    """Per frame {tid: (opponent_id, distance_m)} for players whose team is known."""
    out = []
    for f, pos in enumerate(positions):
        frame = {}
        for tid, (x, y) in pos.items():
            team = assignment[f].get(tid)
            if team is None:
                continue
            best = None
            for oid, (ox, oy) in pos.items():
                if assignment[f].get(oid) not in (None, team):
                    d = float(np.hypot(x - ox, y - oy))
                    if best is None or d < best[1]:
                        best = (oid, d)
            if best:
                frame[tid] = best
        out.append(frame)
    return out


def player_extras(tid, positions, speed, dist, nearest, fps):
    """Extra per-player numbers (see module docstring)."""
    n = len(positions)
    present = [f for f in range(n) if tid in positions[f]]
    sp = np.array([speed[f].get(tid, 0.0) for f in range(n)])
    hi_mask = sp >= HI_SPEED_KMH
    runs = _runs(hi_mask, int(HI_MIN_S * fps))
    hi_distance = sum(dist[f].get(tid, 0.0) for f in range(n) if hi_mask[f])

    # Paint touches: entering the paint after at least half a second outside it.
    touches, outside = 0, int(fps)
    for f in present:
        x, y = positions[f][tid]
        if _in_paint(x, y):
            if outside >= fps / 2:
                touches += 1
            outside = 0
        else:
            outside += 1

    gaps = [nearest[f][tid][1] for f in range(n) if tid in nearest[f]]
    counts = {}
    for f in range(n):
        if tid in nearest[f] and nearest[f][tid][1] <= MATCHUP_MAX_M:
            oid, d = nearest[f][tid]
            c = counts.setdefault(oid, [0, 0.0])
            c[0] += 1
            c[1] += d
    matchup = None
    if counts:
        oid, (c, total) = max(counts.items(), key=lambda kv: kv[1][0])
        if c >= fps:
            matchup = {"opponent": int(oid), "seconds": round(c / fps, 1), "avg_distance_m": round(total / c, 1)}

    mapped_s = len(present) / fps
    total = sum(dist[f].get(tid, 0.0) for f in range(n))
    return {
        "work_rate_m_per_min": round(total / mapped_s * 60, 1) if mapped_s >= 1 else None,
        "hi_runs": len(runs),
        "hi_distance_m": round(float(hi_distance), 1),
        "paint_touches": touches,
        "space_m": round(float(np.median(gaps)), 1) if gaps else None,
        "matchup": matchup,
    }


def _part_scores(f, positions, speed, vx, events_at, fps):
    """Component scores (0-1) for one frame, with the details used to describe them."""
    parts, info = {}, {}
    sp = speed[f]
    if sp:
        tid, top = max(sp.items(), key=lambda kv: kv[1])
        parts["speed"] = _clamp01((top - 14) / 10)
        info["speed"] = (tid, top)
    v = [(t, vx[t][f]) for t in (1, 2) if vx[t][f] is not None]
    if v:
        t, val = max(v, key=lambda tv: abs(tv[1]))
        parts["transition"] = _clamp01((abs(val) - 2.0) / 2.5)
        info["transition"] = (t, abs(val))
    drives = [(tid, sp.get(tid, 0.0)) for tid, (x, y) in positions[f].items() if _hoop_dist(x, y) <= 3.0]
    if drives:
        tid, s = max(drives, key=lambda d: d[1])
        parts["drive"] = _clamp01((s - 10) / 10)
        info["drive"] = (tid, s)
        parts["crowd"] = _clamp01((sum(1 for (x, y) in positions[f].values() if _hoop_dist(x, y) <= 4.0) - 3) / 5)
        info["crowd"] = sum(1 for (x, y) in positions[f].values() if _hoop_dist(x, y) <= 4.0)
    ev = events_at.get(f)
    if ev:
        parts["event"] = 1.0 if ev["type"] == "interception" else 0.5
        info["event"] = ev
    return parts, info


def _combine(parts):
    """Noisy-OR: several moderate signals add up, one strong signal is enough, never above 100."""
    miss = 1.0
    for name, c in parts.items():
        miss *= 1 - HIGHLIGHT_PARTS[name][0] * c
    return 100.0 * (1 - miss)


def _describe(name, info):
    if name == "speed":
        return f"#{info[0]} at {info[1]:.0f} km/h"
    if name == "transition":
        return f"Team {info[0]} pushing up the floor at {info[1]:.1f} m/s"
    if name == "drive":
        return f"#{info[0]} attacking the rim at {info[1]:.0f} km/h"
    if name == "crowd":
        return f"{info} players around the rim"
    if name == "event":
        e = info
        return (f"Interception by #{e['to']}" if e["type"] == "interception" else f"Pass #{e['from']} → #{e['to']}")
    return name


def highlights(positions, speed, vx, events, fps, max_items=6, min_score=30.0):
    """Ranked highlight moments and an excitement curve sampled every 0.5 s."""
    n = len(positions)
    if n == 0:
        return [], []
    events_at = {}
    for e in events:                     # an event lights up the second around it
        for f in range(max(0, e["frame"] - int(fps / 2)), min(n, e["frame"] + int(fps / 2))):
            if f not in events_at or e["type"] == "interception":
                events_at[f] = e

    per_frame = [_part_scores(f, positions, speed, vx, events_at, fps) for f in range(n)]
    score = np.array([_combine(p) for p, _ in per_frame])
    # Short moving maximum so a moment is not a single-frame spike.
    k = max(1, int(fps / 4))
    smooth = np.array([np.mean(score[max(0, f - k):f + k + 1]) for f in range(n)])

    step = max(1, int(round(fps / 2)))
    curve = [[round(f / fps, 2), round(float(smooth[f:f + step].max()), 1)] for f in range(0, n, step)]

    picked, order = [], np.argsort(-smooth)
    taken = np.zeros(n, bool)
    for f in order:
        if len(picked) >= max_items or smooth[f] < min_score:
            break
        if taken[f]:
            continue
        lo, hi = f, f
        while lo > 0 and smooth[lo - 1] >= 0.5 * smooth[f] and f - lo < 3 * fps:
            lo -= 1
        while hi < n - 1 and smooth[hi + 1] >= 0.5 * smooth[f] and hi - f < 2 * fps:
            hi += 1
        start, end = max(0, lo - int(fps)), min(n - 1, hi + int(fps / 2))
        taken[max(0, f - 3 * int(fps)):f + 3 * int(fps)] = True

        # Reasons: every component that is clearly present somewhere in the window.
        best = {}
        for g in range(start, end + 1):
            parts, info = per_frame[g]
            for name, c in parts.items():
                if c >= 0.3 and (name not in best or c > best[name][0]):
                    best[name] = (c, info[name])
        if not best:
            continue
        lead = max(best, key=lambda nm: HIGHLIGHT_PARTS[nm][0] * best[nm][0])
        title = HIGHLIGHT_PARTS[lead][1]
        if lead == "event" and best[lead][1]["type"] == "pass":
            title = "Ball movement"
        players = sorted({int(best[nm][1][0]) for nm in ("speed", "drive") if nm in best} |
                         ({int(best["event"][1]["from"]), int(best["event"][1]["to"])} if "event" in best else set()))
        s = float(smooth[f])
        picked.append({
            "rank": 0, "frame": int(f), "t": round(f / fps, 2),
            "start_t": round(start / fps, 2), "end_t": round(end / fps, 2),
            "score": round(s), "tier": "Top play" if s >= 75 else "Strong" if s >= 55 else "Notable",
            "title": title,
            "reasons": [_describe(nm, best[nm][1]) for nm in sorted(best, key=lambda nm: -HIGHLIGHT_PARTS[nm][0] * best[nm][0])],
            "components": {nm: round(best[nm][0], 2) for nm in best},
            "players": players,
        })
    for i, h in enumerate(picked):
        h["rank"] = i + 1
    return picked, curve


# ----------------------------------------------------------------------------- ball on the court

BALL_HELD, BALL_AIR, BALL_EST = 0, 1, 2
MAX_FLIGHT_S = 2.5          # longest gap between two holders that is bridged as a pass / loose ball
BALL_MAX_MPS = 25.0         # faster apparent ball movement on the court is treated as a projection error


def ball_on_court(positions, holder, ball_boxes, homographies, fps, to_court):
    """
    Where the ball is on the court diagram, per frame: (x, y, state) or None.

    A ball in the air can't be placed with the floor homography (it would project too far away),
    so the court position comes from what is known:
      held (0)  the holder's feet
      air  (1)  between two holders up to 2.5 s apart, interpolated from one to the other
      est  (2)  otherwise the bottom of the ball box projected onto the floor; right for a dribble
                or a ball on the floor, approximate for a ball in flight
    """
    n = len(positions)
    out = [None] * n
    held = [f for f in range(n) if holder[f] != -1 and holder[f] in positions[f]]
    for f in held:
        x, y = positions[f][holder[f]]
        out[f] = (x, y, BALL_HELD)
    for a, b in zip(held, held[1:]):
        if 1 < b - a <= MAX_FLIGHT_S * fps:
            (xa, ya, _), (xb, yb, _) = out[a], out[b]
            for f in range(a + 1, b):
                k = (f - a) / (b - a)
                out[f] = (xa + (xb - xa) * k, ya + (yb - ya) * k, BALL_AIR)
    for f in range(n):
        if out[f] is None and ball_boxes[f] is not None and homographies[f] is not None:
            bx = ball_boxes[f]
            p = to_court(homographies[f], [((bx[0] + bx[2]) / 2.0, bx[3])])[0]
            if not np.isnan(p[0]):
                out[f] = (float(p[0]), float(p[1]), BALL_EST)
    # Median-smooth the projected stretches; drop isolated jumps that no ball could make.
    est = [f for f in range(n) if out[f] and out[f][2] == BALL_EST]
    for f in est:
        win = [out[g] for g in range(max(0, f - 2), min(n, f + 3)) if out[g] and out[g][2] == BALL_EST]
        out[f] = (float(np.median([w[0] for w in win])), float(np.median([w[1] for w in win])), BALL_EST)
    last = None
    for f in range(n):
        if out[f] is None:
            continue
        if last is not None:
            d = np.hypot(out[f][0] - out[last][0], out[f][1] - out[last][1])
            if d > BALL_MAX_MPS * (f - last) / fps and out[f][2] == BALL_EST:
                out[f] = None
                continue
        last = f
    return out


def ball_stats(ball, fps):
    """Coverage, distance the ball travelled on the court, and where it spent its time."""
    n = len(ball)
    known = [b for b in ball if b]
    travel = 0.0
    prev = None
    for f, b in enumerate(ball):
        if b is None:
            prev = None
            continue
        if prev is not None:
            travel += float(np.hypot(b[0] - ball[prev][0], b[1] - ball[prev][1]))
        prev = f
    zone = {"left_half": 0, "right_half": 0, "paint": 0}
    for x, y, _ in known:
        zone["left_half" if x < COURT_LENGTH_M / 2 else "right_half"] += 1
        zone["paint"] += _in_paint(x, y)
    return {
        "on_court_pct": round(100.0 * len(known) / n, 1) if n else 0.0,
        "held_pct": round(100.0 * sum(1 for b in known if b[2] == BALL_HELD) / n, 1) if n else 0.0,
        "travel_m": round(travel, 1),
        "zone_s": {k: round(v / fps, 1) for k, v in zone.items()},
    }


# ----------------------------------------------------------------------------- space and pressure

_GRID = np.stack(np.meshgrid(np.arange(0.5, COURT_LENGTH_M, 1.0), np.arange(0.5, COURT_WIDTH_M, 1.0)), -1).reshape(-1, 2)


def court_control(positions, assignment):
    """
    Share of the court closer to each team (a 1 m grid; each square belongs to the nearest player),
    per frame, and the average area each player 'owns'. Only frames with at least 3 mapped players
    per team count, since with fewer the split says more about who is off-screen than about play.
    """
    n = len(positions)
    series = {1: [None] * n, 2: [None] * n}
    owned = {}
    for f in range(n):
        ids = [t for t in positions[f] if assignment[f].get(t) in (1, 2)]
        teams = [assignment[f][t] for t in ids]
        if teams.count(1) < 3 or teams.count(2) < 3:
            continue
        pts = np.array([positions[f][t] for t in ids])
        nearest = np.argmin(((_GRID[:, None, :] - pts[None, :, :]) ** 2).sum(-1), axis=1)
        counts = np.bincount(nearest, minlength=len(ids))
        for t in (1, 2):
            series[t][f] = round(100.0 * sum(c for c, tm in zip(counts, teams) if tm == t) / len(_GRID), 1)
        for tid, c in zip(ids, counts):
            owned.setdefault(tid, []).append(int(c))
    return series, {tid: round(float(np.mean(v)), 1) for tid, v in owned.items()}


def on_ball_pressure(positions, assignment, holder):
    """Per frame: distance from the ball holder to the nearest opponent (None without a mapped holder)."""
    out = []
    for f, pos in enumerate(positions):
        h = holder[f]
        team = assignment[f].get(h)
        if h == -1 or h not in pos or team is None:
            out.append(None)
            continue
        x, y = pos[h]
        d = [np.hypot(x - ox, y - oy) for oid, (ox, oy) in pos.items() if assignment[f].get(oid) not in (None, team)]
        out.append((team, round(float(min(d)), 2)) if d else None)
    return out


def bursts(tid, speed, fps, gain_kmh=7.0, window_s=1.0, min_end_kmh=12.0):
    """Explosive efforts: speed rising by at least 7 km/h within a second, ending above 12 km/h."""
    n = len(speed)
    w = int(window_s * fps)
    count, f = 0, w
    while f < n:
        now, before = speed[f].get(tid), speed[f - w].get(tid)
        if now is not None and before is not None and now >= min_end_kmh and now - before >= gain_kmh:
            count += 1
            f += w              # one burst per second at most
        else:
            f += 1
    return count
