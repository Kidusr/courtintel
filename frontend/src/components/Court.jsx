import { useId } from 'react';

// FIBA court, 28 x 15 m, drawn in metres. Children are SVG elements in the same coordinates.
const L = 28;
const W = 15;
const ARC_R = 6.75;
const CORNER_Y = 0.9;
const HOOP_X = 1.575;

function Half({ side }) {
  const x0 = side === 'left' ? 0 : L;
  const s = side === 'left' ? 1 : -1;
  const hx = x0 + s * HOOP_X;
  const dy = 7.5 - CORNER_Y;
  const dx = Math.sqrt(ARC_R ** 2 - dy ** 2);
  const sweep = side === 'left' ? 1 : 0;
  return (
    <g>
      <rect x={Math.min(x0, x0 + s * 5.8)} y={5.05} width={5.8} height={4.9} className="paint" />
      <path d={`M ${x0 + s * 5.8} 9.3 A 1.8 1.8 0 0 ${1 - sweep} ${x0 + s * 5.8} 5.7`} />
      <path d={`M ${x0 + s * 1.575} 6.25 A 1.25 1.25 0 0 ${sweep} ${x0 + s * 1.575} 8.75`} strokeOpacity={0.6} />
      <line x1={x0} y1={CORNER_Y} x2={hx + s * dx} y2={CORNER_Y} />
      <line x1={x0} y1={W - CORNER_Y} x2={hx + s * dx} y2={W - CORNER_Y} />
      <path d={`M ${hx + s * dx} ${CORNER_Y} A ${ARC_R} ${ARC_R} 0 0 ${sweep} ${hx + s * dx} ${W - CORNER_Y}`} />
      <line x1={x0 + s * 1.2} y1={6.6} x2={x0 + s * 1.2} y2={8.4} strokeWidth={0.1} />
      <circle cx={hx} cy={7.5} r={0.23} className="rim" />
    </g>
  );
}

/**
 * floor="wood": lit hardwood for the live view. floor="flat": dark floor for heatmaps and
 * small multiples, so orange data marks stand out.
 */
export default function Court({ children, className = '', title, floor = 'wood' }) {
  const id = useId().replace(/:/g, '');
  const wood = floor === 'wood';
  return (
    <svg viewBox={`-0.8 -0.8 ${L + 1.6} ${W + 1.6}`} className={className} role="img" aria-label={title}>
      {title && <title>{title}</title>}
      <defs>
        {/* Planks run along the court; staggered seams keep it from looking like stripes. */}
        <pattern id={`planks-${id}`} width={6} height={0.48} patternUnits="userSpaceOnUse">
          <rect width={6} height={0.24} fill="#c98c52" />
          <rect y={0.24} width={6} height={0.24} fill="#c4864c" />
          <line x1={0} y1={0.24} x2={6} y2={0.24} stroke="#a86f3c" strokeWidth={0.012} />
          <line x1={2.1} y1={0} x2={2.1} y2={0.24} stroke="#a86f3c" strokeWidth={0.012} />
          <line x1={4.7} y1={0.24} x2={4.7} y2={0.48} stroke="#a86f3c" strokeWidth={0.012} />
        </pattern>
        <radialGradient id={`light-${id}`} cx="50%" cy="45%" r="65%">
          <stop offset="0%" stopColor="#fff3dc" stopOpacity={0.18} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.22} />
        </radialGradient>
      </defs>
      <style>{`
        .lines-${id} { fill: none; stroke: ${wood ? '#fbf6ec' : '#efeae0'}; stroke-width: ${wood ? 0.07 : 0.05}; stroke-opacity: ${wood ? 0.92 : 0.28} }
        .lines-${id} .paint { fill: ${wood ? '#7d2f1c' : 'rgba(239,234,224,.035)'}; fill-opacity: ${wood ? 0.9 : 1} }
        .lines-${id} .rim { stroke: ${wood ? '#ff6b2c' : '#efeae0'}; stroke-width: 0.08 }
      `}</style>
      <rect x={-0.8} y={-0.8} width={L + 1.6} height={W + 1.6} fill={wood ? '#3a2415' : '#141517'} rx={0.3} />
      <rect x={0} y={0} width={L} height={W} fill={wood ? `url(#planks-${id})` : '#1a1b1e'} />
      <g className={`lines-${id}`}>
        <rect x={0} y={0} width={L} height={W} />
        <line x1={L / 2} y1={0} x2={L / 2} y2={W} />
        <circle cx={L / 2} cy={W / 2} r={1.8} className="paint" />
        <circle cx={L / 2} cy={W / 2} r={0.6} />
        <Half side="left" />
        <Half side="right" />
      </g>
      {wood && <rect x={0} y={0} width={L} height={W} fill={`url(#light-${id})`} pointerEvents="none" />}
      {children}
    </svg>
  );
}

export const COURT = { L, W };
