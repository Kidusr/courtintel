// Small SVG charts shared by the views. Plain SVG keeps the bundle small and the look consistent.
import Court from './Court';
import { clamp, fmt } from '../lib';

/** Horizontal bars, largest first. rows: [{key, label, value, color, note}] */
export function BarList({ rows, unit = '', digits = 0, onSelect, selected }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.key}>
          <button onClick={() => onSelect?.(r.key)} disabled={!onSelect}
                  className={`w-full grid grid-cols-[3.2rem_1fr_4.2rem] items-center gap-3 text-left group ${r.key === selected ? 'text-led' : ''}`}>
            <span className="font-display font-700 text-[15px] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: r.color }} />{r.label}
            </span>
            <span className="h-[14px] bg-raised rounded-sm overflow-hidden">
              <span className="block h-full rounded-sm transition-[width] duration-500 group-hover:brightness-125"
                    style={{ width: `${(100 * (r.value ?? 0)) / max}%`, background: r.key === selected ? '#ffb547' : '#ff6b2c' }} />
            </span>
            <span className="num text-right text-sm">{fmt(r.value, digits)}<span className="text-faint text-xs"> {unit}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One stacked bar per row. rows: [{key, label, color, parts: [{k, v}]}]; palette: {k: colour} */
export function StackedBars({ rows, palette, unit = 's' }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.parts.reduce((a, p) => a + p.v, 0)));
  return (
    <div>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[3.2rem_1fr] items-center gap-3">
            <span className="font-display font-700 text-[15px] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: r.color }} />{r.label}
            </span>
            <span className="h-[14px] flex rounded-sm overflow-hidden bg-raised" title={r.parts.map((p) => `${p.k} ${p.v}${unit}`).join(' · ')}>
              {r.parts.map((p) => (
                <span key={p.k} style={{ width: `${(100 * p.v) / max}%`, background: palette[p.k] }} />
              ))}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex gap-4 mt-3 text-xs text-dim">
        {Object.entries(palette).map(([k, c]) => (
          <span key={k} className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm" style={{ background: c }} />{k}</span>
        ))}
      </div>
    </div>
  );
}

/**
 * Line chart with gaps (null values break the line).
 * series: [{name, color, points: [[x, y|null], ...]}]
 */
export function LineChart({ series, height = 170, yLabel = '', xMax, marker, area = false, yMax: yMaxIn, onSeek }) {
  const W = 600;
  const H = height;
  const pad = { l: 34, r: 8, t: 10, b: 20 };
  const all = series.flatMap((s) => s.points.filter((p) => p[1] != null));
  if (!all.length) return <p className="text-sm text-dim py-6">No data for this clip.</p>;
  const xm = xMax ?? Math.max(...all.map((p) => p[0]));
  const ym = yMaxIn ?? niceMax(Math.max(...all.map((p) => p[1])));
  const x = (v) => pad.l + (v / Math.max(xm, 1e-9)) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - (v / ym) * (H - pad.t - pad.b);
  const ticks = [0, ym / 2, ym];

  const path = (pts) => {
    let d = '';
    let pen = false;
    for (const [px, py] of pts) {
      if (py == null) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${x(px).toFixed(1)},${y(py).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const areaPath = (pts) => {
    // Close each unbroken run down to the axis.
    const runs = [];
    let cur = [];
    for (const p of pts) {
      if (p[1] == null) { if (cur.length) runs.push(cur); cur = []; } else cur.push(p);
    }
    if (cur.length) runs.push(cur);
    return runs.map((r) => `M${x(r[0][0])},${y(0)}` + r.map(([px, py]) => `L${x(px).toFixed(1)},${y(py).toFixed(1)}`).join('') + `L${x(r[r.length - 1][0])},${y(0)}Z`).join('');
  };

  const click = (e) => {
    if (!onSeek) return;
    const r = e.currentTarget.getBoundingClientRect();
    const v = ((e.clientX - r.left) / r.width * W - pad.l) / (W - pad.l - pad.r) * xm;
    onSeek(clamp(v, 0, xm));
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`w-full ${onSeek ? 'cursor-pointer' : ''}`} onClick={click}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#2c2d31" />
          <text x={pad.l - 6} y={y(t) + 4} fontSize={11} textAnchor="end" fill="#66645f" className="num">{fmt(t, ym < 10 ? 1 : 0)}</text>
        </g>
      ))}
      <text x={pad.l} y={H - 4} fontSize={11} fill="#66645f">0 s</text>
      <text x={W - pad.r} y={H - 4} fontSize={11} fill="#66645f" textAnchor="end">{fmt(xm, 1)} s</text>
      {yLabel && <text x={pad.l + 6} y={pad.t + 10} fontSize={11} fill="#a19e96">{yLabel}</text>}
      {series.map((s) => (
        <g key={s.name}>
          {area && <path d={areaPath(s.points)} fill={s.color} fillOpacity={0.16} />}
          <path d={path(s.points)} fill="none" stroke="#0f1012" strokeWidth={4} strokeLinejoin="round" />
          <path d={path(s.points)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
        </g>
      ))}
      {marker != null && <line x1={x(marker)} x2={x(marker)} y1={pad.t} y2={H - pad.b} stroke="#ffb547" strokeWidth={1.5} />}
    </svg>
  );
}

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}

