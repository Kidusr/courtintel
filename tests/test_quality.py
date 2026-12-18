from pipeline.quality import quality_notes
from pipeline.teams import lab_to_hex

GOOD = dict(frames=300, fps=30.0, ball_held_pct=30.0, ball_detected_pct=60.0, ball_tracked_pct=80.0, court_mapped_pct=95.0, track_ids_raw=12,
            track_ids_merged=11, tracks_over_1s=10, team_color_agreement={"1": 0.95, "2": 0.9})


def test_good_clip_has_no_warnings():
    assert not any(n["warn"] for n in quality_notes(GOOD))


def test_each_weakness_is_flagged():
    for change in ({"ball_detected_pct": 10.0}, {"ball_held_pct": 2.0}, {"court_mapped_pct": 30.0}, {"tracks_over_1s": 20},
                   {"team_color_agreement": {"1": 0.6, "2": 0.9}}):
        assert sum(n["warn"] for n in quality_notes({**GOOD, **change})) == 1, change


def test_display_colours_keep_kit_identity():
    def rgb(lab):
        h = lab_to_hex(lab)
        return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
    r, g, b = rgb([240, 128, 128])          # white kit stays white
    assert min(r, g, b) > 220 and max(r, g, b) - min(r, g, b) < 25
    r, g, b = rgb([30, 128, 128])           # black kit stays dark
    assert max(r, g, b) < 100
    r, g, b = rgb([110, 128, 175])          # dim yellow kit reads as yellow, not brown
    assert r > 120 and g > 100 and b < 0.7 * g
