import Court from './Court';
import { chartColor, hull, inkOn, teamColor } from '../lib';

const TRAIL_FRAMES = 24;
const BALL_TRAIL_FRAMES = 30;
const GRID = [];
for (let y = 0.5; y < 15; y += 1) for (let x = 0.5; x < 28; x += 1) GRID.push([x, y]);

/** Each 1 m square goes to the nearest player; tinted by team. Same rule as the pipeline's court control. */
function ControlLayer({ match, players }) {
  const n1 = players.filter((p) => p[3] === 1).length;
  const n2 = players.filter((p) => p[3] === 2).length;
  if (n1 < 3 || n2 < 3) return null;
  return GRID.map(([x, y]) => {
    let best = null;
    let bd = Infinity;
    for (const p of players) {
      const d = (p[1] - x) ** 2 + (p[2] - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return <rect key={`${x},${y}`} x={x - 0.5} y={y - 0.5} width={1} height={1} fill={chartColor(match, best[3])} fillOpacity={0.3} />;
  });
}

/** The court at the current video frame: players, the ball and optional analysis layers. */
export default function LiveCourt({ match, frame, selected, onSelect, layers }) {
  const f = match.frames[frame] ?? { p: [], h: -1, b: null };
  const players = f.p.filter((p) => p[3] === 1 || p[3] === 2);
  const byTeam = { 1: [], 2: [] };
  for (const [, x, y, t] of players) byTeam[t].push([x, y]);

  const trails = {};
  if (layers.trails) {
    for (let g = Math.max(0, frame - TRAIL_FRAMES); g <= frame; g++) {
      for (const [id, x, y] of match.frames[g]?.p ?? []) (trails[id] ??= []).push([x, y]);
    }
  }

  // Ball trail: unbroken runs of known positions over the last second.
  const ballRuns = [];
  let run = [];
  for (let g = Math.max(0, frame - BALL_TRAIL_FRAMES); g <= frame; g++) {
    const b = match.frames[g]?.b;
    if (b) run.push(b);
    else if (run.length) { ballRuns.push(run); run = []; }
  }
  if (run.length) ballRuns.push(run);

  const pairs = [];
  if (layers.matchups) {
    for (const [id, x, y, t] of players) {
      if (t !== 1) continue;
      let best = null;
      for (const [oid, ox, oy, ot] of players) {
        if (ot !== 2) continue;
        const d = Math.hypot(x - ox, y - oy);
        if (d <= 3 && (!best || d < best.d)) best = { oid, ox, oy, d };
      }
      if (best) pairs.push({ id, x, y, ...best });
    }
  }

  const ball = f.b;
  return (
    <Court title="Players and ball at the current frame" className="w-full">
      {layers.control && <ControlLayer match={match} players={players} />}
      {layers.shape && [1, 2].map((t) => byTeam[t].length >= 3 && (
        <polygon key={t} points={hull(byTeam[t]).map((p) => p.join(',')).join(' ')}
                 fill={teamColor(match, t)} fillOpacity={0.22} stroke={teamColor(match, t)} strokeWidth={0.08} strokeLinejoin="round" />
      ))}
      {layers.trails && Object.entries(trails).map(([id, pts]) => pts.length > 1 && (
        <polyline key={id} points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#14120f"
                  strokeOpacity={0.45} strokeWidth={0.12} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {pairs.map((p) => (
        <g key={`${p.id}-${p.oid}`}>
          <line x1={p.x} y1={p.y} x2={p.ox} y2={p.oy} stroke="#14120f" strokeWidth={0.07} strokeDasharray="0.18 0.14" />
          <text x={(p.x + p.ox) / 2} y={(p.y + p.oy) / 2 - 0.25} fontSize={0.48} textAnchor="middle"
                className="font-display" fontWeight={700} fill="#14120f">{p.d.toFixed(1)}m</text>
        </g>
      ))}
      {ballRuns.map((r, i) => r.length > 1 && (
        <polyline key={i} points={r.map((b) => `${b[0]},${b[1]}`).join(' ')} fill="none" stroke="#ff6b2c"
                  strokeOpacity={0.75} strokeWidth={0.1} strokeDasharray={r.some((b) => b[2] === 2) ? '0.25 0.15' : undefined}
                  strokeLinecap="round" />
      ))}
      {players.map(([id, x, y, t, kmh]) => {
        const color = teamColor(match, t);
        return (
          <g key={id} onClick={() => onSelect?.(id)} className="cursor-pointer">
            {id === f.h && <circle cx={x} cy={y} r={0.95} fill="none" stroke="#ff6b2c" strokeWidth={0.16} />}
            {id === selected && <circle cx={x} cy={y} r={1.15} fill="none" stroke="#ffb547" strokeWidth={0.1} strokeDasharray="0.3 0.18" />}
            <circle cx={x} cy={y} r={0.62} fill={color} stroke="#14120f" strokeWidth={0.07} />
            <text x={x} y={y + 0.22} fontSize={0.62} textAnchor="middle" fontWeight={800}
                  className="font-display select-none" fill={inkOn(color)}>{id}</text>
            {id === selected && kmh != null && (
              <g pointerEvents="none">
                <rect x={x - 1.35} y={y - 2.15} width={2.7} height={0.85} rx={0.15} fill="#14120f" fillOpacity={0.85} />
                <text x={x} y={y - 1.52} fontSize={0.6} textAnchor="middle" fontWeight={700} className="font-display" fill="#ffb547">{kmh.toFixed(1)} km/h</text>
              </g>
            )}
          </g>
        );
      })}
      {ball && (
        <g pointerEvents="none">
          <circle cx={ball[0] + (ball[2] === 0 ? 0.55 : 0)} cy={ball[1] - (ball[2] === 0 ? 0.55 : 0)} r={0.36}
                  fill={ball[2] === 2 ? 'none' : '#ff6b2c'} stroke={ball[2] === 2 ? '#ff6b2c' : '#14120f'}
                  strokeWidth={ball[2] === 2 ? 0.12 : 0.06} strokeDasharray={ball[2] === 2 ? '0.2 0.12' : undefined} />
        </g>
      )}
      {!f.p.length && (
        <text x={14} y={7.9} textAnchor="middle" fontSize={0.9} className="font-display uppercase"
              fill="#14120f" fillOpacity={0.75} fontWeight={700} letterSpacing={0.1}>Court not located in this frame</text>
      )}
    </Court>
  );
}

export function BallLegend() {
  return (
    <span className="flex items-center gap-3 text-xs text-faint">
      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-ball" />ball (held / passing)</span>
      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full border border-dashed border-ball" />estimated from video</span>
    </span>
  );
}
