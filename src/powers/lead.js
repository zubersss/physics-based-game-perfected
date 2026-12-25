// What he leads. Every power has one thing that hangs in the air before him
// and goes where he sends it: a whirlwind, a body of water, whatever weighs
// nothing, a ball of lightning, a bubble of time, a tear in space. The pad
// moves it any way over the ground, the slider lifts it, and four buttons say
// what is to become of it. Nothing led, the buttons work on what he looks at.
import { KIND } from '../sim/bits.js';
import { MOVES, HUE } from './spells.js';

const rnd = (n = 1) => (Math.random() - 0.5) * 2 * n, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), TAU = 6.2832;
const NEAR = 3.6, FAR = 34, PACE = 13, IDLE = 45;

// hold: his movement while he steers. rail: what the slider does, from where
// to where, and where it starts. A button with `sign` is one of the strokes in
// spells.js; `keep` goes on for as long as it is pressed, and `least` at least
// so long. One with `own` is found below; `lit` says when it is switched on.
export const DECK = {
  wind: { hold: { clip: 'wheel', hand: 'B', rate: 1.3 }, rail: { say: 'Lift', from: 0, to: 10, at: 0 }, buttons: [
    { id: 'push', say: 'Push', own: 'windPush' }, { id: 'pull', say: 'Pull', own: 'windPull' }, { id: 'gale', say: 'Gale', sign: 'hold', least: 0.9 }, { id: 'fly', say: 'Fly', own: 'flyOn', lit: (P) => P.me.aloft > 0 }] },
  storm: { hold: { clip: 'crown', hand: 'R', grip: 'claw', rate: 1.1 }, rail: { say: 'Lift', from: 0.9, to: 12, at: 0.2 }, buttons: [
    { id: 'bolt', say: 'Bolt', sign: 'slide', way: 'up' }, { id: 'many', say: 'Many', sign: 'wiggle', keep: true, least: 0.7 }, { id: 'sky', say: 'Sky', sign: 'slide', way: 'down' }, { id: 'storm', say: 'Storm', own: 'stormCall', lit: (P) => P.stormWant > 0.9 }] },
  time: { hold: { clip: 'clock', hand: 'B' }, rail: { say: 'Size', from: 3, to: 15, at: 0.35 }, buttons: [
    { id: 'stop', say: 'Stop', own: 'timeMode', lit: (P) => P.charge?.mode === 'stop' }, { id: 'back', say: 'Back', own: 'timeMode', lit: (P) => P.charge?.mode === 'back' }, { id: 'fast', say: 'Fast', own: 'timeMode', lit: (P) => P.charge?.mode === 'fast' }, { id: 'sun', say: 'Sun', own: 'sunOn', lit: (P) => P.on?.key === 'sun' }] },
  space: { hold: { clip: 'weave', hand: 'B' }, rail: { say: 'Lift', from: 1.3, to: 11, at: 0.08 }, buttons: [
    { id: 'step', say: 'Step', sign: 'slide', way: 'up' }, { id: 'bring', say: 'Bring', sign: 'slide', way: 'down' }, { id: 'gates', say: 'Gates', own: 'gatesOn', lit: (P) => !!P.gates }, { id: 'shatter', say: 'Shatter', sign: 'wiggle', keep: true }] },
  gravity: { hold: { clip: 'orbit', hand: 'B' }, rail: { say: 'Lift', from: 0.9, to: 12, at: 0.13 }, buttons: [
    { id: 'slam', say: 'Slam', own: 'slam' }, { id: 'throw', say: 'Throw', own: 'toss' }, { id: 'spin', say: 'Spin', own: 'spinOn', lit: (P) => !!P.charge?.spin }, { id: 'quake', say: 'Quake', sign: 'wiggle', keep: true, least: 0.5 }] },
  water: { hold: { clip: 'circle', hand: 'B', from: 0.5, keep: 1.3 }, rail: { say: 'Lift', from: 1.0, to: 11, at: 0.12 }, buttons: [
    { id: 'throw', say: 'Throw', own: 'toss' }, { id: 'pour', say: 'Pour', own: 'pour' }, { id: 'freeze', say: 'Freeze', own: 'freeze' }, { id: 'wave', say: 'Wave', own: 'wave' }] },
};
const MODE = { slow: 0.07, stop: 0, fast: 3.2 };

