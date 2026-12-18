import { useState } from 'react';
import { BarList, MultiRadar } from '../../components/charts';
import { Jersey } from '../../components/PlayerPanel';
import { chartColor, fmt, playerById } from '../../lib';
import { BoxScore, countWith, unique, METRICS, metric, ordinal, PROFILE, rankOf, scaled, Section } from './shared';

const BOARD = ['distance_m', 'top_speed_kmh', 'work_rate_m_per_min', 'bursts', 'paint_touches', 'space_owned_m2', 'space_m', 'possession_s'];

/** The player's two best measures in this clip: top third, and not a value most players share. */
function strengths(match, p) {
  return PROFILE.map((k) => ({ k, r: rankOf(match, k, p), n: countWith(match, k) }))
    .filter((s) => s.r != null && s.n >= 3 && p[s.k] > 0 && s.r <= Math.ceil(s.n / 3))
    // a value shared by most of the clip (e.g. everyone made one burst) is not a strength
    .filter((s) => match.players.filter((q) => q[s.k] === p[s.k]).length <= Math.max(1, Math.floor(s.n / 3)))
    .sort((x, y) => x.r / x.n - y.r / y.n)
    .slice(0, 2);
}

function ScoutCard({ match, p, onCompare, onProfile, active }) {
  const top = strengths(match, p);
  return (
    <article className={`panel p-4 flex flex-col gap-3 ${active ? 'border-led' : ''}`}>
      <div className="flex items-start gap-3">
        <Jersey match={match} id={p.id} team={p.team} />
        <div className="flex-1 min-w-0">
          <div className="font-display uppercase font-800 text-2xl leading-none">#{p.id}</div>
          <div className="text-xs text-dim">{match.teams[String(p.team)]?.name}</div>
        </div>
        <span className="text-xs text-dim num whitespace-nowrap">{fmt(p.seconds_visible, 1)} s on screen</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {['distance_m', 'top_speed_kmh', 'bursts'].map((k) => (
          <div key={k} className="bg-raised rounded-sm py-1.5">
            <div className="font-display font-700 text-xl num leading-tight">{fmt(p[k], metric(k).d)}</div>
            <div className="text-[10px] text-dim uppercase tracking-wider">{metric(k).label}</div>
          </div>
        ))}
      </div>
      <div className="text-sm min-h-[2.6rem]">
        {top.length ? top.map((s) => (
          <div key={s.k} className="flex justify-between"><span className="text-led">{metric(s.k).label}</span><span className="text-dim num">{s.r === 1 && !unique(match, s.k, p) ? 'T-1st' : ordinal(s.r)} of {s.n}</span></div>
        )) : <span className="text-dim">No standout measure in this clip.</span>}
      </div>
      <div className="flex gap-2 mt-auto">
        <button className="chip flex-1" onClick={() => onCompare(p.id)}>Compare</button>
        <button className="chip flex-1" onClick={() => onProfile(p.id)}>Player view</button>
      </div>
    </article>
  );
}

