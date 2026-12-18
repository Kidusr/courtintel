# `match.json` reference (schema version 4)

Each analysed clip lives in `data/matches/<clip-id>/`:

| File | What it is |
|---|---|
| `match.json` | Everything the front ends show (this document) |
| `annotated.mp4` | The clip with overlays (players, ball, possession bar, court map), H.264 at the source frame rate |
| `original.mp4` | The untouched clip re-encoded to H.264, same frame rate, for the "clean feed" |

`data/matches/index.json` lists the clips (id, title, created, duration, quality) for the clip pickers.

Units are metres, seconds and km/h unless the field name says otherwise. Court coordinates run
from `(0, 0)` at one corner to `court_m` = `[28, 15]` at the other: `x` along the sideline, `y` across.
Numbers that can't be measured are `null`, never `0`.

## Top level

| Field | Type | Meaning |
|---|---|---|
| `schema_version` | int | `4`. Bumped whenever a field is added or changes meaning |
| `id`, `title`, `created` | string | Clip id (folder name), display title, ISO time of the analysis |
| `source` | object | `file`, `fps`, `frames`, `width`, `height`, `duration_s` of the input video |
| `media` | object | File names of the `annotated` and `original` videos, or `null` with `--no-video` |
| `court_m` | [x, y] | Court size used for mapping (FIBA) |
| `teams` | object | `"1"` and `"2"`: `name`, `color` (display hex, from the jersey clusters) |
| `quality` | object | How much of the clip was detected; see [Quality](#quality) |
| `team_summary` | object | Per-team totals; see [Teams](#teams) |
| `players` | array | One entry per track lasting over a second; see [Players](#players) |
| `events` | array | Passes and steals; see [Events](#events) |
| `transitions` | array | Whole-team pushes up the floor |
| `ball` | object | Totals for the ball on the court |
| `highlights` | array | Ranked moments; see [Highlights](#highlights) |
| `series` | object | Per-frame team series; see [Series](#series) |
| `frames` | array | Per-frame positions; see [Frames](#frames) |

## Frames

`frames[f]` describes frame `f` (time `f / source.fps`). The film room reads it at the exact frame
on screen, so this is what keeps the video, the court diagram and the live stats in step.

| Field | Meaning |
|---|---|
| `p` | `[[id, x, y, team, speed_kmh, distance_so_far_m], ...]` for every player mapped on this frame. `speed_kmh` is `null` where speed can't be measured. `distance_so_far_m` only grows and ends on the player's `distance_m` |
| `h` | Id of the ball holder, or `-1` |
| `b` | Ball on the court `[x, y, state]` or `null`. State `0`: in a player's hands (placed at their feet), `1`: between two holders less than 2.5 s apart (interpolated), `2`: projected from the video (approximate in the air) |

## Players

| Field | Meaning |
|---|---|
| `id`, `team` | Tracking id (not a jersey number), team `1` or `2` |
| `seconds_visible`, `seconds_mapped` | Time on screen, and time with a court position |
| `distance_m`, `top_speed_kmh`, `avg_speed_kmh` | From smoothed positions. Jumps faster than 9.5 m/s and gaps over 0.3 s are not counted |
| `speed_bands_s` | Seconds spent walking (<7 km/h), jogging (7–14), running (14–20), sprinting (≥20) |
| `zones_pct` | Share of mapped time in `Rim`, `Paint`, `Mid_Range`, `Corner_3PT`, `Above_Break_3PT` |
| `possession_s`, `ball_touches` | Time holding the ball, and separate spells with it |
| `passes_made`, `passes_received`, `interceptions`, `turnovers` | Counted from `events` |
| `work_rate_m_per_min` | Distance per minute on the mapped court |
| `hi_runs`, `hi_distance_m` | Runs at 15 km/h or more lasting at least 0.5 s, and the distance covered in them |
| `bursts` | Speed gains of 7 km/h or more within a second, ending at 12 km/h or more |
| `paint_touches` | Separate trips into either paint |
| `space_m` | Average distance to the nearest opponent |
| `space_owned_m2` | Average court area closer to this player than to anyone else |
| `matchup` | `{opponent, seconds, avg_distance_m}`: the opponent within 3 m for longest, or `null` |
| `positions` | Up to ~120 sampled `[x, y]` positions (heatmaps) |
| `speed_series` | `[[frame, km/h], ...]` five times a second |

## Teams

`team_summary["1"]` and `["2"]`:

| Field | Meaning |
|---|---|
| `possession_s`, `possession_pct` | Ball time; the percentage is `null` when less than 2 s of possession was seen in total |
| `passes`, `interceptions` | Counts |
| `distance_m`, `hi_runs`, `paint_touches`, `bursts`, `transitions` | Sums over the team |
| `avg_spacing_m2`, `avg_width_m`, `avg_depth_m` | Average area, width and depth of the team's convex hull |
| `court_control_pct` | Average share of the floor closer to this team (frames with 3+ mapped players per team) |
| `space_on_ball_m` | With this team on the ball: average distance from the holder to the nearest defender |
| `pressure_on_ball_m` | With the other team on the ball: how close this team's nearest defender was |

## Events

`{type, frame, t, team, from, to, distance_m}`, where `type` is `pass` (same team) or `interception`
(the ball changed teams). `team` is the team that has the ball afterwards; `from` and `to` are
player ids; `distance_m` is how far the ball went, or `null` if either player wasn't mapped.

## Series

All arrays have one value per frame, `null` where unknown.

| Field | Meaning |
|---|---|
| `possession_team` | `0` nobody, `1` or `2` |
| `spacing_m2` | Per team: hull area |
| `shape` | Per team: `[cx, cy, width, depth]` |
| `team_vx` | Per team: average speed along the court in m/s (transitions) |
| `court_control_pct` | Per team: share of the floor closest to that team |
| `ball_pressure_m` | Distance from the holder to the nearest opponent |
| `excitement` | `[[t, score], ...]` every 0.5 s, 0–100: the "pulse" curve and highlight scores |

## Highlights

`{rank, frame, t, start_t, end_t, score, tier, title, reasons, components, players}`.
`score` is 0–100, `tier` is `Top play` (≥75), `Strong` (≥55) or `Notable`. `components` holds
each part's 0–1 value (`event`, `transition`, `drive`, `speed`, `crowd`), `reasons` the
sentences shown in the UI, and `players` the ids involved. See "Highlight scoring" in the README.

## Quality

Detection coverage, used by `python -m pipeline.report`: `ball_detected_pct`, `ball_tracked_pct`
(after bridging short gaps), `ball_held_pct`, `ball_on_court_pct`, `court_mapped_pct`,
`players_per_frame`, `track_ids_raw`, `track_ids_merged`, `tracks_over_1s`,
`team_color_agreement`, and `notes` (plain-language sentences).
