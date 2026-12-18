"""Split tracked players into two teams by jersey colour (K-Means in Lab colour space)."""
import cv2
import numpy as np


def lab_to_hex(lab, vivid=True):
    """
    Hex colour for a Lab cluster centre. Medians over jersey crops come out greyish (shading,
    skin, floor), so for display the colour is pushed apart: light kits brighter, dark kits
    darker, and saturation increased, keeping the hue.
    """
    lab = np.clip(np.asarray(lab, dtype=np.float32), 0, 255).astype(np.uint8).reshape(1, 1, 3)
    bgr = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
    if vivid:
        h, s, v = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)[0, 0].astype(float)
        s = min(255, s * 1.6) if s > 70 else s * 0.4   # near-neutral kits (white, black, grey) stay neutral
        v = max(v, 240) if v > 140 else (min(v, 90) if s < 70 else max(v, 150))  # dark but coloured kits keep their colour
        bgr = cv2.cvtColor(np.array([[[h, s, v]]], np.uint8), cv2.COLOR_HSV2BGR)
    b, g, r = bgr[0, 0]
    return f"#{r:02x}{g:02x}{b:02x}"


def assign_teams(color_samples, max_samples_per_track=12, seed=0):
    """
    color_samples: {track_id: [Lab colour, ...]} gathered over the whole clip.

    Returns (team_of, teams):
      team_of: {track_id: 1 or 2}; Team 1 is the lighter jersey.
      teams:   {1: {"color": "#rrggbb", "agreement": 0-1}, 2: {...}}, where agreement is the
               average share of a track's samples that fall in its assigned cluster.
    """
    from sklearn.cluster import KMeans

    rng = np.random.default_rng(seed)
    X, owner = [], []
    for tid, samples in color_samples.items():
        samples = [s for s in samples if not np.any(np.isnan(s))]
        if len(samples) > max_samples_per_track:
            samples = [samples[i] for i in sorted(rng.choice(len(samples), max_samples_per_track, replace=False))]
        X.extend(samples)
        owner.extend([tid] * len(samples))
    if len(set(owner)) < 2:
        return {}, {}

    km = KMeans(n_clusters=2, random_state=seed, n_init=10).fit(np.array(X))
    lighter = int(np.argmax(km.cluster_centers_[:, 0]))
    to_team = {lighter: 1, 1 - lighter: 2}

    votes = {}
    for tid, label in zip(owner, km.labels_):
        votes.setdefault(tid, [0, 0])[int(label)] += 1
    team_of, agreement = {}, {1: [], 2: []}
    for tid, v in votes.items():
        label = int(np.argmax(v))
        team_of[tid] = to_team[label]
        agreement[to_team[label]].append(v[label] / sum(v))

    # Display colour: the brighter half of the cluster's samples. In dim footage the cluster mean
    # of a yellow kit is olive-brown; its lit side is what a viewer recognises.
    X = np.array(X)
    display = {}
    for k in (0, 1):
        members = X[km.labels_ == k]
        bright = members[members[:, 0] >= np.median(members[:, 0])]
        display[k] = np.median(bright, axis=0)
    teams = {to_team[k]: {"color": lab_to_hex(display[k]),
                          "agreement": round(float(np.mean(agreement[to_team[k]])), 3) if agreement[to_team[k]] else 0.0}
             for k in (0, 1)}
    return team_of, teams
