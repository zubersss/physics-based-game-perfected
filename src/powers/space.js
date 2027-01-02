// Space. He takes hold of the land and draws it in until what was far off stands
// before him, then steps across; or draws someone in and lets the land go
// again. Or he shuts someone into a few steps of ground that never end. Or he
// is simply there, wherever he looks.
import { KIND } from '../sim/bits.js';
import { bend } from '../world/bend.js';
import { rnd, clamp, smooth, turn, HUE } from './ways.js';
import { CUT } from './blade.js';

export const SPACE = {
  lock: 34, rest: 'bend', tap: { id: 'tap', say: 'Jump', do: 'spaceJump', clip: 'stride', hand: 'L', rate: 1.35 },
  buttons: [
    { id: 'bend', grow: 0.8, say: 'Bend', how: 'Hold: the land folds and what you look at comes to you. Let go and you are there, or the person or animal is beside you. Look away before you let go to leave it as it was.', do: 'spaceBend', clip: 'reel', hand: 'B', grip: 'claw', rate: 1.5, lit: (P) => !!P.fold },
    { id: 'jump', say: 'Jump', how: 'You are at once wherever you look, however far.', do: 'spaceJump', clip: 'stride', hand: 'L', rate: 1.35 },
    { id: 'endless', say: 'Endless', how: 'Shuts someone into a few steps of ground that never end. Again to let them out.', do: 'spaceEndless', clip: 'weave', hand: 'B', rate: 1.6, least: 0.7, lit: (P) => P.loops.length > 0 },
    CUT,      // only where the land can be cut
  ],
};
const NEAR = 2.6, SLIT = 0.8, FINE = 185, AFAR = 44, SEAM = [1.5, 0.8, 3.4];
const swift = (t) => 1 - (1 - clamp(t)) ** 2.4 * (1 + 0.6 * clamp(t));

