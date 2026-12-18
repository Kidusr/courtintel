import { useState } from 'react';
import LiveCourt, { BallLegend } from '../components/LiveCourt';
import Scoreboard from '../components/Scoreboard';
import Timeline from '../components/Timeline';
import { Jersey } from '../components/PlayerPanel';
import { ScoreRing } from '../components/charts';
import { useVideoFrame } from '../hooks';
import { chartColor, fmt, fmtTime, playerById } from '../lib';
import { playerNow } from '../live';

const LAYERS = [['control', 'Control'], ['shape', 'Shape'], ['trails', 'Trails'], ['matchups', 'Matchups']];

export default function FilmRoom({ match, base, selected, onSelect, go }) {
  const { videoRef, frame, seek, seekSeconds } = useVideoFrame(match);
  const [media, setMedia] = useState('annotated');
  const [layers, setLayers] = useState({ control: false, shape: true, trails: false, matchups: false });
  const fps = match.source.fps;
  const sel = selected != null ? playerById(match, selected) : null;

  const switchMedia = (next) => {
    const v = videoRef.current;
    const t = v?.currentTime ?? 0;
    const playing = v && !v.paused;
    setMedia(next);
    requestAnimationFrame(() => {
      if (!videoRef.current) return;
      videoRef.current.currentTime = t;
      if (playing) videoRef.current.play();
    });
  };

  return (
    <div className="space-y-6">
      <Scoreboard match={match} frame={frame} />

      <section className="grid xl:grid-cols-[1.45fr_1fr] gap-6">
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex gap-1.5">
              {[['annotated', 'Overlays'], ['original', 'Clean feed']].map(([k, label]) => (
                <button key={k} onClick={() => switchMedia(k)} className={`chip ${media === k ? 'chip-on' : ''}`}>{label}</button>
              ))}
            </div>
            <span className="text-xs text-faint num">frame {frame} / {match.frames.length - 1}</span>
          </div>
          <video key={media} ref={videoRef} src={`${base}/${match.id}/${match.media[media]}`}
                 controls playsInline preload="auto" className="w-full aspect-video rounded-sm" />
          <div className="mt-4">
            <Timeline match={match} frame={frame} onSeek={seek} />
          </div>
          <div className="mt-5">
            <RightNow match={match} frame={frame} onSelect={onSelect} />
          </div>
        </div>

        <div className="space-y-6">
          <div className="panel p-4">
            <div className="flex items-center justify-between mb-2.5">
              <p className="kicker">Live court</p>
              <div className="flex gap-1.5">
                {LAYERS.map(([k, label]) => (
                  <button key={k} onClick={() => setLayers((l) => ({ ...l, [k]: !l[k] }))}
                          className={`chip text-[12px] px-2 ${layers[k] ? 'chip-on' : ''}`}>{label}</button>
                ))}
              </div>
            </div>
            <LiveCourt match={match} frame={frame} selected={selected} onSelect={onSelect} layers={layers} />
            <div className="flex flex-wrap justify-between gap-2 mt-2">
              <p className="text-xs text-faint">Orange ring: ball holder. Click a player to follow them.</p>
              <BallLegend />
            </div>
            {sel && (
              <div className="mt-3 flex items-center gap-3 bg-raised rounded-sm p-3">
                <Jersey match={match} id={sel.id} team={sel.team} />
                <SelectedLive match={match} p={sel} frame={frame} />
                <button className="chip" onClick={() => go('analytics', sel.id)}>Full profile</button>
              </div>
            )}
          </div>

          <div className="panel p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="kicker">Top moments</p>
              <button className="text-xs text-dim link" onClick={() => go('highlights')}>Watch the reel</button>
            </div>
            {match.highlights?.length ? (
              <ul className="space-y-2">
                {match.highlights.slice(0, 3).map((h) => {
                  const live = frame / fps >= h.start_t && frame / fps <= h.end_t;
                  return (
                  <li key={h.rank}>
                    <button onClick={() => { seekSeconds(h.start_t); videoRef.current?.play(); }}
                            className={`w-full flex items-center gap-3 text-left rounded-sm p-1.5 -m-1.5 transition-colors ${live ? 'bg-ball/10 ring-1 ring-ball/50' : 'hover:bg-raised'}`}>
                      <ScoreRing score={h.score} size={44} />
                      <div className="flex-1 min-w-0">
                        <div className="font-display uppercase font-700 text-lg leading-tight">{h.title}</div>
                        <div className="text-xs text-dim truncate">{h.reasons[0]}</div>
                      </div>
                      {live ? <span className="font-display uppercase font-800 text-ball tracking-wider text-sm">Now</span> : <span className="led text-lg">{fmtTime(h.t)}</span>}
                    </button>
                  </li>
                  );
                })}
              </ul>
            ) : <p className="text-sm text-dim">Nothing in this clip scored as a highlight.</p>}
          </div>

        </div>
      </section>
      <p className="text-xs text-faint">{fmt(match.source.duration_s, 1)} s at {Math.round(fps)} fps · {match.source.width}×{match.source.height} source</p>
    </div>
  );
}

