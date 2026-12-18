import { useMemo, useState } from 'react';
import Court from '../../components/Court';
import { Jersey } from '../../components/PlayerPanel';
import { fmt, inkOn, teamColor } from '../../lib';

/** Every per-player number the views can rank, compare or chart. */
export const METRICS = [
  { key: 'distance_m', label: 'Distance', unit: 'm', d: 1 },
  { key: 'top_speed_kmh', label: 'Top speed', unit: 'km/h', d: 1 },
  { key: 'avg_speed_kmh', label: 'Avg speed', unit: 'km/h', d: 1 },
  { key: 'work_rate_m_per_min', label: 'Work rate', unit: 'm/min', d: 0 },
  { key: 'bursts', label: 'Bursts', unit: '', d: 0 },
  { key: 'hi_distance_m', label: 'Fast running', unit: 'm', d: 1 },
  { key: 'paint_touches', label: 'Paint trips', unit: '', d: 0 },
  { key: 'space_owned_m2', label: 'Court owned', unit: 'm²', d: 0 },
  { key: 'space_m', label: 'Space', unit: 'm', d: 1 },
  { key: 'possession_s', label: 'Ball time', unit: 's', d: 1 },
  { key: 'ball_touches', label: 'Touches', unit: '', d: 0 },
  { key: 'passes_made', label: 'Passes', unit: '', d: 0 },
  { key: 'interceptions', label: 'Steals', unit: '', d: 0 },
];
export const metric = (key) => METRICS.find((m) => m.key === key);

/** Profile axes used by radars and scouting cards. */
export const PROFILE = ['top_speed_kmh', 'work_rate_m_per_min', 'bursts', 'paint_touches', 'space_owned_m2', 'possession_s'];

/** 1 = best in the clip; null when the player has no value. */
export function rankOf(match, key, p) {
  const v = p[key];
  if (v == null) return null;
  return 1 + match.players.filter((q) => q[key] != null && q[key] > v).length;
}

/** True when nobody else in the clip has the same value (so "first" really means alone at the top). */
export const unique = (match, key, p) => match.players.filter((q) => q[key] === p[key]).length === 1;

export const countWith = (match, key) => match.players.filter((q) => q[key] != null).length;

