"""Download the three trained models into models/.

The weights are too large for a git repository (GitHub rejects files over 100 MB), so they are
published as assets of the repository's "models-v1" GitHub Release. Set COURTINTEL_MODELS_URL
to download from somewhere else, or set it to an empty string to use the Google Drive mirror.
"""
import os
import sys
import urllib.request

RELEASE_URL = os.environ.get("COURTINTEL_MODELS_URL",
                             "https://github.com/Kidusr/courtintel/releases/download/models-v1")

MODELS = [
    # (file name, Google Drive id used as a fallback)
    ("court_keypoint_detector.pt", "1nGoG-pUkSg4bWAUIeQ8aN6n7O1fOkXU0"),
    ("player_detector.pt", "1fVBLZtPy9Yu6Tf186oS4siotkioHBLHy"),
    ("ball_detector_model.pt", "1KejdrcEnto2AKjdgdo1U1syr5gODp6EL"),
]
MIN_BYTES = 1_000_000


def _progress(name):
    def hook(blocks, block_size, total):
        if total > 0:
            done = min(100, blocks * block_size * 100 // total)
            sys.stdout.write(f"\r  {name}: {done}%")
            sys.stdout.flush()
    return hook


def download(name, drive_id):
    path = os.path.join("models", name)
    if os.path.exists(path) and os.path.getsize(path) > MIN_BYTES:
        print(f"Skipping {path} (already present)")
        return True
    tmp = path + ".part"
    try:
        if RELEASE_URL:
            urllib.request.urlretrieve(f"{RELEASE_URL.rstrip('/')}/{name}", tmp, _progress(name))
            print()
        else:
            import gdown
            gdown.download(id=drive_id, output=tmp, quiet=False)
        os.replace(tmp, path)
        print(f"Downloaded {path}")
        return True
    except Exception as e:  # keep going so one failure doesn't block the others
        if os.path.exists(tmp):
            os.remove(tmp)
        print(f"\nFailed to download {path}: {e}")
        return False


if __name__ == "__main__":
    os.makedirs("models", exist_ok=True)
    ok = all([download(name, drive_id) for name, drive_id in MODELS])
    sys.exit(0 if ok else 1)
