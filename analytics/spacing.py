import numpy as np
from scipy.spatial import ConvexHull, distance_matrix

class SpacingAnalyzer:
    """
    Analyzes court spacing, convex hull area, team spread, and spacing violations
    for both offensive and defensive teams using 2D tactical court coordinates.
    """
    def __init__(self, actual_width=28.0, actual_height=15.0):
        self.actual_width = actual_width
        self.actual_height = actual_height
        # Spacing violation threshold: 2.5m (players cramping each other)
        self.crowding_threshold_m = 2.5

    def compute_frame_spacing(self, player_positions_m, team_assignments, ball_carrier_id=None):
        """
        Calculates spacing metrics for a single frame.

        Args:
            player_positions_m (dict): {player_id: (x_meters, y_meters)}
            team_assignments (dict): {player_id: team_id}
            ball_carrier_id: player_id currently in possession of the ball (or None)

        Returns:
            dict: Spacing statistics for Team 1 and Team 2
        """
        metrics = {
            1: {"hull_area_m2": 0.0, "team_spread_m": 0.0, "crowding_pairs": 0, "player_count": 0},
            2: {"hull_area_m2": 0.0, "team_spread_m": 0.0, "crowding_pairs": 0, "player_count": 0},
            "offensive_team": None
        }

        # Identify offensive team if ball carrier is known
        if ball_carrier_id is not None and ball_carrier_id in team_assignments:
            metrics["offensive_team"] = team_assignments[ball_carrier_id]

        for team_id in [1, 2]:
            team_coords = [
                pos for pid, pos in player_positions_m.items()
                if team_assignments.get(pid) == team_id
            ]
            metrics[team_id]["player_count"] = len(team_coords)

            if len(team_coords) >= 3:
                pts = np.array(team_coords)
                try:
                    hull = ConvexHull(pts)
                    metrics[team_id]["hull_area_m2"] = float(round(hull.volume, 2))
                except Exception:
                    metrics[team_id]["hull_area_m2"] = 0.0
                
                # Team spread (average distance to team centroid)
                centroid = np.mean(pts, axis=0)
                spread = np.mean(np.linalg.norm(pts - centroid, axis=1))
                metrics[team_id]["team_spread_m"] = float(round(spread, 2))

                # Check crowding / spacing violations
                dist_mat = distance_matrix(pts, pts)
                np.fill_diagonal(dist_mat, np.inf)
                crowding_count = np.sum(dist_mat < self.crowding_threshold_m) // 2
                metrics[team_id]["crowding_pairs"] = int(crowding_count)

            elif len(team_coords) == 2:
                pts = np.array(team_coords)
                dist = np.linalg.norm(pts[0] - pts[1])
                metrics[team_id]["team_spread_m"] = float(round(dist / 2.0, 2))
                metrics[team_id]["crowding_pairs"] = 1 if dist < self.crowding_threshold_m else 0

        return metrics

    def analyze_match_spacing(self, tactical_player_positions, player_assignments, ball_acquisition):
        """
        Analyzes spacing across the entire match timeline.

        Returns:
            dict: Timeline of spacing metrics and aggregate averages per team
        """
        timeline = []
        team_hull_history = {1: [], 2: []}
        offensive_hull_history = []

        for frame_idx, frame_positions in enumerate(tactical_player_positions):
            assignment = player_assignments[frame_idx] if frame_idx < len(player_assignments) else {}
            ball_holder = ball_acquisition[frame_idx] if frame_idx < len(ball_acquisition) else -1
            holder_id = ball_holder if ball_holder != -1 else None

            frame_metrics = self.compute_frame_spacing(frame_positions, assignment, holder_id)
            timeline.append(frame_metrics)

            for tid in [1, 2]:
                if frame_metrics[tid]["player_count"] >= 3:
                    team_hull_history[tid].append(frame_metrics[tid]["hull_area_m2"])

            off_team = frame_metrics["offensive_team"]
            if off_team in [1, 2] and frame_metrics[off_team]["player_count"] >= 3:
                offensive_hull_history.append(frame_metrics[off_team]["hull_area_m2"])

        summary = {
            "team_1_avg_hull_m2": float(round(np.mean(team_hull_history[1]), 2)) if team_hull_history[1] else 0.0,
            "team_2_avg_hull_m2": float(round(np.mean(team_hull_history[2]), 2)) if team_hull_history[2] else 0.0,
            "avg_offensive_spacing_m2": float(round(np.mean(offensive_hull_history), 2)) if offensive_hull_history else 0.0,
            "timeline": timeline
        }
        return summary
