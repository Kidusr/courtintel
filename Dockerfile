FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first for better caching
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the application
COPY . .

# Create necessary directories
RUN mkdir -p input_videos data/matches models

# docker run -v $PWD/models:/app/models -v $PWD/input_videos:/app/input_videos -v $PWD/data:/app/data IMAGE input_videos/clip.mp4
ENTRYPOINT ["python", "main.py"]