import { Butterfly, HeatCourt, LineChart } from '../../components/charts';
import { Jersey } from '../../components/PlayerPanel';
import { chartColor, fmt, fmtTime } from '../../lib';
import { AverageCourt, Section } from './shared';

/** Factual observations generated from the numbers; each one says which number it comes from. */
function coachingNotes(match) {
  const ts = match.team_summary;
  const name = (t) => match.teams[t].name;
  const notes = [];
  const cmp = (key, fmtv, text) => {
    const a = ts['1'][key];
    const b = ts['2'][key];
    if (a == null || b == null || a === b) return;
    const [hi, lo] = a > b ? ['1', '2'] : ['2', '1'];
    notes.push(text(name(hi), name(lo), fmtv(ts[hi][key]), fmtv(ts[lo][key])));
  };
  cmp('court_control_pct', (v) => `${Math.round(v)}%`, (h, l, a, b) => `${h} controlled more of the floor: ${a} of the court was closer to one of their players (${l}: ${b}).`);
  cmp('avg_width_m', (v) => `${fmt(v, 1)} m`, (h, l, a, b) => `${h} played wider, ${a} sideline to sideline on average against ${b} for ${l}.`);
  cmp('distance_m', (v) => `${fmt(v, 0)} m`, (h, l, a, b) => `${h} covered more ground: ${a} in total against ${b}.`);
  cmp('bursts', (v) => `${v}`, (h, l, a, b) => `${h} made more explosive bursts (${a} against ${b}).`);
  cmp('paint_touches', (v) => `${v}`, (h, l, a, b) => `${h} got into the paint more often: ${a} trips against ${b}.`);
  for (const t of ['1', '2']) {
    const s = ts[t].space_on_ball_m;
    if (s != null) notes.push(`With ${name(t)} on the ball, the nearest defender was ${fmt(s, 1)} m away on average${s < 1.5 ? ', tight pressure' : s > 3 ? ', a lot of room' : ''}.`);
  }
  for (const r of match.transitions ?? []) {
    notes.push(`${name(String(r.team))} pushed in transition at ${fmtTime(r.t)}: the whole team moved ${r.direction} at up to ${r.peak_mps} m/s for ${r.duration_s} s.`);
  }
  if (match.ball?.travel_m) notes.push(`The ball travelled ${match.ball.travel_m} m across the floor.`);
  return notes;
}

