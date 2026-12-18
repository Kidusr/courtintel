"""
End-to-end analysis of one video.

    python -m pipeline.run input_videos/video_1.mp4

Writes data/matches/<name>/{match.json, annotated.mp4, original.mp4} and updates
data/matches/index.json. Both the Streamlit dashboard and the React film room read only these.
"""
import argparse
import datetime as dt
import json
import os
import re

import numpy as np

from . import ball as ball_mod
from . import court, metrics, teams, tracking
from .quality import quality_notes
from .detect import detect
from .render import Renderer
from .video import VideoWriter, iter_chunks, probe

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = {
    "player": os.path.join(ROOT, "models", "player_detector.pt"),
    "ball": os.path.join(ROOT, "models", "ball_detector_model.pt"),
    "court": os.path.join(ROOT, "models", "court_keypoint_detector.pt"),
}
DATA_DIR = os.path.join(ROOT, "data", "matches")
SCHEMA_VERSION = 4


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "clip"


def analyze_detections(det):
    """Everything after model inference. Pure function of the cached detections."""
    n = len(det)
    width = det.size[0]

    # Tracking, then team colours per raw track, then re-join broken tracks of the same team.
    raw = tracking.run_bytetrack(det.players, det.fps)
    samples = {}
    for f, frame in enumerate(raw):
        for tid, (idx, _) in frame.items():
            samples.setdefault(tid, []).append(det.colors[f][idx])
    team_of_raw, team_info = teams.assign_teams(samples)
    raw_boxes = [{tid: box for tid, (_, box) in frame.items()} for frame in raw]
    tracks, mapping = tracking.merge_tracklets(raw_boxes, team_of_raw, width, fps=det.fps)
    team_of = {new: team_of_raw[old] for old, new in mapping.items() if old in team_of_raw}

    homographies = court.fit_video(det.keypoints)

    chosen = ball_mod.select_ball(det.ball, width)
    ball_boxes, interp = ball_mod.fill_short_gaps(chosen)
    detected = [b is not None for b in chosen]

    stats, helpers = metrics.compute(tracks, team_of, homographies, ball_boxes, detected, det.fps)

    long_tracks = [p for p in stats["players"]]
    quality = {
        "frames": n,
        "fps": round(det.fps, 3),
        "ball_detected_pct": round(100.0 * sum(detected) / n, 1) if n else 0.0,
        "ball_tracked_pct": round(100.0 * sum(b is not None for b in ball_boxes) / n, 1) if n else 0.0,
        "ball_held_pct": stats.pop("ball_held_pct"),
        "ball_on_court_pct": stats["ball"]["on_court_pct"],
        "court_mapped_pct": round(100.0 * sum(H is not None for H in homographies) / n, 1) if n else 0.0,
        "players_per_frame": round(float(np.mean([len(p) for p in det.players])), 1) if n else 0.0,
        "track_ids_raw": len(samples),
        "track_ids_merged": len({mapping[t] for t in mapping}),
        "tracks_over_1s": len(long_tracks),
        "team_color_agreement": {str(t): v["agreement"] for t, v in team_info.items()},
    }
    quality["notes"] = quality_notes(quality)
    return {
        "tracks": tracks, "team_of": team_of, "team_info": team_info, "homographies": homographies,
        "ball_boxes": ball_boxes, "ball_interp": interp, "stats": stats, "helpers": helpers, "quality": quality,
    }


def build_match(info, res, match_id, title):
    """
    The match.json that both front ends read (schema_version 3). Units are metres and seconds;
    court coordinates have the origin at a corner, x along the 28 m side.

      source        file, fps, frame count, size, duration_s
      media         annotated / original video file names (in the same folder)
      court_m       [28, 15]
      teams         {"1": {name, color}, "2": ...}; Team 1 is the lighter kit
      quality       detection coverage numbers and plain-language notes (pipeline/quality.py)
      team_summary  per team: possession_s/pct, passes, interceptions, distance_m, avg_spacing_m2
      players       per tracking ID seen for over 1 s: time on screen, distance, speeds, speed bands,
                    zones_pct, possession and passing counts, positions (sampled), speed_series [[frame, km/h]]
      events        passes and interceptions: t, frame, type, from, to, team, distance_m
      transitions   stretches where a whole team moved up the floor fast: team, t, duration_s, peak_mps, direction
      highlights    ranked moments: rank, t, start_t, end_t, score 0-100, tier, title, reasons, components, players
      series        per frame: possession_team (0 = nobody), spacing_m2 per team (null when unknown),
                    shape per team [cx, cy, width, depth] or null, team_vx per team (m/s along the court);
                    excitement [[t, score]] every 0.5 s
      players also carry work_rate_m_per_min, hi_runs, hi_distance_m, paint_touches, space_m and
                    matchup {opponent, seconds, avg_distance_m} (pipeline/insights.py)
      ball          on_court_pct, held_pct, travel_m, zone_s (time in each half and in the paint)
      frames        per frame: p = [[id, x, y, team, speed_kmh, distance_so_far_m], ...] mapped players
                    (speed is null where it can't be measured; distance_so_far ends at the player's distance_m), h = ball holder id, or -1 for nobody,
                    b = [x, y, state] ball on the court or null; state 0 held, 1 between holders, 2 projected
      series also carry court_control_pct per team and ball_pressure_m (holder to nearest opponent)
      players also carry bursts, space_owned_m2 and ball_touches
    """
    helpers, stats = res["helpers"], res["stats"]
    frames = []
    run = {}  # distance so far per player, from the same per-frame distances as distance_m
    for f in range(len(res["tracks"])):
        pos = helpers["positions"][f]
        for t, d in helpers["dist"][f].items():
            run[t] = run.get(t, 0.0) + d
        spd = helpers["speed"][f]
        frames.append({
            "p": [[int(t), round(x, 2), round(y, 2), res["team_of"].get(t, 0),
                   round(float(spd[t]), 1) if t in spd else None, round(run.get(t, 0.0), 1)]
                  for t, (x, y) in sorted(pos.items())],
            "h": int(helpers["holder"][f]),
            "b": None if helpers["ball"][f] is None else [round(helpers["ball"][f][0], 2), round(helpers["ball"][f][1], 2), helpers["ball"][f][2]],
        })
    return {
        "schema_version": SCHEMA_VERSION,
        "id": match_id,
        "title": title,
        "created": dt.datetime.now().isoformat(timespec="seconds"),
        "source": {"file": os.path.basename(info.path), "fps": round(info.fps, 3), "frames": info.frame_count,
                   "width": info.width, "height": info.height, "duration_s": round(info.duration_s, 2)},
        "media": {"annotated": "annotated.mp4", "original": "original.mp4"},
        "court_m": [court.COURT_LENGTH_M, court.COURT_WIDTH_M],
        "teams": {str(t): {"name": f"Team {t}", "color": v["color"]} for t, v in sorted(res["team_info"].items())},
        "quality": res["quality"],
        "team_summary": stats["team_summary"],
        "players": stats["players"],
        "events": stats["events"],
        "transitions": stats["transitions"],
        "ball": stats["ball"],
        "highlights": stats["highlights"],
        "series": stats["series"],
        "frames": frames,
    }


