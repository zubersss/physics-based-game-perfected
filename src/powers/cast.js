// How he casts, whatever the power: he looks at something and presses a
// button. A press starts a move, holding it keeps the move going and it follows
// his eyes, letting go ends it. A finger on the world itself works the same way
// at the place it touches. Each power's moves are in a file of its own.
import { Vector3 } from 'three/webgpu';
import { KIND } from '../sim/bits.js';
import { WIND } from './wind.js';
import { STORM } from './storm.js';
import { TIME } from './time.js';
import { SPACE } from './space.js';
import { GRAVITY } from './gravity.js';
import { WATER } from './water.js';
import { rnd, clamp, TAU, HUE } from './ways.js';

// buttons: the large one first. tap: what a touch on the world does. rest: which
// button a finger that stays on the world stands for. lock: how near the middle
// of the view (in points) someone must be to be taken as meant.
export const DECK = { wind: WIND, storm: STORM, time: TIME, space: SPACE, gravity: GRAVITY, water: WATER };
const LAMP = { wind: [0.5, 0.55, 0.5], storm: [5, 7, 13], time: [5, 3.4, 1.3], space: [4, 2, 8], gravity: [2.8, 1.9, 5.6], water: [1.0, 2.2, 3.0] };

export const core = {
  // --- pressing ----------------------------------------------------------------
  press(id, at = null) {
    if (this.on) this.leave(); const D = DECK[this.chosen], M = D.buttons.find((b) => b.id === id && (!b.needs || this[b.needs])) ?? D.tap; this.finger = at; const a = this.look(true), o = this.on = { M, id: M.id, power: this.chosen, t: 0, a, x: a.x, y: a.y, z: a.z };
    if (M.clip) this.act(M, M.swap && (this.turnabout = !this.turnabout)); this[M.do](o, a); return o;
  },
  // Some moves need a moment to be made, however short the press.
  unpress() { const o = this.on; if (!o) return; o.lifted = true; if (o.t < (o.M.least ?? 0)) { o.last = true; return; } this.leave(); },
  leave() {
    const o = this.on; this.on = null; this.finger = null; const { pose } = this.me.me; if (o && pose.act) { pose.release(); const c = pose.M.clips[pose.act.name]; this.calm = clamp(c.loop ? 0.4 : (c.n / 30 - pose.act.t) / pose.act.rate - 0.15, 0.3, 0.9); } else if (this.calm > 0.35) this.calm = 0.35; o?.done?.(o);
  },
  // A finger on the world: a touch, or one that stays and goes on pointing.
  tap(x, y) { if (this.on) return; this.press('tap', { x, y }); this.leave(); },
  touch(x, y) { this.press(DECK[this.chosen].rest, { x, y }); },
  steer(x, y) { if (this.finger) { this.finger.x = x; this.finger.y = y; } },

  // --- looking -------------------------------------------------------------------
  // The place on the glass that he means: under the finger, or a little above the middle.
  get spot() { const { canvas } = this.stage; return this.finger ? [this.finger.x, this.finger.y] : [(canvas.clientWidth || 1) / 2, (canvas.clientHeight || 1) * 0.46]; },
  // And what is there. Worked out once for each picture, and only now and then while nothing is cast.
  look(now = false) { if (now || !this.target || (this.on ? this.looked !== this.t : this.t - (this.looked ?? 0) > 0.12)) { this.looked = this.t; this.target = this.seek(...this.spot, DECK[this.chosen].lock ?? 40); } return this.target; },
  // The likeliest thing near a point on the glass: what is under it, or else whoever or whatever is close by.
  seek(sx, sy, reach) {
    const a = this.aim(sx, sy); if (['person', 'animal', 'body'].includes(a.what?.kind)) return a; const { camera, canvas } = this.stage, W = canvas.clientWidth || 1, H = canvas.clientHeight || 1, far = this.chosen === 'space' ? 90 : 45; const mine = this.target?.what?.of; let best = null, near = reach;
    const see = (x, y, z, of, kind) => { const v = this.eye ??= camera.position.clone(); v.set(x, y, z); if (v.distanceTo(camera.position) > far) return; v.project(camera); if (v.z > 1) return; const low = (1 - v.y) / 2 * H - sy, d = Math.hypot((v.x + 1) / 2 * W - sx, low * (low > 0 && !this.finger ? 0.4 : 1)) * (of === mine ? 0.45 : 1); if (d < near && this.seen(x, y, z)) { near = d; best = { of, kind, x, y, z }; } };
    for (const p of this.map.folk?.all ?? []) if (!p.limbo) see(p.x, p.y + 0.95, p.z, p, 'person'); for (const q of this.map.animals?.all ?? []) if (!q.limbo) see(q.x, q.y + 0.45, q.z, q, 'animal'); if (this.chosen !== 'space') for (const b of this.bodies.things) if (b !== this.held?.t && b.mass < 9000) see(b.x, b.y, b.z, b, 'body');
    if (!best) return a; const u = Math.hypot(best.x - camera.position.x, best.y - camera.position.y, best.z - camera.position.z); return { ...a, sky: false, far: u, x: best.x, y: best.y, z: best.z, ground: this.map.land.height(best.x, best.z), what: best };
  },
  // From him to a place, along the ground.
  toward(a, far = 20) { const { x, z } = this.me.pos, dx = a.sky ? a.d.x : a.x - x, dz = a.sky ? a.d.z : a.z - z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l, l: a.sky ? far : l }; },
  // The same place, but no farther off than that along the ground.
  within(a0, far) { const a = this.onGround(a0, far * 0.8), f = this.toward(a); if (f.l <= far) return a; const x = this.me.pos.x + f.x * far * 0.8, z = this.me.pos.z + f.z * far * 0.8, y = this.map.land.height(x, z); return { ...a, x, z, y, ground: y, what: null }; },
  // The same place, or the ground that far off if he looks at the sky.
  onGround(a, far) { const q = { ...a }; if (a.sky) { const l = Math.hypot(a.d.x, a.d.z) || 1; q.x = this.me.pos.x + a.d.x / l * far; q.z = this.me.pos.z + a.d.z / l * far; q.y = q.ground = this.map.land.height(q.x, q.z); q.what = null; q.sky = false; } return q; },
  living1(a) { return a.what?.kind === 'person' || a.what?.kind === 'animal' ? a.what.of : null; },
  floor(x, z) { return Math.max(this.map.land.height(x, z), this.wet(x, z) ?? -1e9); },

  // --- his body ----------------------------------------------------------------------
  // The movement, starting just short of the moment the power leaves it.
  act(M, flip = false) {
    const { pose } = this.me.me, c = pose.M.clips[M.clip], from = M.from ?? Math.max(0, (c.cue ?? 0) - (M.lead ?? 0.2)), rate = M.rate ?? 1.15; pose.play(M.clip + (flip ? '*' : ''), { legs: true, from, hold: M.keep ?? (c.loop ? 1 : null), rate, fade: 0.1, out: 0.32 }); pose.grip.L = pose.grip.R = M.grip ?? 'open';
    this.palm = M.hand === 'B' ? 'B' : (M.hand === 'L') !== flip ? 'L' : 'R'; this.me.casting = true; this.calm = M.keep || c.loop ? 1e9 : (c.n / 30 - from) / rate - 0.15; this.gather();
  },
  get palmAt() { return this.hands[this.palm ?? 'R']; },
  // Where both hands are, kept up every frame, and between them.
  feel() { const H = this.hands ??= { L: new Vector3(), R: new Vector3(), B: new Vector3() }; this.me.hand('L', H.L); this.me.hand('R', H.R); H.B.addVectors(H.L, H.R).multiplyScalar(0.5); return H; },
  // The power runs together in his hands...
  gather() { const { show } = this, hue = HUE[this.chosen], glow = this.chosen === 'wind' || this.chosen === 'water' ? 0 : 1; this.feel(); for (const S of this.palm === 'B' ? ['L', 'R'] : [this.palm]) { const of = this.hands[S]; for (let i = 0; i < 4; i++) { const airy = !glow, up = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.45); show.streak({ of, y: airy ? -up : rnd(0.15), by: airy ? up : rnd(0.2), r0: airy ? 0.16 + Math.random() * 0.22 : 0.55 + Math.random() * 0.3, r1: 0.03, turns: airy ? 0.9 + Math.random() * 0.8 : 0.5 + Math.random() * 0.5, wide: 0.012 + Math.random() * 0.02, hue, glow, life: 0.16 + Math.random() * 0.14 }); } } this.lit = 1; },
  // ... and plays round them for as long as he casts.
  aura(dt) {
    this.feel(); const { show, map } = this, p = this.chosen, want = this.me.casting ? (this.on ? 1 : 0.35) : 0; this.lit = (this.lit ?? 0) + (want - (this.lit ?? 0)) * Math.min(1, dt * 7); if (this.lit < 0.04) return; const at = this.palmAt, k = this.lit, hue = HUE[p], both = this.palm === 'B' ? ['L', 'R'] : [this.palm];
    if (this.steady !== this.t) show.shine(1, at.x, at.y, at.z, 1.7, LAMP[p].map((v) => v * k * (0.8 + Math.random() * 0.25)), 0.08, false); if (!this.on && Math.random() > 0.3) return;
    for (const S of both) { const of = this.hands[S];
      if (p === 'storm') { if (Math.random() < dt * 24 * k) { const q = Math.random() * TAU, r = 0.12 + Math.random() * 0.2; show.bolt(of, { x: of.x + Math.sin(q) * r, y: of.y + rnd(0.2), z: of.z + Math.cos(q) * r }, { wide: 0.004, forks: 0, jag: 0.35, life: 0.07, live: true }); } }
      else if (Math.random() < dt * 13 * k) show.streak({ of, y: rnd(0.08), by: rnd(0.16), r0: 0.06 + Math.random() * 0.12, r1: 0.1 + Math.random() * 0.12, turns: 0.7 + Math.random() * 0.8, wide: p === 'wind' ? 0.03 : 0.013, hue, glow: p === 'wind' || p === 'water' ? 0 : 1, life: 0.3 + Math.random() * 0.25 });
      if (Math.random() < dt * 9 * k) { if (p === 'time') map.bits.toss(KIND.glint, 2, { x: of.x, y: of.y, z: of.z, spread: 0.12, vy: 0.25, wild: 0.3, life: 1 }); if (p === 'water') map.bits.toss(KIND.spray, 3, { x: of.x, y: of.y, z: of.z, spread: 0.08, vy: 0.4, wild: 0.5, life: 0.5 }); }
    }
  },
  // Something to be done in a moment, at a place that moves with the map.
  soon(t, f, a = null) { this.during(t, () => {}, f, (dx, dz) => { if (a) { a.x -= dx; a.z -= dz; } }); },

  // --- bearing things ------------------------------------------------------------------
  // Sets a living thing down somewhere else at once.
  put(p, x, y, z, vx = 0, vy = 0, vz = 0) { p.x = x; p.y = y; p.z = z; p.vx = p.vy = p.vz = 0; if (p.it) { p.it.first = true; p.pose.fresh = true; if (p.pose.cloth) p.pose.cloth.fresh = true; if (vx || vy || vz) { p.off = true; p.shove(vx, vy, vz); } } else { p.first = true; p.speed = 0; if (vx || vy || vz) this.map.animals.shove(p, vx, Math.max(vy, 0.9), vz); } },
  // Draws a thing, a person or an animal toward a place in the air.
  tow(t, X, Y, Z, dt, firm = 7, vx0 = 0, vy0 = 0, vz0 = 0) {
    if (t.body) { const vx = (X - t.x) * firm + vx0, vy = (Y - t.y) * firm + vy0, vz = (Z - t.z) * firm + vz0, l = Math.hypot(vx, vy, vz), m = l > 26 ? 26 / l : 1; this.bodies.steer(t, vx * m, vy * m, vz * m, Math.min(1, dt * 11), 0.02); return; }
    const p = t, f = Math.min(1, dt * 9), k = Math.min(6, firm), vx = (X - p.x) * k + vx0 - p.vx, vy = (Y - 0.6 - p.y) * k + vy0 - p.vy, vz = (Z - p.z) * k + vz0 - p.vz; if (p.it) { p.shove(vx * f, vy * f + 9.8 * dt, vz * f); p.off = true; } else { this.map.animals.shove(p, vx * f, 0, vz * f); p.vy += vy * f + 9.8 * dt; p.mode = 'fall'; }
  },
};
