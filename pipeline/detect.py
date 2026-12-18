"""
Run the three YOLO models over a video once and cache the raw results.

Everything downstream (tracking, team colours, court mapping, possession) works from this
cache, so it can be re-tuned in seconds instead of re-running ~5 minutes of inference.
"""
import hashlib
import os
import pickle
from dataclasses import dataclass, field

import cv2
import numpy as np

from .video import iter_chunks, probe

CACHE_VERSION = 2
PLAYER_CONF = 0.5
BALL_CONF = 0.5
COURT_CONF = 0.5
KEYPOINT_CONF = 0.5   # per-keypoint visibility threshold
N_KEYPOINTS = 18


@dataclass
class Detections:
    """Raw per-frame model output for one video (all coordinates in working-size pixels)."""
    fps: float
    size: tuple                                    # (width, height) frames were processed at
    players: list = field(default_factory=list)    # per frame: (n, 5) [x1, y1, x2, y2, conf]
    colors: list = field(default_factory=list)     # per frame: (n, 3) torso colour (Lab) per player box, NaN if unusable
    ball: list = field(default_factory=list)       # per frame: (m, 5) ball candidates from both models
    keypoints: list = field(default_factory=list)  # per frame: (18, 3) [x, y, conf], zeros when not detected

    def __len__(self):
        return len(self.players)


def torso_color(frame, box):
    """Median Lab colour of the jersey area (upper-middle of the box)."""
    h_f, w_f = frame.shape[:2]
    x1, y1, x2, y2 = box[:4]
    w, h = x2 - x1, y2 - y1
    ty1, ty2 = max(0, int(y1 + 0.15 * h)), min(h_f, int(y1 + 0.45 * h))
    tx1, tx2 = max(0, int(x1 + 0.25 * w)), min(w_f, int(x2 - 0.25 * w))
    if ty2 <= ty1 + 4 or tx2 <= tx1 + 4:
        return np.full(3, np.nan, dtype=np.float32)
    lab = cv2.cvtColor(frame[ty1:ty2, tx1:tx2], cv2.COLOR_BGR2LAB)
    return np.median(lab.reshape(-1, 3), axis=0).astype(np.float32)


def get_device():
    import torch
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def _predict(model, frames, device, conf):
    """
    Batched YOLO inference. Ultralytics aborts NMS after a time limit (seen on Apple MPS under
    memory pressure) and then returns empty results for the rest of the batch; any empty
    result is re-run on its own so frames are never silently dropped.
    """
    results = model.predict(frames, conf=conf, device=device, verbose=False)
    for i, r in enumerate(results):
        empty = (len(r.keypoints.xy) == 0) if r.keypoints is not None else len(r.boxes) == 0
        if empty:
            results[i] = model.predict(frames[i], conf=conf, device=device, verbose=False)[0]
    return results


def _boxes_of(result, class_name):
    ids = [k for k, v in result.names.items() if v == class_name]
    if not ids or len(result.boxes) == 0:
        return np.zeros((0, 5), dtype=np.float32)
    cls = result.boxes.cls.cpu().numpy().astype(int)
    keep = np.isin(cls, ids)
    xyxy = result.boxes.xyxy.cpu().numpy()[keep]
    conf = result.boxes.conf.cpu().numpy()[keep]
    return np.hstack([xyxy, conf[:, None]]).astype(np.float32)


def _keypoints_of(result):
    out = np.zeros((N_KEYPOINTS, 3), dtype=np.float32)
    kp = result.keypoints
    if kp is None or len(kp.xy) == 0:
        return out
    # One court per frame: take the most confident instance.
    best = int(np.argmax(result.boxes.conf.cpu().numpy())) if len(result.boxes) else 0
    xy = kp.xy.cpu().numpy()[best]
    conf = kp.conf.cpu().numpy()[best] if kp.conf is not None else np.ones(len(xy))
    n = min(N_KEYPOINTS, len(xy))
    out[:n, :2], out[:n, 2] = xy[:n], conf[:n]
    out[(out[:, 0] <= 0) | (out[:, 1] <= 0) | (out[:, 2] < KEYPOINT_CONF)] = 0
    return out


def _cache_key(video_path, model_paths):
    h = hashlib.sha1(f"v{CACHE_VERSION}".encode())
    for p in [video_path, *model_paths]:
        st = os.stat(p)
        h.update(f"{os.path.abspath(p)}:{st.st_size}:{int(st.st_mtime)}".encode())
    return h.hexdigest()[:16]


def detect(video_path, player_model, ball_model, court_model, cache_dir=".cache",
           progress=None, chunk_size=150, batch_size=16):
    """
    Detect players, ball and court keypoints in every frame, with caching.

    progress(done_frames, total_frames) is called after each chunk if given.
    """
    info = probe(video_path)
    key = _cache_key(video_path, [player_model, ball_model, court_model])
    cache_path = os.path.join(cache_dir, f"{os.path.splitext(os.path.basename(video_path))[0]}-{key}.pkl")
    if os.path.exists(cache_path):
        with open(cache_path, "rb") as f:
            return pickle.load(f)

    from ultralytics import YOLO  # heavy import, only needed when actually detecting
    device = get_device()
    models = {name: YOLO(path) for name, path in
              [("player", player_model), ("ball", ball_model), ("court", court_model)]}

    det = Detections(fps=info.fps, size=info.work_size)
    for start, frames in iter_chunks(video_path, chunk_size):
        for i in range(0, len(frames), batch_size):
            batch = frames[i:i + batch_size]
            pr = _predict(models["player"], batch, device, PLAYER_CONF)
            br = _predict(models["ball"], batch, device, BALL_CONF)
            cr = _predict(models["court"], batch, device, COURT_CONF)
            for frame, p, b, c in zip(batch, pr, br, cr):
                players = _boxes_of(p, "Player")
                det.players.append(players)
                det.colors.append(np.array([torso_color(frame, bx) for bx in players], dtype=np.float32).reshape(-1, 3))
                # Ball candidates from the dedicated ball model and the player model's "Ball" class.
                det.ball.append(np.vstack([_boxes_of(b, "Ball"), _boxes_of(p, "Ball")]))
                det.keypoints.append(_keypoints_of(c))
        if progress:
            progress(start + len(frames), info.frame_count)

    os.makedirs(cache_dir, exist_ok=True)
    with open(cache_path, "wb") as f:
        pickle.dump(det, f)
    return det
