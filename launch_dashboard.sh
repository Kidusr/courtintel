#!/bin/bash
# Analyst dashboard (Streamlit): upload clips, compare teams and players.
cd "$(dirname "$0")"
python3 -m streamlit run dashboard/app.py --server.port 8501