/** The followed player at this exact frame: speed now, distance so far against the clip total. */
function SelectedLive({ match, p, frame }) {
  const now = playerNow(match, p.id, frame);
  const share = now.distance != null && p.distance_m ? Math.min(1, now.distance / p.distance_m) : null;
  return (
    <div className="flex-1 text-sm num">
      <div className="flex items-baseline gap-3">
        <span className="font-display font-700 text-base">#{p.id}</span>
        <span className={now.mapped ? '' : 'text-faint'}>
          {now.mapped ? (now.speed != null ? <><b className="font-display text-lg">{fmt(now.speed, 1)}</b> km/h now</> : 'on court') : 'off the court diagram'}
        </span>
        {now.distance != null && <span className="text-dim">{fmt(now.distance, 1)} of {fmt(p.distance_m, 1)} m</span>}
      </div>
      {share != null && (
        <div className="h-1 bg-night rounded-full mt-1.5 overflow-hidden">
          <div className="h-full bg-ball" style={{ width: `${100 * share}%` }} />
        </div>
      )}
    </div>
  );
}

const BALL_STATE = ['in hand', 'moving between players', 'estimated from the video'];

/** What is happening on the frame shown: the ball, who owns the floor, pressure, spacing, the fastest player. */
function RightNow({ match, frame, onSelect }) {
  const fr = match.frames[frame];
  const holder = fr.h >= 0 ? playerById(match, fr.h) : null;
  const ctl = match.series.court_control_pct;
  const c1 = ctl?.['1']?.[frame];
  const c2 = ctl?.['2']?.[frame];
  const pressure = match.series.ball_pressure_m?.[frame];
  const spacing = match.series.spacing_m2;
  const fastest = fr.p.filter((q) => q[4] != null).sort((a, b) => b[4] - a[4])[0];
  const name = (t) => match.teams[String(t)]?.name;
  const rows = [
    ['Ball', holder ? <>with <button className="link" onClick={() => onSelect(holder.id)}>#{holder.id}</button> ({name(holder.team)})</> :
      fr.b ? BALL_STATE[fr.b[2]] : 'not located'],
    ['On-ball pressure', pressure != null ? `nearest defender ${fmt(pressure, 1)} m` : '–'],
    ['Fastest now', fastest ? <><button className="link" onClick={() => onSelect(fastest[0])}>#{fastest[0]}</button> at {fmt(fastest[4], 1)} km/h</> : '–'],
    ['Spacing', ['1', '2'].filter((t) => spacing?.[t]?.[frame] != null)
      .map((t) => `${name(t)} ${fmt(spacing[t][frame], 0)} m²`).join(' · ') || '–'],
    ['On the diagram', `${fr.p.length} players`],
  ];
  return (
    <div className="border-t border-line pt-4">
      <p className="kicker mb-3">Right now</p>
      {c1 != null && c2 != null && (
        <div className="mb-3">
          <div className="flex justify-between text-xs text-dim mb-1 num"><span>{name(1)} {Math.round(c1)}%</span><span>court control</span><span>{Math.round(c2)}% {name(2)}</span></div>
          <div className="flex h-2.5 rounded-sm overflow-hidden">
            <span className="transition-[width] duration-200" style={{ width: `${c1}%`, background: chartColor(match, '1') }} />
            <span className="flex-1" style={{ background: chartColor(match, '2') }} />
          </div>
        </div>
      )}
      <dl className="divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-1.5 text-sm num">
            <dt className="text-dim">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
