"""Draw the annotated video: player rings and IDs, ball, possession panel and a 2D court map."""
import cv2
import numpy as np

from .court import COURT_LENGTH_M, COURT_WIDTH_M

FONT = cv2.FONT_HERSHEY_SIMPLEX
ACCENT = (40, 122, 236)          # BGR, warm orange used for ball / ball holder only
INK = (24, 24, 24)
PAPER = (245, 245, 245)
LINE = cv2.LINE_AA


def hex_to_bgr(h):
    h = h.lstrip("#")
    return (int(h[4:6], 16), int(h[2:4], 16), int(h[0:2], 16))


def _luma(bgr):
    b, g, r = bgr
    return 0.114 * b + 0.587 * g + 0.299 * r


def _outline(bgr):
    """Contrasting stroke drawn under a team colour: dark under light kits, light under dark kits."""
    return INK if _luma(bgr) > 110 else (235, 235, 235)


def _panel(frame, x, y, w, h, alpha=0.86):
    roi = frame[y:y + h, x:x + w]
    roi[:] = (roi * (1 - alpha) + np.array((18, 18, 18)) * alpha).astype(np.uint8)


def _text(frame, s, org, scale=0.45, color=PAPER, thick=1):
    cv2.putText(frame, s, org, FONT, scale, color, thick, LINE)


class CourtMap:
    """Pre-drawn FIBA court lines; players are drawn on a copy each frame."""

    def __init__(self, width=300, pad=10):
        self.scale = (width - 2 * pad) / COURT_LENGTH_M
        self.pad = pad
        self.w = width
        self.h = int(round(COURT_WIDTH_M * self.scale)) + 2 * pad
        self.base = self._draw_lines()

    def px(self, x, y):
        return int(round(self.pad + x * self.scale)), int(round(self.pad + y * self.scale))

    def _draw_lines(self):
        img = np.zeros((self.h, self.w, 3), np.uint8)
        c, t = (150, 150, 150), 1
        s = self.scale
        cv2.rectangle(img, self.px(0, 0), self.px(COURT_LENGTH_M, COURT_WIDTH_M), c, t, LINE)
        cv2.line(img, self.px(14, 0), self.px(14, 15), c, t, LINE)
        cv2.circle(img, self.px(14, 7.5), int(1.8 * s), c, t, LINE)
        for side in (0, 1):
            x0 = 0 if side == 0 else COURT_LENGTH_M
            sgn = 1 if side == 0 else -1
            cv2.rectangle(img, self.px(x0, 5.05), self.px(x0 + sgn * 5.8, 9.95), c, t, LINE)
            hoop = (x0 + sgn * 1.575, 7.5)
            cv2.circle(img, self.px(*hoop), max(2, int(0.25 * s)), c, t, LINE)
            # Three-point line: straight corner segments 0.9 m from the sidelines, then the 6.75 m arc.
            dy = 7.5 - 0.9
            dx = np.sqrt(6.75 ** 2 - dy ** 2)
            cv2.line(img, self.px(x0, 0.9), self.px(hoop[0] + sgn * dx, 0.9), c, t, LINE)
            cv2.line(img, self.px(x0, 14.1), self.px(hoop[0] + sgn * dx, 14.1), c, t, LINE)
            a = np.degrees(np.arctan2(dy, dx))
            start, end = (-a, a) if side == 0 else (180 - a, 180 + a)
            cv2.ellipse(img, self.px(*hoop), (int(6.75 * s), int(6.75 * s)), 0, start, end, c, t, LINE)
        return img


