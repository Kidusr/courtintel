// Side-on basketball shooting game. World units are metres; the hoop centre rests at x = 0.
import { sfx } from './sound.js';

const G = 9.81;
const R = 0.12;                       // ball radius
const RIM_Y = 3.05;
const RIM_HALF = 0.225;
const BOARD_OFF = 0.375;              // backboard face, behind the rim centre
const BOARD_LO = -0.15;               // board extent relative to rim height
const BOARD_HI = 0.9;
const THREE = 6.75;
const VIEW = { x0: -10.2, x1: 2.6, y0: -0.35, y1: 5.6 };
const WORLD_SPOTS = [1.8, 3.0, 4.2, 5.2, 6.0, 6.9, 7.6];

export const ASPECT = (VIEW.y1 - VIEW.y0) / (VIEW.x1 - VIEW.x0);

export const MODES = {
  classic: { label: 'Shootaround', time: 45, golden: true,
             desc: "Shoot from where this clip's players stood. Swish for a bonus point; three in a row puts you on a heater." },
  moving: { label: 'Moving hoop', time: 60, moving: true, golden: true,
            desc: 'The hoop slides and bobs on its rail, and speeds up every three makes.' },
  world: { label: 'Around the world', time: 75, world: true,
           desc: 'Seven spots from under the rim to deep three. Make it to move on; finish early for a time bonus.' },
  sudden: { label: 'Sudden death', lives: 3, golden: true, progressive: true,
            desc: 'No clock. Three misses and you are out. After three makes the hoop starts to move.' },
};

const rand = (a, b) => a + Math.random() * (b - a);

