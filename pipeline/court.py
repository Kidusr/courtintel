"""
Map image pixels to court metres.

Per frame, a homography is fitted with RANSAC to the detected court keypoints. Fits that are
poorly supported are rejected, short gaps are filled from neighbouring frames, and the matrices
are median-smoothed over time so the 2D positions do not jitter from frame to frame.
"""
import cv2
import numpy as np

COURT_LENGTH_M = 28.0
COURT_WIDTH_M = 15.0

# Court positions (metres) of the 18 keypoints the court model predicts, in model index order.
# Court keypoint layout, in metres.
KEYPOINTS_M = np.array([
    (0.0, 0.0), (0.0, 0.91), (0.0, 5.18), (0.0, 10.0), (0.0, 14.1), (0.0, 15.0),   # left baseline
    (14.0, 15.0), (14.0, 0.0),                                                      # half-court line
    (5.79, 5.18), (5.79, 10.0),                                                     # left free-throw line
    (28.0, 15.0), (28.0, 14.1), (28.0, 10.0), (28.0, 5.18), (28.0, 0.91), (28.0, 0.0),  # right baseline
    (22.21, 5.18), (22.21, 10.0),                                                   # right free-throw line
], dtype=np.float32)

MIN_INLIERS = 5            # 4 points always fit exactly, so they prove nothing
RANSAC_THRESHOLD_M = 0.75
MAX_RMSE_M = 0.6
MIN_SPREAD_M2 = 6.0        # inliers must span an area, not sit on one line
GAP_FILL_FRAMES = 10
SMOOTH_WINDOW = 5


def fit_frame(keypoints):
    """Return (H image->court, n_inliers) for one frame's (18, 3) keypoints, or (None, 0)."""
    visible = keypoints[:, 2] > 0
    if visible.sum() < MIN_INLIERS:
        return None, 0
    src = keypoints[visible, :2].astype(np.float32)
    dst = KEYPOINTS_M[visible]
    H, mask = cv2.findHomography(src, dst, cv2.RANSAC, RANSAC_THRESHOLD_M)
    if H is None or mask is None:
        return None, 0
    inl = mask.ravel().astype(bool)
    if inl.sum() < MIN_INLIERS:
        return None, 0
    proj = cv2.perspectiveTransform(src[inl].reshape(-1, 1, 2), H).reshape(-1, 2)
    rmse = float(np.sqrt(np.mean(np.sum((proj - dst[inl]) ** 2, axis=1))))
    if rmse > MAX_RMSE_M:
        return None, 0
    if cv2.contourArea(cv2.convexHull(dst[inl].reshape(-1, 1, 2))) < MIN_SPREAD_M2:
        return None, 0
    return H / H[2, 2], int(inl.sum())


MIRROR_X = np.array([[-1, 0, COURT_LENGTH_M], [0, 1, 0], [0, 0, 1]], dtype=np.float64)


def _x_direction(H, keypoints):
    """+1 if moving right in the image moves towards larger court x, else -1."""
    kp = np.asarray(keypoints)
    centre = kp[kp[:, 2] > 0, :2].mean(axis=0)
    pts = np.array([[centre, centre + (10, 0)]], dtype=np.float64)
    a, b = cv2.perspectiveTransform(pts, H)[0]
    return 1 if b[0] > a[0] else -1


def fit_video(keypoints_per_frame):
    """Per-frame homographies (None where the court could not be located)."""
    raw = [fit_frame(k)[0] for k in keypoints_per_frame]
    n = len(raw)
    valid = [i for i, H in enumerate(raw) if H is not None]

    # The keypoint model can't tell the two ends of the court apart, so the basket on the left of
    # the picture is sometimes labelled as the right-hand one. Mirror the clip so the court
    # diagram has the same left and right as the video (distances and zones are unaffected).
    directions = [_x_direction(raw[i], keypoints_per_frame[i]) for i in valid]
    mirror = bool(directions) and np.mean(directions) < 0

    # Fill short gaps with the nearest good fit (camera rarely moves much in a few frames).
    filled = list(raw)
    if valid:
        for i in range(n):
            if filled[i] is None:
                j = min(valid, key=lambda v: abs(v - i))
                if abs(j - i) <= GAP_FILL_FRAMES:
                    filled[i] = raw[j]

    # Element-wise median over a short window of available fits removes jitter.
    half = SMOOTH_WINDOW // 2
    smoothed = []
    for i in range(n):
        if filled[i] is None:
            smoothed.append(None)
            continue
        window = [filled[j] for j in range(max(0, i - half), min(n, i + half + 1)) if filled[j] is not None]
        smoothed.append(np.median(np.stack(window), axis=0))
    if mirror:   # after smoothing, so the mirrored clip has exactly the same distances
        smoothed = [MIRROR_X @ H if H is not None else None for H in smoothed]
    return smoothed


def to_court(H, points_px, margin_m=1.0):
    """Project (n, 2) pixel points; returns (n, 2) metres with NaN for points off the court."""
    points_px = np.asarray(points_px, dtype=np.float32).reshape(-1, 2)
    if H is None or len(points_px) == 0:
        return np.full((len(points_px), 2), np.nan, dtype=np.float32)
    out = cv2.perspectiveTransform(points_px.reshape(-1, 1, 2), H).reshape(-1, 2)
    off = ((out[:, 0] < -margin_m) | (out[:, 0] > COURT_LENGTH_M + margin_m) |
           (out[:, 1] < -margin_m) | (out[:, 1] > COURT_WIDTH_M + margin_m))
    out[off] = np.nan
    return out
