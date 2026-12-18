"""
Print the data-quality table for every analysed clip (Markdown), e.g. for the README.

    python -m pipeline.report
"""
import json
import os

from .run import DATA_DIR

ROWS = [
    ("Players detected per frame", lambda q: f"{q['players_per_frame']}"),
    ("Track IDs (raw → after re-joining)", lambda q: f"{q['track_ids_raw']} → {q['track_ids_merged']}"),
    ("Tracks lasting over 1 s (10 on court)", lambda q: f"{q['tracks_over_1s']}"),
    ("Ball detected", lambda q: f"{q['ball_detected_pct']}%"),
    ("Ball held by a player", lambda q: f"{q['ball_held_pct']}%"),
    ("Court located", lambda q: f"{q['court_mapped_pct']}%"),
]


def main():
    path = os.path.join(DATA_DIR, "index.json")
    if not os.path.exists(path):
        raise SystemExit("No analysed clips yet: run `python main.py <video>` first.")
    with open(path) as f:
        clips = sorted(json.load(f), key=lambda c: c["title"])
    print("| | " + " | ".join(c["title"] for c in clips) + " |")
    print("|---|" + "---|" * len(clips))
    for label, get in ROWS:
        print(f"| {label} | " + " | ".join(get(c["quality"]) for c in clips) + " |")
    print("| Top speed in clip (km/h) | " + " | ".join(_top_speed(c["id"]) for c in clips) + " |")


def _top_speed(match_id):
    with open(os.path.join(DATA_DIR, match_id, "match.json")) as f:
        speeds = [p["top_speed_kmh"] for p in json.load(f)["players"] if p["top_speed_kmh"]]
    return f"{max(speeds):.1f}" if speeds else "–"


if __name__ == "__main__":
    main()