export class Game {
  constructor(canvas, { mode, spots, colorFor, onHud }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = mode;
    this.cfg = MODES[mode];
    this.clipSpots = spots;
    this.colorFor = colorFor;
    this.onHud = onHud;
    this.state = 'ready';
    this.reset();
    this.crowd = Array.from({ length: 1100 }, (_, i) => {
      const r1 = Math.sin(i * 12.9898) * 43758.5453;
      const r2 = Math.sin(i * 78.233) * 12345.678;
      return [VIEW.x0 + (r1 - Math.floor(r1)) * (VIEW.x1 - VIEW.x0), 4.35 + (r2 - Math.floor(r2)) * 1.25,
              ['#3a2c26', '#2a2d36', '#3b3627', '#2f2f33', '#41302a'][i % 5], (i % 7) / 7];
    });
    this._bind();
    this._resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this._loop);
  }

  reset() {
    Object.assign(this, {
      t: 0, score: 0, made: 0, shots: 0, streak: 0, best: 0, lives: this.cfg.lives ?? null,
      timeLeft: this.cfg.time ?? null, worldIdx: 0, spotIdx: 0, shot: null, aim: null, drag: null,
      particles: [], popups: [], trail: [], netKick: 0, rimShake: 0, shake: 0, spin: 0, golden: false,
      levelShown: 0, bonus: 0,
    });
    this.spot = this._nextSpot(true);
  }

  start() {
    sfx.unlock();
    this.reset();
    this.state = 'playing';
    this._hud();
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._resize);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this._down);
    c.removeEventListener('pointermove', this._move);
    c.removeEventListener('pointerup', this._up);
    c.removeEventListener('pointercancel', this._up);
  }

  // ------------------------------------------------------------------ rules

  get level() {
    return Math.floor(this.made / 3);
  }

  get moving() {
    return Boolean(this.cfg.moving || (this.cfg.progressive && this.level >= 1));
  }

  hoopAt(t) {
    if (!this.moving) return { x: 0, y: RIM_Y };
    const lv = this.cfg.progressive ? this.level - 1 : this.level;
    const ax = Math.min(1.5, 0.55 + 0.17 * lv);
    const ay = Math.min(0.65, 0.18 + 0.08 * lv);
    const w = 0.75 + 0.2 * lv;
    return { x: ax * Math.sin(w * t), y: RIM_Y + ay * Math.sin(1.6 * w * t + 1) };
  }

  _nextSpot(first = false) {
    if (this.cfg.world) {
      const d = WORLD_SPOTS[this.worldIdx];
      return { d, label: `Spot ${this.worldIdx + 1} of ${WORLD_SPOTS.length}`, team: 1, id: null };
    }
    if (this.mode === 'classic' && this.clipSpots?.length) {
      if (!first) this.spotIdx = (this.spotIdx + 1) % this.clipSpots.length;
      const s = this.clipSpots[this.spotIdx];
      return { ...s, label: s.id != null ? `#${s.id}'s spot` : 'Spot' };
    }
    const d = rand(2.2, 7.9);
    return { d, label: d >= THREE ? 'From deep' : d < 3.5 ? 'In close' : 'Mid-range', team: 1 + (Math.random() < 0.5), id: null };
  }

  _score(s) {
    const three = s.d >= THREE;
    const heater = this.streak >= 3;
    let pts = (three ? 3 : 2) + (s.touched ? 0 : 1);
    if (s.golden) pts *= 2;
    if (heater) pts *= 2;
    this.score += pts;
    this.made += 1;
    this.streak += 1;
    const label = s.touched ? (s.glass ? 'Bank shot' : 'Rolls in') : 'Swish';
    const extra = [s.golden && 'gold', heater && 'heater'].filter(Boolean).join(' + ');
    this._popup(`${label} +${pts}${extra ? `  (${extra})` : ''}`, heater || s.golden ? '#ff6b2c' : '#ffb547');
    this.netKick = 1;
    const h = this.hoopAt(this.t);
    const colors = s.golden ? ['#ffd34d', '#fff1b0', '#ffb547'] : ['#ff6b2c', '#ffb547', '#efeae0'];
    for (let i = 0; i < (s.touched ? 18 : 34); i++) {
      this.particles.push({ x: h.x, y: h.y - 0.2, vx: rand(-3, 3), vy: rand(1, 5.5), life: rand(0.6, 1.1), age: 0, c: colors[i % 3], r: rand(0.03, 0.07) });
    }
    if (s.touched) sfx.rim();
    sfx.swish();
    sfx.score(heater);
    if (this.cfg.world) {
      this.worldIdx += 1;
      if (this.worldIdx >= WORLD_SPOTS.length) {
        this.bonus = Math.ceil(this.timeLeft) * 2;
        this.score += 10 + this.bonus;
        this._popup(`Around the world! +${10 + this.bonus}`, '#ff6b2c');
        this._end();
      }
    }
    if (this.level > this.levelShown && (this.cfg.moving || this.cfg.progressive)) {
      this.levelShown = this.level;
      setTimeout(() => sfx.level(), 250);
      this._popup(this.cfg.progressive && this.level === 1 ? 'The hoop is moving!' : `Level ${this.level + 1}: faster`, '#efeae0', 1.3);
    }
  }

  _finish(s) {
    this.shot = null;
    this.trail = [];
    this.shots += 1;
    if (!s.made) {
      this.streak = 0;
      sfx.miss();
      this._popup('Miss', '#a19e96');
      if (this.lives != null) {
        this.lives -= 1;
        if (this.lives <= 0) { this._end(); return; }
      }
    }
    if (this.state === 'playing' && !(this.cfg.world && !s.made)) this.spot = this._nextSpot();
    this._hud();
  }

  _end() {
    if (this.state !== 'playing') return;
    this.state = 'over';
    sfx.buzzer();
    this._hud();
  }

  _popup(text, color, scale = 1) {
    this.popups.push({ text, color, born: performance.now(), scale });
  }

  _hud() {
    this.onHud?.({
      state: this.state, score: this.score, made: this.made, shots: this.shots, streak: this.streak,
      lives: this.lives, time: this.timeLeft, spot: this.spot, level: this.moving ? this.level + (this.cfg.progressive ? 0 : 1) : null,
      world: this.cfg.world ? { idx: this.worldIdx, total: WORLD_SPOTS.length } : null, bonus: this.bonus,
    });
  }

  // ------------------------------------------------------------------ physics

  _step(dt) {
    this.t += dt;
    this.netKick *= Math.exp(-dt * 4);
    this.rimShake *= Math.exp(-dt * 12);
    this.shake *= Math.exp(-dt * 14);
    for (const p of this.particles) { p.age += dt; p.vy -= G * 0.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    this.particles = this.particles.filter((p) => p.age < p.life);

    if (this.state === 'playing' && this.timeLeft != null) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft === 0 && !this.shot) this._end();
    }

    const s = this.shot;
    if (!s) return;
    const b = s.ball;
    const h0 = this.hoopAt(this.t - dt);
    const h = this.hoopAt(this.t);
    const hv = { x: (h.x - h0.x) / dt, y: (h.y - h0.y) / dt };
    const prevRel = b.y - h0.y;

    b.vy -= G * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    this.spin += (b.vx * dt) / R;
    if (this.streak >= 3 || s.golden) this.trail.push({ x: b.x, y: b.y, age: 0 });
    for (const p of this.trail) p.age += dt;
    this.trail = this.trail.filter((p) => p.age < 0.35);

    // Rim: front and back points, moving with the hoop. Collide in the hoop's frame.
    for (const px of [-RIM_HALF, RIM_HALF]) {
      const cx = h.x + px;
      const dx = b.x - cx;
      const dy = b.y - h.y;
      const d = Math.hypot(dx, dy);
      if (d < R + 0.012 && d > 0) {
        const nx = dx / d;
        const ny = dy / d;
        const rvx = b.vx - hv.x;
        const rvy = b.vy - hv.y;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          b.vx = (rvx - 1.5 * vn * nx) * 0.92 + hv.x;
          b.vy = (rvy - 1.5 * vn * ny) + hv.y;
          s.touched = true;
          this.rimShake = 0.05;
          this.shake = Math.min(6, this.shake + Math.abs(vn) * 1.2);
          if (performance.now() - (s.lastClank ?? 0) > 90) { sfx.rim(); s.lastClank = performance.now(); }
        }
        b.x = cx + nx * (R + 0.012);
        b.y = h.y + ny * (R + 0.012);
      }
    }
    // Backboard.
    const bx = h.x + BOARD_OFF;
    if (b.vx - hv.x > 0 && b.x + R > bx && b.x < bx + 0.12 && b.y > h.y + BOARD_LO && b.y < h.y + BOARD_HI) {
      b.x = bx - R;
      b.vx = -(b.vx - hv.x) * 0.55 + hv.x;
      s.touched = true;
      s.glass = true;
      sfx.board();
    }
    // Floor.
    if (b.y - R < 0) {
      if (Math.abs(b.vy) > 1.5) sfx.bounce();
      b.y = R;
      b.vy = -b.vy * 0.55;
      b.vx *= 0.8;
      s.bounces++;
    }
    // Through the hoop: centre crosses the rim plane downwards, between the rim points.
    const rel = b.y - h.y;
    if (!s.made && prevRel > 0 && rel <= 0 && b.vy - hv.y < 0 && b.x > h.x - RIM_HALF + 0.03 && b.x < h.x + RIM_HALF - 0.03) {
      s.made = true;
      this._score(s);
    }
    s.t += dt;
    if (s.bounces >= 2 || s.t > 4.5 || b.x > VIEW.x1 + 0.5 || b.x < VIEW.x0 - 1 || (s.made && b.y < 1)) this._finish(s);
  }

  // ------------------------------------------------------------------ drawing

  _resize = () => {
    const w = this.canvas.parentElement.clientWidth;
    const h = Math.round(w * ASPECT);
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = w;
    this.H = h;
  };

  sx(x) { return ((x - VIEW.x0) / (VIEW.x1 - VIEW.x0)) * this.W; }

  sy(y) { return this.H - ((y - VIEW.y0) / (VIEW.y1 - VIEW.y0)) * this.H; }

  get m() { return this.W / (VIEW.x1 - VIEW.x0); }

  release() { return { x: -this.spot.d + 0.2, y: 2.35 }; }

  _draw() {
    const { ctx, W, H } = this;
    const m = this.m;
    const sx = (x) => this.sx(x);
    const sy = (y) => this.sy(y);
    ctx.save();
    if (this.shake > 0.2) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);
    ctx.fillStyle = '#0f1012';
    ctx.fillRect(-10, -10, W + 20, H + 20);

    // Crowd: a slow shimmer, brighter when you're on a heater.
    const hot = this.streak >= 3;
    for (const [x, y, c, ph] of this.crowd) {
      const bob = hot ? Math.sin(this.t * 9 + ph * 20) * 0.04 : 0;
      ctx.fillStyle = c;
      ctx.globalAlpha = hot ? 0.9 : 0.7;
      ctx.beginPath();
      ctx.arc(sx(x), sy(y + bob), m * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Rail the hoop hangs from.
    ctx.fillStyle = '#26272b';
    ctx.fillRect(0, sy(5.25), W, m * 0.09);
    // Advertising boards.
    ctx.fillStyle = '#17181b';
    ctx.fillRect(0, sy(0.75), W, sy(0) - sy(0.75));
    ctx.fillStyle = '#ff6b2c';
    ctx.font = `700 ${Math.max(9, m * 0.3)}px "Barlow Condensed", sans-serif`;
    ctx.globalAlpha = 0.22;
    for (let x = VIEW.x0 + 0.4; x < VIEW.x1; x += 3.1) ctx.fillText('COURTINTEL', sx(x), sy(0.26));
    ctx.globalAlpha = 1;
    // Floor.
    ctx.fillStyle = '#c98c52';
    ctx.fillRect(0, sy(0), W, H - sy(0));
    ctx.strokeStyle = 'rgba(120,70,30,.35)';
    ctx.lineWidth = 1;
    for (let y = sy(0) + 5; y < H; y += 5) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = '#fbf6ec';
    ctx.font = `700 ${Math.max(9, m * 0.26)}px "Barlow Condensed", sans-serif`;
    for (const [d, label] of [[4.225, 'FREE THROW'], [THREE, '3PT']]) {
      ctx.fillRect(sx(-d) - 1.5, sy(0), 3, H - sy(0));
      ctx.fillText(label, sx(-d) + 5, H - 4);
    }
    if (this.cfg.world) {
      WORLD_SPOTS.forEach((d, i) => {
        ctx.fillStyle = i < this.worldIdx ? '#ff6b2c' : i === this.worldIdx ? '#ffb547' : 'rgba(251,246,236,.35)';
        ctx.beginPath();
        ctx.arc(sx(-d), sy(0) + (H - sy(0)) / 2, m * 0.09, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Hoop: hanger, board, rim, net. Shakes a little when hit.
    const h = this.hoopAt(this.t);
    const jig = this.rimShake * Math.sin(this.t * 90);
    const hx = h.x;
    const hy = h.y + jig;
    ctx.fillStyle = '#3a3b40';
    ctx.fillRect(sx(hx + BOARD_OFF + 0.12), sy(5.25), m * 0.08, sy(hy + BOARD_HI) - sy(5.25));
    ctx.fillStyle = 'rgba(233,230,223,.16)';
    ctx.fillRect(sx(hx + BOARD_OFF), sy(hy + BOARD_HI), m * 0.12, sy(hy + BOARD_LO) - sy(hy + BOARD_HI));
    ctx.fillStyle = '#e9e6df';
    ctx.fillRect(sx(hx + BOARD_OFF), sy(hy + BOARD_HI), m * 0.035, sy(hy + BOARD_LO) - sy(hy + BOARD_HI));
    ctx.fillStyle = '#ff6b2c';
    ctx.fillRect(sx(hx + BOARD_OFF) - m * 0.02, sy(hy + 0.45), m * 0.03, sy(hy + 0.02) - sy(hy + 0.45));

    // Aim guide: the first part of the arc only.
    if (this.aim && !this.shot) {
      const p = this.release();
      ctx.fillStyle = '#ffb547';
      for (let i = 1; i <= 14; i++) {
        const t = i * 0.03;
        ctx.globalAlpha = 1 - i / 15;
        ctx.beginPath();
        ctx.arc(sx(p.x + this.aim.vx * t), sy(p.y + this.aim.vy * t - 0.5 * G * t * t), 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const power = Math.min(1, Math.hypot(this.aim.vx, this.aim.vy) / 12.5);
      ctx.fillStyle = 'rgba(239,234,224,.15)';
      ctx.fillRect(sx(-this.spot.d) - m * 0.6, sy(2.6), m * 0.12, m * 1.4);
      ctx.fillStyle = power > 0.85 ? '#ff6b2c' : '#ffb547';
      ctx.fillRect(sx(-this.spot.d) - m * 0.6, sy(2.6) + m * 1.4 * (1 - power), m * 0.12, m * 1.4 * power);
    }

    // Shooter.
    const color = this.colorFor?.(this.spot.team) ?? '#ffb547';
    const fx = sx(-this.spot.d);
    ctx.strokeStyle = '#1f2024';
    ctx.lineWidth = m * 0.12;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fx - m * 0.12, sy(0.05)); ctx.lineTo(fx - m * 0.05, sy(0.95)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fx + m * 0.12, sy(0.05)); ctx.lineTo(fx + m * 0.05, sy(0.95)); ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(fx - m * 0.22, sy(1.75), m * 0.44, sy(0.9) - sy(1.75));
    ctx.fillStyle = luminanceHex(color) > 0.3 ? '#14120f' : '#f5f1e8';
    ctx.font = `800 ${m * 0.36}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(this.spot.id ?? '', fx, sy(1.2));
    ctx.fillStyle = '#8a6a55';
    ctx.beginPath(); ctx.arc(fx, sy(1.95), m * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6a55';
    ctx.lineWidth = m * 0.08;
    if (!this.shot && this.state !== 'over') { ctx.beginPath(); ctx.moveTo(fx + m * 0.15, sy(1.65)); ctx.lineTo(sx(-this.spot.d + 0.2), sy(2.25)); ctx.stroke(); }
    ctx.textAlign = 'left';

    // Heater / golden trail.
    for (const p of this.trail) {
      const a = 1 - p.age / 0.35;
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = this.shot?.golden ? '#ffd34d' : a > 0.5 ? '#ffb547' : '#ff6b2c';
      ctx.beginPath();
      ctx.arc(sx(p.x), sy(p.y), R * m * (0.4 + 0.6 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Ball.
    const b = this.shot?.ball ?? (this.state !== 'over' ? this.release() : null);
    if (b) {
      const golden = this.shot ? this.shot.golden : this.golden;
      ctx.save();
      ctx.translate(sx(b.x), sy(b.y));
      ctx.rotate(this.spin);
      ctx.fillStyle = golden ? '#f2c230' : '#e8702a';
      ctx.beginPath(); ctx.arc(0, 0, R * m, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = golden ? '#7a5a00' : '#3b1d0c';
      ctx.lineWidth = Math.max(1, m * 0.012);
      ctx.beginPath(); ctx.moveTo(-R * m, 0); ctx.lineTo(R * m, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -R * m); ctx.lineTo(0, R * m); ctx.stroke();
      ctx.beginPath(); ctx.arc(-R * m * 1.3, 0, R * m * 0.9, -0.8, 0.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(R * m * 1.3, 0, R * m * 0.9, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
      ctx.restore();
    }

    // Rim and net over the ball, so it drops through. The net stretches after a make.
    ctx.strokeStyle = '#ff6b2c';
    ctx.lineWidth = Math.max(2, m * 0.04);
    ctx.beginPath(); ctx.moveTo(sx(hx - RIM_HALF), sy(hy)); ctx.lineTo(sx(hx + BOARD_OFF), sy(hy)); ctx.stroke();
    const stretch = 0.42 + 0.22 * this.netKick * Math.abs(Math.cos(this.t * 14));
    ctx.strokeStyle = 'rgba(245,241,232,.78)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const top = hx - RIM_HALF + (i / 4) * 2 * RIM_HALF;
      const bottom = hx - RIM_HALF * 0.55 + (i / 4) * RIM_HALF * 1.1;
      ctx.beginPath(); ctx.moveTo(sx(top), sy(hy)); ctx.lineTo(sx(bottom), sy(hy - stretch)); ctx.stroke();
    }
    for (let k = 1; k <= 3; k++) {
      const y = hy - (k / 3) * stretch;
      const half = RIM_HALF * (1 - 0.45 * (k / 3));
      ctx.beginPath(); ctx.moveTo(sx(hx - half), sy(y)); ctx.lineTo(sx(hx + half), sy(y)); ctx.stroke();
    }

    // Particles.
    for (const p of this.particles) {
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.c;
      ctx.fillRect(sx(p.x), sy(p.y), p.r * m, p.r * m);
    }
    ctx.globalAlpha = 1;

    // Pop-up text.
    const now = performance.now();
    this.popups = this.popups.filter((p) => now - p.born < 1300);
    this.popups.forEach((p, i) => {
      const a = (now - p.born) / 1300;
      ctx.globalAlpha = 1 - a * a;
      ctx.fillStyle = p.color;
      ctx.font = `800 ${m * 0.5 * p.scale}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(p.text.toUpperCase(), sx(-2.6), sy(4.1 - i * 0.55 + a * 0.5));
    });
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  _loop = (now) => {
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.state !== 'ready') {
      while (dt > 0) { const h = Math.min(dt, 1 / 240); this._step(h); dt -= h; }
    } else {
      this.t += dt;
    }
    if (now - (this.hudAt ?? 0) > 100 && this.state === 'playing') { this.hudAt = now; this._hud(); }
    this._draw();
    this.raf = requestAnimationFrame(this._loop);
  };

  // ------------------------------------------------------------------ input

  _bind() {
    const c = this.canvas;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const toWorld = (px, py) => [VIEW.x0 + (px / this.W) * (VIEW.x1 - VIEW.x0), VIEW.y0 + ((this.H - py) / this.H) * (VIEW.y1 - VIEW.y0)];
    this._down = (e) => {
      if (this.state !== 'playing' || this.shot) return;
      try { c.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      this.drag = pos(e);
      this.aim = { vx: 0, vy: 0 };
    };
    this._move = (e) => {
      if (!this.drag) return;
      const [wx0, wy0] = toWorld(...this.drag);
      const [wx1, wy1] = toWorld(...pos(e));
      let vx = (wx0 - wx1) * 3.4;
      let vy = (wy0 - wy1) * 3.4;
      const sp = Math.hypot(vx, vy);
      if (sp > 12.5) { vx *= 12.5 / sp; vy *= 12.5 / sp; }
      this.aim = { vx, vy };
    };
    this._up = () => {
      if (!this.drag) return;
      this.drag = null;
      const a = this.aim;
      this.aim = null;
      if (!a || Math.hypot(a.vx, a.vy) < 2 || this.state !== 'playing') return;
      const golden = this.cfg.golden && Math.random() < 0.12;
      this.shot = { ball: { ...this.release(), vx: a.vx, vy: a.vy }, t: 0, bounces: 0, touched: false, made: false, d: this.spot.d, golden };
      if (golden) this._popup('Golden ball: double points', '#ffd34d', 0.8);
    };
    c.addEventListener('pointerdown', this._down);
    c.addEventListener('pointermove', this._move);
    c.addEventListener('pointerup', this._up);
    c.addEventListener('pointercancel', this._up);
    window.addEventListener('resize', this._resize);
  }
}

function luminanceHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Shot spots from a match: each player's median position as a distance from the nearest basket. */
export function spotsFromMatch(match) {
  if (!match) return [];
  const hoops = [[1.575, 7.5], [26.425, 7.5]];
  return match.players.filter((p) => p.positions.length >= 5).map((p) => {
    const xs = p.positions.map((q) => q[0]).sort((a, b) => a - b);
    const ys = p.positions.map((q) => q[1]).sort((a, b) => a - b);
    const mx = xs[xs.length >> 1];
    const my = ys[ys.length >> 1];
    const d = Math.min(...hoops.map(([hx, hy]) => Math.hypot(mx - hx, my - hy)));
    return { id: p.id, team: p.team, d: Math.min(8.6, Math.max(1.8, d)) };
  });
}