export const lead = {
  // --- the pad and the slider ---------------------------------------------------
  // The thumb is on the pad: what he leads is there at once.
  hold(on) { this.gripped = on; if (on) { if (!this.charge) this.call(); if (this.charge) this.charge.idle = 0; } else { this.tilt.x = this.tilt.y = 0; const { pose } = this.me.me; if (!this.on && pose.act?.lead) { pose.release(); this.calm = 0.4; } } },
  // How far the thumb leans, each way from -1 to 1.
  lean(x, y) { this.tilt.x = x; this.tilt.y = y; },
  // A tap: call it, or let it go.
  tapped(was) { if (was) this.letGo(); },
  get level() { return this.me.aloft > 0 ? clamp((this.me.aloft - 1) / 17) : this.charge?.v ?? DECK[this.chosen].rail.at; },
  raise(v) { v = clamp(v); if (this.me.aloft > 0) { this.me.aloft = 1 + v * 17; return; } if (!this.charge) this.call(); const c = this.charge; if (c) { c.v = v; c.idle = 0; } },

  // --- the buttons ----------------------------------------------------------------
  press(id) {
    const b = DECK[this.chosen].buttons.find((q) => q.id === id); if (!b) return; if (b.own) { this[b.own](b); return; }
    this.reachOut(); this.sign(b.sign, { way: b.way, n: 1 }); if (this.on) { this.on.button = b; }
  },
  // Dragging a button that is held turns what it does.
  bend(dx, dy) { const f = this.finger, o = this.on; if (!f || !o?.button) return; f.x = o.fx + dx * 2.2; f.y = o.fy + dy * 1.4; o.pull = dx; },
  unpress() { const o = this.on; if (!o?.button) return; if (o.t < (o.button.least ?? 0)) o.last = true; else this.leave(); },
  // As a finger on the middle of the view, or on what he leads.
  reachOut() { const { canvas } = this.stage, c = this.charge; this.touch((canvas.clientWidth || 1) / 2, (canvas.clientHeight || 1) * 0.46, true); if (c && c.power !== 'time') { this.finger.led = true; this.target = this.under(c); } },
  // One of the strokes, by its name in spells.js, made by a button.
  stroke(kind, way, b, key = null) { this.reachOut(); this.sign(kind, { way, n: 1 }); if (this.on) { this.on.button = b; if (key) this.on.key = key; } return this.on; },
  // What lies under what he leads.
  under(c) {
    const { map, me } = this, { x, z } = c, g = map.land.height(x, z), l = Math.hypot(x - me.pos.x, z - me.pos.z) || 1, a = { d: { x: (x - me.pos.x) / l, y: 0, z: (z - me.pos.z) / l }, far: l, x, y: g, z, ground: g, what: null, sky: false }, mine = new Set((c.in ?? []).map((q) => q.t ?? q.p)); let near = 1.7; const see = (of, kind, px, py, pz, r = 0) => { const d = Math.hypot(px - x, pz - z) - r; if (d < near && !mine.has(of)) { near = d; a.what = { of, kind, x: px, y: py, z: pz }; a.y = py; } };
    for (const p of map.trees.close) if (!p.gone && p.picture) see(p, 'tree', p.x, p.y + 1.6 * p.t.scale, p.z); for (const b of this.bodies.things) if (!b.gulped) see(b, 'body', b.x, b.y, b.z, b.size); this.living(x, z, 1.7, (p) => { if (!mine.has(p)) see(p, p.it ? 'person' : 'animal', p.x, p.y + 0.8, p.z); });
    if (!a.what) for (const h of map.places.homes) { if (h.plan === 5 || h.down || Math.hypot(h.lx - x, h.lz - z) > h.reach + 1) continue; const dx = x - h.lx, dz = z - h.lz, u = dx * h.cos - dz * h.sin, w = dx * h.sin + dz * h.cos; if (h.I.solid.some(([p, q, hu, hv]) => Math.abs(u - p) < hu + 0.7 && Math.abs(w - q) < hv + 0.7)) { a.what = { of: h, kind: 'house', x, y: a.y = h.y + clamp(c.y - h.y, 1.4, h.tall * 0.7), z }; break; } }
    return a;
  },

  // --- what he leads ------------------------------------------------------------------
  call(at = null) {
    const { canvas } = this.stage, me = this.me.pos, yaw = this.me.yaw, s = Math.sin(yaw), n = Math.cos(yaw), D = DECK[this.chosen]; this.release(); const found = at || this.chosen !== 'gravity' ? null : this.liftable(), a = found ?? this.onGround(at ?? this.seek((canvas.clientWidth || 1) / 2, (canvas.clientHeight || 1) * 0.46, true), 9.5), dx = a.x - me.x, dz = a.z - me.z, d = clamp(-(dx * s + dz * n), NEAR, a.what || found ? 24 : 9.5), q = clamp(dx * n - dz * s, -d, d);
    const c = this.charge = { power: this.chosen, d, q, v: D.rail.at, t: 0, idle: 0, x: me.x - s * d + n * q, z: me.z - n * d - s * q, vx: 0, vz: 0, vy: 0, h: this.chosen === 'time' || this.chosen === 'wind' ? 0 : 0.7, in: [], n: 0, turn: 0, beat: 0 }; c.g = this.floor(c.x, c.z); c.y = c.g + c.h; this[`${this.chosen}Lead`](c, a); return c;
  },
  // What gravity can take up, of all that lies before him: a loose thing, a barrel or a stone, someone, an animal. Something he looks straight at comes first.
  liftable() {
    const { map, me } = this, { x, z } = me.pos, s = Math.sin(me.yaw), n = Math.cos(me.yaw), { ground } = map; let best = null, top = 0; const see = (px, py, pz, worth, what = null) => { const dx = px - x, dz = pz - z, ahead = -(dx * s + dz * n), side = Math.abs(dx * n - dz * s); if (ahead < 2.5 || ahead > 20 || side > ahead * 0.62) return; const k = worth / (4 + ahead + side * 2.2); if (k > top) { top = k; best = { x: px, y: py, z: pz, ground: map.land.height(px, pz), sky: false, what, d: { x: dx, y: 0, z: dz } }; } };
    for (const t of this.bodies.things) if (!t.tree && !t.gulped) see(t.x, t.y, t.z, 1.3); for (const q of map.places.stands) { const gone = this.ruin.live.get(q)?.gone; if (Math.hypot(q.lx - x, q.lz - z) < 55) for (const o of q.list) if (!gone?.[o.piece]) see(q.lx + o.mid.x, q.y + o.mid.y, q.lz + o.mid.z, 1); }
    for (const c of map.stones.cells.values()) if (Math.abs(c.cx - ground.ox - x) < 34 && Math.abs(c.cz - ground.oz - z) < 34) for (const q of c.stones) { const size = map.stones.size(q); if (size > 0.24 && size < 0.8) see(q.x - ground.ox, q.y, q.z - ground.oz, 0.9); }
    this.living(x, z, 20, (p) => see(p.x, p.y + 0.8, p.z, 0.7)); return best;
  },
  floor(x, z) { return Math.max(this.map.land.height(x, z), this.wet(x, z) ?? -1e9); },
  // Let go: it ends there, gently.
  letGo() { const c = this.charge; if (!c) return; this.charge = null; this.spill(c); c.done?.(c); },
  // What it carried falls.
  spill(c) { for (const q of c.in) if (q.t?.body) q.t.lift = 1; c.in.length = 0; },
  leading(dt) {
    const o = this.on, b = o?.button; if (b) { if (b.keep) { if ((o.tick = (o.tick ?? 0) - dt) <= 0) { o.tick = 0.13; o.n = Math.min(20, (o.n ?? 1) + 1); o.fed = this.t; o.more?.({}); } } if (o.last && o.t >= b.least) this.leave(); }
    if (this.finger?.led && this.charge && this.on?.M.steer) this.on.a = this.under(this.charge);
    const { me } = this, { pose } = me.me; if (this.showing && this.t > this.showing) { this.showing = 0; if (!this.gripped && !this.on) { pose.release(); this.calm = Math.min(this.calm, 0.4); } }
    if (this.gripped && !this.charge && !this.on && !this.showing && Math.hypot(this.tilt.x, this.tilt.y) > 0.3) this.call(); const c = this.charge; if (!c) return; const D = DECK[c.power]; if (this.gripped && !this.on && !this.showing && (pose.act?.lead ? pose.act.hold === null : this.calm < 0.3 || this.calm > 1e6)) { this.act(D.hold); pose.act.hold ??= 1; pose.act.lead = true; }
    // The pad says how fast it goes, and which way as he sees it.
    const { x, y } = this.tilt, p = Math.min(1, Math.hypot(x, y)), v = p > 0.08 ? PACE * p * p * (0.55 + c.d * 0.035) / p : 0; c.t += dt; c.idle = this.gripped || o ? 0 : c.idle + dt; if (c.idle > IDLE) { this.letGo(); return; } c.q += x * v * dt; c.d = clamp(c.d - y * v * dt, NEAR, FAR); const wide = c.d * 0.95 + 1; c.q = clamp(c.q, -wide, wide);
    const s = Math.sin(me.yaw), n = Math.cos(me.yaw), tx = me.pos.x - s * c.d + n * c.q, tz = me.pos.z - n * c.d - s * c.q, ex = (tx - c.x) * 7, ez = (tz - c.z) * 7, l = Math.hypot(ex, ez), m = l > 21 ? 21 / l : 1, k = Math.min(1, dt * 12), was = c.y; c.vx += (ex * m - c.vx) * k; c.vz += (ez * m - c.vz) * k; c.x += c.vx * dt; c.z += c.vz * dt;
    if (c.power !== 'time') { const want = D.rail.from + (D.rail.to - D.rail.from) * c.v; c.h += (want - c.h) * Math.min(1, dt * 5.5); const g = this.floor(c.x, c.z); c.g += (g - c.g) * Math.min(1, dt * 9); c.y = c.g + c.h; } else { c.g = c.y = this.map.land.height(c.x, c.z); c.r = D.rail.from + (D.rail.to - D.rail.from) * c.v; } c.vy = (c.y - was) / Math.max(dt, 1e-3); c.step(dt);
    // A thread of it runs from his hand for as long as he steers.
    if (this.gripped && c.power !== 'storm' && Math.random() < dt * 20) { const h = this.hands[Math.random() < 0.5 ? 'L' : 'R']; this.show.streak({ x: h.x, y: h.y, z: h.z, bx: c.x - h.x, by: c.y + (c.power === 'wind' ? 1.6 : 0) - h.y, bz: c.z - h.z, r0: 0.03, r1: 0.35, turns: rnd(0.8), wide: c.power === 'wind' || c.power === 'water' ? 0.05 : 0.025, hue: c.power === 'wind' ? [0.62, 0.62, 0.58] : HUE[c.power], glow: c.power === 'wind' || c.power === 'water' ? 0 : 1, life: 0.3 }); }
  },
  // Takes up what is near it...
  gather2(c, reach, most, heavy) {
    if (c.in.length >= most) return; const has = new Set(c.in.map((q) => q.t ?? q.p)); for (const t of this.bodies.things) { if (c.in.length >= most) return; if (has.has(t) || t.tree || t.gulped || !t.body || t.mass > heavy || (t.free ?? 0) > this.t || Math.hypot(t.x - c.x, t.z - c.z) > reach + t.size * 0.6 || Math.abs(t.y - c.y) > reach + 1) continue; t.lift = 0; c.in.push({ t, k: c.n++ }); this.stage.sound?.play('rise', { at: t, gain: 0.25, rate: 1.5 }); }
    this.living(c.x, c.z, reach, (p) => { if (c.in.length >= most || has.has(p) || (p.free ?? 0) > this.t || Math.abs(p.y + 0.8 - c.y) > reach + 0.8) return; c.in.push({ p, k: c.n++ }); });
  },
  // ... and bears it along, each thing in a place of its own.
  bear(c, dt, R, firm = 7) {
    c.in = c.in.filter(({ t, p }) => (t ? t.body && !t.gulped && !t.gone : !p.gone && !p.limbo) && Math.hypot((t ?? p).x - c.x, (t ?? p).z - c.z) < 16); const n = c.in.length; if (!n) return; let bulk = 0; for (const q of c.in) bulk += (q.t?.size ?? 0.6); const wide = n === 1 ? 0 : Math.max(R, bulk * 0.45); c.in.forEach((q, i) => { const a = q.k * 2.4 + c.turn, r = wide * Math.sqrt((i + 0.6) / n), X = c.x + Math.sin(a) * r, Z = c.z + Math.cos(a) * r, Y = Math.max(this.floor(X, Z) + (q.t?.size ?? 0.2) * 0.8, c.y + Math.sin(q.k * 1.9 + this.t * 1.2) * (0.12 + wide * 0.22)); this.tow(q.t ?? q.p, X, Y, Z, dt, firm, c); });
  },
  tow(t, X, Y, Z, dt, firm = 7, by = null) {
    if (t.body) { const vx = (X - t.x) * firm + (by?.vx ?? 0) * 0.7, vy = (Y - t.y) * firm + (by?.vy ?? 0) * 0.5, vz = (Z - t.z) * firm + (by?.vz ?? 0) * 0.7, l = Math.hypot(vx, vy, vz), m = l > 26 ? 26 / l : 1; this.bodies.steer(t, vx * m, vy * m, vz * m, Math.min(1, dt * 11), 0.02); return; }
    const p = t, f = Math.min(1, dt * 9), vx = (X - p.x) * 6 + (by?.vx ?? 0) * 0.6 - p.vx, vy = (Y - 0.6 - p.y) * 6 - p.vy, vz = (Z - p.z) * 6 + (by?.vz ?? 0) * 0.6 - p.vz; if (p.it) { p.shove(vx * f, vy * f + 9.8 * dt, vz * f); p.off = true; } else { this.map.animals.shove(p, vx * f, 0, vz * f); p.vy += vy * f + 9.8 * dt; p.mode = 'fall'; }
  },
  // Sends off all it carries.
  hurlAll(c, vx, vy, vz, wild = 1.5) { for (const { t, p } of c.in) { if (t?.body) { t.lift = 1; t.free = this.t + 1.5; t.hurled = this.t + 3; this.bodies.steer(t, vx + rnd(wild), vy + rnd(wild * 0.5), vz + rnd(wild), 1); } else if (p) { p.free = this.t + 1.5; const k = 0.62; if (p.it) { p.shove(vx * k - p.vx, vy * k - p.vy, vz * k - p.vz); p.off = true; } else { this.map.animals.shove(p, vx * k, Math.max(1, vy * k), vz * k); } } } c.in.length = 0; },
  // Where he looks, to throw at.
  goal() { const { canvas } = this.stage; return this.aim((canvas.clientWidth || 1) / 2, (canvas.clientHeight || 1) * 0.42); },
  toGoal(c, v, least = 9) { const a = this.goal(), T = a.sky || a.far < 6 ? { x: c.x + a.d.x * 30, y: c.y + a.d.y * 30, z: c.z + a.d.z * 30 } : a, dx = T.x - c.x, dy = T.y - c.y, dz = T.z - c.z, l = Math.max(least, Math.hypot(dx, dy, dz)), n = Math.hypot(dx, dy, dz) || 1, time = l / v; return { a, time, vx: dx / n * v, vy: dy / n * v + 4.9 * Math.min(time, 1.4), vz: dz / n * v }; },
  // It goes on by itself for a while, and then it ends.
  goOff(c, vx, vz, life, end) { this.charge = null; this.during(life, (age, dt) => { c.t += dt; c.vx = vx; c.vz = vz; c.x += vx * dt; c.z += vz * dt; c.g = this.floor(c.x, c.z); c.y = c.g + c.h; c.step(dt); }, () => { end?.(); this.spill(c); c.done?.(c); }, (dx, dz) => this.shiftLed(c, dx, dz)); },
  shiftLed(c, dx, dz) { c.x -= dx; c.z -= dz; if (c.o) { c.o.x -= dx; c.o.z -= dz; } },
  // What he does with his hands for a button that is not a stroke.
  gesture(M, time = 0.7) { if (this.on || this.finger) this.leave(); this.act(M); this.showing = this.t + time; },

  // Wind: a whirlwind that takes up what it passes, on the ground or high above it.
  windLead(c) { const o = c.o = { bend: 1, t: 0.4, pace: 40 }; this.whirlStart(o, { x: c.x, z: c.z, ground: c.g, sky: false }); o.gust.swirl *= -1; c.step = (dt) => { o.t += dt; o.high = c.h; this.whirl(o, { x: c.x, z: c.z, sky: false }, dt); }; c.done = () => this.whirlEnd(o); },
  windPush(b) { const c = this.charge; if (!c) { this.stroke('slide', 'up', b); return; } const f = this.toward({ x: c.x, z: c.z }), o = c.o; this.gesture(MOVES.wind.up); this.soon(0.09, () => { if (this.charge !== c) return; this.blow(this.hands.B, { sky: false, x: c.x, y: c.y + 1, z: c.z }, 1.4, { more: 7, broad: 1.2 }); this.goOff(c, f.x * 16, f.z * 16, 1.15, () => { for (const t of this.bodies.things) if (Math.hypot(t.x - o.x, t.z - o.z) < 6 && t.body) { this.bodies.kick(t, f.x * 11, 4, f.z * 11, 4); t.hurled = this.t + 2; } this.living(o.x, o.z, 5, (p, d, shove) => shove(f.x * 7, 3, f.z * 7)); }); }); },
  windPull(b) { const c = this.charge; this.stroke('slide', 'down', b); if (c) { c.d = NEAR + 0.6; c.q *= 0.3; } },
  // He rides on the wind himself. The slider is then how high.
  flyOn() { const { me } = this; if (me.aloft > 0) { me.aloft = 0; this.stage.sound?.play('fall', { gain: 0.4, rate: 1.3 }); return; } me.aloft = 5; this.gesture({ clip: 'hoist', hand: 'B', rate: 1.2 }); const { x, y, z } = me.pos; this.stage.sound?.play(['gust1', 'gust3'], { gain: 1 }); this.stage.sound?.shake([20, 15, 30]); this.map.wind.gust({ x, z, r: 3.4, out: 13, lift: 8, swirl: 6, life: 0.3, fade: 0.4 }); this.map.bits.toss(KIND.leaf, 240, { x, y: y + 0.2, z, spread: 1.6, vy: 5, wild: 5, life: 9 }, true); this.map.bits.toss(KIND.dust, 60, { x, y: y + 0.2, z, spread: 1.2, vy: 1.5, wild: 4, life: 2 }); for (let i = 0; i < 12; i++) this.show.streak({ x, y: y + 0.2 + i * 0.12, z, by: 1.4, r0: 0.4, r1: 2.6, turns: 0.8, wide: 0.08, hue: [0.62, 0.6, 0.54], life: 0.5 }); },
  // The air that bears him.
  aloft(dt) { const { me, show } = this; if (!(me.lift > 0.3)) return; const { x, y, z } = me.pos; if (Math.random() < dt * 26) show.streak({ of: me.pos, x: 0, y: -0.9 + Math.random() * 1.2, z: 0, by: 0.7, r0: 0.5 + Math.random() * 0.5, r1: 0.8 + Math.random() * 0.9, turns: 0.6 + Math.random() * 0.6, wide: 0.03 + Math.random() * 0.09, hue: [0.62, 0.62, 0.58], life: 0.35 + Math.random() * 0.25 }); if (Math.random() < dt * 14) this.map.bits.toss(KIND.leaf, 6, { x, y: y - 0.8, z, spread: 1.2, vx: me.vel.x * 0.6, vy: 1.2, vz: me.vel.z * 0.6, wild: 2.2, life: 7 }, true); if (me.lift < 7) { const g = this.ride ??= this.map.wind.gust({ x, z, r: 3, out: 6, swirl: 5, lift: 3, life: 1, fade: 0.4 }); if (g.age > 0.5) this.ride = null; else Object.assign(g, { x, z }); } },

  // Water: as much as a man can hold together, and more over a stream.
  waterLead(c) {
    const { map, show, stage } = this; c.r = 0.35; c.full = 1.4; stage.sound?.play('splash', { at: c, gain: 0.9, rate: 0.6 }); stage.sound?.shake([16, 20, 24]); map.bits.toss(KIND.spray, 120, { x: c.x, y: c.g + 0.2, z: c.z, spread: 1.1, vy: 4.5, wild: 1.6, life: 0.9 }); this.frighten(c.x, c.z, 12, 0.6); let drip = 0; const dirn = [0, 1, 0];
    for (let i = 0; i < 9; i++) show.streak({ x: c.x, y: c.g + 0.1, z: c.z, by: c.h + 0.8, r0: 1.6, r1: 0.2, turns: 0.6 + Math.random() * 0.5, wide: 0.07, hue: HUE.water, life: 0.4 });
    c.step = (dt) => {
      const over = this.wet(c.x, c.z) !== null; if (over && c.h < 4) { c.full = Math.min(2.1, c.full + dt * 0.5); map.stream.drop(c.x, c.z, 1.2, -1.6, Math.min(1, dt * 6)); } c.r += (c.full - c.r) * Math.min(1, dt * 4); c.ball ??= show.take('balls'); const v = Math.hypot(c.vx, c.vy, c.vz); if (v > 0.8) { const k = Math.min(1, dt * 8); dirn[0] += (c.vx / v - dirn[0]) * k; dirn[1] += (c.vy / v - dirn[1]) * k; dirn[2] += (c.vz / v - dirn[2]) * k; } c.ball?.at.value.set(c.x, c.y, c.z, c.r * (1 + Math.sin(c.t * 2.3) * 0.03)); c.ball?.run.value.set(...dirn, clamp(v / 11, 0.05, 1.3));
      if (Math.random() < dt * (7 + v * 3)) map.bits.toss(KIND.spray, 7, { x: c.x, y: c.y - c.r * 0.5, z: c.z, spread: c.r * 0.6, vx: c.vx * 0.5, vy: -0.5, vz: c.vz * 0.5, wild: 0.9, life: 0.9 }); if (Math.random() < dt * 8) show.streak({ x: c.x, y: c.y + rnd(0.5), z: c.z, by: rnd(0.4), r0: c.r * 1.1, r1: c.r * 1.2, turns: 0.7, wide: 0.04, hue: HUE.water, life: 0.4 });
      if ((drip -= dt) <= 0) { drip = 0.16; map.wind.paint(c.x, c.z, 1 + c.r, { wet: c.h < 5 ? 0.5 : 0.25, scorch: -0.3 }); this.timber.douse(c.x, c.z, 2.6); this.gather2(c, c.r + 0.35, 7, 420); if (v > 4.5) { this.ruin.strike(c.x, c.y, c.z, c.r + 0.8, clamp(v / 11, 0.4, 1.6), { vx: c.vx * 0.5, vy: 0.6, vz: c.vz * 0.5, out: 0.4, most: 14 }); this.trees(c.x, c.z, c.r + 1.2, (p) => { p.vx += c.vx * 0.5; p.vz += c.vz * 0.5; this.hurt(p, c.vx, c.vz, v * 0.012); }); } } c.turn += dt * 0.9; this.bear(c, dt, c.r * 0.5, 5);
    };
    c.done = () => this.dropWater(c);
  },
  // It comes down as one: the higher, the harder.
  dropWater(c, k = 1) {
    const { map, show, stage } = this, ball = c.ball ?? show.take('balls'), x0 = c.x, z0 = c.z, y0 = c.y, g = this.floor(x0, z0), time = Math.sqrt(2 * Math.max(0.3, y0 - g) / 16), p = { x: x0, z: z0 }, r = c.r; c.ball = null; const force = k * clamp(0.5 + (y0 - g) * 0.13 + r * 0.2, 0.6, 2.4); stage.sound?.play('fall', { at: p, gain: 0.4, rate: 1.3 });
    this.during(time, (age) => { const y = y0 - 8 * age * age; ball?.at.value.set(p.x, y, p.z, r); ball?.run.value.set(0, -1, 0, clamp(age * 3, 0.2, 1.2)); if (Math.random() < 0.6) map.bits.toss(KIND.spray, 10, { x: p.x, y: y + r * 0.6, z: p.z, spread: r * 0.6, vy: -2, wild: 1.2, life: 0.9 }); }, () => { ball?.give(); this.burst(p.x, g, p.z, 0, 0, { what: { kind: 'none' } }); this.blast(p.x, g + 0.4, p.z, 3 + r, force, { vy: 1, out: 1.5, snap: 0.2 * force }); map.wind.paint(p.x, p.z, 3.5 + r, { wet: 1, scorch: -0.7, frost: -1 }); this.timber.douse(p.x, p.z, 5); for (let i = 0; i < 6; i++) { const q = i / 6 * TAU; map.stream.drop(p.x + Math.sin(q) * 1.4, p.z + Math.cos(q) * 1.4, 1.1, 2.6, 0.9); } const u = this.under({ x: p.x, z: p.z, y: g + 2, in: [] }); if (u.what?.kind === 'house') this.ruin.strike(p.x, u.y, p.z, 3, 2 * force, { vy: -4, out: 0.5 }); }, (dx, dz) => { p.x -= dx; p.z -= dz; });
  },
  pour(b) { const c = this.charge; if (!c) { this.stroke('slide', 'down', b); return; } this.gesture(MOVES.water.down); this.charge = null; this.spill(c); this.dropWater(c, 1.5); },
  freeze(b) {
    const c = this.charge; if (!c) { this.stroke('hold', null, b); return; } this.gesture(MOVES.water.hold); const { map, show, stage } = this, p = { x: c.x, z: c.z }, y0 = c.y, g = this.floor(c.x, c.z), time = Math.sqrt(2 * Math.max(0.2, y0 - g) / 13); this.charge = null; this.spill(c); c.ball?.give(); stage.sound?.play(['glass1', 'glass2'], { at: c, gain: 0.9, rate: 0.7 }); stage.sound?.crackle('ice', 1.2, c); stage.sound?.shake([12, 12, 12, 12, 30]); show.shine(0, c.x, c.y, c.z, 7, [2.2, 4.4, 6.4], 0.5); map.bits.toss(KIND.snow, 120, { x: c.x, y: c.y, z: c.z, spread: c.r, vy: 0.6, wild: 2.2, life: 2.6 });
    for (let i = 0; i < 20; i++) { const u = Math.random() * TAU, d = c.r * Math.sqrt(Math.random()); show.streak({ x: p.x + Math.sin(u) * d, y: y0 + rnd(c.r), z: p.z + Math.cos(u) * d, by: g - y0, r0: 0.02, r1: 0.05, turns: 0.1, wide: 0.07, hue: i % 2 ? [2.2, 3.2, 3.8] : [0.6, 0.9, 1.05], glow: i % 2, life: time * 1.2 + 0.05 }); }
    this.soon(time, () => { const o = { x: p.x, z: p.z }; this.chill(o); o.f.r = 2.2 + c.r; for (let i = 0; i < 26; i++) this.spike(p.x, p.z, 2 + c.r, 1.25); map.wind.paint(p.x, p.z, 3.4 + c.r, { frost: 1, scorch: -1 }); this.blast(p.x, g + 0.3, p.z, 2.6 + c.r, 1.5, { out: 1, vy: 1, snap: 0.2 }); this.shock(p.x, g, p.z, 0.8, 36); stage.sound?.play(['glass1', 'glass2'], { at: p, gain: 1, rate: 1.1 }); map.bits.toss(KIND.snow, 160, { x: p.x, y: g + 0.4, z: p.z, spread: 1.6, vy: 2.4, wild: 3, life: 2 }); this.frighten(p.x, p.z, 20, 1); }, p);
  },
  // A wall of water that runs away from him.
  wave() { const c = this.charge, me = this.me.pos, f = c ? this.toward(c) : { x: -Math.sin(this.me.yaw), z: -Math.cos(this.me.yaw) }, x = me.x + f.x * 2.4, z = me.z + f.z * 2.4; this.gesture(MOVES.water.side); this.map.bits.toss(KIND.spray, 90, { x, y: me.y + 0.6, z, spread: 1.4, vx: f.x * 8, vy: 2, vz: f.z * 8, wild: 1.6, life: 0.8 }); this.stage.sound?.play('splash', { gain: 1, rate: 0.5 }); this.stage.sound?.shake([24, 20, 40]); this.me.jolt(1, -f.x * 0.4, 0.3, -f.z * 0.4); this.frighten(x + f.x * 8, z + f.z * 8, 22, 1); this.roll(x, z, f.x, f.z, 24, 2.1); },

  // Gravity: what is there comes up, and hangs together in the air.
  gravityLead(c, a) {
    const { map, show, stage } = this; c.veil = show.veil('gravity'); c.r = 1.2; stage.sound?.play('deep2', { at: c, gain: 1, rate: 1 }); stage.sound?.play('rise', { at: c, gain: 0.6 }); stage.sound?.shake([20, 25, 30]); this.shock(c.x, c.g, c.z, 0.4, 40); this.frighten(c.x, c.z, 14, 0.9); c.noise = stage.sound?.play('rise', { at: c, gain: 0.3, rate: 0.5 }); const up = () => { map.wind.gust({ x: c.x, z: c.z, r: 3, lift: 11, life: 0.25, fade: 0.4 }); map.bits.toss(KIND.chip, 60, { x: c.x, y: c.g + 0.1, z: c.z, spread: 1.8, vy: 4, wild: 1.2, life: 4 }, true); map.bits.toss(KIND.dust, 24, { x: c.x, y: c.g + 0.2, z: c.z, spread: 1.6, vy: 2, wild: 0.8, life: 2 }); }; up();
    const tree = (p) => { if (p?.picture && this.timber.snap(p, rnd(1), rnd(1), 0.4) && p.log?.body) { const t = p.log.body; t.lift = 0; c.in.unshift({ t, k: 0 }); } }; if (a.what?.kind === 'tree') tree(a.what.of); const stone = () => { const q = this.boulders.find(c.x, c.z, 2.4, 0.24); return q && this.boulders.lift(q); }, first = a.what || c.in.length ? null : this.prop(c.x, a.y, c.z, 1.6) ?? stone(); if (first) { first.lift = 0; c.in.push({ t: first, k: c.n++ }); } this.loose(c.x, c.g, c.z, 2.8, 4, 0.8); this.gather2(c, 2.8, 9, 9000);
    c.step = (dt) => {
      c.r += ((c.spin ? 3.4 : 2.3) - c.r) * Math.min(1, dt * 6); c.turn += dt * (c.spin ? Math.min(7, c.spin += dt * 5) : 0.5); c.veil?.set(c.x, c.y, c.z, c.r + 0.3);
      if ((c.beat -= dt) <= 0) { c.beat = 0.16; const room = c.in.length < 9; if (room && c.h < 4.5) { if (c.in.length < 4 || Math.random() < 0.4) this.loose(c.x, c.g, c.z, c.in.length < 4 ? 4.6 : 2.6, 2, 0.7); } if (room) this.gather2(c, 2.5 + (c.in.length < 4 ? Math.min(3.2, c.t * 2.5) : 0), 9, 9000); if (this.gripped || c.spin) { const u = this.under(c); if (u.what?.kind === 'house') this.ruin.strike(c.x, c.y, c.z, 3, 1.7, { vy: 5, out: 0.1, most: 20 }); else if (u.what?.kind === 'tree' && this.gripped && c.t > 0.6 && c.in.length < 2 && c.h < 5) tree(u.what.of); } }
      this.bear(c, dt, c.spin ? 2.6 : 1.0, 7); if (Math.random() < dt * 9) map.bits.toss(KIND.dust, 1, { x: c.x + rnd(1.4), y: c.y - 1, z: c.z + rnd(1.4), spread: 0.6, vy: -0.6, wild: 0.2, life: 0.9 }); if (c.spin && Math.random() < dt * 20) show.streak({ x: c.x, y: c.y + rnd(0.8), z: c.z, by: 0.1, r0: 2.4 + Math.random(), r1: 2.4 + Math.random(), turns: 0.6, wide: 0.05, hue: HUE.gravity, glow: 1, life: 0.35 });
      if (Math.random() < dt * 14) map.bits.toss(KIND.leaf, 6, { x: c.x + rnd(2), y: c.y + rnd(1.4), z: c.z + rnd(2), spread: 0.5, vy: 0.9, wild: 0.6, life: 4 }, true);
    };
    c.done = () => { c.veil?.end(); c.noise?.stop(0.2); stage.sound?.play('fall', { at: c, gain: 0.4, rate: 1.4 }); };
  },
  spinOn() { if (!this.charge) this.call(); const c = this.charge; if (!c) return; if (c.spin) { c.spin = 0; return; } c.spin = 1.5; this.gesture(MOVES.gravity.circle, 1.1); this.stage.sound?.play('rise', { at: c, gain: 0.7, rate: 0.8 }); this.stage.sound?.shake([20, 30, 20]); },
  slam(b) {
    const c = this.charge; if (!c) { this.stroke('slide', 'down', b); return; } this.gesture(MOVES.gravity.down); this.soon(0.1, () => { if (this.charge !== c) return; this.charge = null; let load = 0; for (const { t } of c.in) load += t?.mass ?? 40; const p = { x: c.x, z: c.z }, g = this.floor(c.x, c.z), fall = Math.max(1, c.y - g), v = 26 + fall * 1.5; this.hurlAll(c, 0, -v, 0, 2); c.done(); for (let i = 0; i < 14; i++) this.show.streak({ x: p.x + rnd(2), y: c.y + 1.5, z: p.z + rnd(2), by: -fall - 1.5, r0: 0.1, r1: 0.1, turns: 0.2, wide: 0.06, hue: HUE.gravity, glow: 1, life: 0.2 }); this.stage.sound?.play(['swish1', 'swish2'], { at: c, gain: 0.8, rate: 0.6 }); this.soon(fall / v, () => { const u = this.under({ x: p.x, z: p.z, y: g + 2, in: [] }); this.crush({ ...u, what: u.what?.kind === 'body' ? null : u.what }, clamp(0.7 + load / 1800 + fall * 0.06, 0.8, 1.9)); }, p); });
  },
  // Where he looks: all that he holds, or the water itself. Holding nothing, he takes something up first.
  toss() {
    const go = (c) => { const { a, time, vx, vy, vz } = this.toGoal(c, c.power === 'water' ? 23 : 27), { stage } = this; this.charge = null; this.me.jolt(1.3, -vx * 0.02, 0.2, -vz * 0.02); stage.sound?.play(['swish1', 'swish2'], { gain: 0.8, rate: 0.7 }); stage.sound?.shake(45); this.frighten(a.x, a.z, 14, 0.8); for (let i = 0; i < 8; i++) this.show.streak({ x: c.x + rnd(0.7), y: c.y + rnd(0.7), z: c.z + rnd(0.7), bx: vx * 0.4, by: vy * 0.4, bz: vz * 0.4, r0: c.r * 0.6, r1: c.r * 0.9, turns: 0.5, wide: 0.06, hue: HUE[c.power], glow: c.power === 'water' ? 0 : 1, life: 0.35 }); this.map.wind.gust({ x: c.x, z: c.z, r: 2.4, vx: vx * 0.6, vz: vz * 0.6, lift: 3, life: 0.4, mx: vx, mz: vz, fade: 0.3 }); this.hurlAll(c, vx, vy, vz); if (c.power === 'gravity') { stage.sound?.play('boom1', { at: c, gain: 0.9, rate: 1.1 }); c.done(); return; } this.lob(c, a, time, vx, vy, vz); };
    const M = this.chosen === 'water' ? MOVES.water.tap : MOVES.gravity.fling, fresh = !this.charge; if (fresh) this.call(); const c = this.charge; if (!c) return; if (fresh && c.power === 'water') c.r = 0.8; this.gesture(M); this.soon(fresh && c.power === 'gravity' ? 0.32 : 0.12, () => { if (this.charge === c) go(c); });
  },
  // The body of water flies there and bursts.
  lob(c, a, time, vx, vy, vz) {
    const { map, show, stage } = this, ball = c.ball ?? show.take('balls'), p = { x: c.x, y: c.y, z: c.z }, r = c.r; c.ball = null; let v = vy, over = false; const l = Math.hypot(vx, vz) || 1; stage.sound?.play('splash', { at: p, gain: 0.7, rate: 0.8 });
    this.during(3, (age, dt) => { if (over) return; v -= 9.8 * dt; p.x += vx * dt; p.y += v * dt; p.z += vz * dt; const s = Math.hypot(vx, v, vz) || 1; ball?.at.value.set(p.x, p.y, p.z, r * 0.92); ball?.run.value.set(vx / s, v / s, vz / s, 1.5); if (Math.random() < dt * 60) map.bits.toss(KIND.spray, 12, { ...p, spread: r * 0.5, vx: vx * 0.3, vy: v * 0.3, vz: vz * 0.3, wild: 1.8, life: 0.9 }); const g = this.floor(p.x, p.z), wall = age > 0.05 && map.solids.hit(p.x, p.y, p.z, r * 0.4); if (p.y > g + r * 0.3 && !wall && age < 2.8) return; over = true; ball?.give(); const u = this.under({ x: p.x, y: p.y, z: p.z, in: [] }); this.burst(p.x, wall ? p.y : g, p.z, vx / l, vz / l, { what: wall ? { kind: 'none' } : null }); this.blast(p.x, p.y, p.z, 2.4 + r, 1 + r * 0.6, { vx: vx * 0.25, vy: 1, vz: vz * 0.25, out: 0.8, snap: 0.3 }); if (u.what?.kind === 'house') this.ruin.strike(p.x, p.y, p.z, 2.6 + r, 1.6 + r, { vx: vx * 0.3, vy: 1, vz: vz * 0.3, out: 0.4 }); }, () => { if (!over) ball?.give(); }, (dx, dz) => { p.x -= dx; p.z -= dz; });
  },

  // Storm: a ball of lightning, that strikes at whatever it comes near.
  stormLead(c) {
    const { show, stage, map } = this; stage.sound?.play(['thunder1', 'thunder2'], { at: c, gain: 0.5, rate: 1.7 }); stage.sound?.shake([14, 14, 30]); c.noise = stage.sound?.play('rumble2', { at: c, gain: 0.45, rate: 1.9 }); this.stormWant = Math.max(this.stormWant, 0.5); show.bolt(this.palmAt, c, { wide: 0.03, forks: 4, jag: 0.12, life: 0.2, live: true }); let arc = 0;
    c.step = (dt) => {
      this.stormLeft = Math.max(this.stormLeft, 3); const hot = this.gripped ? 1 : 0.55; show.shine(1, c.x, c.y, c.z, 7, [7, 10, 17].map((v) => v * hot * (0.7 + Math.random() * 0.5)), 0.08, false); this.steady = this.t;
      if ((arc -= dt) <= 0) { arc = 0.05; for (let i = 0; i < 2; i++) { const u = Math.random() * TAU, w = rnd(1), k = Math.sqrt(1 - w * w), r = 0.45 + Math.random() * 0.35, m = Math.random() * TAU; show.bolt({ x: c.x + Math.sin(m) * 0.35, y: c.y + rnd(0.35), z: c.z + Math.cos(m) * 0.35 }, { x: c.x + Math.sin(u) * k * r, y: c.y + w * r, z: c.z + Math.cos(u) * k * r }, { wide: 0.012, forks: 1, jag: 0.35, life: 0.07 }); } if (this.gripped) show.bolt(this.palmAt, c, { wide: 0.012, forks: 3, jag: 0.12, life: 0.06, live: true }); if (Math.random() < 0.3) map.bits.toss(KIND.spark, 3, { x: c.x, y: c.y, z: c.z, spread: 0.3, vy: 0, wild: 3, life: 0.7 }); }
      if ((c.beat -= dt) <= 0) {
        c.beat = this.gripped ? 0.13 + Math.random() * 0.08 : 0.5 + Math.random() * 0.5; const near = [], R = 3 + c.h * 0.4; this.living(c.x, c.z, R, (p) => near.push({ x: p.x, y: p.y + 0.8, z: p.z, kind: p.it ? 'person' : 'animal', of: p })); for (const b of this.bodies.things) if (Math.hypot(b.x - c.x, b.z - c.z) < R) near.push({ x: b.x, y: b.y, z: b.z, kind: 'body', of: b }); for (const p of map.trees.close) if (p.picture && !p.gone && Math.hypot(p.x - c.x, p.z - c.z) < R) near.push({ x: p.x, y: p.y + 2, z: p.z, kind: 'tree', of: p });
        const w = near.length && Math.random() < 0.6 ? near[Math.floor(Math.random() * near.length)] : null, u = Math.random() * TAU, d = Math.random() * (1.2 + c.h * 0.32), x = w?.x ?? c.x + Math.sin(u) * d, z = w?.z ?? c.z + Math.cos(u) * d; this.lick({ x, z, y: w?.y ?? map.land.height(x, z), what: w }, c, this.gripped ? 0.75 : 0.5); if (!w) { const h = this.under(c); if (h.what?.kind === 'house') this.ruin.strike(c.x, h.y, c.z, 2.2, 1.3, { out: 1.2, vy: 1 }); }
      }
    };
    c.done = () => { c.noise?.stop(0.2); this.strike(this.under(c), { from: c, power: 0.9 }); };
  },
  stormCall(b) { if (this.stormWant > 0.9) { this.stormWant = 0; this.stormLeft = 0; this.stage.sound?.play('rumble2', { gain: 0.4, rate: 0.8 }); return; } const o = this.stroke('circle', null, { ...b, keep: true, least: 1.2 }); if (o) o.last = true; },

  // Time: a bubble that goes with the pad, as wide as the slider says.
  timeLead(c) {
    c.mode ??= 'slow'; c.r = 6; this.slowAt({ x: c.x, z: c.z, sky: false }, c.r, MODE.slow, 3); const back = () => { const o = c.o; if (!o) return; this.rewindEnd(o); c.o = null; };
    c.step = (dt) => {
      if (c.mode === 'back') { if (this.slow) { this.slow.veil.end(); this.slow = null; } const o = c.o ??= (() => { const q = { t: 0, x: c.x, z: c.z }; this.rewindStart(q, { x: c.x, z: c.z, ground: c.g, sky: false }); return q; })(); o.t += dt; o.x = c.x; o.z = c.z; o.y = c.g; o.most = c.r; o.r = Math.min(o.r, c.r); this.rewind(o, null, dt); return; }
      back(); if (!this.slow || this.slow !== c.s) { this.slowAt({ x: c.x, z: c.z, sky: false }, c.r, MODE[c.mode], 3); c.s = this.slow; } const s = this.slow; if (!s) return; s.x = c.x; s.z = c.z; s.y = c.g; s.k = MODE[c.mode]; s.left = 3; s.r = c.r; s.now = Math.min(s.now ?? 1, c.r);
      if (c.mode === 'fast') { if (Math.random() < dt * 16) this.show.streak({ x: s.x, y: s.y + 0.3 + Math.random() * 3, z: s.z, by: 0.4, r0: 0.3, r1: s.r * (0.6 + Math.random() * 0.4), turns: 1 + Math.random() * 0.6, wide: 0.04, hue: HUE.time, glow: 1, life: 0.55 }); this.trees(s.x, s.z, s.r, (p) => { if (p.picture && p.bare < 0.92 && Math.random() < dt * 5) { this.timber.shed(p, 18); p.bare += 0.035; } }); this.map.wind.paint(s.x, s.z, s.r, { wet: -dt * 0.9, frost: -dt * 1.4 }); for (const f of this.frozen) if (Math.hypot(f.x - s.x, f.z - s.z) < s.r) f.left -= dt * 3; }
    };
    c.done = () => { back(); if (this.slow && this.slow === c.s) this.slow.left = 0; };
  },
  // Stopped, going back, or hurrying: once more, and it is only slow again.
  timeMode(b) { const was = this.charge?.mode; if (!this.charge) this.call(); const c = this.charge; if (!c) return; c.idle = 0; c.mode = was === b.id ? 'slow' : b.id; this.gesture({ stop: MOVES.time.down, back: MOVES.time.left, fast: MOVES.time.right, slow: MOVES.time.tap }[c.mode]); this.stage.sound?.play('clock', { at: c, gain: 0.9, rate: { stop: 0.7, back: 1.4, fast: 1.8, slow: 1 }[c.mode] }); this.stage.sound?.shake([12, 40, 12]); },
  // The sun goes on for as long as the button is held; drawn to the left, it goes back.
  sunOn(b) { const o = this.stroke('circle', null, b, 'sun'); if (!o) return; o.more = null; o.want = 0; o.step = (dt) => { const h = this.map.hours, want = Math.abs(o.pull ?? 0) > 14 ? clamp(o.pull / 46, -1, 1) : 0.6; o.run = (o.run ?? 0) + (want - (o.run ?? 0)) * Math.min(1, dt * 6); h.set((h.time + dt * o.run * 3.2 + 24) % 24); this.turned?.(h.time); if ((o.beat = (o.beat ?? 0) - dt) <= 0) { o.beat = 0.3; this.stage.sound?.play('tap', { gain: 0.35, rate: 1.5 }); this.stage.sound?.shake(5); } }; },

  // Space: a tear that swallows what it meets. Let go, it gives it all back there.
  spaceLead(c) { const o = c.o = { x: c.x, z: c.z, t: 0, a: { sky: false } }; this.riftStart(o, { x: c.x, z: c.z, sky: false, what: null }); c.step = (dt) => { o.t += dt; o.x = c.x; o.y = c.y; o.z = c.z; o.gust.x = c.x; o.gust.z = c.z; o.veil?.set(o.x, o.y, o.z, o.r); this.rift(o, null, dt); }; c.done = () => { o.a = { x: o.x, z: o.z, y: o.y, sky: false }; this.riftEnd(o); }; },
  gatesOn(b) { if (this.gates) { this.closeGates(); this.stage.sound?.play('suck2', { gain: 0.6, rate: 0.8 }); return; } const o = this.stroke('circle', null, { ...b, least: 0.5 }); if (o) o.last = true; },
};
