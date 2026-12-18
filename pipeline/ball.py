"""
Ball track from per-frame candidates.

Picks one candidate per frame that is consistent with the recent trajectory, and fills only
short gaps. Long gaps stay empty: guessing the ball across them would fabricate possession.
"""
import numpy as np

MAX_INTERP_GAP = 8          # frames (~0.27 s at 30 fps)


def _center(b):
    return np.array([(b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0])


def select_ball(candidates_per_frame, frame_width):
    """Return per-frame ball bbox (list of 4 floats) or None, and the count of real detections."""
    max_step = 0.02 * frame_width          # ~25 px per frame at 1280 px
    chosen, last_pos, last_f = [], None, None
    for f, cands in enumerate(candidates_per_frame):
        pick = None
        if len(cands):
            order = np.argsort(-cands[:, 4])
            if last_pos is None:
                pick = cands[order[0]]
            else:
                limit = max_step * (f - last_f)
                ok = [c for c in cands[order] if np.linalg.norm(_center(c) - last_pos) <= limit]
                # Accept a far-away candidate only if it is confident (ball was lost, then re-found).
                pick = ok[0] if ok else (cands[order[0]] if cands[order[0], 4] >= 0.7 else None)
        if pick is not None:
            last_pos, last_f = _center(pick), f
            chosen.append([float(v) for v in pick[:4]])
        else:
            chosen.append(None)
    return chosen


def fill_short_gaps(boxes, max_gap=MAX_INTERP_GAP):
    """Linearly interpolate gaps of at most max_gap frames. Returns (boxes, interpolated_flags)."""
    out = list(boxes)
    flags = [False] * len(out)
    known = [i for i, b in enumerate(out) if b is not None]
    for a, b in zip(known, known[1:]):
        gap = b - a - 1
        if 0 < gap <= max_gap:
            A, B = np.array(out[a]), np.array(out[b])
            for k in range(1, gap + 1):
                t = k / (gap + 1)
                out[a + k] = ((1 - t) * A + t * B).tolist()
                flags[a + k] = True
    return out, flags
