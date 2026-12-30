// Wind. He gathers a gale between his hands and lets it go; draws a river of
// air with his eyes, that carries leaves, barrels, people and himself; sets a
// whirlwind walking; or lets the wind take him up.
import { KIND } from '../sim/bits.js';
import { rnd, clamp, smooth, HUE, TAU } from './ways.js';

const AIR = [0.62, 0.62, 0.58];
export const WIND = {
  lock: 40, rest: 'river', tap: { id: 'tap', say: 'Gust', do: 'windTap', clip: 'throw', from: 0.3, hand: 'R', swap: true },
  buttons: [
    { id: 'gust', grow: 1.25, say: 'Gust', how: 'Hold to gather the wind, let go to send it.', do: 'windGust', clip: 'wheel', hand: 'B', rate: 1.9 },
    { id: 'river', say: 'River', how: 'Hold and look along the way it should run. It carries whatever is in it, and you too if you step in.', do: 'windRiver', clip: 'usher', hand: 'R', rate: 1.6, least: 0.5, lit: (P) => !!P.river },
    { id: 'twister', say: 'Twister', how: 'Hold and it goes where you look. Afterwards it wanders by itself.', do: 'windTwister', clip: 'crawl', hand: 'B', rate: 1.8, least: 0.5, lit: (P) => !!P.twister },
    { id: 'fly', say: 'Fly', how: 'Up on the wind, and down again. Look up to climb.', do: 'flyOn', clip: 'hoist', hand: 'B', rate: 1.2, lit: (P) => P.me.aloft > 0 },
  ],
};
const STEP = 2, LONG = 34, FLOW = 13;

