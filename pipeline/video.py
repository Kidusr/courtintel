"""Chunked video reading and H.264 writing, so long clips never sit in memory at once."""
from dataclasses import dataclass
import os

import cv2

# Overlays are drawn at this width at least; detectors resize internally anyway.
WORK_WIDTH = 1280


@dataclass
class VideoInfo:
    path: str
    fps: float
    frame_count: int
    width: int
    height: int

    @property
    def duration_s(self):
        return self.frame_count / self.fps if self.fps else 0.0

    @property
    def work_size(self):
        """(width, height) frames are processed at: upscaled to WORK_WIDTH if smaller."""
        if self.width >= WORK_WIDTH:
            return self.width, self.height
        return WORK_WIDTH, int(round(self.height * WORK_WIDTH / self.width))


def probe(path):
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise FileNotFoundError(f"Cannot open video: {path}")
    fps = cap.get(cv2.CAP_PROP_FPS)
    info = VideoInfo(
        path=path,
        fps=float(fps) if fps and 1.0 < fps < 240.0 else 30.0,
        frame_count=int(cap.get(cv2.CAP_PROP_FRAME_COUNT)),
        width=int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)),
        height=int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)),
    )
    cap.release()
    return info


def iter_chunks(path, chunk_size=150):
    """Yield (start_index, [frames]) with frames resized to the working size."""
    info = probe(path)
    size = info.work_size
    cap = cv2.VideoCapture(path)
    start, chunk = 0, []
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if (frame.shape[1], frame.shape[0]) != size:
            frame = cv2.resize(frame, size, interpolation=cv2.INTER_LINEAR)
        chunk.append(frame)
        if len(chunk) == chunk_size:
            yield start, chunk
            start += len(chunk)
            chunk = []
    if chunk:
        yield start, chunk
    cap.release()


class VideoWriter:
    """H.264 (browser-playable) writer via PyAV, falling back to OpenCV mp4v."""

    def __init__(self, path, fps, size):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        # H.264 with yuv420p needs even dimensions; odd sizes get a 1 px border.
        self._pad = (size[0] % 2, size[1] % 2)
        size = (size[0] + self._pad[0], size[1] + self._pad[1])
        self.path, self.fps, self.size = path, fps, size
        self._av = None
        try:
            import av
            self._av = av.open(path, mode="w")
            # Exact rate (e.g. 30000/1001), so the video and the per-frame data never drift apart.
            from fractions import Fraction
            self._stream = self._av.add_stream("h264", rate=Fraction(fps).limit_denominator(1001))
            self._stream.width, self._stream.height = size
            self._stream.pix_fmt = "yuv420p"
            self._stream.options = {"crf": "23", "preset": "veryfast"}
        except Exception:
            self._av = None
            self._cv = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), fps, size)

    def write(self, frame):
        if any(self._pad):
            frame = cv2.copyMakeBorder(frame, 0, self._pad[1], 0, self._pad[0], cv2.BORDER_REPLICATE)
        if self._av is not None:
            import av
            for packet in self._stream.encode(av.VideoFrame.from_ndarray(frame, format="bgr24")):
                self._av.mux(packet)
        else:
            self._cv.write(frame)

    def close(self):
        if self._av is not None:
            for packet in self._stream.encode(None):
                self._av.mux(packet)
            self._av.close()
        else:
            self._cv.release()