export default function ScoutView({ match, selected, onProfile }) {
  const [board, setBoard] = useState('distance_m');
  const byDist = [...match.players].sort((x, y) => y.distance_m - x.distance_m);
  const [pair, setPair] = useState(() => [selected ?? byDist[0]?.id, byDist.find((p) => p.id !== (selected ?? byDist[0]?.id))?.id]);
  const A = playerById(match, pair[0]);
  const B = playerById(match, pair[1]);
  const m = metric(board);
  const ranked = match.players.filter((p) => p[board] != null).sort((x, y) => y[board] - x[board]);
  // Compare: clicking a card replaces whichever side wasn't changed last.
  const [slot, setSlot] = useState(1);
  const compare = (id) => {
    setPair((cur) => (slot === 0 ? [id, cur[1]] : [cur[0], id]));
    setSlot((s) => 1 - s);
    document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const colorA = A ? chartColor(match, A.team) : '#ffb547';
  const colorB = '#efeae0';

  return (
    <div>
      <Section kicker="Rankings" title="Leaderboards"
>
        <div className="flex flex-wrap gap-1.5 mb-4">
          {BOARD.map((k) => (
            <button key={k} onClick={() => setBoard(k)} className={`chip ${board === k ? 'chip-on' : ''}`}>{metric(k).label}</button>
          ))}
        </div>
        <div className="panel p-5">
          <BarList rows={ranked.map((p) => ({ key: p.id, label: `#${p.id}`, value: p[board], color: chartColor(match, p.team) }))}
                   unit={m.unit} digits={m.d} onSelect={compare} selected={pair[0]} />
        </div>
      </Section>

      <Section kicker="Side by side" title="Compare two players">
        <div id="compare" className="grid lg:grid-cols-[340px_1fr] gap-6 scroll-mt-4">
          <div className="panel p-5 flex flex-col items-center">
            <div className="flex gap-3 self-stretch">
              {[0, 1].map((i) => (
                <label key={i} className="flex-1">
                  <span className="kicker text-[11px] flex items-center gap-1.5">
                    <span className="w-3 h-0.5" style={{ background: i === 0 ? colorA : colorB, borderTop: i === 1 ? '2px dashed' : undefined }} />
                    Player {i === 0 ? 'A' : 'B'}
                  </span>
                  <select value={pair[i] ?? ''} onChange={(e) => setPair((cur) => (i === 0 ? [Number(e.target.value), cur[1]] : [cur[0], Number(e.target.value)]))}
                          className="w-full mt-1 bg-raised border border-line rounded-sm px-2 py-1.5 text-sm">
                    {match.players.map((p) => <option key={p.id} value={p.id}>#{p.id} · {match.teams[String(p.team)]?.name}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {A && B && (
              <MultiRadar labels={PROFILE.map((k) => metric(k).label)} series={[
                { name: 'A', color: colorA, values: PROFILE.map((k) => scaled(match, k, A[k])) },
                { name: 'B', color: colorB, values: PROFILE.map((k) => scaled(match, k, B[k])) },
              ]} />
            )}
          </div>
          {A && B && (
            <div className="panel p-5">
              <div className="grid grid-cols-[1fr_9rem_1fr] items-center mb-3">
                <div className="flex items-center gap-2"><Jersey match={match} id={A.id} team={A.team} /></div>
                <span />
                <div className="flex items-center gap-2 justify-end"><Jersey match={match} id={B.id} team={B.team} /></div>
              </div>
              <ul className="space-y-2">
                {METRICS.map(({ key, label, d, unit }) => {
                  const a = A[key];
                  const b = B[key];
                  const max = Math.max(1e-9, a ?? 0, b ?? 0);
                  const winA = a != null && b != null && a > b;
                  const winB = a != null && b != null && b > a;
                  return (
                    <li key={key} className="grid grid-cols-[3.5rem_1fr_9rem_1fr_3.5rem] items-center gap-2 text-sm num">
                      <span className={`text-right ${winA ? 'text-led font-600' : 'text-dim'}`}>{fmt(a, d)}</span>
                      <span className="h-2.5 flex justify-end bg-raised rounded-sm overflow-hidden"><span style={{ width: `${(100 * (a ?? 0)) / max}%`, background: colorA, opacity: winA ? 1 : 0.55 }} /></span>
                      <span className="text-center font-display uppercase text-[12px] tracking-[0.08em] text-dim">{label}{unit ? ` (${unit})` : ''}</span>
                      <span className="h-2.5 flex bg-raised rounded-sm overflow-hidden"><span style={{ width: `${(100 * (b ?? 0)) / max}%`, background: colorB, opacity: winB ? 1 : 0.55 }} /></span>
                      <span className={winB ? 'text-led font-600' : 'text-dim'}>{fmt(b, d)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </Section>

      <Section kicker="The board" title="Scouting cards">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {byDist.map((p) => <ScoutCard key={p.id} match={match} p={p} onCompare={compare} onProfile={onProfile} active={pair.includes(p.id)} />)}
        </div>
      </Section>

      <Section kicker="Everything" title="Full box score">
        <BoxScore match={match} selected={pair[0]} onSelect={compare} />
      </Section>
    </div>
  );
}
