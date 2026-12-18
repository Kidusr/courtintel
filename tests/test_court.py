import numpy as np

from pipeline import court
from pipeline.court import KEYPOINTS_M

RIGHT_HALF = [6, 7, 10, 11, 12, 13, 14, 15, 16, 17]


def test_fit_recovers_known_camera(keypoints_for, camera_H):
    to_image, _ = camera_H
    kp = keypoints_for(RIGHT_HALF, noise_px=1.0)
    H, inliers = court.fit_frame(kp)
    assert H is not None and inliers >= 8
    # A point on the right free-throw line should map back to within 20 cm.
    img_pt = (to_image @ np.array([22.21, 7.5, 1.0]))
    img_pt = img_pt[:2] / img_pt[2]
    x, y = court.to_court(H, [img_pt])[0]
    assert abs(x - 22.21) < 0.2 and abs(y - 7.5) < 0.2


def test_mislabelled_keypoint_is_ignored(keypoints_for):
    kp = keypoints_for(RIGHT_HALF)
    kp[16, :2] += 150  # model put one keypoint in the wrong place
    H, inliers = court.fit_frame(kp)
    assert H is not None
    assert inliers == len(RIGHT_HALF) - 1


def test_too_few_keypoints_gives_no_mapping(keypoints_for):
    assert court.fit_frame(keypoints_for([10, 12, 13, 15]))[0] is None   # 4 points always "fit"
    assert court.fit_frame(np.zeros((18, 3), np.float32))[0] is None     # no court in frame


def test_short_gaps_filled_long_gaps_not(keypoints_for):
    good = keypoints_for(RIGHT_HALF)
    empty = np.zeros((18, 3), np.float32)
    seq = [good] * 5 + [empty] * 3 + [good] * 5 + [empty] * 30
    Hs = court.fit_video(seq)
    assert all(H is not None for H in Hs[:13])          # 3-frame gap bridged
    assert Hs[-1] is None                                 # 30 frames later: no guess


def test_off_court_points_are_nan(keypoints_for):
    H, _ = court.fit_frame(keypoints_for(RIGHT_HALF))
    out = court.to_court(H, [[640, 20]])                  # far up in the crowd
    assert np.isnan(out[0, 0])


def test_court_labelled_from_the_other_end_is_mirrored_to_match_the_video(keypoints_for):
    # The model gives the right-hand end's labels to the basket on the left of the picture.
    kp = keypoints_for([0, 1, 2, 3, 4, 5, 8, 9])
    mirror = [int(np.argmin(np.linalg.norm(KEYPOINTS_M - (28 - x, y), axis=1))) for x, y in KEYPOINTS_M]
    swapped = np.zeros_like(kp)
    for i, j in enumerate(mirror):
        swapped[j] = kp[i]
    H = court.fit_video([swapped] * 5)[2]
    assert H is not None
    # the left baseline's corner in the picture lands on the left of the diagram again
    left_corner_px = kp[0, :2]
    x, _ = court.to_court(H, [left_corner_px])[0]
    assert x < 1.0
