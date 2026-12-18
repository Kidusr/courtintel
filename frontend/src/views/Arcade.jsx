import { useEffect, useMemo, useRef, useState } from 'react';
import { Game, MODES, spotsFromMatch } from '../arcade/engine';
import { sfx } from '../arcade/sound';
import { teamColor } from '../lib';

const BOARD_KEY = 'courtintel-arcade-v1';
const NAME_KEY = 'courtintel-arcade-name';

function loadBoard() {
  try { return JSON.parse(localStorage.getItem(BOARD_KEY)) ?? {}; } catch { return {}; }
}

export default function Arcade({ match }) {
  const canvasRef = useRef(null);
  const game = useRef(null);
  const [mode, setMode] = useState('classic');
  const [hud, setHud] = useState(null);
  const [board, setBoard] = useState(loadBoard);
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || 'YOU');
  const [saved, setSaved] = useState(false);
  const [muted, setMuted] = useState(false);
  const spots = useMemo(() => spotsFromMatch(match), [match]);

  useEffect(() => {
    const g = new Game(canvasRef.current, {
      mode,
      spots: spots.length >= 3 ? spots : null,
      colorFor: (t) => (match ? teamColor(match, t) : t === 1 ? '#c9a24a' : '#4c5d96'),
      onHud: setHud,
    });
    game.current = g;
    setHud(null);
    setSaved(false);
    return () => g.destroy();
  }, [mode, spots, match]);

  useEffect(() => sfx.setMuted(muted), [muted]);

  const start = () => { setSaved(false); game.current?.start(); };
  const save = () => {
    const entry = { score: hud.score, name: (name || 'YOU').toUpperCase().slice(0, 3), made: hud.made, shots: hud.shots, date: new Date().toISOString().slice(0, 10) };
    const next = { ...board, [mode]: [...(board[mode] ?? []), entry].sort((a, b) => b.score - a.score).slice(0, 5) };
    localStorage.setItem(BOARD_KEY, JSON.stringify(next));
    localStorage.setItem(NAME_KEY, entry.name);
    setBoard(next);
    setSaved(true);
  };

  const cfg = MODES[mode];
  const state = hud?.state ?? 'ready';
  const fg = hud?.shots ? Math.round((100 * hud.made) / hud.shots) : null;
  const best = board[mode]?.[0]?.score ?? 0;
  const qualifies = state === 'over' && hud.score > 0 && (!board[mode] || board[mode].length < 5 || hud.score > board[mode][board[mode].length - 1].score);

  const cells = [
    ['Score', hud?.score ?? 0, 'led'],
    cfg.lives ? ['Lives', '●'.repeat(Math.max(0, hud?.lives ?? cfg.lives)) || '–', 'text-ball'] : ['Time', Math.ceil(hud?.time ?? cfg.time), (hud?.time ?? 99) < 10 && state === 'playing' ? 'text-ball' : ''],
    ['Streak', hud?.streak ?? 0, (hud?.streak ?? 0) >= 3 ? 'text-ball' : ''],
    ['FG', fg == null ? '–' : `${fg}%`, ''],
    hud?.level ? ['Level', hud.level, ''] : hud?.world ? ['Spot', `${Math.min(hud.world.idx + 1, hud.world.total)}/${hud.world.total}`, ''] : ['Best', best, ''],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker text-ball">Arcade</p>
          <h2 className="text-6xl mt-1">Shootaround</h2>
          <p className="text-sm text-dim mt-2 max-w-xl">
            Press anywhere on the court, drag back to aim, let go to shoot. A swish is worth a bonus point,
            three in a row puts you on a heater (double points), and a golden ball pays double.
          </p>
        </div>
        <button className="chip" onClick={() => setMuted((m) => !m)}>{muted ? 'Sound off' : 'Sound on'}</button>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {Object.entries(MODES).map(([k, m]) => (
          <button key={k} onClick={() => setMode(k)} disabled={state === 'playing'}
                  className={`text-left panel px-4 py-3.5 transition-colors disabled:opacity-60 ${mode === k ? 'border-ball bg-ball/[0.06]' : 'hover:border-faint'}`}>
            <span className="flex justify-between items-baseline">
              <span className={`font-display uppercase font-800 text-2xl leading-none ${mode === k ? 'text-ball' : ''}`}>{m.label}</span>
              <span className="kicker text-[11px]">{m.lives ? `${m.lives} lives` : `${m.time} s`}</span>
            </span>
            <span className="block text-xs text-dim mt-1.5 leading-relaxed">{m.desc}</span>
            <span className="block kicker text-[10px] mt-2">Best {board[k]?.[0]?.score ?? '–'}</span>
          </button>
        ))}
      </div>

      <div className="grid xl:grid-cols-[1fr_280px] gap-6 items-start">
        <div className="panel overflow-hidden">
          <div className="grid grid-cols-5 border-b border-line bg-[#121315]">
            {cells.map(([k, v, cls]) => (
              <div key={k} className="px-4 py-2.5 border-r border-line last:border-r-0">
                <div className="kicker text-[10px]">{k}</div>
                <div className={`font-display font-800 text-3xl num leading-none mt-0.5 ${cls}`}>{v}</div>
              </div>
            ))}
          </div>
          <div className="relative touch-none select-none">
            <canvas ref={canvasRef} className="block w-full cursor-crosshair" />
            {hud?.spot && state === 'playing' && (
              <span className="absolute left-4 top-3 kicker text-[11px] bg-night/80 px-2 py-1 rounded-sm pointer-events-none">
                {hud.spot.label} · {hud.spot.d.toFixed(1)} m · {hud.spot.d >= 6.75 ? '3 pts' : '2 pts'}
              </span>
            )}
            {(hud?.streak ?? 0) >= 3 && state === 'playing' && (
              <span className="absolute right-4 top-3 font-display font-800 uppercase text-ball text-2xl pointer-events-none">Heater ×2</span>
            )}
            {state !== 'playing' && (
              <div className="absolute inset-0 grid place-items-center bg-night/75">
                <div className="text-center px-6">
                  {state === 'over' ? (
                    <>
                      <p className="kicker">Final · {cfg.label}</p>
                      <p className="led text-8xl font-800 leading-none mt-1">{hud.score}</p>
                      <p className="text-dim mt-2 num">{hud.made} of {hud.shots} · {fg ?? 0}%{hud.bonus ? ` · time bonus ${hud.bonus}` : ''}</p>
                      {qualifies && !saved && (
                        <div className="flex items-center justify-center gap-2 mt-4">
                          <input value={name} onChange={(e) => setName(e.target.value.replace(/[^a-z0-9]/gi, '').slice(0, 3))} maxLength={3}
                                 className="w-20 text-center font-display font-800 text-2xl uppercase bg-raised border border-line rounded-sm py-1" />
                          <button className="btn" onClick={save}>Save score</button>
                        </div>
                      )}
                      {saved && <p className="text-led mt-3 font-display uppercase tracking-wider">On the board</p>}
                    </>
                  ) : (
                    <>
                      <p className="kicker">{cfg.label}</p>
                      <p className="font-display uppercase font-800 text-6xl mt-1">Ready?</p>
                      <p className="text-sm text-dim mt-2 max-w-sm">{cfg.desc}</p>
                    </>
                  )}
                  <button className="btn mt-5 text-base px-6" onClick={start}>{state === 'over' ? 'Run it back' : 'Tip off'}</button>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="panel p-4">
            <p className="kicker mb-3">Leaderboard · {cfg.label}</p>
            {board[mode]?.length ? (
              <ol className="space-y-1.5">
                {board[mode].map((e, i) => (
                  <li key={i} className="grid grid-cols-[1.5rem_3rem_1fr_auto] items-baseline gap-2 num">
                    <span className="font-display font-800 text-faint">{i + 1}</span>
                    <span className="font-display font-800 text-lg tracking-wider">{e.name}</span>
                    <span className="text-xs text-dim">{e.made}/{e.shots} · {e.date}</span>
                    <span className="font-display font-800 text-xl text-led">{e.score}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-dim">No scores yet. Saved on this device only.</p>}
          </div>
          <div className="panel p-4 text-sm text-dim space-y-1.5">
            <p className="kicker mb-1">Scoring</p>
            <p>2 points inside the arc, 3 from 6.75 m or more.</p>
            <p>Swish (no rim, no glass): +1.</p>
            <p>Heater: after three straight makes, double points until you miss.</p>
            <p>Golden ball (about 1 in 8): double points.</p>
            {mode === 'classic' && match && <p className="pt-1">Spots come from <span className="text-chalk">{match.title}</span>; switch clips in the header for different spots.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
