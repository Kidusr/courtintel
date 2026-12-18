"""Plain-language notes on how much of each number is backed by detections.

Thresholds are rules of thumb for flagging, not validated accuracy figures.
Both UIs display these notes as written here.
"""


def quality_notes(q):
    notes = []
    ball = q["ball_detected_pct"]
    if ball < 40:
        notes.append({"warn": True, "text": f"The ball was found in only {ball}% of frames, so possession, "
                                            "passes and interceptions cover only part of the clip."})
    else:
        notes.append({"warn": False, "text": f"The ball was found in {ball}% of frames "
                                             f"({q['ball_tracked_pct']}% after bridging short gaps)."})
    if q["ball_held_pct"] * q["frames"] / 100 < 2.0 * q["fps"]:
        notes.append({"warn": True, "text": "A player was seen holding the ball for under 2 seconds in total, "
                                            "so no possession split is shown."})
    court = q["court_mapped_pct"]
    if court < 70:
        notes.append({"warn": True, "text": f"The court was located in {court}% of frames. Positions, "
                                            "distance and speed are missing for the rest."})
    else:
        notes.append({"warn": False, "text": f"The court was located in {court}% of frames."})
    text = (f"{q['track_ids_merged']} tracking IDs after re-joining broken tracks "
            f"({q['track_ids_raw']} before). ")
    if q["tracks_over_1s"] > 12:
        notes.append({"warn": True, "text": text + f"{q['tracks_over_1s']} of them last over a second, more than "
                                                   "the 10 players on court, so some players are split across IDs."})
    else:
        notes.append({"warn": False, "text": text + f"{q['tracks_over_1s']} last over a second."})
    agree = list(q.get("team_color_agreement", {}).values())
    if agree and min(agree) < 0.8:
        notes.append({"warn": True, "text": "Jersey colours were hard to separate; some players may be on the wrong team."})
    return notes
