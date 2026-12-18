import { edgeOn, fmt, fmtTime, inkOn, pct, teamColor } from '../lib';
import { teamSoFar } from '../live';

/** The arena scoreboard. Every number counts up with the video: it describes the clip up to the frame on screen. */
export default function Scoreboard({ match, frame }) {
  const fps = match.source.fps;
  const t = frame / fps;
  const curve = match.series.excitement ?? [];
  const pulse = curve.length ? curve[Math.min(curve.length - 1, Math.floor(t * 2))][1] : 0;
  const holderTeam = match.series.possession_team[frame] ?? 0;

  return (
    <div className="panel grid grid-cols-[1fr_auto_1fr] items-stretch overflow-hidden">
      <TeamBlock match={match} team="1" align="left" hasBall={holderTeam === 1} frame={frame} />
      <div className="px-6 md:px-10 py-4 flex flex-col items-center justify-center border-x border-line bg-[#121315] min-w-[210px]">
        <span className="kicker text-[11px]">Clip clock</span>
        <span className="led text-[46px] leading-none font-700 mt-1">{fmtTime(t)}</span>
        <div className="mt-3 w-full">
          <div className="flex justify-between kicker text-[10px]"><span>Pulse</span><span className="num text-chalk">{Math.round(pulse)}</span></div>
          <div className="h-1.5 bg-raised rounded-full mt-1 overflow-hidden">
            <div className="h-full rounded-full transition-[width] duration-300"
                 style={{ width: `${pulse}%`, background: pulse >= 55 ? '#ff6b2c' : '#ffb547' }} />
          </div>
        </div>
      </div>
      <TeamBlock match={match} team="2" align="right" hasBall={holderTeam === 2} frame={frame} />
    </div>
  );
}

function TeamBlock({ match, team, align, hasBall, frame }) {
  const s = teamSoFar(match, team, frame);
  const color = teamColor(match, team);
  const right = align === 'right';
  const stats = [
    ['Passes', s.passes],
    ['Steals', s.steals],
    ['Control', s.control == null ? '–' : `${Math.round(s.control)}%`],
    ['Dist m', fmt(s.distance ?? match.team_summary[team]?.distance_m, 0)],
  ];
  return (
    <div className={`relative px-5 md:px-8 py-4 flex flex-col ${right ? 'items-end text-right' : ''}`}>
      <span className={`absolute top-0 bottom-0 w-1.5 ${right ? 'right-0' : 'left-0'}`} style={{ background: color, boxShadow: `inset 0 0 0 1px ${edgeOn(color)}` }} />
      <div className={`flex items-center gap-2.5 ${right ? 'flex-row-reverse' : ''}`}>
        <span className="w-7 h-7 rounded-sm grid place-items-center font-display font-800 text-sm"
              style={{ background: color, color: inkOn(color), boxShadow: `inset 0 0 0 1px ${edgeOn(color)}` }}>{team}</span>
        <span className="font-display uppercase font-700 text-xl tracking-wide">{match.teams[team]?.name}</span>
        <span className={`w-2.5 h-2.5 rounded-full ${hasBall ? 'bg-ball' : 'bg-transparent'}`} title={hasBall ? 'Has the ball' : ''} />
      </div>
      <div className={`flex items-end gap-3 mt-1 ${right ? 'flex-row-reverse' : ''}`}>
        {s.possessionPct != null ? (
          <>
            <span className="font-display font-800 text-[56px] leading-none num">{pct(s.possessionPct)}</span>
            <span className="kicker text-[11px] pb-1.5">possession</span>
          </>
        ) : (
          <>
            <span className="font-display font-800 text-[56px] leading-none num">{fmt(s.heldS, 1)}<span className="text-2xl text-dim">s</span></span>
            <span className="kicker text-[11px] pb-1.5">ball held</span>
          </>
        )}
      </div>
      <dl className={`flex gap-5 mt-3 ${right ? 'flex-row-reverse' : ''}`}>
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="kicker text-[10px]">{k}</dt>
            <dd className="font-display font-700 text-lg num leading-tight">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