/** Radar of 0–1 values. axes: [{label, value, display}] */
export function Radar({ axes, color, size = 260 }) {
  const c = size / 2;
  const R = c - 46;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    return [c + Math.cos(a) * r, c + Math.sin(a) * r];
  };
  const poly = axes.map((a, i) => pt(i, R * clamp(a.value ?? 0, 0, 1)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[300px]">
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <polygon key={k} points={axes.map((_, i) => pt(i, R * k).join(',')).join(' ')} fill="none" stroke="#2c2d31" />
      ))}
      {axes.map((a, i) => {
        const [x, y] = pt(i, R);
        const [lx, ly] = pt(i, R + 22);
        return (
          <g key={a.label}>
            <line x1={c} y1={c} x2={x} y2={y} stroke="#2c2d31" />
            <text x={lx} y={ly - 3} textAnchor="middle" fontSize={11} fill="#a19e96" className="font-display uppercase" letterSpacing={0.6}>{a.label}</text>
            <text x={lx} y={ly + 10} textAnchor="middle" fontSize={11} fill="#efeae0" className="num">{a.display}</text>
          </g>
        );
      })}
      <polygon points={poly} fill={color} fillOpacity={0.28} stroke={color} strokeWidth={2} strokeLinejoin="round" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, R * clamp(a.value ?? 0, 0, 1));
        return <circle key={a.label} cx={x} cy={y} r={3} fill={color} stroke="#0f1012" />;
      })}
    </svg>
  );
}

/** 0–100 dial for highlight scores. */
export function ScoreRing({ score, size = 64 }) {
  const r = size / 2 - 5;
  const len = 2 * Math.PI * r;
  const color = score >= 75 ? '#ff6b2c' : score >= 55 ? '#ffb547' : '#a19e96';
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#2c2d31" strokeWidth={5} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round"
              strokeDasharray={`${(len * score) / 100} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dy="0.35em" textAnchor="middle" fontSize={size * 0.36} fontWeight={800}
            className="font-display num" fill="#efeae0">{score}</text>
    </svg>
  );
}

/** Team-vs-team comparison: bars grow out from the middle. rows: [{label, a, b, digits, unit}] */
export function Butterfly({ rows, colorA, colorB }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const max = Math.max(1e-9, r.a ?? 0, r.b ?? 0);
        return (
          <li key={r.label} className="grid grid-cols-[4rem_1fr_8.5rem_1fr_4rem] items-center gap-2 text-sm">
            <span className="num text-right">{fmt(r.a, r.digits ?? 0)}</span>
            <span className="h-3 flex justify-end bg-raised rounded-sm overflow-hidden">
              <span style={{ width: `${(100 * (r.a ?? 0)) / max}%`, background: colorA }} className="rounded-sm" />
            </span>
            <span className="text-center font-display uppercase text-[13px] tracking-[0.1em] text-dim">{r.label}</span>
            <span className="h-3 flex bg-raised rounded-sm overflow-hidden">
              <span style={{ width: `${(100 * (r.b ?? 0)) / max}%`, background: colorB }} className="rounded-sm" />
            </span>
            <span className="num">{fmt(r.b, r.digits ?? 0)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Positions binned into 1 m squares on a dark court. */
export function HeatCourt({ positions, color = '#ff6b2c', children }) {
  const cells = new Map();
  for (const [x, y] of positions) {
    const k = `${Math.floor(clamp(x, 0, 27.99))},${Math.floor(clamp(y, 0, 14.99))}`;
    cells.set(k, (cells.get(k) ?? 0) + 1);
  }
  const max = Math.max(1, ...cells.values());
  return (
    <Court floor="flat" className="w-full">
      {[...cells].map(([k, v]) => {
        const [cx, cy] = k.split(',').map(Number);
        return <rect key={k} x={cx + 0.04} y={cy + 0.04} width={0.92} height={0.92} rx={0.12} fill={color} fillOpacity={0.15 + 0.85 * (v / max)} />;
      })}
      {children}
    </Court>
  );
}

/** Radar with several overlaid players. labels: [string]; series: [{name, color, values: [0-1]}] */
export function MultiRadar({ labels, series, size = 300 }) {
  const c = size / 2;
  const R = c - 44;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / labels.length;
    return [c + Math.cos(a) * r, c + Math.sin(a) * r];
  };
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[340px]">
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <polygon key={k} points={labels.map((_, i) => pt(i, R * k).join(',')).join(' ')} fill="none" stroke="#2c2d31" />
      ))}
      {labels.map((l, i) => {
        const [x, y] = pt(i, R);
        const [lx, ly] = pt(i, R + 20);
        return (
          <g key={l}>
            <line x1={c} y1={c} x2={x} y2={y} stroke="#2c2d31" />
            <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fill="#a19e96" className="font-display uppercase" letterSpacing={0.6}>{l}</text>
          </g>
        );
      })}
      {series.map((s, k) => (
        <polygon key={s.name} points={s.values.map((v, i) => pt(i, R * clamp(v, 0, 1)).join(',')).join(' ')}
                 fill={s.color} fillOpacity={k === 0 ? 0.26 : 0.14} stroke={s.color} strokeWidth={2}
                 strokeDasharray={k === 0 ? undefined : '5 4'} strokeLinejoin="round" />
      ))}
    </svg>
  );
}
