import { HeatCourt, LineChart, MultiRadar } from '../../components/charts';
import { Jersey, withGaps } from '../../components/PlayerPanel';
import { chartColor, fmt, fmtTime, playerById, teamColor, ZONE_LABELS } from '../../lib';
import { countWith, metric, unique, ordinal, PlayerPicker, PROFILE, rankOf, scaled, Section } from './shared';

const HEADLINE = ['distance_m', 'top_speed_kmh', 'bursts', 'space_owned_m2'];
const VS_TEAM = ['distance_m', 'work_rate_m_per_min', 'top_speed_kmh', 'bursts', 'hi_distance_m', 'paint_touches', 'space_owned_m2', 'space_m'];

/** Facts only: a badge means alone in first place in this clip on that measure, among at least four players. */
const BADGES = [
  ['top_speed_kmh', 'Fastest in the clip'],
  ['distance_m', 'Most ground covered'],
  ['bursts', 'Most explosive'],
  ['paint_touches', 'Paint attacker'],
  ['space_owned_m2', 'Most court owned'],
  ['space_m', 'Most open'],
  ['possession_s', 'Ball in hand most'],
];

function teamAverage(match, team, key) {
  const vals = match.players.filter((p) => p.team === team && p[key] != null).map((p) => p[key]);
  return vals.length ? vals.reduce((a, v) => a + v, 0) / vals.length : null;
}