export const space = {
  // Where he is looking, however far: to the ridge against the sky, if that is what he looks at.
  gaze(a, far = 6500) {
    if (!a.sky) return a; const o = this.stage.camera.position, { d } = a, { land, V } = this.map, half = V.layout.size / 2 - 60, w = this.map.where(o); let hit = null, top = -9, ridge = null; const f = Math.hypot(d.x, d.z) || 1;
    const inside = (x, z) => Math.abs(w.x + x - o.x) < half && Math.abs(w.z + z - o.z) < half;
    for (let t = 90; t < far; t += 1 + t * 0.022) { const x = o.x + d.x * t, z = o.z + d.z * t; if (!inside(x, z)) break; if (o.y + d.y * t < land.height(x, z)) { let p = t / 1.025 - 2, q = t; for (let i = 0; i < 9; i++) { const m = (p + q) / 2; if (o.y + d.y * m < land.height(o.x + d.x * m, o.z + d.z * m)) q = m; else p = m; } hit = q; break; } }
    if (hit === null) { for (let t = 60; t < far; t += 1 + t * 0.03) { const x = o.x + d.x / f * t, z = o.z + d.z / f * t; if (!inside(x, z)) break; const s = (land.height(x, z) - o.y) / t; if (s > top) { top = s; ridge = [x, z]; } } }
    const [x, z] = hit !== null ? [o.x + d.x * hit, o.z + d.z * hit] : ridge ?? [o.x + d.x / f * 40, o.z + d.z / f * 40], y = land.height(x, z); return { ...a, sky: false, what: null, x, z, y, ground: y, far: Math.hypot(x - o.x, z - o.z) };
  },
  // Somewhere near there that a man can stand: not in a wall, nor in deep water,
  // and with no trunk between him and the eye behind him.
  berth(x, z) {
    const { land, places, V } = this.map, half = V.layout.size / 2 - 45, w = this.map.where({ x, z }); x += clamp(w.x, -half, half) - w.x; z += clamp(w.z, -half, half) - w.z; const free = (u, v) => { const g = land.height(u, v); if ((this.wet(u, v) ?? -1e9) > g + 0.5) return false; for (const h of places.homes) { if (h.plan === 5 || h.down || Math.hypot(h.lx - u, h.lz - v) > h.reach + 2) continue; const px = u - h.lx, pz = v - h.lz, a = px * h.cos - pz * h.sin, b = px * h.sin + pz * h.cos; if (h.I.solid.some(([m, n, hu, hv]) => Math.abs(a - m) < hu + 0.6 && Math.abs(b - n) < hv + 0.6)) return false; } return true; };
    const p = this.me.pos, back = Math.atan2(p.x - x, p.z - z), bx = Math.sin(back), bz = Math.cos(back), trunks = this.map.trees.plants.filter((t) => t.picture && !t.gone && Math.abs(t.x - x) < 34 && Math.abs(t.z - z) < 34);
    const clear = (u, v) => !trunks.some((t) => { const a = (t.x - u) * bx + (t.z - v) * bz, s = (t.x - u) * bz - (t.z - v) * bx - 0.3; return a > -1.2 && a < 5 && Math.abs(s) < 0.65 + t.t.scale * (t.t.kind === 'spread' ? 0.8 : 0.24); });
    for (const good of [(u, v) => clear(u, v) && free(u, v), free]) { if (good(x, z)) return { x, z }; for (let r = 1; r < 26; r *= 1.3) for (const s of [0, 0.5, -0.5, 1.1, -1.1, 1.9, -1.9, 3.1]) { const u = x + Math.sin(back + s) * r, v = z + Math.cos(back + s) * r; if (good(u, v)) return { x: u, z: v }; } } return { x, z };
  },

  // --- bending --------------------------------------------------------------------
  spaceBend(o, a0) {
    const { me, map, stage } = this; if (this.fold) { this.fold.want = 'go'; o.done = null; return; } const p = me.pos, who = this.living1(a0), g = who ? a0 : this.gaze(a0); let dx = g.x - p.x, dz = g.z - p.z, D = Math.hypot(dx, dz);
    if (who && D < 5) { const f = this.toward(a0); this.tow(who, p.x + f.x * 2.6, who.y + 0.9, p.z + f.z * 2.6, 0.1, 5); this.seamLight(p.x + f.x * 2, p.z + f.z * 2, f); return; }
    if (!who && D < 13) { const l = D || 1; dx *= 16 / l; dz *= 16 / l; } const q = who ? { x: g.x, z: g.z } : this.berth(p.x + dx, p.z + dz); dx = q.x - p.x; dz = q.z - p.z; D = Math.hypot(dx, dz) || 1;
    // Beyond the finely made ground the land is only drawn part of the way; the last stretch goes by in a rush.
    const far = D > FINE, r0 = who ? 1.5 : far ? 16 : 4, near = who ? 1.5 : NEAR, T = far ? AFAR : near + r0 + SLIT, F = this.fold = { who, far, D, T, near, k: 0, t: 0, phase: 'pull', want: null, x: q.x, z: q.z, w: map.where(q), long: clamp(0.5 + D / 260, 0.55, 1.05), fx: dx / D, fz: dz / D, yaw: me.yaw };
    const hT = map.land.height(q.x, q.z), here = map.land.height(p.x, p.z); F.fall = hT - here; bend.begin({ x: p.x, y: here, z: p.z, fx: F.fx, fz: F.fz, rim: D - r0, all: D - T, fall: F.fall }); if (!who) map.ground.ahead(F.w.x, F.w.z); this.shapeFold();
    stage.sound?.play('deep1', { gain: 1, rate: 0.75 }); stage.sound?.play(['suck', 'suck2'], { gain: 0.7, rate: 0.6 }); F.noise = stage.sound?.play('rumble2', { gain: 0.7, rate: 0.7 }); stage.sound?.shake([18, 30, 26, 30, 34]); me.jolt(1.3, F.fx * 0.8, -0.2, F.fz * 0.8); me.wideTo = 7; this.frighten(p.x, p.z, 9, 0.3);
    o.done = () => { F.want = Math.abs(turn(me.yaw - F.yaw)) > 1.15 ? 'back' : 'go'; };
  },
  // Sets the fold to how far it has got: k from 0 (as it lies) to 1 (drawn in).
  shapeFold(near = this.fold.near, gone = null) {
    const F = this.fold, k = F.k, full = bend.rim - near; bend.near = near; bend.shift = gone ?? bend.all * k; bend.gap = Math.max(SLIT, full - bend.shift); bend.drop = F.fall * k; const long = bend.gap + bend.shift; bend.sag = Math.min(45, 0.4 * Math.sqrt(Math.max(0, long * long - bend.gap * bend.gap))); bend.curl = (Math.sin(Math.min(1, k) * Math.PI) * 0.62 + 0.46 * k) * (1 - (F.ease ?? 0)) + (F.phase === 'held' ? Math.sin(F.t * 1.6) * 0.02 : 0);
  },
  folding(dt) {
    const F = this.fold; if (!F) return; const { me, map, stage, show } = this, { sound } = stage; F.t += dt; me.slow = 0; me.vel.multiplyScalar(Math.exp(-dt * 9));
    if (F.who && (F.who.gone || F.who.limbo || F.who.inside)) F.who = null;
    if (F.phase === 'pull' || F.phase === 'held') {
      const hurry = F.want === 'go' ? 1.7 : 1; F.raw = Math.min(1, (F.raw ?? 0) + dt / F.long * hurry); F.k = swift(F.raw); if (F.raw >= 1 && F.phase === 'pull') { F.phase = 'held'; F.t = 0; sound?.play('slam2', { gain: 0.6, rate: 0.55 }); sound?.shake(40); me.jolt(0.9, -F.fx * 0.4, 0.3, -F.fz * 0.4); }
      this.shapeFold(); if (F.want === 'back') { F.phase = 'back'; F.t = 0; F.from = F.k; } else if (F.want === 'go' && F.raw >= 1) { F.phase = F.who ? 'hand' : 'go'; F.t = 0; F.start = F.near; if (!F.who) { this.act({ clip: 'stride', hand: 'L', rate: 1.5 }); sound?.play(['suck', 'suck2'], { gain: 0.9, rate: 1.5 }); me.wideTo = 22; } }
    } else if (F.phase === 'go') {
      // The near ground slides away under him, and he stands on the far one.
      const ready = !F.far || map.ground.made(F.w.x, F.w.z) || F.t > 2.5, long = F.far ? 0.42 : 0.26; F.go = Math.min(ready ? 1 : 0.55, (F.go ?? 0) + dt / long * (ready ? 1 : 0.5)); const u = F.go, e = F.far ? u * u : smooth(u); F.ease = e; this.shapeFold(F.start - (F.start + 19) * e, bend.all + (F.D - bend.all) * e); bend.gap = SLIT; if (u >= 1) return this.arrive();
    } else if (F.phase === 'hand') {
      // The near ground runs out again, under the feet of whoever was drawn in, and then the rest springs back.
      const u = Math.min(1, F.t / 0.24), edge = F.start + (F.T + 1.6 - F.start) * smooth(u), p = F.who; F.edge = edge; this.shapeFold(edge); bend.gap = SLIT; if (p && !F.over && edge > F.T - 0.7) { F.over = true; const x = me.pos.x + F.fx * F.T, z = me.pos.z + F.fz * F.T; this.settleBeside(p, x, z); } if (u >= 1) { F.phase = 'back'; F.t = 0; F.from = 1; F.near = edge; sound?.play('boom1', { gain: 0.5, rate: 0.7 }); }
    } else if (F.phase === 'back') { const u = Math.min(1, F.t / 0.55); F.k = F.from * (1 - smooth(u)) ; this.shapeFold(); if (u >= 1) return this.letFold(true); }
    // Light runs along the seam, and dust and leaves pour into it.
    const s = bend.near + bend.gap * 0.5, bx = me.pos.x + F.fx * bend.near, bz = me.pos.z + F.fz * bend.near; if (Math.random() < dt * 30) this.seamLight(bx, bz, { x: F.fx, z: F.fz }); show.shine(1, me.pos.x + F.fx * s, me.pos.y + 0.4, me.pos.z + F.fz * s, 5, [2.4, 1.2, 5], 0.1, false); this.steady = this.t;
    if (Math.random() < dt * 22) { const q = rnd(5), x = bx + F.fz * q - F.fx * 0.4, z = bz - F.fx * q - F.fz * 0.4; map.bits.toss(KIND.leaf, 7, { x, y: map.land.height(x, z) + 0.2, z, spread: 0.7, vx: F.fx * 4, vy: 0.8, vz: F.fz * 4, wild: 1.2, life: 6 }, true); map.bits.toss(KIND.glint, 4, { x, y: map.land.height(x, z) + 0.2, z, spread: 0.8, vx: F.fx * 1.4, vy: 0.9, vz: F.fz * 1.4, wild: 0.6, life: 1.1 }); }
    if ((F.beat = (F.beat ?? 0) - dt) <= 0) { F.beat = 0.17; sound?.crackle('stone', F.phase === 'held' ? 0.3 : 1, null); if (F.phase !== 'held') { sound?.shake(12); me.jolt(0.16, rnd(1), rnd(1), rnd(1)); } }
  },
  seamLight(x, z, f) { const w = 1.5 + Math.random() * 6, q = rnd(5), px = x + f.z * q, pz = z - f.x * q, y = this.map.land.height(px, pz); this.show.streak({ x: px - f.z * w / 2, y: y + 0.05 + Math.random() * 0.1, z: pz + f.x * w / 2, bx: f.z * w, by: rnd(0.12), bz: -f.x * w, r0: 0.03, r1: 0.03, turns: 0.6, wide: 0.010 + Math.random() * 0.022, hue: SEAM, glow: 1, life: 0.25 + Math.random() * 0.25 }); if (Math.random() < 0.5) this.show.streak({ x: px, y, z: pz, bx: rnd(0.3), by: 0.6 + Math.random() * 1.4, bz: rnd(0.3), r0: 0.02, r1: 0.12, turns: 0.4, wide: 0.02, hue: HUE.space, glow: 1, life: 0.35 }); },
  // Down on the ground beside him, a little dazed.
  settleBeside(p, x, z) {
    const y = this.map.land.height(x, z), { pos } = this.me; this.put(p, x, y, z); p.yaw = Math.atan2(pos.x - x, pos.z - z); if (p.it) { if (p.off) { p.off = false; p.it.tilt = null; } p.part?.(); p.leave?.(); p.path = []; p.job = null; p.wait = 7; p.awe = 5; p.gaze = [pos.x, pos.z]; p.fear = 0; p.pose.stand = 'idle'; p.pose.play('laugh', { legs: true, from: 0.3, fade: 0.3, out: 0.5 }); this.soon(0.6, () => p.say?.('awe')); } else { p.mode = 'calm'; p.plan = []; p.leap = p.perch = p.goal = null; p.tame = 9; p.left = 9; p.hx = x; p.hz = z; p.vy = 0; this.map.animals.set(p, 'look'); }
    this.map.bits.toss(KIND.glint, 50, { x, y: y + 0.8, z, spread: 0.8, vy: 0.7, wild: 0.9, life: 1.4 }); this.map.bits.toss(KIND.leaf, 40, { x, y: y + 0.2, z, spread: 0.9, vy: 1.6, wild: 1.8, life: 7 }, true); this.show.shine(0, x, y + 1, z, 5, [4, 2, 8], 0.35); this.stage.sound?.play(['suck', 'suck2'], { at: { x, y, z }, gain: 0.8, rate: 1.3 }); this.stage.sound?.play('shimmer1', { gain: 0.5 }); this.stage.sound?.shake([16, 24, 30]); this.me.jolt(0.8, 0, -0.4, 0);
  },
  arrive() {
    const F = this.fold; this.me.hop(F.w.x, F.w.z, !F.far); this.letFold(false); if (F.far) this.stage.cut(); this.landed(F.far ? 1.2 : 0.7);
  },
  // What his coming does to the place.
  landed(k) {
    const { x, y, z } = this.me.pos, { map, show, stage } = this; map.wind.gust({ x, z, r: 2.4, out: 15 * k, lift: 3, swirl: 5, life: 0.12, fade: 0.3 }); map.bits.toss(KIND.leaf, 110 * k, { x, y: y + 0.25, z, spread: 1, vy: 1.7, wild: 4.5, life: 8 }, true); map.bits.toss(KIND.dust, 26 * k, { x, y: y + 0.2, z, spread: 1, vy: 0.4, wild: 2.6, life: 1.6 }); map.bits.toss(KIND.glint, 60, { x, y: y + 0.9, z, spread: 1.4, vy: 0.5, wild: 1.6, life: 1.4 });
    for (let i = 0; i < 13; i++) show.streak({ x, y: y + 0.1 + Math.random() * 1.9, z, by: rnd(0.4), r0: 0.2, r1: 2 + Math.random() * 1.6, turns: 0.4 + Math.random() * 0.6, wide: 0.012 + Math.random() * 0.025, hue: HUE.space, glow: 1, life: 0.3 + Math.random() * 0.25 }); show.shine(0, x, y + 1.2, z, 7, [6 * k, 3.2 * k, 12 * k], 0.45); stage.sound?.play('deep2', { gain: 0.9, rate: 1.05 }); stage.sound?.play('boom2', { gain: 0.45, rate: 0.9 }); stage.sound?.shake([20, 25, 55]); this.me.jolt(1.3 * k, 0, -0.7, 0); this.blast(x, y + 0.8, z, 2.6, 0.7 * k, { out: 1.5 }); if (this.wet(x, z) !== null) { map.stream.drop(x, z, 0.9, -2.6, 1); map.splash(x, y, z, 2); }
  },
  letFold(sound) { const F = this.fold; if (!F) return; F.noise?.stop(0.3); this.fold = null; bend.end(); this.me.slow = 1; this.me.wideTo = 0; if (sound) { this.stage.sound?.play('slam1', { gain: 0.35, rate: 0.7 }); this.me.jolt(0.7, F.fx * 0.4, 0.3, F.fz * 0.4); } },

  // --- being there -------------------------------------------------------------------
  // He goes out like a flame here and is there at once.
  spaceJump(o, a0) {
    if (this.leap || this.fold) return; const { me, map, stage, show } = this, a = this.gaze(a0), p = me.pos, dx = a.x - p.x, dz = a.z - p.z, D = Math.hypot(dx, dz) || 1, stop = a.what && !['tree', 'solid'].includes(a.what.kind) ? Math.max(0.5, D - 1.7) : a.what ? Math.max(0.5, D - 1.4) : D, q = this.berth(p.x + dx / D * stop, p.z + dz / D * stop), L = this.leap = { w: map.where(q), t: 0, fx: dx / D, fz: dz / D, far: D > 150 }; map.ground.ahead(L.w.x, L.w.z); me.wideTo = 30;
    stage.sound?.play(['suck', 'suck2'], { gain: 0.8, rate: 1.6 }); stage.sound?.shake(20); const { x, y, z } = p; map.wind.gust({ x, z, r: 2.4, out: -14, lift: 2, swirl: 8, life: 0.12, fade: 0.2 }); for (let i = 0; i < 12; i++) show.streak({ x, y: y + 0.1 + Math.random() * 1.9, z, by: rnd(0.3), r0: 2 + Math.random(), r1: 0.05, turns: 0.5 + Math.random() * 0.6, wide: 0.03 + Math.random() * 0.05, hue: HUE.space, glow: 1, life: 0.2 + Math.random() * 0.12 }); for (let i = 0; i < 16; i++) { const s = rnd(4), h = 0.3 + Math.random() * 3.4; show.streak({ x: x + L.fx * 9 - L.fz * s * 1.5, y: y + h, z: z + L.fz * 9 + L.fx * s * 1.5, bx: -L.fx * 11, by: rnd(0.3), bz: -L.fz * 11, r0: 0.05, r1: 0.05, turns: 0.1, wide: 0.02 + Math.random() * 0.04, hue: SEAM, glow: 1, life: 0.2 + Math.random() * 0.1 }); } show.shine(0, x, y + 1.2, z, 6, [5, 2.6, 10], 0.3);
  },
  leaping(dt) { const L = this.leap; if (!L) return; L.t += dt; if (L.t < 0.14 || (!this.map.ground.made(L.w.x, L.w.z) && L.t < 2.5)) { this.me.slow = 0.3; return; } this.leap = null; this.me.slow = 1; this.me.hop(L.w.x, L.w.z); this.me.wideTo = 0; this.stage.cut(); this.landed(1); },

  // --- without end ---------------------------------------------------------------------
  spaceEndless(o, a0) {
    const { map, stage } = this, near = this.loops.find((q) => Math.hypot(q.x - a0.x, q.z - a0.z) < q.r + 1.5); if (near) { this.freeLoop(near); return; } if (this.loops.length > 1) this.freeLoop(this.loops[0]);
    const who = this.living1(a0), a = who ? a0 : this.within(a0, 16), x = who?.x ?? a.x, z = who?.z ?? a.z, plate = this.plates.open(x, z); if (!plate) return; const c = { x, z, y: map.land.height(x, z), r: plate.r, plate, left: 45, in: [] }; this.loops.push(c); c.noise = stage.sound?.play('rumble2', { at: c, gain: 0.35, rate: 1.7 });
    this.living(x, z, c.r * 0.9, (p) => { if (!p.inside && c.in.length < 5) this.shutIn(c, p); }); if (who && !c.in.some((q) => q.p === who)) this.shutIn(c, who);
    stage.sound?.play('deep2', { at: c, gain: 1, rate: 0.8 }); stage.sound?.play('shimmer2', { at: c, gain: 0.8, rate: 0.7 }); stage.sound?.shake([14, 20, 14, 20, 40]); this.shock(x, c.y, z, 0.4, 40); this.show.shine(0, x, c.y + 1, z, 7, [4, 2.1, 8], 0.5); map.bits.toss(KIND.glint, 90, { x, y: c.y + 0.3, z, spread: 3, vy: 0.9, wild: 0.6, life: 1.7 }); map.wind.paint(x, z, c.r, { swept: 1 });
    for (let i = 0; i < 9; i++) this.show.streak({ x, y: c.y + 0.12, z, by: 0.05, r0: 0.3, r1: c.r, turns: 0.6 + Math.random() * 0.5, wide: 0.04, hue: HUE.space, glow: 1, life: 0.35 + Math.random() * 0.2 }); for (const S of ['L', 'R']) { const h = this.hands[S]; this.show.streak({ x: h.x, y: h.y, z: h.z, bx: x - h.x, by: c.y + 0.4 - h.y, bz: z - h.z, r0: 0.04, r1: 0.5, turns: 0.8, wide: 0.04, hue: SEAM, glow: 1, life: 0.35 }); }
  },
  // They run, and the ground runs out from under them just as fast: out where
  // the circle ends every step is shorter, and they with it.
  shutIn(c, p) {
    const { me, map } = this, q = { p, u: p.x - c.x, v: p.z - c.z, way: Math.atan2(p.x - me.pos.x, p.z - me.pos.z), speed: 1, t: Math.random() * 9, tire: 9 + Math.random() * 5 }; c.in.push(q); if (p.it) { p.part?.(); p.drop?.(); p.leave?.(); p.path = []; p.job = null; p.off = false; p.it.tilt = null; p.pose.stand = 'idle'; p.pose.release(); p.vx = p.vy = p.vz = 0; } else { p.plan = []; p.leap = p.perch = null; p.mode = 'calm'; p.vx = p.vy = p.vz = 0; p.bank = 0; } const beast = !p.it, run = beast ? Math.min(6.5, p.ways.bolt) : 4.1;
    const go = (dt) => {
      q.t += dt; q.tire -= dt; const l = Math.hypot(q.u, q.v), rest = q.tire < 0; if (q.tire < -2.6) q.tire = 8 + Math.random() * 6; const home = Math.atan2(-q.u, -q.v), want = l > 34 ? home + Math.sin(q.t * 0.7) * 0.5 : q.way + Math.sin(q.t * 0.53) * 0.4; q.way += clamp(turn(want - q.way), -1.5 * dt, 1.5 * dt); if (l > 34) q.way += clamp(turn(home - q.way), -2.6 * dt, 2.6 * dt); q.speed += ((rest ? 0 : run) - q.speed) * Math.min(1, dt * 3); q.u += Math.sin(q.way) * q.speed * dt; q.v += Math.cos(q.way) * q.speed * dt;
      const L = Math.hypot(q.u, q.v), k = c.r / (L + c.r); q.k = Math.max(0.13, k); q.x = c.x + q.u * k; q.z = c.z + q.v * k; q.y = map.land.height(q.x, q.z) + 0.035; p.x = q.x; p.z = q.z; p.y = q.y; p.yaw = q.way; if (Math.random() < dt * q.speed * 1.4) map.bits.toss(KIND.dust, 1, { x: q.x, y: q.y + 0.03, z: q.z, spread: 0.1 * q.k, vy: 0.2 * q.k, wild: 0.2 * q.k, life: 0.6 });
    };
    if (beast) p.loop = (dt) => { go(dt); p.small = q.k; p.speed = q.speed; map.animals.set(p, q.speed > 1.5 ? 'run' : 'look', q.speed > 1.5 ? 1 : 1); p.q.setFromAxisAngle(this.axis, q.way); };
    else p.loop = (dt) => { go(dt); const { pose } = p; pose.x = c.x + q.u; pose.z = c.z + q.v; pose.y = q.y; pose.yaw = q.way; pose.speed = q.speed; pose.stand = q.speed < 0.4 ? 'cower' : 'idle'; pose.look[0] *= 0.9; pose.look[1] *= 0.9; pose.update(Math.min(dt, 0.05), () => q.y, p.wind); p.it.at = q; if (Math.random() < dt * 0.25) p.say('fright', 14); };
    if (p.it) { p.it.first = true; p.pose.x = c.x + q.u; p.pose.z = c.z + q.v; p.pose.fresh = true; }
  },
  freeLoop(c) {
    const i = this.loops.indexOf(c); if (i < 0) return; this.loops.splice(i, 1); c.plate.want = 0; c.noise?.stop(0.3); const { map, stage } = this; for (const { p, x, z } of c.in) { p.loop = null; if (p.gone) continue; if (p.it) { p.it.at = null; p.pose.fresh = true; if (p.pose.cloth) p.pose.cloth.fresh = true; p.it.first = true; p.x = x ?? c.x; p.z = z ?? c.z; p.y = map.land.height(p.x, p.z); p.pose.x = p.x; p.pose.z = p.z; p.wait = 0; p.scare(c.x, c.z, 1.2); } else { p.small = 1; p.first = true; p.mode = 'calm'; map.animals.bolt(p, c.x, c.z, 1); } }
    stage.sound?.play('suck2', { at: c, gain: 0.8, rate: 0.8 }); stage.sound?.shake([20, 30]); map.bits.toss(KIND.glint, 60, { x: c.x, y: c.y + 0.4, z: c.z, spread: 2.4, vy: 0.9, wild: 1, life: 1.3 }); for (let i = 0; i < 8; i++) this.show.streak({ x: c.x, y: c.y + 0.12, z: c.z, by: 0.05, r0: c.r, r1: 0.2, turns: 0.7, wide: 0.04, hue: HUE.space, glow: 1, life: 0.35 });
  },
  looping(dt) { for (const c of [...this.loops]) { c.left -= dt; c.in = c.in.filter((q) => !q.p.gone); if (c.left < 0 || !this.map.ground.has(c.x, c.z)) this.freeLoop(c); } },
};
