import { HeatCourt, LineChart, Radar } from './charts';
import { chartColor, edgeOn, fmt, inkOn, playerById, teamColor, ZONE_LABELS } from '../lib';

const AXES = [
  ['Top speed', 'top_speed_kmh', (v) => `${fmt(v, 1)} km/h`],
  ['Work rate', 'work_rate_m_per_min', (v) => `${fmt(v, 0)} m/min`],
  ['Hi-int. dist', 'hi_distance_m', (v) => `${fmt(v, 1)} m`],
  ['Paint trips', 'paint_touches', (v) => `${v ?? '–'}`],
  ['Space', 'space_m', (v) => `${fmt(v, 1)} m`],
  ['Ball time', 'possession_s', (v) => `${fmt(v, 1)} s`],
];

/** Each axis is scaled between the lowest and highest player in this clip (not a league rating). */
function radarAxes(match, p) {
  return AXES.map(([label, key, show]) => {
    const vals = match.players.map((q) => q[key]).filter((v) => v != null);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const v = p[key];
    return { label, display: show(v), value: v == null || hi === lo ? (v == null ? 0 : 0.5) : 0.08 + 0.92 * ((v - lo) / (hi - lo)) };
  });
}

export function Jersey({ match, id, team, size = 'md' }) {
  const color = teamColor(match, team);
  const cls = size === 'lg' ? 'w-14 h-16 text-3xl' : 'w-8 h-9 text-base';
  const shape = 'polygon(22% 0, 78% 0, 100% 16%, 90% 30%, 90% 100%, 10% 100%, 10% 30%, 0 16%)';
  const edge = edgeOn(color);
  // The outer shape is the edge colour; the inner one is inset by a pixel and a half.
  return (
    <span className={`${cls} grid shrink-0`} style={{ background: edge === 'transparent' ? color : edge, clipPath: shape }}>
      <span className="grid place-items-center font-display font-800 m-[1.5px]"
            style={{ background: color, color: inkOn(color), clipPath: shape }}>{id}</span>
    </span>
  );
}

export default function PlayerPanel({ match, id, onClose }) {
  const p = playerById(match, id);
  if (!p) return null;
  const color = chartColor(match, p.team);
  const fps = match.source.fps;
  const bands = Object.entries(p.speed_bands_s);
  const bandTotal = bands.reduce((a, [, v]) => a + v, 0) || 1;
  const bandColor = { walk: '#3a3b40', jog: '#7b6a4e', run: '#ffb547', sprint: '#ff6b2c' };

  return (
    <article className="panel p-5 md:p-6">
      <header className="flex items-start gap-4">
        <Jersey match={match} id={p.id} team={p.team} size="lg" />
        <div className="flex-1">
          <p className="kicker">{match.teams[String(p.team)]?.name ?? 'Unknown team'} · tracking ID</p>
          <h3 className="text-4xl mt-1">Player #{p.id}</h3>
          <p className="text-sm text-dim mt-1">
            On screen {fmt(p.seconds_visible, 1)} s · on the mapped court {fmt(p.seconds_mapped, 1)} s
          </p>
        </div>
        <button onClick={onClose} className="chip">Close</button>
      </header>

      <div className="grid md:grid-cols-[300px_1fr] gap-8 mt-6">
        <div>
          <p className="kicker mb-1">Profile in this clip</p>
          <Radar axes={radarAxes(match, p)} color={color} />
          <p className="text-xs text-faint">Each axis runs from the lowest to the highest player in this clip.</p>
        </div>
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            {[['Distance', fmt(p.distance_m, 1), 'm'], ['Top speed', fmt(p.top_speed_kmh, 1), 'km/h'], ['Avg speed', fmt(p.avg_speed_kmh, 1), 'km/h'],
              ['Work rate', fmt(p.work_rate_m_per_min, 0), 'm/min'], ['Fast runs', p.hi_runs, '≥15 km/h'], ['Space', fmt(p.space_m, 1), 'm to opp.']].map(([k, v, u]) => (
              <div key={k} className="bg-raised rounded-sm px-3 py-2.5">
                <div className="kicker text-[11px]">{k}</div>
                <div className="font-display font-700 text-2xl num leading-tight">{v}<span className="text-xs text-dim font-sans font-normal ml-1">{u}</span></div>
              </div>
            ))}
          </div>
          <div>
            <p className="kicker mb-1">Speed through the clip (km/h)</p>
            <LineChart height={140} xMax={match.frames.length / fps}
                       series={[{ name: 'speed', color, points: withGaps(p.speed_series, fps) }]} area />
          </div>
          <div>
            <p className="kicker mb-1.5">Time by speed</p>
            <div className="flex h-3 rounded-sm overflow-hidden bg-raised">
              {bands.map(([k, v]) => <span key={k} style={{ width: `${(100 * v) / bandTotal}%`, background: bandColor[k] }} title={`${k} ${v} s`} />)}
            </div>
            <div className="flex gap-4 text-xs text-dim mt-1.5 num">
              {bands.map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: bandColor[k] }} />{k} {v} s</span>)}
            </div>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-[1.3fr_1fr] gap-8 mt-8">
        <div>
          <p className="kicker mb-1.5">Where #{p.id} was</p>
          <HeatCourt positions={p.positions} />
        </div>
        <div className="space-y-6">
          <div>
            <p className="kicker mb-2">Court zones</p>
            <ul className="space-y-1.5">
              {Object.entries(p.zones_pct).map(([z, v]) => (
                <li key={z} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3 text-sm">
                  <span className="text-dim">{ZONE_LABELS[z] ?? z}</span>
                  <span className="h-2 bg-raised rounded-sm"><span className="block h-full bg-chalk/80 rounded-sm" style={{ width: `${v}%` }} /></span>
                  <span className="num text-right">{Math.round(v)}%</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="kicker mb-2">Closest opponent</p>
            {p.matchup ? (
              <div className="flex items-center gap-3">
                <Jersey match={match} id={p.matchup.opponent} team={p.team === 1 ? 2 : 1} />
                <p className="text-sm">Within 3 m of <b>#{p.matchup.opponent}</b> for {p.matchup.seconds} s,
                  {' '}{p.matchup.avg_distance_m} m apart on average.</p>
              </div>
            ) : <p className="text-sm text-dim">No opponent stayed within 3 m for a full second.</p>}
          </div>
          <div className="text-sm text-dim">
            Ball {fmt(p.possession_s, 1)} s · passes {p.passes_made} made, {p.passes_received} received
            · {p.interceptions} steals · {p.turnovers} turnovers
          </div>
        </div>
      </div>
    </article>
  );
}

/** Speed samples come every few frames; break the line where there is no measurement. */
export function withGaps(series, fps) {
  const out = [];
  for (let i = 0; i < series.length; i++) {
    const [f, v] = series[i];
    if (i && f - series[i - 1][0] > fps / 2) out.push([(series[i - 1][0] + f) / 2 / fps, null]);
    out.push([f / fps, v]);
  }
  return out;
}