export const wind = {
  windTap(o, a) { this.soon(0.06, () => this.blow(this.palmAt, a, 0.8), a); },
  // --- a gale ---------------------------------------------------------------------
  // The longer it is held the more air he has: leaves and dust come from all round.
  windGust(o) {
    const { map, stage, show, me } = this; o.air = 0; o.noise = stage.sound?.play('rumble', { gain: 0.35, rate: 1.7 }); stage.sound?.play(['swish1', 'swish2'], { gain: 0.6, rate: 0.7 }); const { x, z } = me.pos; o.gust = map.wind.gust({ x, z, r: 4, out: -9, swirl: 6, lift: 1, life: 1e9, fade: 0.2 }); map.bits.toss(KIND.leaf, 90, { x, y: me.pos.y + 0.2, z, spread: 3, vy: 1.6, wild: 2, life: 7 }, true);
    o.step = (dt) => {
      const { x, y, z } = me.pos, k = o.air = Math.min(1, o.air + dt / 1.25); Object.assign(o.gust, { x, z, age: 0, life: 1, r: 3.5 + 4 * k, out: -8 - 7 * k, swirl: 6 + 9 * k, lift: 2 + 3 * k }); if (Math.random() < dt * 60) { const q = Math.random() * TAU, r = 1.4 + Math.random() * 2.8; show.streak({ of: this.hands.B, y: rnd(0.5), by: rnd(0.7), r0: r, r1: 0.12, turns: 0.35 + Math.random() * 0.4, wide: Math.random() < 0.2 ? 0.02 : 0.16 + Math.random() * 0.4, hue: AIR, life: 0.32 + Math.random() * 0.2 }); map.bits.toss(KIND.leaf, 11, { x: x + Math.sin(q) * r, y: y + 0.2 + Math.random(), z: z + Math.cos(q) * r, spread: 0.5, vx: Math.cos(q) * 5 - Math.sin(q) * 4, vy: 2, vz: -Math.sin(q) * 5 - Math.cos(q) * 4, wild: 1, life: 6 }, true); }
      if (k > 0.35 && (o.beat = (o.beat ?? 0) - dt) <= 0) { o.beat = 0.22; stage.sound?.shake(6 + 14 * k); me.jolt(0.1 * k, rnd(1), rnd(1), rnd(1)); }
    };
    o.done = () => {
      o.noise?.stop(0.1); o.gust.age = o.gust.life = 1; this.act({ clip: 'push', hand: 'B', rate: 1.45, lead: 0.12 }); const k = o.air; this.soon(0.07, () => {
        const a = this.look(true), h = this.hands.B, f = this.toward(a); this.blow(h, a, 0.9 + 2.4 * k * k, { broad: 1 + 1.3 * k, more: 6 + 14 * k, far: k > 0.6 ? 40 : 0 }); if (k < 0.45) return;
        // A full gale runs as a wall: three abreast, with all the leaves of the wood before it.
        for (const s of [-1, 1]) map.wind.gust({ x: h.x + f.x * 3 - f.z * s * 4.5 * k, z: h.z + f.z * 3 + f.x * s * 4.5 * k, r: 4.2, vx: f.x * 24, vz: f.z * 24, lift: 4, life: 1.3, mx: f.x * 26, mz: f.z * 26, fade: 0.4 }); const p = { x: h.x, z: h.z }; let past = 0;
        this.during(1.35, (age) => { const d = 2 + age * 26; if (d - past < 1.6) return; past = d; for (let i = 0; i < 3; i++) { const s = rnd(6.5 * k), x = p.x + f.x * d - f.z * s, z = p.z + f.z * d + f.x * s, y = map.land.height(x, z); map.bits.toss(KIND.leaf, 26, { x, y: y + 0.3, z, spread: 1.4, vx: f.x * 14, vy: 3.4, vz: f.z * 14, wild: 3, life: 9 }, true); map.bits.toss(KIND.dust, 8, { x, y: y + 0.4, z, spread: 1.4, vx: f.x * 11, vy: 1.2, vz: f.z * 11, wild: 1.4, life: 1.8 }); show.streak({ x, y: y + 0.4 + Math.random() * 3, z, bx: f.x * 9, by: rnd(0.8), bz: f.z * 9, r0: 0.2, r1: 0.5, turns: rnd(0.5), wide: 0.25 + Math.random() * 0.5, soft: 0.45, hue: AIR, life: 0.4 }); } }, null, (dx, dz) => { p.x -= dx; p.z -= dz; }); this.me.jolt(1.6 * k, -f.x * 0.7, 0.3, -f.z * 0.7); stage.sound?.shake([30, 20, 70]); stage.sound?.play(['boom2'], { gain: 0.5 * k, rate: 1.2 }); this.frighten(h.x + f.x * 18, h.z + f.z * 18, 30, 1.2);
      });
    };
  },
  // --- a river of air ----------------------------------------------------------------
  // It runs out from him to where he looks and bends as he turns, a man's height above the ground.
  windRiver(o) {
    const { me, map, stage } = this, f = this.toward(this.look(true)), g = map.land.height(me.pos.x + f.x * 2, me.pos.z + f.z * 2), R = this.river = { p: [{ x: me.pos.x + f.x * 1.8, z: me.pos.z + f.z * 1.8, y: g + 1.3 }], fx: f.x, fz: f.z, at: this.t - 0.4, left: 1e9, go: 0, bite: 0, gusts: [], road: this.show.take('roads') }; stage.sound?.play(['gust1', 'gust2', 'gust3'], { gain: 0.9, rate: 1.1 }); stage.sound?.shake([20, 20, 30]); R.noise = stage.sound?.play('rumble', { gain: 0.4, rate: 1.9 }); this.frighten(me.pos.x + f.x * 14, me.pos.z + f.z * 14, 18, 0.5);
    o.step = (dt) => {
      const e = R.p.at(-1), a = this.look(), t = this.onGround(a, 60), dx = t.x - e.x, dz = t.z - e.z, l = Math.hypot(dx, dz), s = this.toward(a); if (R.p.length >= LONG) return; const ahead = l > 5 && (dx * s.x + dz * s.z) > 0, q = Math.min(1, dt * 7), wx = ahead ? dx / l : s.x, wz = ahead ? dz / l : s.z; R.fx += (wx - R.fx) * q; R.fz += (wz - R.fz) * q; const m = Math.hypot(R.fx, R.fz) || 1; R.fx /= m; R.fz /= m; R.go += dt * 30;
      while (R.go >= STEP && R.p.length < LONG) { R.go -= STEP; const b = R.p.at(-1), x = b.x + R.fx * STEP, z = b.z + R.fz * STEP, lift = a.sky ? clamp(a.d.y, 0, 0.5) * STEP : 0, y = Math.max(this.floor(x, z) + 1.3, b.y - 0.9, a.sky ? b.y + lift : -1e9); R.p.push({ x, z, y }); map.bits.toss(KIND.leaf, 26, { x, y: y - 0.9, z, spread: 1.2, vx: R.fx * 9, vy: 2, vz: R.fz * 9, wild: 1.6, life: 9 }, true); map.bits.toss(KIND.dust, 5, { x, y: y - 0.9, z, spread: 0.9, vx: R.fx * 7, vy: 0.6, vz: R.fz * 7, wild: 0.9, life: 1.5 }); }
    };
    o.done = () => { R.left = 8; };
  },
  // The nearest stretch of it: how far along, how far off, and which way it runs there.
  onRiver(x, z, y = null, reach = 2.6) { const R = this.river; let best = null, near = reach; for (let i = 0; i < R.p.length - 1; i++) { const a = R.p[i], b = R.p[i + 1], ux = b.x - a.x, uz = b.z - a.z, t = clamp(((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz)), px = a.x + ux * t, pz = a.z + uz * t, py = a.y + (b.y - a.y) * t, d = Math.hypot(x - px, z - pz); if (d < near && (y === null || Math.abs(y - py) < 3.4)) { near = d; best = { i, t, x: px, y: py, z: pz, fx: ux / STEP, fy: (b.y - a.y) / STEP, fz: uz / STEP, d, last: i >= R.p.length - 2 && t > 0.7 }; } } return best; },
  flowing(dt) {
    const R = this.river, { me, map, show } = this; me.drift.x *= Math.exp(-dt * 3); me.drift.z *= Math.exp(-dt * 3); if (!R) { if (this.borne) { this.borne = false; if (me.aloft === this.bornAt) me.aloft = 0; } return; } R.left -= dt; const n = R.p.length, fade = smooth(R.left / 1.2);
    if (R.left <= 0) { this.river = null; R.noise?.stop(0.8); R.road?.give(); for (const g of R.gusts) g.age = g.life = 1; return; }
    if (R.road) { const L = R.road.list; for (let i = 0; i < L.length; i++) { const q = R.p[Math.min(i, n - 1)]; L[i].set(q.x, q.y + 0.1, q.z, 1.15 + 0.35 * Math.min(1, i / 6)); } R.road.long.value = Math.max(1, n - 1 - (n > 2 ? 1 : 0)); R.road.power.value = n > 2 ? fade * clamp(this.t - R.at) : 0; }
    if (n > 1) {
      // The field itself follows in a few broad pushes that run along it, over and over.
      for (let i = 0; i < Math.min(5, Math.ceil(n / 5)); i++) { const u = ((this.t * FLOW / STEP / n + i / 5) % 1) * (n - 1), a = R.p[Math.floor(u)], b = R.p[Math.min(n - 1, Math.floor(u) + 1)], v = u % 1, g = R.gusts[i] && map.wind.gusts.includes(R.gusts[i]) ? R.gusts[i] : (R.gusts[i] = map.wind.gust({ x: a.x, z: a.z, r: 3.4, life: 1, fade: 0.3 })); Object.assign(g, { x: a.x + (b.x - a.x) * v, z: a.z + (b.z - a.z) * v, vx: (b.x - a.x) / STEP * 17 * fade, vz: (b.z - a.z) / STEP * 17 * fade, lift: 2.4, age: 0, life: 1 }); }
      for (let c = 0; c < 3; c++) if (Math.random() < dt * 24 * fade) { const i = Math.floor(Math.random() * Math.max(1, n - 4)), a = R.p[i], b = R.p[Math.min(n - 1, i + 3 + Math.floor(Math.random() * 3))], thin = Math.random() < 0.55; show.streak({ x: a.x, y: a.y + rnd(0.7), z: a.z, bx: b.x - a.x, by: b.y - a.y + rnd(0.4), bz: b.z - a.z, r0: 0.3 + Math.random() * 0.9, r1: 0.3 + Math.random() * 0.9, turns: rnd(0.7), wide: thin ? 0.03 + Math.random() * 0.06 : 0.25 + Math.random() * 0.4, soft: thin ? 0.2 : 0.45, hue: thin ? HUE.wind : AIR, life: 0.45 + Math.random() * 0.25 }); if (Math.random() < 0.6) map.bits.toss(KIND.leaf, 9, { x: a.x, y: a.y - 0.4, z: a.z, spread: 0.9, vx: (b.x - a.x) * 1.4, vy: 1, vz: (b.z - a.z) * 1.4, wild: 1.2, life: 7 }, true); }
      for (const t of this.bodies.things) { if (t.mass > 3000 || t === this.held?.t) continue; const q = this.onRiver(t.x, t.z, t.y); if (!q || q.last) continue; this.bodies.steer(t, q.fx * FLOW + (q.x - t.x) * 1.8, clamp((q.y - t.y) * 3, -3, 5) + q.fy * FLOW, q.fz * FLOW + (q.z - t.z) * 1.8, Math.min(0.5, dt * 40 / Math.sqrt(t.mass + 30))); }
      const e = R.p[n >> 1]; this.living(e.x, e.z, n * STEP * 0.6 + 4, (p) => { if (p.loop || p.inside || (p.free ?? 0) > this.t) return; const q = this.onRiver(p.x, p.z, p.y + 0.9); if (!q) return; if (q.last) { p.free = this.t + 2; return; } this.tow(p, q.x + q.fx, q.y + 0.5, q.z + q.fz, dt, 3, q.fx * FLOW * 0.8, q.fy * FLOW, q.fz * FLOW * 0.8); });
      if ((R.bite -= dt) <= 0) { R.bite = 0.25; const q = R.p[Math.floor(Math.random() * n)], b = R.p[Math.min(n - 1, R.p.indexOf(q) + 1)]; this.ruin.strike(q.x, q.y + 0.6, q.z, 2.2, 0.75, { vx: (b.x - q.x) * 3, vz: (b.z - q.z) * 3, vy: 2, out: 0.2, most: 12 }); this.trees(q.x, q.z, 3, (p) => { p.vx += (b.x - q.x) * 2; p.vz += (b.z - q.z) * 2; if (p.picture && p.bare < 0.8) { this.timber.shed(p, 24); p.bare += 0.02; } }); map.wind.paint(q.x, q.z, 1.8, { swept: 0.5 }); }
      // Stepping into it, he is carried himself.
      const { x, z } = me.pos, q = this.onRiver(x, z, null, 1.9), v = Math.hypot(me.vel.x, me.vel.z); if (q && !q.last && !this.fold && (this.borne || (R.left < 1e8 && v > 0.6 && me.vel.x * q.fx + me.vel.z * q.fz > 0))) { if (!this.borne) { this.borne = true; this.bornAt = me.aloft > 0 ? me.aloft : 1.1; me.aloft = this.bornAt; this.stage.sound?.play(['gust1', 'gust3'], { gain: 0.8, rate: 1.2 }); this.stage.sound?.shake(30); } const k = Math.min(1, dt * 5); me.drift.x += (q.fx * FLOW * 1.35 + (q.x - x) * 1.6 - me.drift.x) * k; me.drift.z += (q.fz * FLOW * 1.35 + (q.z - z) * 1.6 - me.drift.z) * k; } else if (this.borne) { this.borne = false; if (me.aloft === this.bornAt) me.aloft = 0; }
    }
  },
  // --- a whirlwind ---------------------------------------------------------------------
  // It goes where he looks while he holds it, and wanders by itself afterwards.
  windTwister(o, a0) {
    let w = this.twister; if (!w) { const a = this.onGround(a0, 16), f = this.toward(a), d = clamp(f.l, 6, 22), at = { sky: false, x: this.me.pos.x + f.x * d, z: this.me.pos.z + f.z * d }; at.ground = this.map.land.height(at.x, at.z); w = this.twister = { bend: 1, t: 0.4, pace: 13, left: 1e9, way: Math.atan2(f.x, f.z) }; this.whirlStart(w, at); this.stage.sound?.shake([14, 20, 26]); }
    w.pace = 13; o.step = () => { w.to = this.within(this.look(), 24); w.left = 11; }; o.step(); o.done = () => { w.to = null; w.pace = 4.5; w.way = Math.atan2(w.x - this.me.pos.x, w.z - this.me.pos.z); };
  },
  twisting(dt) { const w = this.twister; if (!w) return; w.t += dt; w.left -= dt; if (w.left <= 0 || !this.map.ground.has(w.x, w.z)) { this.twister = null; this.whirlEnd(w); return; } if (!w.to) { w.way += (Math.sin(this.t * 0.7) * 0.5 + Math.sin(this.t * 1.9 + 2) * 0.4) * dt; const x = w.x - this.me.pos.x, z = w.z - this.me.pos.z; if (Math.hypot(x, z) > 45) w.way += clamp(Math.sin(Math.atan2(-x, -z) - w.way), -1, 1) * dt * 1.5; } const to = w.to ?? { x: w.x + Math.sin(w.way) * 6, z: w.z + Math.cos(w.way) * 6 }; this.whirl(w, { sky: false, x: to.x, z: to.z }, dt); this.drink(w, dt); },
  // --- aloft ----------------------------------------------------------------------------------
  flyOn() { const { me } = this, { sound } = this.stage; if (me.aloft > 0) { me.aloft = 0; sound?.play('fall', { gain: 0.4, rate: 1.3 }); return; } me.aloft = 5; const { x, y, z } = me.pos; sound?.play(['gust1', 'gust3'], { gain: 1 }); sound?.shake([20, 15, 30]); this.map.wind.gust({ x, z, r: 3.4, out: 13, lift: 8, swirl: 6, life: 0.3, fade: 0.4 }); this.map.bits.toss(KIND.leaf, 240, { x, y: y + 0.2, z, spread: 1.6, vy: 5, wild: 5, life: 9 }, true); this.map.bits.toss(KIND.dust, 60, { x, y: y + 0.2, z, spread: 1.2, vy: 1.5, wild: 4, life: 2 }); for (let i = 0; i < 12; i++) this.show.streak({ x, y: y + 0.2 + i * 0.12, z, by: 1.4, r0: 0.4, r1: 2.6, turns: 0.8, wide: 0.08, hue: AIR, life: 0.5 }); },
  // The air that bears him: he climbs where he looks up and sinks where he looks down.
  aloft(dt) {
    const { me, show } = this; if (me.aloft > 0 && !this.borne) { const v = Math.hypot(me.vel.x, me.vel.z); me.aloft = clamp(me.aloft + Math.sin(me.pitch + 0.08) * v * 1.05 * dt, 1.6, 60); } if (!(me.lift > 0.3)) return; const { x, y, z } = me.pos; if (Math.random() < dt * 26) show.streak({ of: me.pos, x: 0, y: -0.9 + Math.random() * 1.2, z: 0, by: 0.7, r0: 0.5 + Math.random() * 0.5, r1: 0.8 + Math.random() * 0.9, turns: 0.6 + Math.random() * 0.6, wide: 0.03 + Math.random() * 0.09, hue: AIR, life: 0.35 + Math.random() * 0.25 });
    if (Math.random() < dt * 14) this.map.bits.toss(KIND.leaf, 6, { x, y: y - 0.8, z, spread: 1.2, vx: me.vel.x * 0.6, vy: 1.2, vz: me.vel.z * 0.6, wild: 2.2, life: 7 }, true); if (me.lift < 7) { const g = this.ride ??= this.map.wind.gust({ x, z, r: 3, out: 6, swirl: 5, lift: 3, life: 1, fade: 0.4 }); if (g.age > 0.5) this.ride = null; else Object.assign(g, { x, z }); }
  },
};
