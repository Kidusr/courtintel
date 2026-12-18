"""
Analyse a basketball clip.

    python main.py input_videos/superliga_broadcast.mp4 --title "Superliga, 2nd quarter"

Same as `python -m pipeline.run`. Results go to data/matches/<clip>/ and are picked up by
the Streamlit dashboard (dashboard/app.py) and the React film room (frontend/).
"""
from pipeline.run import main

if __name__ == "__main__":
    main()
