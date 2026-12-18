import { useEffect, useState } from 'react';
import FilmRoom from './views/FilmRoom';
import Analytics from './views/Analytics';
import Highlights from './views/Highlights';
import Arcade from './views/Arcade';
import { loadJSON } from './lib';

const BASE = './matches';
const CLIP_VIEWS = [['film', 'Film room'], ['analytics', 'Analytics'], ['highlights', 'Highlights']];
const VIEWS = [...CLIP_VIEWS, ['arcade', 'Arcade']];

/** #/<view>/<clip>[/<player>] */
function readHash() {
  const [view, clip, player] = decodeURIComponent(window.location.hash.replace(/^#\/?/, '')).split('/');
  return { view: VIEWS.some(([k]) => k === view) ? view : 'film', clip, player: player ? Number(player) : null };
}

function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 24 24" className="w-7 h-7" aria-hidden>
        <circle cx="12" cy="12" r="10.5" fill="#ff6b2c" />
        <path d="M1.5 12h21M12 1.5v21M4.6 4.6c3.3 3 3.3 11.8 0 14.8M19.4 4.6c-3.3 3-3.3 11.8 0 14.8" stroke="#0f1012" strokeWidth="1.3" fill="none" />
      </svg>
      <span className="font-display font-800 uppercase text-[22px] tracking-[0.04em] leading-none">Court<span className="text-ball">Intel</span></span>
    </span>
  );
}

function EmptyState({ error }) {
  return (
    <main className="max-w-2xl mx-auto px-6 py-24">
      <Wordmark />
      <h1 className="text-5xl mt-10">No analysed clips yet</h1>
      <p className="mt-4 text-dim">This app reads the output of the analysis pipeline. Run it on a clip first:</p>
      <pre className="mt-4 panel px-4 py-3 text-sm overflow-x-auto">python main.py input_videos/superliga_broadcast.mp4</pre>
      <p className="mt-4 text-dim text-sm">It writes <code>data/matches/</code>, which this app serves. Then reload.</p>
      {error && <p className="mt-6 text-xs text-faint">({error})</p>}
    </main>
  );
}

export default function App() {
  const [index, setIndex] = useState(null);
  const [error, setError] = useState(null);
  const [route, setRoute] = useState(readHash);
  const [match, setMatch] = useState(null);

  useEffect(() => {
    loadJSON(`${BASE}/index.json`).then(setIndex).catch((e) => { setIndex([]); setError(e.message); });
    const onHash = () => setRoute(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const clipId = index?.find((m) => m.id === route.clip)?.id ?? index?.[0]?.id;

  useEffect(() => {
    if (!clipId || match?.id === clipId) return;
    setMatch(null);
    loadJSON(`${BASE}/${clipId}/match.json`).then(setMatch).catch((e) => setError(e.message));
  }, [clipId]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (view, player = route.player, clip = clipId) => {
    window.location.hash = `/${view}/${clip}${player != null ? `/${player}` : ''}`;
    if (view !== route.view) window.scrollTo({ top: 0 });
  };
  const select = (id) => go(route.view, id);

  if (index === null) return <p className="p-8 text-dim">Loading…</p>;
  if (!index.length) return <EmptyState error={error} />;

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-[#0c0d0e] arena-lines">
        <div className="max-w-[1320px] mx-auto px-5 md:px-8 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Wordmark />
            <label className="flex items-center gap-3">
              <span className="kicker text-[11px]">Clip</span>
              <select value={clipId ?? ''} onChange={(e) => go(route.view, null, e.target.value)}
                      className="bg-panel border border-line rounded-sm px-3 py-1.5 text-sm focus:outline-none focus:border-faint">
                {index.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-[44px] md:text-[56px] tracking-tight">{route.view === 'arcade' ? 'Arcade' : (match?.title ?? ' ')}</h1>
            {match && route.view !== 'arcade' && (
              <p className="text-xs text-faint num pb-2">
                {match.players.length} players tracked · {match.highlights?.length ?? 0} highlights · {match.source.file}
              </p>
            )}
          </div>
          <nav className="flex items-end gap-1 mt-5 -mb-px overflow-x-auto">
            {CLIP_VIEWS.map(([k, label]) => (
              <button key={k} onClick={() => go(k)}
                      className={`font-display uppercase font-700 tracking-[0.1em] text-[15px] px-4 py-2.5 border-b-[3px] transition-colors whitespace-nowrap
                                  ${route.view === k ? 'border-ball text-chalk' : 'border-transparent text-dim hover:text-chalk'}`}>
                {label}
              </button>
            ))}
            <span className="flex-1" />
            <button onClick={() => go('arcade', null)}
                    className={`mb-2 font-display uppercase font-800 tracking-[0.12em] text-[15px] px-4 py-1.5 rounded-sm transition whitespace-nowrap
                                ${route.view === 'arcade' ? 'bg-ball text-night' : 'border border-ball/60 text-ball hover:bg-ball hover:text-night'}`}>
              Arcade
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-[1320px] mx-auto px-5 md:px-8 py-7 pb-20">
        {!match ? <p className="text-dim">Loading clip…</p> : (
          <>
            {route.view === 'film' && <FilmRoom key={match.id} match={match} base={BASE} selected={route.player} onSelect={select} go={go} />}
            {route.view === 'analytics' && <Analytics match={match} selected={route.player} onSelect={select} go={go} />}
            {route.view === 'highlights' && <Highlights key={match.id} match={match} base={BASE} onSelect={(id) => go('analytics', id)} />}
            {route.view === 'arcade' && <Arcade match={match} />}
          </>
        )}
        <footer className="mt-20 pt-5 border-t border-line text-xs text-faint flex flex-wrap justify-between gap-2">
          <span>CourtIntel</span>
          {match && <span>Analysed {match.created.replace('T', ' ')}</span>}
        </footer>
      </main>
    </div>
  );
}
