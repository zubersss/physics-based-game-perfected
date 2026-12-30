// Gravity. He sets how much everything weighs in one round place. Lighter, and
// whatever is not rooted rises: people, barrels, stones, fallen leaves, drops
// of water. Heavier, and the leaves come off the trees, grass lies flat, people
// go to their knees, the ground cracks and at last the houses give. The longer
// he holds, the farther it goes, and it stays so for a while.
import { KIND } from '../sim/bits.js';
import { rnd, clamp, HUE, TAU } from './ways.js';

export const GRAVITY = {
  lock: 70, rest: 'throw', tap: { id: 'tap', say: 'Crush', do: 'gravityTap', clip: 'slam', hand: 'B', grip: 'fist', rate: 1.5, lead: 0.2 },
  buttons: [
    { id: 'lighter', grow: 1.8, say: 'Lighter', how: 'Hold: in that place everything loose begins to float.', do: 'lighter', clip: 'hover', keep: 1.2, hand: 'B', rate: 1.3, least: 0.25, lit: (P) => P.light?.level < -0.05 },
    { id: 'heavier', grow: 2.3, say: 'Heavier', how: 'Hold: the leaves come down, people kneel, the ground cracks and houses give.', do: 'heavier', clip: 'pound', hand: 'B', grip: 'fist', rate: 1.2, least: 0.25, lit: (P) => P.light?.level > 0.05 },
    { id: 'throw', say: 'Throw', how: 'Hold to lift something, let go to throw it where you look.', do: 'gravityThrow', clip: 'hoist', keep: 0.95, hand: 'R', grip: 'claw', rate: 1.35, least: 0.4, lit: (P) => !!P.held },
    { id: 'normal', say: 'Release', how: 'Everything has its own weight again.', do: 'gravityNormal', clip: 'well', hand: 'B', rate: 1.6, lead: 0.12 },
  ],
};
const WIDE = 9, LASTS = 14;