export default function CoachView({ match, onSelect }) {
  const fps = match.source.fps;
  const dur = match.frames.length / fps;
  const [a, b] = ['1', '2'];
  const ca = chartColor(match, a);
  const cb = chartColor(match, b);
  const ts = match.team_summary;
  const sh = match.series.shape ?? { 1: [], 2: [] };
  const smooth = (vals) => {
    const k = Math.round(fps / 4);
    return vals.map((v, f) => {
      if (v == null) return [f / fps, null];
      const win = vals.slice(Math.max(0, f - k), f + k + 1).filter((x) => x != null);
      return [f / fps, win.reduce((acc, x) => acc + x, 0) / win.length];
    }).filter((_, f) => f % 3 === 0);
  };
  const control = match.series.court_control_pct ?? { 1: [], 2: [] };
  const pressure = match.series.ball_pressure_m ?? [];
  const teamPositions = (t) => match.players.filter((p) => String(p.team) === t).flatMap((p) => p.positions);
  const ballPositions = match.frames.filter((f) => f.b).map((f) => [f.b[0], f.b[1]]);
  const notes = coachingNotes(match);
  const passes = match.events.filter((e) => e.type === 'pass');

  return (
    <div>
      <Section kicker="Staff room" title="What the numbers say">
        <div>
          <div className="panel p-5">
            <ol className="grid lg:grid-cols-2 gap-x-10 gap-y-3">
              {notes.map((n, i) => (
                <li key={i} className="flex gap-3 text-[15px]">
                  <span className="font-display font-800 text-ball w-6 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                  <span>{n}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Section>

      <Section kicker="Head to head" title="Team comparison">
        <div className="panel p-5">
          <div className="grid grid-cols-[4rem_1fr_8.5rem_1fr_4rem] gap-2 mb-3 font-display uppercase font-700 text-lg">
            <span className="col-span-2 flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: ca }} />{match.teams[a].name}</span>
            <span />
            <span className="col-span-2 flex items-center gap-2 justify-end">{match.teams[b].name}<span className="w-3 h-3 rounded-sm" style={{ background: cb }} /></span>
          </div>
          <Butterfly colorA={ca} colorB={cb} rows={[
            { label: 'Court control %', a: ts[a].court_control_pct, b: ts[b].court_control_pct },
            { label: 'Distance (m)', a: ts[a].distance_m, b: ts[b].distance_m },
            { label: 'Bursts', a: ts[a].bursts, b: ts[b].bursts },
            { label: 'Paint trips', a: ts[a].paint_touches, b: ts[b].paint_touches },
            { label: 'Ball held (s)', a: ts[a].possession_s, b: ts[b].possession_s, digits: 1 },
            { label: 'Passes', a: ts[a].passes, b: ts[b].passes },
            { label: 'Steals', a: ts[a].interceptions, b: ts[b].interceptions },
            { label: 'Space on ball (m)', a: ts[a].space_on_ball_m, b: ts[b].space_on_ball_m, digits: 1 },
            { label: 'Spacing (m²)', a: ts[a].avg_spacing_m2, b: ts[b].avg_spacing_m2 },
            { label: 'Width (m)', a: ts[a].avg_width_m, b: ts[b].avg_width_m, digits: 1 },
            { label: 'Depth (m)', a: ts[a].avg_depth_m, b: ts[b].avg_depth_m, digits: 1 },
          ]} />
        </div>
      </Section>

      <Section kicker="Space" title="Who owned the floor">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="panel p-5">
            <p className="kicker mb-2">Court control: share of the floor closest to each team (%)</p>
            <LineChart xMax={dur} yMax={100} series={[{ name: 'a', color: ca, points: smooth(control[a] ?? []) }, { name: 'b', color: cb, points: smooth(control[b] ?? []) }]} />
            <p className="text-xs text-faint mt-1">Each 1 m square belongs to the nearest player. Only frames with three or more mapped players per team.</p>
          </div>
          <div className="panel p-5">
            <p className="kicker mb-2">Pressure on the ball: holder to nearest defender (m)</p>
            <LineChart xMax={dur} series={[{ name: 'p', color: '#ff6b2c', points: pressure.map((v, f) => [f / fps, v]).filter((_, f) => f % 2 === 0) }]} />
            <p className="text-xs text-faint mt-1">Only while a mapped player holds the ball. Lower is tighter.</p>
          </div>
          <div className="panel p-5">
            <p className="kicker mb-2">Spacing: area covered by each team (m²)</p>
            <LineChart xMax={dur} series={[{ name: 'a', color: ca, points: smooth(match.series.spacing_m2[a]) }, { name: 'b', color: cb, points: smooth(match.series.spacing_m2[b]) }]} />
          </div>
          <div className="panel p-5">
            <p className="kicker mb-2">Width, sideline to sideline (m)</p>
            <LineChart xMax={dur} series={[{ name: 'a', color: ca, points: smooth((sh[a] ?? []).map((v) => (v == null ? null : v[2]))) }, { name: 'b', color: cb, points: smooth((sh[b] ?? []).map((v) => (v == null ? null : v[2]))) }]} />
          </div>
          {[a, b].map((t) => (
            <div key={t} className="panel p-5">
              <p className="kicker mb-2 flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: chartColor(match, t) }} />{match.teams[t].name}: where the team played</p>
              <HeatCourt positions={teamPositions(t)} color={chartColor(match, t)} />
            </div>
          ))}
        </div>
      </Section>

      <Section kicker="The ball" title="Ball movement">
        <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6">
          <div className="panel p-5">
            <p className="kicker mb-2">Where the ball was</p>
            <HeatCourt positions={ballPositions} color="#ff6b2c" />
          </div>
          <div className="panel p-5 space-y-4">
            {match.ball ? (
              <div className="grid grid-cols-2 gap-3">
                {[['On the court', `${match.ball.on_court_pct}%`, 'of frames'], ['Travelled', fmt(match.ball.travel_m, 1), 'm'],
                  ['Left half', fmt(match.ball.zone_s.left_half, 1), 's'], ['Right half', fmt(match.ball.zone_s.right_half, 1), 's'],
                  ['In the paint', fmt(match.ball.zone_s.paint, 1), 's'], ['Passes', passes.length, '']].map(([k, v, u]) => (
                  <div key={k} className="bg-raised rounded-sm px-3 py-2.5">
                    <div className="kicker text-[11px]">{k}</div>
                    <div className="font-display font-700 text-2xl num">{v}<span className="text-xs text-dim font-sans ml-1">{u}</span></div>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-dim">Re-run the pipeline to get ball tracking for this clip.</p>}
          </div>
        </div>
        <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6 mt-6">
          <div className="panel p-4">
            <p className="kicker mb-2">Pass network</p>
            <AverageCourt match={match} mode="passes" />
            <p className="text-xs text-faint mt-2">Dots: average positions. Arrows: passes, thicker for repeated connections.</p>
          </div>
          <div className="panel p-5">
            <p className="kicker mb-3">Passes and steals</p>
            {match.events.length ? (
              <ul className="divide-y divide-line">
                {match.events.map((e) => (
                  <li key={`${e.type}-${e.frame}`} className="py-2 flex items-center gap-3 text-sm num">
                    <span className="led w-14">{fmtTime(e.t)}</span>
                    <span className={`font-display uppercase font-700 w-20 ${e.type === 'interception' ? 'text-ball' : ''}`}>{e.type === 'interception' ? 'Steal' : 'Pass'}</span>
                    <span>#{e.from} → #{e.to}</span>
                    {e.distance_m != null && <span className="text-dim">{e.distance_m} m</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-dim">No passes or steals in this clip.</p>}
          </div>
        </div>
      </Section>

      <Section kicker="Defence" title="Matchups">
        <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6">
          <div className="panel p-4"><AverageCourt match={match} /><p className="text-xs text-faint mt-2">Dashed: each player's closest opponent over the clip.</p></div>
          <div className="panel p-5">
            <ul className="space-y-3">
              {match.players.filter((p) => p.matchup && p.team === 1).map((p) => (
                <li key={p.id} className="flex items-center gap-3 text-sm">
                  <button onClick={() => onSelect(p.id)}><Jersey match={match} id={p.id} team={1} /></button>
                  <span className="text-faint font-display text-lg">vs</span>
                  <button onClick={() => onSelect(p.matchup.opponent)}><Jersey match={match} id={p.matchup.opponent} team={2} /></button>
                  <span className="num text-dim">{p.matchup.seconds} s together · {p.matchup.avg_distance_m} m apart</span>
                </li>
              ))}
            </ul>
            {!match.players.some((p) => p.matchup && p.team === 1) && <p className="text-sm text-dim">No pair stayed within 3 m for a full second.</p>}
          </div>
        </div>
        <div className="panel p-5 mt-6">
          <p className="kicker mb-3">Transitions</p>
          {match.transitions?.length ? (
            <ul className="divide-y divide-line">
              {match.transitions.map((r) => (
                <li key={`${r.team}-${r.t}`} className="py-2 flex items-center gap-4 text-sm num">
                  <span className="led w-16">{fmtTime(r.t)}</span>
                  <span className="w-3 h-3 rounded-sm" style={{ background: chartColor(match, r.team) }} />
                  <span>{match.teams[String(r.team)].name} pushes {r.direction}</span>
                  <span className="text-dim">{r.duration_s} s, peak {r.peak_mps} m/s</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-dim">No team moved up the floor at 2.5 m/s or more for long enough in this clip.</p>}
        </div>
      </Section>
    </div>
  );
}