export default function PlayerView({ match, selected, onSelect, go }) {
  const id = selected ?? [...match.players].sort((a, b) => b.distance_m - a.distance_m)[0]?.id;
  const p = id != null ? playerById(match, id) : null;
  if (!p) return <p className="text-dim pt-8">No players tracked in this clip.</p>;
  const color = chartColor(match, p.team);
  const fps = match.source.fps;
  const badges = BADGES.filter(([k]) => countWith(match, k) >= 4 && rankOf(match, k, p) === 1 && unique(match, k, p) && p[k] > 0);
  const moments = (match.highlights ?? []).filter((h) => h.players.includes(p.id));
  const bands = Object.entries(p.speed_bands_s);
  const bandTotal = bands.reduce((a, [, v]) => a + v, 0) || 1;
  const bandColor = { walk: '#3a3b40', jog: '#7b6a4e', run: '#ffb547', sprint: '#ff6b2c' };
  const teamName = match.teams[String(p.team)]?.name ?? 'Unknown team';

  return (
    <div>
      <div className="panel p-4 mt-6">
        <p className="kicker mb-3">Choose a player</p>
        <PlayerPicker match={match} value={p.id} onChange={onSelect} />
      </div>

      <section className="mt-6 panel overflow-hidden">
        <div className="relative p-6 md:p-8 grid lg:grid-cols-[auto_1fr] gap-8 items-center">
          <span className="absolute left-0 top-0 bottom-0 w-1.5" style={{ background: teamColor(match, p.team) }} />
          <div className="flex items-center gap-5">
            <Jersey match={match} id={p.id} team={p.team} size="lg" />
            <div>
              <p className="kicker">{teamName} · tracking ID</p>
              <h2 className="text-[64px] leading-none mt-1">#{p.id}</h2>
              <span className="block mt-2 text-sm text-dim num">{fmt(p.seconds_visible, 1)} s on screen</span>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {HEADLINE.map((k) => {
              const m = metric(k);
              const r = rankOf(match, k, p);
              return (
                <div key={k} className="bg-raised rounded-sm px-4 py-3">
                  <div className="kicker text-[11px]">{m.label}</div>
                  <div className="font-display font-800 text-[40px] leading-none num mt-1">{fmt(p[k], m.d)}<span className="text-sm text-dim font-sans font-normal ml-1">{m.unit}</span></div>
                  <div className="text-xs text-dim mt-1">{r ? `${ordinal(r)} of ${countWith(match, k)} in the clip` : 'not measured'}</div>
                </div>
              );
            })}
          </div>
        </div>
        {badges.length > 0 && (
          <div className="border-t border-line px-6 md:px-8 py-3 flex flex-wrap gap-2 items-center">
            <span className="kicker text-[11px] mr-1">Clip bests</span>
            {badges.map(([k, label]) => (
              <span key={k} className="font-display uppercase font-700 tracking-[0.08em] text-sm bg-ball text-night px-2.5 py-0.5 rounded-sm">{label}</span>
            ))}
          </div>
        )}
      </section>

      <Section kicker="Your game" title="Compared with your team">
        <div className="grid lg:grid-cols-[1fr_340px] gap-6">
          <div className="panel p-5">
            <ul className="space-y-3">
              {VS_TEAM.map((k) => {
                const m = metric(k);
                const avg = teamAverage(match, p.team, k);
                const max = Math.max(1e-9, ...match.players.map((q) => q[k] ?? 0));
                const diff = p[k] != null && avg ? ((p[k] - avg) / avg) * 100 : null;
                return (
                  <li key={k} className="grid grid-cols-[8rem_1fr_5.5rem] items-center gap-3 text-sm">
                    <span className="text-dim">{m.label}</span>
                    <span className="relative h-4">
                      <span className="absolute inset-y-0 left-0 bg-raised rounded-sm w-full" />
                      <span className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${(100 * (p[k] ?? 0)) / max}%`, background: color }} />
                      {avg != null && <span className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-chalk" style={{ left: `${(100 * avg) / max}%` }} title={`team average ${fmt(avg, m.d)}`} />}
                    </span>
                    <span className="num text-right">
                      {fmt(p[k], m.d)}
                      {diff != null && <span className={`ml-1.5 text-xs ${diff >= 0 ? 'text-led' : 'text-faint'}`}>{diff >= 0 ? '+' : ''}{Math.round(diff)}%</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-faint mt-4">Bar: you. White tick: your team's average in this clip. Percent: you against that average.</p>
          </div>
          <div className="panel p-5 flex flex-col items-center">
            <p className="kicker self-start mb-1">Profile</p>
            <MultiRadar labels={PROFILE.map((k) => metric(k).label)}
                        series={[{ name: 'you', color, values: PROFILE.map((k) => scaled(match, k, p[k])) }]} />
            <p className="text-xs text-faint self-start">Each axis runs from the lowest to the highest player in this clip.</p>
          </div>
        </div>
      </Section>

      <Section kicker="Movement" title="Where you went and how fast">
        <div className="grid lg:grid-cols-[1.25fr_1fr] gap-6">
          <div className="panel p-5">
            <p className="kicker mb-2">Your heatmap</p>
            <HeatCourt positions={p.positions} color={color} />
          </div>
          <div className="space-y-6">
            <div className="panel p-5">
              <p className="kicker mb-1">Speed through the clip (km/h)</p>
              <LineChart height={150} xMax={match.frames.length / fps} series={[{ name: 'speed', color, points: withGaps(p.speed_series, fps) }]} area />
              <div className="flex h-3 rounded-sm overflow-hidden bg-raised mt-3">
                {bands.map(([k, v]) => <span key={k} style={{ width: `${(100 * v) / bandTotal}%`, background: bandColor[k] }} />)}
              </div>
              <div className="flex gap-4 text-xs text-dim mt-1.5 num">
                {bands.map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: bandColor[k] }} />{k} {v} s</span>)}
              </div>
            </div>
            <div className="panel p-5">
              <p className="kicker mb-2">Court zones</p>
              <ul className="space-y-1.5">
                {Object.entries(p.zones_pct).map(([z, v]) => (
                  <li key={z} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3 text-sm">
                    <span className="text-dim">{ZONE_LABELS[z] ?? z}</span>
                    <span className="h-2 bg-raised rounded-sm"><span className="block h-full rounded-sm" style={{ width: `${v}%`, background: color }} /></span>
                    <span className="num text-right">{Math.round(v)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </Section>

      <Section kicker="On film" title="Your moments">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="panel p-5">
            {moments.length ? (
              <ul className="space-y-3">
                {moments.map((h) => (
                  <li key={h.rank} className="flex items-center gap-4">
                    <span className="led text-xl w-16">{fmtTime(h.t)}</span>
                    <div className="flex-1">
                      <div className="font-display uppercase font-700 text-lg leading-tight">{h.title} · {h.score}</div>
                      <div className="text-xs text-dim">{h.reasons.find((r) => r.includes(`#${p.id}`)) ?? h.reasons[0]}</div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-dim">You're not named in this clip's highlights.</p>}
            <button className="btn mt-5" onClick={() => go('film', p.id)}>Follow #{p.id} in the film room</button>
          </div>
          <div className="panel p-5 space-y-4 text-sm">
            <div>
              <p className="kicker mb-1.5">Who guarded you, or who you guarded</p>
              {p.matchup ? (
                <div className="flex items-center gap-3">
                  <Jersey match={match} id={p.matchup.opponent} team={p.team === 1 ? 2 : 1} />
                  <span>Within 3 m of <b>#{p.matchup.opponent}</b> for {p.matchup.seconds} s, {p.matchup.avg_distance_m} m apart on average.</span>
                </div>
              ) : <span className="text-dim">No opponent stayed within 3 m of you for a full second.</span>}
            </div>
            <div>
              <p className="kicker mb-1.5">With the ball</p>
              <span className="text-dim">{p.ball_touches ?? 0} touches · {fmt(p.possession_s, 1)} s holding it · {p.passes_made} passes, {p.passes_received} received · {p.interceptions} steals · {p.turnovers} turnovers</span>
            </div>
          </div>
        </div>
      </Section>
    </div>
  );
}
