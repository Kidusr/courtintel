<div align="center">

# CourtIntel

**Basketball video analysis: player tracking, court mapping and game analytics from a single camera.**

![Python](https://img.shields.io/badge/python-3.11-3776AB?logo=python&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-CUDA%20%7C%20MPS-EE4C2C?logo=pytorch&logoColor=white)
![YOLO](https://img.shields.io/badge/detection-YOLO%20(Ultralytics)-111F68)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Streamlit](https://img.shields.io/badge/Streamlit-dashboard-FF4B4B?logo=streamlit&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
[![Tests](https://github.com/Kidusr/courtintel/actions/workflows/tests.yml/badge.svg)](https://github.com/Kidusr/courtintel/actions/workflows/tests.yml)

![Film room](docs/film-room.png)

</div>

CourtIntel turns a basketball clip into structured game data. It detects players, the ball and
court landmarks, tracks every player, separates the two teams by jersey colour, and projects all
of it onto a metric court model. From there it computes possession, passes, steals, speed,
distance, team shape, court control, defensive pressure and matchups, and ranks the clip's most
significant moments.

The output is a single JSON document per clip, consumed by a React web app and a Streamlit
analyst dashboard.

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [Usage](#usage)
- [Architecture](#architecture)
- [Methodology](#methodology)
- [Evaluation](#evaluation)
- [Development](#development)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Features

**Computer vision pipeline**

- YOLO detection of players, ball and 18 court keypoints, with GPU acceleration on CUDA and Apple Silicon (MPS)
- ByteTrack multi-object tracking with re-identification of tracks broken by occlusion
- Unsupervised team classification by jersey colour (K-Means in Lab colour space)
- Per-frame court homography (RANSAC) with outlier rejection and temporal smoothing
- Ball localisation on the court: at the holder's feet while held, interpolated along passes, projected from the image otherwise

**Analytics**

- Per player: distance, top and average speed, speed bands, work rate, high-intensity runs, acceleration bursts, paint entries, court zones, space created, court area owned, primary defensive matchup
- Per team: possession, passes, steals, spacing, width and depth, court control, on-ball pressure, transitions
- Ball movement: distance travelled, time per half and in the paint, pass network
- Highlight detection that ranks moments using a weighted combination of game events and tracking signals

**Web app (React)**

- **Film room:** frame-accurate sync between the video, a live tactical court and running statistics
- **Analytics** with three role-specific views:
    - **Player:** individual performance, rank within the clip, comparison with team average
    - **Coach:** team-level analysis with generated observations
    - **Scout:** leaderboards, head-to-head player comparison, scouting cards
- **Highlights:** ranked moments with explanations, and a continuous highlight reel
- **Arcade:** a physics-based shooting game with four modes

**Analyst dashboard (Streamlit)**

- Upload and process new clips from the browser
- Tabbed analysis views with CSV export

## Screenshots

| Coach view | Scout view | Arcade |
|:---:|:---:|:---:|
| ![Coach view](docs/analytics.png) | ![Scout view](docs/scout.png) | ![Arcade](docs/arcade.png) |

## Getting started

### Prerequisites

- Python 3.11
- Node.js 20 or later (web app only)
- A CUDA GPU or an Apple Silicon Mac is recommended. CPU works but is several times slower.

### Installation

```bash
git clone https://github.com/Kidusr/courtintel.git
cd courtintel

python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

python download_models.py        # downloads the three trained models (~730 MB) into models/
```

### Analyse a clip

```bash
python main.py input_videos/superliga_broadcast.mp4 --title "Women's league TV broadcast"
```

Results are written to `data/matches/<clip-id>/`. Detections are cached in `.cache/`, so
re-running a clip after changing tracking or analytics code takes seconds. Pass `--no-video` to
skip rendering the annotated video.

A 10-second clip takes a few minutes on an M-series Mac or a CUDA GPU.

### Run the interfaces

```bash
./launch_react_app.sh            # web app       → http://localhost:3000
./launch_dashboard.sh            # dashboard     → http://localhost:8501
```

Or manually:

```bash
cd frontend && npm install && npm run dev
streamlit run dashboard/app.py
```

### Docker

```bash
docker build -t courtintel .
docker run \
  -v $PWD/models:/app/models \
  -v $PWD/input_videos:/app/input_videos \
  -v $PWD/data:/app/data \
  courtintel input_videos/superliga_broadcast.mp4
```

## Usage

### Film room

Play the clip or click the timeline to seek. Selecting a player on the tactical court follows
them, showing their live speed and cumulative distance. Overlay toggles add court control, team
shape, movement trails and matchup lines. The scoreboard and the live panel update with every
frame.

### Analytics

| View | Audience | Contents |
|---|---|---|
| Player | Players reviewing their own performance | Headline metrics with rank, clip-best badges, comparison with team average, profile radar, heatmap, speed profile, court zones, involvement in highlights, primary matchup |
| Coach | Coaching staff | Generated observations, team comparison, court control and on-ball pressure over time, spacing and width, team heatmaps, ball movement, pass network, matchups, transitions |
| Scout | Recruitment and opposition scouting | Sortable leaderboards, two-player comparison with overlaid radar, scouting cards with key strengths, full box score with CSV export |

Rankings and radar charts are relative to the players in the same clip.

### Arcade

Press on the court, drag back to aim, release to shoot.

| Mode | Rules |
|---|---|
| Shootaround | 45 seconds, shooting from the positions players occupied in the selected clip |
| Moving hoop | 60 seconds; the hoop moves along its rail and speeds up every three makes |
| Around the world | Seven spots from the rim to deep three; advance on a make; time bonus for finishing early |
| Sudden death | No clock, three lives; the hoop starts moving after three makes |

Scoring: 2 points inside the arc, 3 from 6.75 m, +1 for a swish. Three consecutive makes trigger
a heater (double points until a miss). Golden balls (about 1 in 8) are worth double. The top five
scores per mode are stored locally.

## Architecture

```
               ┌──────────┐   ┌──────────┐   ┌────────┐   ┌────────┐   ┌───────┐   ┌──────────────────┐
  video ─────► │ detect   │ ─►│ tracking │ ─►│ teams  │ ─►│ court  │ ─►│ ball  │ ─►│ metrics/insights │ ─► match.json
               └──────────┘   └──────────┘   └────────┘   └────────┘   └───────┘   └──────────────────┘    annotated.mp4
                YOLO ×3        ByteTrack +    K-Means      RANSAC       candidate    possession, speed,
                               re-joining     (Lab)        homography   selection    shape, control, ...
                                                                                              │
                                                                     ┌────────────────────────┴───────┐
                                                                     ▼                                ▼
                                                               React web app                  Streamlit dashboard
```

| Module | Responsibility |
|---|---|
| `pipeline/detect.py` | Runs the three models in fixed-size chunks to keep memory flat; samples each player's torso colour. Retries frames that return empty on MPS. |
| `pipeline/tracking.py` | ByteTrack, then merges fragments of the same player using team, box size and plausible displacement over the gap. |
| `pipeline/teams.py` | Two-cluster K-Means on jersey colour over the full clip, with a majority vote per track. |
| `pipeline/court.py` | Per-frame homography from court keypoints. Rejects fits with high reprojection error or poor keypoint spread, then smooths over time. |
| `pipeline/ball.py` | Selects the ball among candidates by consistency with its recent trajectory and fills short gaps. |
| `pipeline/metrics.py` | Per-player and per-team metrics in metres and seconds; possession and pass detection. |
| `pipeline/insights.py` | Team shape, transitions, matchups, court control, on-ball pressure, bursts, ball position on court, highlight scoring. |
| `pipeline/quality.py` | Detection coverage statistics, reported by `python -m pipeline.report`. |
| `pipeline/render.py` | Annotated video with player markers, ball, possession bar and minimap. |

### Data contract

`data/matches/<clip-id>/match.json` is the only interface between the pipeline and the
interfaces. It holds clip metadata, per-player and per-team statistics, events, time series, and
per-frame positions, speeds, cumulative distances and ball location. The full schema is
documented in [docs/DATA.md](docs/DATA.md).

### Synchronisation

Both videos are encoded at the source's exact frame rate, and every frame in `match.json` carries
the complete state of that frame. The web app reads the frame being displayed with
`requestVideoFrameCallback` (falling back to `requestAnimationFrame`) and renders the court,
scoreboard and live statistics from it. This keeps every view frame-accurate, and running totals
end exactly on the clip totals.

## Methodology

### Speed and distance

Positions are projected to court coordinates and median-smoothed to remove homography jitter.
Displacements implying more than 9.5 m/s, and movement across tracking gaps longer than 0.3 s
(usually an identity switch), are discarded.

### Ball position

While a player holds the ball, it is placed at their feet. Between two holders less than 2.5 s
apart, its position is interpolated. Otherwise the bottom of the ball's bounding box is projected
through the homography and median-filtered, and jumps faster than 25 m/s are dropped. Because
ball height is unknown, positions during flight are approximate and drawn dashed.

### Court control

The court is divided into 1 m cells, each assigned to the nearest mapped player (a discrete
Voronoi partition). A team's control is its share of cells, computed for frames with at least
three mapped players per team.

### Highlight scoring

Each frame receives five signals in the range 0–1, combined with a noisy-OR:

$$\text{score} = 100 \times \Big(1 - \prod_i \big(1 - w_i \, s_i\big)\Big)$$

| Signal | Weight | Saturates at |
|---|---|---|
| Interception / pass | 0.9 / 0.45 | An interception within 0.5 s |
| Team transition | 0.6 | Whole-team movement up the floor at 4.5 m/s |
| Attack on the rim | 0.6 | A player within 3 m of the basket at 20 km/h |
| Top speed | 0.55 | A player at 24 km/h |
| Crowded paint | 0.35 | 8 players within 4 m of a basket |

Several moderate signals accumulate, a single strong one is sufficient, and the score is bounded
at 100. Peaks at least 3 s apart become moments, and scores below 30 are discarded. Each moment
reports the signals behind it. Shots and scoring are not detected, so highlights represent
high-intensity play rather than made baskets.

## Evaluation

The models were trained on NBA broadcast footage. Generalisation was evaluated on two openly
licensed 10-second clips from Wikimedia Commons ([credits](input_videos/CREDITS.md)) and on an NBA
broadcast clip. Reproduce with `python -m pipeline.report`.

| Metric | NBA broadcast | Women's league broadcast | High-school, sideline camera |
|---|---:|---:|---:|
| Players detected per frame (10 on court) | 6.5 | 8.5 | 7.7 |
| Track IDs, raw → merged | 12 → 11 | 26 → 14 | 32 → 23 |
| Tracks lasting over 1 s | 8 | 14 | 18 |
| Ball detected | 52% | 14% | 20% |
| Ball held by a player | 33% | 0% | 2% |
| Court located | 91% | 89% | 4% |
| Top speed (km/h) | 21.8 | 17.3 | 11.1 |

**Findings.** Player detection, tracking and court mapping transfer well to broadcast-style
footage. Ball detection does not generalise, so possession and pass statistics are reliable
mainly on NBA-like footage. Low sideline cameras defeat court mapping.

### Improving accuracy on your footage

Fine-tuning the ball and court-keypoint models on your own footage gives the largest
improvement:

1. Extract frames across your clips, e.g. `ffmpeg -i clip.mp4 -vf fps=1 frames/%04d.jpg`.
2. Label them in Roboflow or CVAT using the existing classes, and the 18 court keypoints in the
   order defined by `KEYPOINTS_M` in `pipeline/court.py`.
3. Fine-tune from the current weights with the notebooks in `training_notebooks/` (requires
   `ROBOFLOW_API_KEY`). A low learning rate and 30–50 epochs are usually sufficient.
4. Re-run the clips and compare with `python -m pipeline.report`.

## Development

### Tests

```bash
pip install -r requirements-test.txt
pytest
```

The suite runs on synthetic data, so no models or videos are needed. It covers homography
fitting, speed and distance computation, track merging, team assignment, possession and passes,
the `match.json` contract, team shape and transitions, matchups, court control, on-ball pressure,
ball positioning and highlight ranking. GitHub Actions runs the tests and the front-end build on
every push.

### Project structure

```
├── main.py                         CLI entry point (python main.py VIDEO)
├── pipeline/                       detection, tracking, mapping, analytics, rendering
├── speed_and_distance_calculator/  speed and distance from court positions
├── ball_aquisition/                ball-holder assignment
├── pass_and_interception_detector/ pass and steal detection
├── analytics/                      court zones and spacing helpers
├── dashboard/app.py                Streamlit analyst dashboard
├── frontend/                       React + Vite + Tailwind web app
│   └── src/arcade/                 game engine and synthesised audio
├── docs/                           schema reference and screenshots
├── tests/                          pytest suite
├── training_notebooks/             model training notebooks
└── input_videos/                   sample clips and licences
```

## Acknowledgements

- [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) and [supervision](https://github.com/roboflow/supervision) (ByteTrack)
- Sample footage from Wikimedia Commons; see [input_videos/CREDITS.md](input_videos/CREDITS.md)

## License

Released under the MIT License. See [LICENSE](LICENSE). Sample clips are distributed under their
own licences, listed in [input_videos/CREDITS.md](input_videos/CREDITS.md). The NBA clip used in
the evaluation is not openly licensed and is not included in this repository.
