export const fmtTime = (s) => {
  if (s == null || Number.isNaN(s)) return '–';
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};

export const fmt = (v, digits = 1, unit = '') =>
  v == null || Number.isNaN(v) ? '–' : `${Number(v).toFixed(digits)}${unit}`;

export const pct = (v) => (v == null ? '–' : `${Math.round(v)}%`);

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Relative luminance (0–1) of a #rrggbb colour. */
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Text colour that reads on top of a team colour. */
export const inkOn = (hex) => (luminance(hex) > 0.3 ? '#14120f' : '#f5f1e8');

/** Edge for team colours that would vanish on the dark UI. */
export const edgeOn = (hex) => (luminance(hex) < 0.06 ? 'rgba(239,234,224,.6)' : 'transparent');

/** Team colour for chart marks on the dark UI: very dark kits are lifted towards grey so lines and bars stay visible. */
export function onDark(hex) {
  if (luminance(hex) >= 0.06) return hex;
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (200 - c) * 0.5);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export const teamColor = (match, team) => match?.teams?.[String(team)]?.color ?? '#6b6a66';

export const chartColor = (match, team) => onDark(teamColor(match, team));

export const playerById = (match, id) => match.players.find((p) => p.id === id);

export async function loadJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

/** Convex hull (monotone chain) of [x, y] points. */
export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

export const HIGHLIGHT_PARTS = {
  event: { label: 'Steal / pass', weight: 0.9 },
  transition: { label: 'Transition', weight: 0.6 },
  drive: { label: 'Rim attack', weight: 0.6 },
  speed: { label: 'Top speed', weight: 0.55 },
  crowd: { label: 'Paint crowd', weight: 0.35 },
};

export const ZONE_LABELS = {
  Rim: 'At the rim', Paint: 'Paint', Mid_Range: 'Mid-range', Corner_3PT: 'Corner three', Above_Break_3PT: 'Above the break',
};
