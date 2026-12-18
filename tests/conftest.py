import os
import sys

import cv2
import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from pipeline.court import KEYPOINTS_M  # noqa: E402


@pytest.fixture
def camera_H():
    """A plausible broadcast-style homography court(m) -> image(px), and its inverse."""
    court_pts = np.float32([[0, 0], [28, 0], [28, 15], [0, 15]])
    image_pts = np.float32([[180, 250], [1100, 250], [1260, 690], [20, 690]])
    to_image = cv2.getPerspectiveTransform(court_pts, image_pts)
    return to_image, np.linalg.inv(to_image)


@pytest.fixture
def keypoints_for(camera_H):
    """Build an (18, 3) keypoint array as the court model would output for given visible indices."""
    to_image, _ = camera_H

    def make(visible, noise_px=0.0, seed=0):
        rng = np.random.default_rng(seed)
        img = cv2.perspectiveTransform(KEYPOINTS_M.reshape(-1, 1, 2), to_image).reshape(-1, 2)
        img = img + rng.normal(0, noise_px, img.shape) if noise_px else img
        kp = np.zeros((18, 3), np.float32)
        for i in visible:
            kp[i] = (img[i, 0], img[i, 1], 0.9)
        return kp

    return make
