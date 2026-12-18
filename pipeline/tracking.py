"""
Player tracking: ByteTrack over cached detections, then re-joining broken tracks.

ByteTrack loses a player whenever they are occluded for longer than its buffer and starts a
new ID when they reappear. `merge_tracklets` links a track that ends to one that starts
shortly afterwards nearby, with a similar box size and the same jersey colour.
"""
import numpy as np


def run_bytetrack(player_boxes, fps, lost_track_buffer_s=2.0):
    """Return per-frame {track_id: (index into that frame's detections, bbox)}."""
    import supervision as sv

    tracker = sv.ByteTrack(
        track_activation_threshold=0.5,
        lost_track_buffer=int(round(lost_track_buffer_s * fps)),
        minimum_matching_threshold=0.8,
        frame_rate=int(round(fps)),
    )
    out = []
    for boxes in player_boxes:
        dets = sv.Detections(
            xyxy=boxes[:, :4].astype(np.float32).reshape(-1, 4),
            confidence=boxes[:, 4].astype(np.float32),
            class_id=np.zeros(len(boxes), dtype=int),
            data={"det_index": np.arange(len(boxes))},
        )
        tracked = tracker.update_with_detections(dets)
        out.append({int(tid): (int(idx), tracked.xyxy[k].tolist())
                    for k, (tid, idx) in enumerate(zip(tracked.tracker_id, tracked.data["det_index"]))})
    return out


def _foot(b):
    return np.array([(b[0] + b[2]) / 2.0, b[3]])


def merge_tracklets(tracks, team_of, frame_width, max_gap_s=2.0, fps=30.0):
    """
    Relabel `tracks` (per-frame {id: bbox}) so fragments of the same player share one ID.

    A track ending at frame e may continue as a track starting at frame s > e when:
      * the gap s - e is at most max_gap_s,
      * both have the same (known) team,
      * the foot point moved no more than a plausible distance for the gap
        (players and the panning camera both move), and
      * box heights are within a factor of 1.6 (similar distance from the camera).
    Links are chosen greedily from the cheapest, each track getting at most one predecessor
    and one successor. Returns (new_tracks, mapping old_id -> new_id).
    """
    spans = {}
    for f, frame in enumerate(tracks):
        for tid, box in frame.items():
            s = spans.setdefault(tid, {"start": f, "end": f, "first": box, "last": box})
            s["end"], s["last"] = f, box

    max_gap = int(round(max_gap_s * fps))
    px_per_frame = 0.012 * frame_width        # ~15 px/frame at 1280 px wide
    base_px = 0.03 * frame_width

    candidates = []
    for a, sa in spans.items():
        for b, sb in spans.items():
            gap = sb["start"] - sa["end"]
            if a == b or gap <= 0 or gap > max_gap:
                continue
            if team_of.get(a) is None or team_of.get(a) != team_of.get(b):
                continue
            ha = sa["last"][3] - sa["last"][1]
            hb = sb["first"][3] - sb["first"][1]
            if min(ha, hb) <= 0 or max(ha, hb) / min(ha, hb) > 1.6:
                continue
            dist = float(np.linalg.norm(_foot(sa["last"]) - _foot(sb["first"])))
            limit = base_px + px_per_frame * gap
            if dist <= limit:
                candidates.append((dist / limit + gap / max_gap, a, b))

    successor, predecessor = {}, {}
    for _, a, b in sorted(candidates):
        if a not in successor and b not in predecessor:
            successor[a], predecessor[b] = b, a

    mapping = {}
    for tid in sorted(spans, key=lambda t: spans[t]["start"]):
        if tid in predecessor:
            continue
        cur = tid
        while True:
            mapping[cur] = tid
            if cur not in successor:
                break
            cur = successor[cur]

    new_tracks = [{mapping[t]: box for t, box in frame.items()} for frame in tracks]
    return new_tracks, mapping
