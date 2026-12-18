import { useEffect, useState } from 'react';
import { ScoreRing } from '../components/charts';
import { Jersey } from '../components/PlayerPanel';
import { useVideoFrame } from '../hooks';
import { fmtTime, HIGHLIGHT_PARTS, playerById } from '../lib';

export default function Highlights({ match, base, onSelect }) {
  const { videoRef, frame } = useVideoFrame(match);
  const [playing, setPlaying] = useState(null);   // { rank, reel }
  const items = match.highlights ?? [];
  const t = frame / match.source.fps;

  const play = (h, reel = false) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = h.start_t;
    v.play();
    setPlaying({ rank: h.rank, reel });
  };

  // Stop at the end of the moment, or move on to the next one when playing the reel.
  useEffect(() => {
    if (!playing) return;
    const h = items.find((x) => x.rank === playing.rank);
    if (!h || t < h.end_t) return;
    const next = playing.reel && items.find((x) => x.rank === h.rank + 1);
    if (next) play(next, true);
    else { videoRef.current?.pause(); setPlaying(null); }
  }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = playing && items.find((x) => x.rank === playing.rank);

  return (
    <div className="grid xl:grid-cols-[1.35fr_1fr] gap-6 items-start">
      <div className="xl:sticky xl:top-4 space-y-4">
        <div className="panel p-4">
          <div className="relative">
            <video ref={videoRef} src={`${base}/${match.id}/${match.media.annotated}`} controls playsInline preload="auto"
                   className="w-full aspect-video rounded-sm" onPause={() => playing && !playing.reel && setPlaying(null)} />
            {current && (
              <div className="absolute left-3 top-3 bg-night/85 border border-line rounded-sm px-3 py-2 pointer-events-none">
                <div className="kicker text-[10px] text-ball">{playing.reel ? `Reel · ${current.rank} of ${items.length}` : `Moment ${current.rank}`}</div>
                <div className="font-display uppercase font-800 text-2xl leading-none mt-0.5">{current.title}</div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button className="btn" disabled={!items.length} onClick={() => items[0] && play(items[0], true)}>
              {playing?.reel ? 'Restart reel' : 'Play the reel'}
            </button>
            <span className="text-sm text-dim">{items.length} moment{items.length === 1 ? '' : 's'} · {fmtTime(items.reduce((a, h) => a + h.end_t - h.start_t, 0))} total</span>
          </div>
        </div>

        <div className="panel p-5">
          <p className="kicker text-ball">How moments are scored</p>
          <p className="text-sm text-dim mt-2 leading-relaxed">
            League highlight systems rank plays from game events (steals, dunks, made shots) combined with player
            tracking (speed, transition, attacks on the rim). This does the same with what the clip itself shows.
            It can't see the scoreboard or shots, so a moment here is an intense stretch of play, not a made basket.
          </p>
          <ul className="mt-4 space-y-2">
            {Object.entries(HIGHLIGHT_PARTS).map(([k, p]) => (
              <li key={k} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                <span>{p.label}</span>
                <span className="h-1.5 bg-raised rounded-full"><span className="block h-full bg-ball rounded-full" style={{ width: `${p.weight * 100}%` }} /></span>
                <span className="num text-dim text-right">{p.weight}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-faint mt-3">Each signal is scored 0–1 and the signals combine so several moderate ones add up,
            one strong one is enough, and nothing goes past 100. Top play ≥ 75, strong ≥ 55; moments under 30 are left out.</p>
        </div>
      </div>

      <div className="space-y-3">
        {items.length ? items.map((h) => (
          <article key={h.rank} className={`panel p-4 transition-colors ${current?.rank === h.rank ? 'border-ball' : 'hover:border-faint'}`}>
            <div className="flex gap-4">
              <div className="flex flex-col items-center gap-1">
                <span className="font-display font-800 text-faint text-sm">#{h.rank}</span>
                <ScoreRing score={h.score} size={68} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className={`kicker text-[11px] ${h.tier === 'Top play' ? 'text-ball' : h.tier === 'Strong' ? 'text-led' : ''}`}>{h.tier}</p>
                    <h3 className="text-[28px] mt-0.5">{h.title}</h3>
                  </div>
                  <button className="btn shrink-0" onClick={() => play(h)}>Play</button>
                </div>
                <p className="text-xs text-dim num mt-1">{fmtTime(h.start_t)} – {fmtTime(h.end_t)}</p>
                <ul className="mt-3 space-y-1 text-sm">
                  {h.reasons.map((r) => <li key={r} className="flex gap-2"><span className="text-ball">›</span>{r}</li>)}
                </ul>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {Object.entries(h.components).map(([k, v]) => (
                    <span key={k} className="text-[11px] px-2 py-0.5 rounded-sm bg-raised text-dim num">{HIGHLIGHT_PARTS[k]?.label} {Math.round(v * 100)}</span>
                  ))}
                </div>
                {h.players.length > 0 && (
                  <div className="flex gap-1.5 mt-3">
                    {h.players.map((id) => {
                      const p = playerById(match, id);
                      return p ? <button key={id} onClick={() => onSelect(id)} title="Open profile"><Jersey match={match} id={id} team={p.team} /></button> : null;
                    })}
                  </div>
                )}
              </div>
            </div>
          </article>
        )) : (
          <div className="panel p-8 text-center">
            <h3 className="text-3xl">No highlights</h3>
            <p className="text-sm text-dim mt-2 max-w-md mx-auto">Nothing in this clip scored above 30. That usually means the
              court could not be mapped (no positions or speeds), or the play was slow.</p>
          </div>
        )}
      </div>
    </div>
  );
}