def render(video_path, res, team_colors, out_dir, fps, progress=None):
    info = probe(video_path)
    annotated = VideoWriter(os.path.join(out_dir, "annotated.mp4"), fps, info.work_size)
    original = VideoWriter(os.path.join(out_dir, "original.mp4"), fps, info.work_size)
    renderer = Renderer(team_colors, fps, res["stats"]["series"], res["stats"]["events"])
    helpers = res["helpers"]
    for start, frames in iter_chunks(video_path):
        for k, frame in enumerate(frames):
            f = start + k
            if f >= len(res["tracks"]):
                break
            tracks = {t: (b, res["team_of"].get(t)) for t, b in res["tracks"][f].items()}
            pos = {t: (p, res["team_of"].get(t)) for t, p in helpers["positions"][f].items()}
            original.write(frame)
            annotated.write(renderer.draw(frame, f, tracks, helpers["holder"][f], res["ball_boxes"][f],
                                          res["ball_interp"][f], pos, res["homographies"][f] is not None,
                                          helpers["ball"][f]))
        if progress:
            progress(min(start + len(frames), info.frame_count), info.frame_count)
    annotated.close()
    original.close()


def update_index(data_dir=DATA_DIR):
    entries = []
    for name in sorted(os.listdir(data_dir)) if os.path.isdir(data_dir) else []:
        path = os.path.join(data_dir, name, "match.json")
        if not os.path.exists(path):
            continue
        with open(path) as f:
            m = json.load(f)
        entries.append({"id": m["id"], "title": m["title"], "created": m["created"],
                        "duration_s": m["source"]["duration_s"], "quality": m["quality"],
                        "teams": m["teams"]})
    entries.sort(key=lambda e: e["created"], reverse=True)
    with open(os.path.join(data_dir, "index.json"), "w") as f:
        json.dump(entries, f, indent=2)
    return entries


def analyze_video(video_path, title=None, data_dir=DATA_DIR, render_video=True, progress=None):
    """
    Full pipeline. progress(stage, done, total) is called with stage in {"detect", "render"}.
    Returns the match dict that was written.
    """
    info = probe(video_path)
    name = os.path.splitext(os.path.basename(video_path))[0]
    match_id = slugify(name)
    out_dir = os.path.join(data_dir, match_id)
    os.makedirs(out_dir, exist_ok=True)

    det = detect(video_path, MODELS["player"], MODELS["ball"], MODELS["court"],
                 cache_dir=os.path.join(ROOT, ".cache"),
                 progress=(lambda d, t: progress("detect", d, t)) if progress else None)
    res = analyze_detections(det)
    match = build_match(info, res, match_id, title or name.replace("_", " "))

    if render_video:
        render(video_path, res, {int(k): v["color"] for k, v in match["teams"].items()}, out_dir, det.fps,
               progress=(lambda d, t: progress("render", d, t)) if progress else None)
    with open(os.path.join(out_dir, "match.json"), "w") as f:
        json.dump(match, f, separators=(",", ":"))
    update_index(data_dir)
    return match


def main():
    ap = argparse.ArgumentParser(description="Analyse a basketball clip.")
    ap.add_argument("video")
    ap.add_argument("--title", help="Display name (defaults to the file name)")
    ap.add_argument("--no-video", action="store_true", help="Skip writing annotated/original videos")
    args = ap.parse_args()

    def progress(stage, done, total):
        print(f"\r{stage:<7} {done:>6}/{total} frames", end="", flush=True)
        if done >= total:
            print()

    m = analyze_video(args.video, args.title, render_video=not args.no_video, progress=progress)
    q = m["quality"]
    print(f"Wrote data/matches/{m['id']}/match.json")
    print(f"  ball detected {q['ball_detected_pct']}% of frames, court mapped {q['court_mapped_pct']}%, "
          f"{q['track_ids_raw']} -> {q['track_ids_merged']} track IDs after merging")


if __name__ == "__main__":
    main()
