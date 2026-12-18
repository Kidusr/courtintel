// Running totals for every frame, so the stats on screen describe the clip up to the frame being shown.
// Everything is precomputed once per match; looking up a frame is O(1).

const cache = new WeakMap();

function build(match) {
  const n = match.frames.length;
  const fps = match.source.fps;
  const held = { 1: new Float32Array(n), 2: new Float32Array(n) };
  const dist = { 1: new Float32Array(n), 2: new Float32Array(n) };
  const last = new Map(); // player id -> [team, distance so far]
  let h1 = 0;
  let h2 = 0;
  for (let f = 0; f < n; f++) {
    const pt = match.series.possession_team[f];
    if (pt === 1) h1 += 1;
    else if (pt === 2) h2 += 1;
    held[1][f] = h1 / fps;
    held[2][f] = h2 / fps;
    for (const q of match.frames[f].p) {
      if (q[5] != null) last.set(q[0], [q[3], q[5]]);
    }
    let d1 = 0;
    let d2 = 0;
    for (const [team, d] of last.values()) {
      if (team === 1) d1 += d;
      else if (team === 2) d2 += d;
    }
    dist[1][f] = d1;
    dist[2][f] = d2;
  }
  // Distance so far per player, carried forward through frames where the player isn't mapped.
  const playerDist = new Map();
  for (const p of match.players) playerDist.set(p.id, new Float32Array(n));
  const run = new Map();
  for (let f = 0; f < n; f++) {
    for (const q of match.frames[f].p) if (q[5] != null) run.set(q[0], q[5]);
    for (const [id, arr] of playerDist) arr[f] = run.get(id) ?? 0;
  }
  return { held, dist, playerDist, hasRunning: match.frames.some((fr) => fr.p.some((q) => q.length >= 6)) };
}

function pre(match) {
  if (!cache.has(match)) cache.set(match, build(match));
  return cache.get(match);
}

/** Team numbers up to and including frame f. */
export function teamSoFar(match, team, f) {
  const P = pre(match);
  const t = Number(team);
  const evts = match.events.filter((e) => e.frame <= f);
  const fromTeam = (e) => (e.team ?? match.players.find((p) => p.id === e.to)?.team) === t;
  const ctl = match.series.court_control_pct?.[team]?.[f];
  const heldS = P.held[t][f];
  const other = P.held[t === 1 ? 2 : 1][f];
  return {
    heldS,
    possessionPct: heldS + other >= 2 ? (100 * heldS) / (heldS + other) : null,
    passes: evts.filter((e) => e.type === 'pass' && fromTeam(e)).length,
    steals: evts.filter((e) => e.type === 'interception' && fromTeam(e)).length,
    distance: P.hasRunning ? P.dist[t][f] : null,
    control: ctl ?? null,
  };
}

/** One player at frame f: on-court entry (or null), current speed, distance so far. */
export function playerNow(match, id, f) {
  const P = pre(match);
  const q = match.frames[f]?.p.find((x) => x[0] === id) ?? null;
  return {
    mapped: Boolean(q),
    speed: q?.[4] ?? null,
    distance: P.hasRunning ? (P.playerDist.get(id)?.[f] ?? 0) : null,
  };
}

export const hasLiveStats = (match) => pre(match).hasRunning;