export const gravity = {
  // --- the place ----------------------------------------------------------------
  // `level` runs from -1, where things fall upward a little, through 0 to 1, six times the weight.
  area(a0, way) {
    const a = this.within(a0, 19), { map, stage, show } = this; let g = this.light; if (g && !g.ending && Math.hypot(a.x - g.x, a.z - g.z) < g.r + 3.5) { g.left = LASTS; return g; } if (g) this.gravityEnd(g, true);
    const x = a.x, z = a.z, y = map.land.height(x, z); g = this.light = { x, z, y, r: 1, most: WIDE, level: way * 0.22, k: 1, left: LASTS, bite: 0, beat: 0, pinned: new Set(), t: 0 }; g.veil = show.veil('gravity'); g.noise = stage.sound?.play(way < 0 ? 'rise' : 'rumble', { at: g, gain: 0.6, rate: way < 0 ? 0.5 : 0.7 }); g.gust = map.wind.gust({ x, z, r: 6, life: 1e9, fade: 0.5 });
    stage.sound?.play('deep2', { at: g, gain: 1, rate: way < 0 ? 1 : 0.65 }); stage.sound?.shake(way < 0 ? [18, 26, 18] : [40, 20, 60]); this.shock(x, y, z, way < 0 ? 0.4 : 0.8, 46); show.shine(0, x, y + 1.4, z, 8, [2.6, 1.8, 5.4], 0.5); this.frighten(x, z, 20, 0.6);
    for (let i = 0; i < 10; i++) show.streak({ x, y: y + (way < 0 ? 0.1 : 2.4) + Math.random() * 0.4, z, by: way < 0 ? 1.6 : -2.2, r0: 0.6, r1: WIDE, turns: 0.4 + Math.random() * 0.4, wide: 0.05, hue: HUE.gravity, glow: 1, life: 0.35 + Math.random() * 0.2 }); this.loose(x, y, z, 7, 5, 0.6); return g;
  },
  lighter(o, a) { const g = o.g = this.area(a, -1); if (g.level > 0) this.thump(g); map_toss(this, g); o.step = (dt) => { g.left = LASTS; g.held = this.t; g.level = Math.max(-1, g.level - dt * (g.level > 0 ? 2.6 : 0.55)); this.thread(g, dt); }; },
  heavier(o, a) { const g = o.g = this.area(a, 1); this.thump(g); o.step = (dt) => { g.left = LASTS; g.held = this.t; g.level = Math.min(1, g.level + dt * (g.level < 0 ? 3.2 : 0.42)); this.thread(g, dt); }; },
  // A thread of it runs from his hands to the place for as long as he works on it.
  thread(g, dt) { if (Math.random() > dt * 22) return; const h = this.hands[Math.random() < 0.5 ? 'L' : 'R'], q = Math.random() * TAU, r = Math.random() * g.r * 0.7, x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r; this.show.streak({ x: h.x, y: h.y, z: h.z, bx: x - h.x, by: g.y + (g.level < 0 ? 2.5 : 0.1) - h.y, bz: z - h.z, r0: 0.03, r1: 0.4, turns: rnd(0.8), wide: 0.025, hue: HUE.gravity, glow: 1, life: 0.3 }); },
  // The blow of weight arriving.
  thump(g, k = 1) { const { map, stage } = this, { x, y, z, r } = g; map.wind.gust({ x, z, r: g.most * 0.8, lift: -16 * k, out: 9 * k, life: 0.2, fade: 0.35 }); map.bits.toss(KIND.dust, 70 * k, { x, y: y + 0.2, z, spread: Math.max(3, r * 0.7), vy: 0.4, wild: 2, life: 2.2 }); stage.sound?.play(['slam1', 'slam2'], { at: g, gain: 0.8 * k, rate: 0.65, reach: 34 }); stage.sound?.play('sub', { at: g, gain: 0.8 * k, reach: 40 }); this.shock(x, y, z, 0.8 * k, 46); },
  gravityNormal() { if (this.held) this.release(); const g = this.light; if (g && !g.ending) this.gravityEnd(g); this.stage.sound?.play('fall', { gain: 0.5, rate: 1.3 }); this.stage.sound?.shake(25); },
  gravityEnd(g, quick = false) {
    g.ending = true; for (const b of g.globes ?? []) this.burstGlobe(b); g.globes = null; g.veil?.end(); g.noise?.stop(0.4); g.gust.age = g.gust.life = 1; for (const p of g.pinned) p.loop = null; g.pinned.clear(); if (this.light === g) this.light = null; for (const t of this.bodies.things) if (Math.hypot(t.x - g.x, t.z - g.z) < g.r + 1) this.bodies.kick(t, 0, g.level < 0 ? -1.2 : 0.4, 0, 1); if (g.level < -0.1) this.soon(0.45, () => this.thump(g, quick ? 0.4 : 0.8), g); this.map.wind.heft.value.set(0, 0, 0.01, 1);
  },
  weighing(dt) {
    const g = this.light; if (!g) return; const { map, show, stage } = this; g.t += dt; g.left -= dt; g.y = map.land.height(g.x, g.z); if (g.left <= 0 || !map.ground.has(g.x, g.z)) { this.gravityEnd(g); return; } g.r = Math.min(g.most, g.r + dt * 34); const L = g.level, up = clamp(-L), down = clamp(L); g.k = L < 0 ? 1 - Math.min(1, up * 3) * 1.03 - up * 0.05 : 1 + down * 5;
    g.veil?.set(g.x, g.y, g.z, g.r); if (g.veil) g.veil.hot.value += ((L > 0 ? 1 : 0) - g.veil.hot.value) * Math.min(1, dt * 5); map.wind.heft.value.set(g.x, g.z, g.r, g.k); Object.assign(g.gust, { x: g.x, z: g.z, r: g.r, age: 0, life: 1, lift: L < 0 ? 0.5 + 0.8 * up : -9 * down, swirl: up * 1.6, out: down * 2 });
    this.globes(g, up, dt); if (up > 0.04) this.floating(g, up, dt); else for (const p of g.pinned) if (L < 0) p.loop = null; if (down > 0.04) this.pressing(g, down, dt); else if (g.pinned.size) { for (const p of g.pinned) p.loop = null; g.pinned.clear(); }
    if (Math.random() < dt * 5) { const q = Math.random() * TAU; show.streak({ x: g.x, y: g.y + (L < 0 ? 0.2 : 3), z: g.z, by: L < 0 ? 2.6 : -2.8, r0: g.r * (0.92 + Math.random() * 0.08), r1: g.r * 0.96, turns: 0.12 + Math.random() * 0.2, wide: 0.03, hue: HUE.gravity, glow: 1, life: 0.7, age: 0, q }); }
  },
  // Where there is water it comes up too, in globes that wobble, join the rest
  // in the air, and drop back all at once when it has its weight again.
  globes(g, k, dt) {
    const L = g.globes ??= [], { map, show } = this; if (k > 0.35 && L.length < 3 && (g.well = (g.well ?? 0) - dt) <= 0) { g.well = 0.7; for (let i = 0; i < 12; i++) { const q = Math.random() * TAU, r = g.r * 0.8 * Math.sqrt(Math.random()), x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r, s = this.wet(x, z); if (s === null || L.some((b) => Math.hypot(b.x - x, b.z - z) < 2.2)) continue; const ball = show.take('balls'); if (!ball) break; ball.thin.value = 0.95; ball.run.value.set(0, 1, 0, 0.3); L.push({ x, y: s - 0.2, z, r: 0.12, want: 0.5 + Math.random() * 0.45, high: 1.7 + Math.random() * 2.2, vy: 0, t: Math.random() * 9, ball }); map.stream.drop(x, z, 1, 2.4, 0.8); map.bits.toss(KIND.spray, 50, { x, y: s, z, spread: 0.5, vy: 1.6, wild: 0.6, life: 3 }); this.stage.sound?.play('bubble', { at: { x, y: s, z }, gain: 0.7, rate: 0.6 }); break; } }
    for (const b of L) { b.t += dt; b.r += (b.want - b.r) * Math.min(1, dt * 1.8); const y = g.y + b.high * (0.4 + 0.6 * k) + Math.sin(b.t * 0.8) * 0.25; b.vy += (clamp((y - b.y) * 0.9, -1.2, 1.5) - b.vy) * Math.min(1, dt * 2.5); b.y += b.vy * dt; b.x += Math.sin(b.t * 0.5) * 0.12 * dt; b.ball.at.value.set(b.x, b.y, b.z, b.r * (1 + Math.sin(b.t * 2.1) * 0.05)); b.ball.run.value.set(Math.sin(b.t), 1, Math.cos(b.t * 1.3), 0.10 + Math.sin(b.t * 1.7) * 0.08 + clamp(b.vy * 0.12)); if (Math.random() < dt * 1.5) map.bits.toss(KIND.spray, 3, { x: b.x, y: b.y - b.r, z: b.z, spread: 0.2, vy: -0.2, wild: 0.2, life: 2.5 }); }
    if (L.length && (k < 0.12)) { for (const b of L) this.burstGlobe(b); g.globes = []; }
  },
  burstGlobe(b) { const { map, show } = this, g = this.floor(b.x, b.z); b.ball.give(); for (let i = 0; i < 5; i++) show.streak({ x: b.x + rnd(b.r), y: b.y, z: b.z + rnd(b.r), by: g - b.y, r0: 0.05, r1: 0.1, turns: 0.1, wide: 0.12, hue: HUE.water, life: 0.35 }); map.bits.toss(KIND.spray, 90, { x: b.x, y: b.y, z: b.z, spread: b.r, vy: -2, wild: 0.8, life: 0.8 }); this.soon(Math.sqrt(Math.max(0.05, b.y - g) / 5), () => { if (this.wet(b.x, b.z) !== null) { map.stream.drop(b.x, b.z, 1.2 + b.r, -3, 1); map.splash?.(b.x, g, b.z, 2.4); } else { map.wind.paint(b.x, b.z, 1.2 + b.r, { wet: 1, scorch: -0.6 }); map.bits.toss(KIND.spray, 160, { x: b.x, y: g + 0.1, z: b.z, spread: 0.5, vy: 2.6, wild: 2.4, life: 0.9 }); this.quench(b.x, b.z, 2.2); } }, b); },
  floating(g, k, dt) {
    // Once the weight is gone all that lay about loose comes up together.
    if (k > 0.4 && !g.risen) { g.risen = true; for (let i = 0; i < 9; i++) { const q = i / 9 * TAU, r = g.r * (i % 3 + 0.6) / 3.4, x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r, y = this.map.land.height(x, z); this.map.bits.toss(KIND.leaf, 110, { x, y: y + 1, z, spread: 1.9, vy: 1.1, wild: 0.7, life: 9 }, true); if (i % 2) this.map.bits.toss(KIND.chip, 36, { x, y: y + 0.4, z, spread: 1.4, vy: 1.3, wild: 0.6, life: 8 }, true); } } if (k < 0.1) g.risen = false;
    // The ground lets go in pieces, a few at first and then all over.
    if (k > 0.22 && (g.tear = (g.tear ?? 0) - dt) <= 0) { g.tear = 0.07 + 0.16 * (1 - k); for (let i = 0; i < 6; i++) { const q = Math.random() * TAU, r = g.r * 0.9 * Math.sqrt(Math.random()), x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r, size = 0.22 + Math.random() ** 2 * 0.62; if (this.wet(x, z) !== null || this.wet(x + size, z) !== null || this.wet(x - size, z) !== null || Math.hypot(x - this.me.pos.x, z - this.me.pos.z) < 2.2 || this.clods.list.filter((c) => !c.down).length > 10 + 24 * k || this.map.solids.hit(x, this.map.land.height(x, z) + 0.6, z, size)) continue; const c = this.clods.tear(x, z, size); if (c) { if (size > 0.5) { this.stage.sound?.crackle('stone', 0.5, c); this.stage.sound?.shake(9); } break; } } }
    const { map } = this, high = 1 + 3.6 * k, firm = Math.min(1, dt * 3); for (const t of this.bodies.things) if (!t.tree && Math.hypot(t.x - g.x, t.z - g.z) < g.r) { const at = g.y + t.size + 0.4 + high * (0.45 + ((t.id ??= Math.random()) * 0.75)); this.bodies.steer(t, (g.x - t.x) * 0.06, clamp((at - t.y) * 0.9, -1.4, 2.4), (g.z - t.z) * 0.06, Math.min(0.2, dt * 2.4), 0.006); }
    this.living(g.x, g.z, g.r * 0.96, (p) => { const at = g.y + high * (0.35 + 0.5 * ((p.seat ??= Math.random()))), want = clamp((at + Math.sin(this.t * 0.9 + p.seat * 9) * 0.15 - p.y) * 0.9, -1, 1.9); if (p.it) { if (!p.off) { p.shove(0, 1.4, 0); p.off = true; } p.vy += (want - p.vy) * firm; } else { if (p.mode !== 'fall') map.animals.shove(p, rnd(0.2), 1.4, rnd(0.2)); p.vy += (want - p.vy) * firm; } });
    if ((g.bite -= dt) <= 0) { g.bite = 0.45; this.loose(g.x, g.y, g.z, g.r * 0.9, 2, 0.6); if (k > 0.55) this.ruin.strike(g.x, g.y + 3, g.z, g.r * 0.8, 0.7 + k * 1.5, { vy: 2.8, out: 0.1, straw: 1.6, most: 22 }); }
    this.trees(g.x, g.z, g.r, (p) => { p.stir = Math.max(p.stir, 0.6); p.vx += rnd(3) * dt * 8 * k; p.vz += rnd(3) * dt * 8 * k; if (p.picture && p.bare < 0.5 && Math.random() < dt * 3 * k) { this.timber.shed(p, 14); p.bare += 0.012; } });
    const q = Math.random() * TAU, r = g.r * Math.sqrt(Math.random()), x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r, s = this.wet(x, z); if (Math.random() < dt * (14 + 26 * k)) { if (s !== null) map.bits.toss(KIND.spray, 16, { x, y: s + 0.03, z, spread: 0.5, vy: 0.8, wild: 0.25, life: 5 }); else { map.bits.toss(KIND.leaf, 16, { x, y: g.y + 0.1, z, spread: 1.4, vy: 1.3, wild: 0.4, life: 8 }, true); if (Math.random() < 0.6) map.bits.toss(KIND.chip, 7, { x, y: g.y + 0.06, z, spread: 1.1, vy: 0.9, wild: 0.3, life: 7 }, true); } }
  },
  pressing(g, k, dt) {
    if (k > 0.3) { const w = this.twister; if (w && Math.hypot(w.x - g.x, w.z - g.z) < g.r && w.left > 0.05) { w.left = 0.05; this.thump(g, 0.6); } if ((g.smother = (g.smother ?? 0) - dt) <= 0) { g.smother = 0.5; for (const f of this.blazes) if (Math.hypot(f.x - g.x, f.z - g.z) < g.r) f.out = true; } }
    const { map, stage } = this; if ((g.crack ??= 0) < k) { if (k > 0.34 && k - g.crack > 0.1) { g.crack = k; this.plates.crack(g.x, g.z, g.r, clamp((k - 0.2) / 0.75), 40); stage.sound?.crackle('stone', 1.4, g); stage.sound?.play(['boom1', 'boom2'], { at: g, gain: 0.8, rate: 0.75, reach: 30 }); stage.sound?.shake([24, 14, 34]); this.shock(g.x, g.y, g.z, 0.55 + 0.5 * k, 44); for (let i = 0; i < 9; i++) { const q = Math.random() * TAU, r = g.r * Math.sqrt(Math.random()) * 0.9, x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r, y = map.land.height(x, z); map.bits.toss(KIND.chip, 16, { x, y: y + 0.05, z, spread: 0.4, vy: 2.6, wild: 1.6, life: 4 }, true); map.bits.toss(KIND.dust, 9, { x, y: y + 0.1, z, spread: 0.5, vy: 0.8, wild: 0.7, life: 2.4 }); } } }
    // The leaves come off, and at last the trees and houses give.
    this.trees(g.x, g.z, g.r + 1, (p) => { p.stir = Math.max(p.stir, 0.5 * k); if (p.picture && p.bare < 0.97 && Math.random() < dt * (6 + 16 * k)) { this.timber.shed(p, 26 + 40 * k); p.bare = Math.min(0.97, p.bare + 0.03 + 0.05 * k); } if (k > 0.75) this.hurt(p, rnd(1), rnd(1), dt * 0.22 * (k - 0.6)); });
    this.living(g.x, g.z, g.r * 0.95, (p) => { if (p.loop || p.inside || p.limbo) return; if (p.it) { if (p.off) { p.vy -= 9.8 * k * 3 * dt; return; } p.part?.(); p.drop?.(); p.leave?.(); p.path = []; p.job = null; p.wait = 0.4; p.pose.stand = 'cower'; p.pose.release(); p.vx = p.vz = 0; this.pin(g, p, (t) => { const { pose } = p; p.y = map.land.height(p.x, p.z); pose.x = p.x; pose.z = p.z; pose.y = p.y; pose.yaw = p.yaw; pose.speed = 0; pose.stand = 'cower'; pose.update(Math.min(t, 0.05), () => p.y, p.wind); }); this.soon(0.3, () => p.say?.('fright')); } else if (p.mode !== 'fall') { const to = p.clips.lie ? 'lie' : p.clips.rest ? 'rest' : p.clips.graze ? 'graze' : 'stand'; p.speed = 0; this.pin(g, p, () => { p.y = map.land.height(p.x, p.z); map.animals.set(p, to); }); } });
    if ((g.bite -= dt) <= 0) { g.bite = 0.3; this.ruin.strike(g.x, g.y + 3.6, g.z, g.r * 0.85, 0.5 + 2.6 * k * k, { vy: -6 * k, out: 0.12, straw: 1, most: 24 }); map.wind.paint(g.x, g.z, g.r * 0.9, { swept: 0.25 }); const s = this.wet(g.x, g.z); if (s !== null) map.stream.drop(g.x, g.z, g.r * 0.5, -1.6 * k, 0.8); if (Math.random() < 0.5 * k) { stage.sound?.crackle(Math.random() < 0.5 ? 'stone' : 'wood', 0.7, g); this.shock(g.x, g.y, g.z, 0.12 * k, 30); } }
    if (Math.random() < dt * 20 * k) { const q = Math.random() * TAU, r = g.r * Math.sqrt(Math.random()), x = g.x + Math.sin(q) * r, z = g.z + Math.cos(q) * r; this.show.streak({ x, y: g.y + 5 + Math.random() * 2, z, by: -5, r0: 0.05, r1: 0.05, turns: 0.1, wide: 0.03 + Math.random() * 0.04, hue: HUE.gravity, glow: 1, life: 0.2 + Math.random() * 0.1 }); }
  },
  pin(g, p, f) { g.pinned.add(p); const away = () => { p.loop = null; g.pinned.delete(p); }; p.loop = (t) => { if (this.light !== g || g.level < 0.03 || p.gone) return away(); f(t); }; },

  // --- one thing -----------------------------------------------------------------
  // Pressed, it comes to hang before him; let go, it flies where he looks.
  gravityThrow(o, a) {
    if (!this.held) { const near = this.pick(a) || (a.what?.kind === 'tree' && this.uproot(a.what.of)) || this.pick(this.nearest()); if (!near) { this.stage.sound?.play('tap', { gain: 0.4, rate: 0.6 }); return; } }
    o.done = () => { if (!this.held) return; this.act({ clip: 'hurl', hand: 'R', rate: 1.45, lead: 0.2 }); this.soon(0.07, () => { if (this.held) this.fling(this.look(true), 1.1); }); };
  },
  uproot(p) { if (!p?.picture || !this.timber.snap(p, rnd(1), rnd(1), 0.4) || !p.log?.body) return false; this.hang(p.log.body); return true; },
  // The likeliest thing before him to take up, when he looks at nothing in particular.
  nearest() {
    const { map, me } = this, { x, z } = me.pos, s = Math.sin(me.yaw), n = Math.cos(me.yaw), { ground } = map; let best = null, top = 0; const see = (px, py, pz, worth, what = null) => { const dx = px - x, dz = pz - z, ahead = -(dx * s + dz * n), side = Math.abs(dx * n - dz * s); if (ahead < 1.5 || ahead > 24 || side > ahead * 0.6 + 0.6) return; const k = worth / (4 + ahead + side * 2.2); if (k > top) { top = k; best = { x: px, y: py, z: pz, ground: map.land.height(px, pz), sky: false, what, d: { x: dx, y: 0, z: dz } }; } };
    for (const t of this.bodies.things) if (!t.tree) see(t.x, t.y, t.z, 1.3, { of: t, kind: 'body' }); for (const q of map.places.stands) { const gone = this.ruin.live.get(q)?.gone; if (Math.hypot(q.lx - x, q.lz - z) < 55) for (const o of q.list) if (!gone?.[o.piece]) see(q.lx + o.mid.x, q.y + o.mid.y, q.lz + o.mid.z, 1); }
    for (const c of map.stones.cells.values()) if (Math.abs(c.cx - ground.ox - x) < 34 && Math.abs(c.cz - ground.oz - z) < 34) for (const q of c.stones) { const size = map.stones.size(q); if (size > 0.24 && size < 1.1) see(q.x - ground.ox, q.y, q.z - ground.oz, 0.9); }
    return best ?? { sky: true };
  },
  gravityTap(o, a) { if (this.held) { this.soon(0.08, () => { if (this.held) this.fling(a, 1.1); }); return; } const q = this.onGround(a, 16); this.soon(0.09, () => this.crush(q), q); },
};
// What lies loose comes up at once.
function map_toss(P, g) { const { map } = P; map.bits.toss(KIND.chip, 70, { x: g.x, y: g.y + 0.1, z: g.z, spread: 5, vy: 2.2, wild: 0.8, life: 5 }, true); for (let i = 0; i < 5; i++) { const q = i / 5 * TAU; map.bits.toss(KIND.leaf, 130, { x: g.x + Math.sin(q) * 4.5, y: g.y + 0.5, z: g.z + Math.cos(q) * 4.5, spread: 3, vy: 1.2, wild: 0.8, life: 8 }, true); } for (const t of P.bodies.things) if (Math.hypot(t.x - g.x, t.z - g.z) < g.most) P.bodies.kick(t, rnd(0.3), 1.6 + Math.random(), rnd(0.3), 1.5); }
