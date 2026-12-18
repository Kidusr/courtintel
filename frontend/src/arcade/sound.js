// Tiny synthesised sound effects (Web Audio). No audio files; created on first use after a click.
let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ type = 'sine', from, to = from, dur = 0.15, vol = 0.2, delay = 0 }) {
  const a = ac();
  if (!a || muted) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ dur = 0.2, vol = 0.25, freq = 3000, q = 0.8 }) {
  const a = ac();
  if (!a || muted) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export const sfx = {
  unlock: () => ac(),
  setMuted: (m) => { muted = m; },
  swish: () => noise({ dur: 0.28, vol: 0.35, freq: 4200, q: 0.6 }),
  rim: () => { tone({ type: 'square', from: 320, to: 290, dur: 0.12, vol: 0.08 }); tone({ type: 'square', from: 470, to: 430, dur: 0.1, vol: 0.05 }); },
  board: () => tone({ type: 'triangle', from: 150, to: 110, dur: 0.09, vol: 0.18 }),
  bounce: () => tone({ type: 'sine', from: 110, to: 70, dur: 0.12, vol: 0.25 }),
  score: (hot) => { tone({ type: 'triangle', from: hot ? 784 : 660, dur: 0.09, vol: 0.12 }); tone({ type: 'triangle', from: hot ? 1046 : 880, dur: 0.14, vol: 0.12, delay: 0.08 }); },
  miss: () => tone({ type: 'sine', from: 300, to: 180, dur: 0.22, vol: 0.08 }),
  buzzer: () => { tone({ type: 'sawtooth', from: 185, dur: 0.75, vol: 0.12 }); tone({ type: 'sawtooth', from: 190, dur: 0.75, vol: 0.08 }); },
  level: () => [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.12, vol: 0.1, delay: i * 0.07 })),
};