/** 0–1 position between the lowest and highest player in this clip. */
export function scaled(match, key, v) {
  const vals = match.players.map((q) => q[key]).filter((x) => x != null);
  if (v == null || !vals.length) return 0;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  return hi === lo ? 0.5 : 0.08 + 0.92 * ((v - lo) / (hi - lo));
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function Section({ kicker, title, children, aside }) {
  return (
    <section className="pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4 border-b border-line pb-3">
        <div>
          <p className="kicker text-ball">{kicker}</p>
          <h2 className="text-[34px] mt-1">{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

const COLS = [
  ['id', 'Player'], ['seconds_visible', 'On scr. s'], ['distance_m', 'Dist m'], ['top_speed_kmh', 'Top km/h'],
  ['work_rate_m_per_min', 'm/min'], ['bursts', 'Bursts'], ['paint_touches', 'Paint'], ['space_owned_m2', 'Owned m²'],
  ['space_m', 'Space m'], ['possession_s', 'Ball s'], ['ball_touches', 'Touch'], ['passes_made', 'Pass'], ['interceptions', 'Stl'],
];

export function BoxScore({ match, selected, onSelect }) {
  const [sort, setSort] = useState(['distance_m', -1]);
  const rows = [...match.players].sort((a, b) => ((a[sort[0]] ?? -1) - (b[sort[0]] ?? -1)) * sort[1]);
  const maxDist = Math.max(1, ...match.players.map((p) => p.distance_m));
  const csv = () => {
    const keys = COLS.map(([k]) => k);
    const text = [['team', ...keys].join(','), ...match.players.map((p) => [p.team, ...keys.map((k) => p[k] ?? '')].join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = `${match.id}-players.csv`;
    a.click();
  };
  return (
    <div>
      <div className="overflow-x-auto panel">
        <table className="w-full text-sm num">
          <thead>
            <tr className="text-left border-b border-line">
              {COLS.map(([k, label]) => (
                <th key={k} className={`px-3 py-2.5 font-display uppercase font-600 tracking-[0.08em] text-[12px] whitespace-nowrap ${k === 'id' ? '' : 'text-right'}`}>
                  <button onClick={() => setSort(([s, d]) => [k, s === k ? -d : -1])} className={sort[0] === k ? 'text-led' : 'text-dim hover:text-chalk'}>
                    {label}{sort[0] === k ? (sort[1] < 0 ? ' ↓' : ' ↑') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} onClick={() => onSelect?.(p.id)}
                  className={`border-b border-line/60 transition-colors ${onSelect ? 'cursor-pointer' : ''} ${p.id === selected ? 'bg-led/10' : 'hover:bg-raised'}`}>
                <td className="px-3 py-2"><Jersey match={match} id={p.id} team={p.team} /></td>
                <td className="px-3 text-right">{fmt(p.seconds_visible, 1)}</td>
                <td className="px-3 text-right">
                  <span className="inline-flex items-center gap-2">
                    <span className="w-14 h-1.5 bg-raised rounded-full overflow-hidden"><span className="block h-full bg-ball" style={{ width: `${(100 * p.distance_m) / maxDist}%` }} /></span>
                    {fmt(p.distance_m, 1)}
                  </span>
                </td>
                <td className="px-3 text-right">{fmt(p.top_speed_kmh, 1)}</td>
                <td className="px-3 text-right">{fmt(p.work_rate_m_per_min, 0)}</td>
                <td className="px-3 text-right">{p.bursts ?? '–'}</td>
                <td className="px-3 text-right">{p.paint_touches}</td>
                <td className="px-3 text-right">{fmt(p.space_owned_m2, 0)}</td>
                <td className="px-3 text-right">{fmt(p.space_m, 1)}</td>
                <td className="px-3 text-right">{fmt(p.possession_s, 1)}</td>
                <td className="px-3 text-right">{p.ball_touches ?? 0}</td>
                <td className="px-3 text-right">{p.passes_made}</td>
                <td className="px-3 text-right">{p.interceptions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between items-center mt-2">
        <p className="text-xs text-faint">IDs are tracking IDs, not jersey numbers. Owned: average court area closest to the player.</p>
        <button className="chip" onClick={csv}>Download CSV</button>
      </div>
    </div>
  );
}

/** Each player's average spot; dashed lines to their closest opponent, arrows for passes. */
export function AverageCourt({ match, mode = 'matchups' }) {
  const avg = useMemo(() => Object.fromEntries(match.players.filter((p) => p.positions.length).map((p) => {
    const n = p.positions.length;
    return [p.id, [p.positions.reduce((a, q) => a + q[0], 0) / n, p.positions.reduce((a, q) => a + q[1], 0) / n, p.team]];
  })), [match]);
  const links = {};
  if (mode === 'passes') {
    for (const e of match.events.filter((x) => x.type === 'pass')) {
      const k = `${e.from}-${e.to}`;
      links[k] = (links[k] ?? 0) + 1;
    }
  }
  return (
    <Court title={mode === 'passes' ? 'Pass network' : 'Average positions and matchups'}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#14120f" />
        </marker>
      </defs>
      {mode === 'matchups' && match.players.map((p) => p.matchup && avg[p.id] && avg[p.matchup.opponent] && (
        <line key={p.id} x1={avg[p.id][0]} y1={avg[p.id][1]} x2={avg[p.matchup.opponent][0]} y2={avg[p.matchup.opponent][1]}
              stroke="#14120f" strokeWidth={0.09} strokeDasharray="0.2 0.15" />
      ))}
      {Object.entries(links).map(([k, count]) => {
        const [a, b] = k.split('-').map(Number);
        if (!avg[a] || !avg[b]) return null;
        return <line key={k} x1={avg[a][0]} y1={avg[a][1]} x2={avg[b][0]} y2={avg[b][1]} stroke="#14120f"
                     strokeWidth={0.08 + 0.06 * count} markerEnd="url(#arrow)" />;
      })}
      {Object.entries(avg).map(([id, [x, y, t]]) => (
        <g key={id}>
          <circle cx={x} cy={y} r={0.62} fill={teamColor(match, t)} stroke="#14120f" strokeWidth={0.07} />
          <text x={x} y={y + 0.22} fontSize={0.62} textAnchor="middle" fontWeight={800} className="font-display" fill={inkOn(teamColor(match, t))}>{id}</text>
        </g>
      ))}
    </Court>
  );
}

/** Pick a player from jerseys grouped by team. */
export function PlayerPicker({ match, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-6">
      {['1', '2'].map((t) => (
        <div key={t}>
          <p className="kicker text-[11px] mb-1.5">{match.teams[t]?.name}</p>
          <div className="flex flex-wrap gap-1.5">
            {match.players.filter((p) => String(p.team) === t).map((p) => (
              <button key={p.id} onClick={() => onChange(p.id)} title={`#${p.id}`}
                      className={`rounded-sm p-0.5 transition ${value === p.id ? 'ring-2 ring-led' : 'opacity-75 hover:opacity-100'}`}>
                <Jersey match={match} id={p.id} team={p.team} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