class Renderer:
    def __init__(self, team_colors, fps, stats_series, events):
        self.colors = {t: hex_to_bgr(c) for t, c in team_colors.items()}
        self.fps = fps
        self.map = CourtMap()
        self.poss_series = stats_series["possession_team"]
        self.events = events

    def draw(self, frame, f, tracks, holder, ball_box, ball_interp, positions, mapped, ball_court=None):
        out = frame.copy()
        self._players(out, tracks, holder)
        if ball_box is not None:
            cx, cy = int((ball_box[0] + ball_box[2]) / 2), int((ball_box[1] + ball_box[3]) / 2)
            r = max(6, int((ball_box[2] - ball_box[0]) / 2) + 3)
            cv2.circle(out, (cx, cy), r, ACCENT, 1 if ball_interp else 2, LINE)
        self._possession_panel(out, f)
        self._court_map(out, positions, holder, mapped, ball_court)
        return out

    def _players(self, img, tracks, holder):
        for tid, (box, team) in tracks.items():
            x1, y1, x2, y2 = map(int, box)
            color = self.colors.get(team, (200, 200, 200))
            cx, w = (x1 + x2) // 2, max(20, x2 - x1)
            cv2.ellipse(img, (cx, y2), (w // 2, max(5, w // 6)), 0, -40, 220, _outline(color), 4, LINE)
            cv2.ellipse(img, (cx, y2), (w // 2, max(5, w // 6)), 0, -40, 220, color, 2, LINE)
            label = str(tid)
            (tw, th), _ = cv2.getTextSize(label, FONT, 0.42, 1)
            lx, ly = cx - tw // 2 - 5, y2 + max(5, w // 6) + 4
            if ly + th + 6 < img.shape[0]:
                _panel(img, max(0, lx), ly, tw + 10, th + 6, 0.65)
                cv2.rectangle(img, (max(0, lx), ly), (max(0, lx) + 2, ly + th + 6), color, -1)
                _text(img, label, (max(0, lx) + 6, ly + th + 2), 0.42)
            if tid == holder:
                pts = np.array([[cx, y1 - 6], [cx - 7, y1 - 18], [cx + 7, y1 - 18]], np.int32)
                cv2.fillPoly(img, [pts], ACCENT, LINE)

    def _possession_panel(self, img, f):
        x, y, w, h = 16, 16, 260, 92
        _panel(img, x, y, w, h)
        upto = self.poss_series[:f + 1]
        t1, t2 = upto.count(1), upto.count(2)
        grey = (165, 165, 165)
        _text(img, "POSSESSION", (x + 12, y + 20), 0.38, grey)
        t = f / self.fps
        clock = f"{int(t // 60)}:{t % 60:04.1f}"
        _text(img, clock, (x + w - 12 - cv2.getTextSize(clock, FONT, 0.4, 1)[0][0], y + 20), 0.4, grey)
        bx, by, bw = x + 12, y + 30, w - 24
        if t1 + t2:
            split = int(bw * t1 / (t1 + t2))
            cv2.rectangle(img, (bx, by), (bx + split, by + 8), self.colors.get(1, PAPER), -1)
            cv2.rectangle(img, (bx + split, by), (bx + bw, by + 8), self.colors.get(2, PAPER), -1)
            p1 = round(100 * t1 / (t1 + t2))
            _text(img, f"{p1}%", (bx, by + 28), 0.5)
            s = f"{100 - p1}%"
            _text(img, s, (bx + bw - cv2.getTextSize(s, FONT, 0.5, 1)[0][0], by + 28), 0.5)
        else:
            cv2.rectangle(img, (bx, by), (bx + bw, by + 8), (80, 80, 80), -1)
            _text(img, "no possession yet", (bx, by + 28), 0.42, grey)
        done = [e for e in self.events if e["frame"] <= f]
        p1 = sum(1 for e in done if e["type"] == "pass" and e["team"] == 1)
        p2 = sum(1 for e in done if e["type"] == "pass" and e["team"] == 2)
        _text(img, f"passes  {p1}  -  {p2}", (bx, by + 50), 0.4, grey)

    def _court_map(self, img, positions, holder, mapped, ball_court=None):
        m = self.map
        x0, y0 = img.shape[1] - m.w - 16, img.shape[0] - m.h - 16
        _panel(img, x0, y0, m.w, m.h)
        roi = img[y0:y0 + m.h, x0:x0 + m.w]
        lines = m.base > 0
        roi[lines] = m.base[lines]
        if not mapped:
            _text(img, "court not located", (x0 + m.w // 2 - 62, y0 + m.h // 2 + 4), 0.42, (200, 200, 200))
            return
        for tid, ((x, y), team) in positions.items():
            p = m.px(x, y)
            p = (p[0] + x0, p[1] + y0)
            cv2.circle(img, p, 5, INK, -1, LINE)
            cv2.circle(img, p, 4, self.colors.get(team, (200, 200, 200)), -1, LINE)
            if tid == holder:
                cv2.circle(img, p, 8, ACCENT, 2, LINE)
        if ball_court is not None:
            bx, by, state = ball_court
            p = m.px(bx, by)
            p = (p[0] + x0, p[1] + y0)
            # Solid when held or between holders, outlined when projected from the image (less certain).
            cv2.circle(img, p, 4, INK, -1, LINE)
            cv2.circle(img, p, 3, ACCENT, -1 if state < 2 else 1, LINE)
