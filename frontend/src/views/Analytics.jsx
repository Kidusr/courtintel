import { useEffect, useState } from 'react';
import PlayerView from './analytics/PlayerView';
import CoachView from './analytics/CoachView';
import ScoutView from './analytics/ScoutView';

const ROLES = [
  ['player', 'Player', 'Your own numbers, where you rank, your moments'],
  ['coach', 'Coach', 'Team shape, space, pressure, ball movement, matchups'],
  ['scout', 'Scout', 'Leaderboards, side-by-side comparisons, scouting cards'],
];
const KEY = 'courtintel-role';

/** One clip, three readers: the same data arranged for a player, a coach and a scout. */
export default function Analytics({ match, selected, onSelect, go }) {
  const [role, setRole] = useState(() => localStorage.getItem(KEY) || 'coach');
  useEffect(() => localStorage.setItem(KEY, role), [role]);

  return (
    <div>
      <div className="grid md:grid-cols-3 gap-3">
        {ROLES.map(([k, label, desc]) => (
          <button key={k} onClick={() => setRole(k)}
                  className={`text-left panel px-5 py-4 transition-colors ${role === k ? 'border-ball bg-ball/[0.06]' : 'hover:border-faint'}`}>
            <span className="kicker text-[11px]">{role === k ? 'Viewing as' : 'View as'}</span>
            <span className={`block font-display uppercase font-800 text-3xl leading-none mt-1 ${role === k ? 'text-ball' : ''}`}>{label}</span>
            <span className="block text-sm text-dim mt-1.5">{desc}</span>
          </button>
        ))}
      </div>
      {role === 'player' && <PlayerView match={match} selected={selected} onSelect={onSelect} go={go} />}
      {role === 'coach' && <CoachView match={match} onSelect={(id) => { setRole('player'); onSelect(id); }} />}
      {role === 'scout' && <ScoutView key={match.id} match={match} selected={selected} onProfile={(id) => { setRole('player'); onSelect(id); window.scrollTo({ top: 0 }); }} />}
    </div>
  );
}
