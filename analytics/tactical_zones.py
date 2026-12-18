import numpy as np

class TacticalZoneAnalyzer:
    """
    Classifies 2D court positions into basketball tactical zones:
    - Restricted Area (Rim)
    - Paint / Key
    - Mid-Range
    - Corner Three (Left & Right corners)
    - Above-The-Break Three
    - Backcourt vs Forecourt

    Also analyzes directional attacking habits (driving left vs right).
    """
    def __init__(self, court_length=28.0, court_width=15.0):
        self.length = court_length
        self.width = court_width
        
        # Hoops positions
        self.hoop_left = np.array([1.575, 7.5])
        self.hoop_right = np.array([28.0 - 1.575, 7.5])
        
        # Key / Paint boundaries (5.8m long, 4.9m wide, centered at y=7.5)
        self.paint_y_min = 7.5 - (4.9 / 2.0)  # 5.05m
        self.paint_y_max = 7.5 + (4.9 / 2.0)  # 9.95m
        self.paint_x_len = 5.8
        
        # 3PT arc radius in FIBA
        self.three_point_radius = 6.75
        self.rim_radius = 1.5

    def get_zone_for_position(self, x, y):
        """
        Determines the tactical zone name for a given (x, y) point in meters.
        """
        pos = np.array([x, y])
        dist_left = np.linalg.norm(pos - self.hoop_left)
        dist_right = np.linalg.norm(pos - self.hoop_right)
        
        # Use closest hoop
        is_left_side = x < (self.length / 2.0)
        hoop = self.hoop_left if is_left_side else self.hoop_right
        dist_to_hoop = dist_left if is_left_side else dist_right

        # Restricted Area (Rim)
        if dist_to_hoop <= self.rim_radius:
            return "Rim"

        # Paint
        in_paint_y = (self.paint_y_min <= y <= self.paint_y_max)
        if is_left_side and (0 <= x <= self.paint_x_len) and in_paint_y:
            return "Paint"
        if not is_left_side and ((self.length - self.paint_x_len) <= x <= self.length) and in_paint_y:
            return "Paint"

        # Corner 3s (distance from sideline < 0.9m and near baseline)
        if (y <= 1.0 or y >= 14.0):
            if (is_left_side and x <= 4.0) or (not is_left_side and x >= 24.0):
                return "Corner_3PT"

        # 3PT Arc (Above the break)
        if dist_to_hoop > self.three_point_radius:
            return "Above_Break_3PT"

        # Mid-Range
        return "Mid_Range"

    def analyze_player_zones(self, player_id, tactical_positions_list, ball_acquisition=None):
        """
        Calculates time and touch distribution across court zones.

        Args:
            player_id: player ID
            tactical_positions_list (list): list of dicts {player_id: (x, y)} per frame
            ball_acquisition (list): list indicating ball holder per frame

        Returns:
            dict: Zone occupancy percentages and touch breakdown
        """
        zone_counts = {
            "Rim": 0,
            "Paint": 0,
            "Mid_Range": 0,
            "Corner_3PT": 0,
            "Above_Break_3PT": 0
        }
        on_ball_zone_counts = {k: 0 for k in zone_counts}
        total_frames = 0
        positions = []

        for frame_idx, frame_data in enumerate(tactical_positions_list):
            if player_id in frame_data:
                x, y = frame_data[player_id]
                # Bound coords
                x = max(0.0, min(self.length, float(x)))
                y = max(0.0, min(self.width, float(y)))
                positions.append((x, y))
                total_frames += 1

                zone = self.get_zone_for_position(x, y)
                zone_counts[zone] = zone_counts.get(zone, 0) + 1

                # If player holds the ball
                if ball_acquisition and frame_idx < len(ball_acquisition) and ball_acquisition[frame_idx] == player_id:
                    on_ball_zone_counts[zone] = on_ball_zone_counts.get(zone, 0) + 1

        if total_frames == 0:
            return {
                "zone_percentages": {k: 0.0 for k in zone_counts},
                "on_ball_zone_percentages": {k: 0.0 for k in zone_counts},
                "positions": [],
                "drive_tendencies": {"drives_left": 0, "drives_right": 0, "left_pct": 50.0}
            }

        zone_percentages = {
            k: round((v / total_frames) * 100.0, 1) for k, v in zone_counts.items()
        }

        total_on_ball = sum(on_ball_zone_counts.values())
        on_ball_percentages = {
            k: round((v / total_on_ball) * 100.0, 1) if total_on_ball > 0 else 0.0
            for k, v in on_ball_zone_counts.items()
        }

        # Drive Direction Analysis
        drives_left = 0
        drives_right = 0
        if ball_acquisition and len(positions) > 5:
            for i in range(1, len(positions)):
                prev_x, prev_y = positions[i-1]
                curr_x, curr_y = positions[i]
                
                # Check movement towards left or right hoop
                is_attacking_left = curr_x < prev_x
                # If moving forward towards basket
                dy = curr_y - prev_y
                if abs(dy) > 0.1:
                    # In standard orientation, moving towards positive Y is right/left depending on direction
                    if dy > 0:
                        drives_right += 1
                    else:
                        drives_left += 1

        total_drives = drives_left + drives_right
        left_pct = round((drives_left / total_drives) * 100.0, 1) if total_drives > 0 else 50.0

        return {
            "zone_percentages": zone_percentages,
            "on_ball_zone_percentages": on_ball_percentages,
            "positions": positions,
            "drive_tendencies": {
                "drives_left": drives_left,
                "drives_right": drives_right,
                "left_pct": left_pct,
                "right_pct": round(100.0 - left_pct, 1) if total_drives > 0 else 50.0
            }
        }
