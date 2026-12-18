import os
import sys
import pathlib
folder_path = pathlib.Path(__file__).parent.resolve()
sys.path.append(os.path.join(folder_path,"../"))
from utils import measure_distance


class SpeedAndDistanceCalculator():
    def __init__(self, 
                 width_in_pixels,
                 height_in_pixels,
                 width_in_meters,
                 height_in_meters,
                 ):
        
        self.width_in_pixels = width_in_pixels
        self.height_in_pixels= height_in_pixels

        self.width_in_meters = width_in_meters
        self.height_in_meters= height_in_meters

    # Elite basketball players top out around 30-33 km/h; anything above this between
    # two frames is a homography glitch or a tracker ID switch, not real movement.
    MAX_HUMAN_SPEED_MPS = 9.5
    # Frames used for the temporal median that removes per-frame homography jitter.
    SMOOTHING_WINDOW = 9
    MAX_GAP_S = 0.3        # longer gaps in a track are not bridged when measuring distance

    def _smooth_positions(self, tactical_player_positions):
        """Median-filter each player's tactical position over time to remove jitter."""
        import numpy as np
        half = self.SMOOTHING_WINDOW // 2
        n = len(tactical_player_positions)
        smoothed = [dict() for _ in range(n)]
        for frame_number in range(n):
            for player_id in tactical_player_positions[frame_number]:
                window = [tactical_player_positions[f][player_id]
                          for f in range(max(0, frame_number - half), min(n, frame_number + half + 1))
                          if player_id in tactical_player_positions[f]]
                smoothed[frame_number][player_id] = np.median(np.array(window), axis=0).tolist()
        return smoothed

    def calculate_distance(self, tactical_player_positions, fps=30):
        """
        Distance (metres) each player covers between consecutive appearances.

        Positions are median-smoothed first, and steps implying more than
        MAX_HUMAN_SPEED_MPS are discarded (counted as 0) because they come from
        detection/tracking errors rather than the player actually moving.
        """
        positions = self._smooth_positions(tactical_player_positions)
        previous_players_position = {}
        output_distances = []

        for frame_number, tactical_player_position_frame in enumerate(positions):
            output_distances.append({})

            for player_id, current_player_position in tactical_player_position_frame.items():
                if player_id in previous_players_position:
                    previous_frame, previous_position = previous_players_position[player_id]
                    meter_distance = self.calculate_meter_distance(previous_position, current_player_position)
                    elapsed = (frame_number - previous_frame) / fps
                    # Jumps faster than a human can run, or across gaps long enough that the
                    # track may have switched players, are not counted: what happened is unknown.
                    if meter_distance > self.MAX_HUMAN_SPEED_MPS * elapsed or elapsed > self.MAX_GAP_S:
                        meter_distance = 0.0
                    output_distances[frame_number][player_id] = meter_distance

                previous_players_position[player_id] = (frame_number, current_player_position)

        return output_distances

    def calculate_meter_distance(self,previous_pixel_position, current_pixel_position):
         """Convert two tactical-view pixel positions to metres and return the distance between them."""
         previous_pixel_x, previous_pixel_y = previous_pixel_position
         current_pixel_x, current_pixel_y = current_pixel_position

         previous_meter_x = previous_pixel_x * self.width_in_meters / self.width_in_pixels
         previous_meter_y = previous_pixel_y * self.height_in_meters / self.height_in_pixels

         current_meter_x = current_pixel_x * self.width_in_meters / self.width_in_pixels
         current_meter_y = current_pixel_y * self.height_in_meters / self.height_in_pixels

         return measure_distance((current_meter_x,current_meter_y),
                                 (previous_meter_x,previous_meter_y))

    def calculate_speed(self, distances, fps=30):
        """
        Calculate player speeds based on distances covered over the last 5 frames.
        
        Args:
            distances (list): List of dictionaries containing distance per player per frame,
                            as output by calculate_distance method.
            fps (float): Frames per second of the video, used to calculate elapsed time.
            
        Returns:
            list: List of dictionaries where each dictionary maps player_id to their
                speed in km/h at that frame.
        """
        speeds = []
        window_size = 5  # Look at last 5 frames for speed calculation
        
        # Calculate speed for each frame and player
        for frame_idx in range(len(distances)):
            speeds.append({})
            # For each player in current frame
            for player_id in distances[frame_idx].keys():
                # Look back window_size frames or fewer if at the beginning
                start_frame = max(0, frame_idx - (window_size * 3) + 1)
                
                total_distance = 0
                frames_present = 0
                last_frame_present = None
                first_frame_present = None
                
                # Calculate total distance in the window
                for i in range(start_frame, frame_idx + 1):
                    if player_id in distances[i]:
                        if first_frame_present is None:
                            first_frame_present = i
                        if last_frame_present is not None:
                            total_distance += distances[i][player_id]
                            frames_present += 1
                        last_frame_present = i
                
                # Speed is only reported with enough recent observations; otherwise the
                # player is left out of this frame ("unknown"), not reported as standing still.
                time_in_seconds = (frame_idx - first_frame_present) / fps if first_frame_present is not None else 0
                if frames_present >= window_size and time_in_seconds > 0:
                    speeds[frame_idx][player_id] = (total_distance / 1000) / (time_in_seconds / 3600)
        
        return speeds