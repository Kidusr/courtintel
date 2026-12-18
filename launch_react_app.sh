#!/bin/bash
# Film room (React): video, court map and timeline in sync. Reads data/matches/.
cd "$(dirname "$0")/frontend"
[ -d node_modules ] || npm install
npm run dev -- --port 3000
