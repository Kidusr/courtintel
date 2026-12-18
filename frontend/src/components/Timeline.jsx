import { useRef } from 'react';
import { fmtTime, teamColor } from '../lib';

/**
 * Scrubbable strip under the video, three lanes on one time axis:
 * the excitement curve with highlight brackets, who had the ball, and pass / steal ticks.
 */
export default function Timeline({ match, frame, onSeek }) {
  const ref = useRef(null);
  const n = match.frames.length;
  const fps = match.source.fps;
  const dur = n / fps;
  const W = 1000;
  const x = (t) => (t / dur) * W;
  const poss = match.series.possession_team;
  const curve = match.series.excitement ?? [];

  const runs = [];
  for (let i = 0; i < n; i++) {
    const t = poss[i] ?? 0;
    if (runs.length && runs[runs.length - 1].t === t) runs[runs.length - 1].len++;
    else runs.push({ t, start: i, len: 1 });
  }

  const seekFromEvent = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    onSeek(Math.round((px / r.width) * (n - 1)));
  };

  const curveTop = 18;
  const curveH = 44;
  const yc = (v) => curveTop + curveH - (v / 100) * curveH;
  const area = curve.length
    ? `M0,${yc(0)}` + curve.map(([t, v]) => `L${x(t).toFixed(1)},${yc(v).toFixed(1)}`).join('') + `L${W},${yc(0)}Z`
    : '';

  return (
    <div className="select-none">
      <div
        ref={ref}
        className="relative h-[96px] cursor-pointer"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekFromEvent(e); }}
        onPointerMove={(e) => e.buttons === 1 && seekFromEvent(e)}
      >
        <svg viewBox={`0 0 ${W} 96`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
          {(match.highlights ?? []).map((h) => (
            <g key={h.rank}>
              <rect x={x(h.start_t)} y={14} width={Math.max(2, x(h.end_t) - x(h.start_t))} height={curveH + 4}
                    fill="#ff6b2c" fillOpacity={0.07} />
              <line x1={x(h.start_t)} x2={x(h.end_t)} y1={14} y2={14} stroke="#ff6b2c" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          <path d={area} fill="#ff6b2c" fillOpacity={0.28} stroke="#ff6b2c" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          <rect x={0} y={70} width={W} height={9} fill="#1f2024" />
          {runs.filter((r) => r.t).map((r) => (
            <rect key={r.start} x={x(r.start / fps)} y={70} width={x(r.len / fps)} height={9} fill={teamColor(match, r.t)} />
          ))}
          {match.events.map((e) => (
            <line key={`${e.type}-${e.frame}`} x1={x(e.frame / fps)} x2={x(e.frame / fps)} y1={82} y2={94}
                  stroke={e.type === 'pass' ? '#efeae0' : '#ff6b2c'} strokeWidth={e.type === 'pass' ? 1.5 : 3} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {(match.highlights ?? []).map((h) => (
          <span key={h.rank} className="absolute top-0 -translate-x-1/2 font-display font-800 text-[11px] text-ball leading-none"
                style={{ left: `${(h.t / dur) * 100}%` }}>{h.rank}</span>
        ))}
        <div className="absolute top-0 bottom-0 w-0.5 bg-led pointer-events-none shadow-[0_0_8px_rgba(255,181,71,.7)]"
             style={{ left: `${(frame / Math.max(n - 1, 1)) * 100}%` }} />
      </div>
      <div className="flex justify-between text-xs text-faint num mt-1.5">
        <span>0:00.0</span>
        <span className="flex gap-4 text-dim">
          <span className="flex items-center gap-1.5"><span className="w-3 h-2 bg-ball/40 border-t-2 border-ball" />pulse &amp; highlights</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-2 bg-chalk/70" />possession</span>
          <span className="flex items-center gap-1.5"><span className="w-px h-3 bg-chalk" />pass</span>
          <span className="flex items-center gap-1.5"><span className="w-[3px] h-3 bg-ball" />steal</span>
        </span>
        <span>{fmtTime(dur)}</span>
      </div>
    </div>
  );
}
