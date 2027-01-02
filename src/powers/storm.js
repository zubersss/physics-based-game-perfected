// Storm. Lightning runs from his hands into whatever he looks at and leaps on
// from there; it comes down out of the sky and walks where his eyes go; the
// weather turns when he calls it; and he can throw it, rolled into a ball.
import { KIND } from '../sim/bits.js';
import { rnd, TAU } from './ways.js';

export const STORM = {
  lock: 60, rest: 'lightning', tap: { id: 'tap', say: 'Bolt', do: 'stormTap', clip: 'dart', hand: 'R', grip: 'point', rate: 1.3, swap: true },
  buttons: [
    { id: 'lightning', grow: 3, say: 'Lightning', how: 'Tap for one bolt. Hold and it burns on, and leaps to whoever stands near.', do: 'stormLightning', clip: 'beam', from: 0.24, keep: 0.62, hand: 'B', grip: 'claw', rate: 1.3 },
    { id: 'strike', grow: 3, say: 'Strike', how: 'Out of the sky, where you look. Hold and the bolts walk with your eyes.', do: 'stormStrike', clip: 'smite', keep: 0.62, hand: 'R', grip: 'claw', rate: 1.5, lead: 0.2, least: 0.2 },
    { id: 'storm', say: 'Storm', how: 'Calls the weather, or sends it away.', do: 'stormCall', clip: 'crown', hand: 'B', grip: 'claw', rate: 1.3, least: 1.2, lit: (P) => P.stormWant > 0.9 },
    { id: 'ball', say: 'Ball', how: 'Hold to roll it up and steer it, let go to throw it.', do: 'stormBall', clip: 'orbit', hand: 'B', grip: 'claw', rate: 1.5, least: 0.3, lit: (P) => P.orbs.length > 0 },
  ],
};

export const storm = {
  stormTap(o, a) { this.soon(0.06, () => this.strike(this.onGround(a, 30), { from: this.palmAt, power: 0.8 }), a); },
  // Where a bolt ends: up in a tree's head, on a wall, or on the ground.
  landing(a) { const p = a.what?.kind === 'tree' ? a.what.of : null, g = this.map.land.height(a.x, a.z); return { x: a.x, z: a.z, y: p ? p.y + 1.6 * p.t.scale : a.what ? a.y : Math.max(g, this.wet(a.x, a.z) ?? g) + 0.03 }; },
  // --- out of his hands ---------------------------------------------------------------
  // The first is a great bolt; held, it goes on burning and leaps from one to the next.
  stormLightning(o) {
    const { show, stage, map } = this; o.next = o.bite = 0; o.links = []; this.soon(0.05, () => { const q = this.onGround(this.look(true), 38); this.strike(q, { from: this.hands.R, power: 1.3 }); show.bolt(this.hands.L, this.landing(q), { wide: 0.05, forks: 5, jag: 0.13, life: 0.3, live: true }); });
    o.step = (dt, a0) => {
      if (o.t < 0.24) return; o.noise ??= stage.sound?.play('rumble2', { gain: 0.6, rate: 1.8 }); this.stormWant = Math.max(this.stormWant, 0.45); this.stormLeft = Math.max(this.stormLeft, 3); const a = this.onGround(a0, 30), to = this.landing(a);
      if ((o.bite -= dt) <= 0) {
        o.bite = 0.15; this.sear(a, to, 0.65); stage.sound?.crackle('fire', 0.9, to); stage.sound?.play(['boom1', 'hit3'], { at: to, gain: 0.4, rate: 1.6 }); stage.sound?.shake(16); this.shock(to.x, to.y, to.z, 0.14, 40); this.frighten(to.x, to.z, 16, 0.7);
        // From the first to the nearest, and on: the longer he holds, the farther it gets.
        o.links = this.chain(a, to, Math.min(6, 1 + Math.floor(o.t * 1.6))); for (const q of o.links) this.sear(q, q.to, 0.45); const p = a.what?.kind === 'tree' ? a.what.of : null; if (p) { o.on = o.tree === p ? (o.on ?? 0) + 0.15 : 0; o.tree = p; if (o.on > 0.45 && !p.fire) this.timber.light(p); if (o.on > 1.3) { o.on = 0; this.timber.cleave(p); } } else if (a.what?.kind === 'house' && Math.random() < 0.12) this.fire(to.x, to.y, to.z, 14);
      }
      if ((o.next -= dt) <= 0) { o.next = 0.045; const { L, R } = this.hands; show.bolt(R, to, { wide: 0.034, forks: 4, jag: 0.09, life: 0.09, live: true }); show.bolt(L, to, { wide: 0.02, forks: 3, jag: 0.12, life: 0.08, live: true }); let from = to; for (const q of o.links) { show.bolt(from, q.to, { wide: 0.018, forks: 3, jag: 0.16, life: 0.08 }); from = q.to; } }
      show.shine(0, to.x, to.y + 0.5, to.z, 7, [16, 21, 33].map((v) => v * (0.7 + Math.random() * 0.6)), 0.1); map.bits.toss(KIND.spark, 4, { ...to, spread: 0.15, vy: 2.6, wild: 3, life: 0.8 });
    }; o.done = () => { o.noise?.stop(0.25); if (o.t > 1.1) { const a = this.onGround(this.look(true), 30); this.strike(a, { from: this.hands.B, power: 1.1 }); } };
  },
  // Whoever and whatever stands near, one after another.
  chain(a, to, n) {
    const out = [], had = new Set([a.what?.of]); let at = to; for (let i = 0; i < n; i++) { let best = null, near = 8.5; const see = (of, kind, x, y, z) => { if (had.has(of)) return; const d = Math.hypot(x - at.x, y - at.y, z - at.z); if (d < near && d > 0.3) { near = d; best = { x, y, z, ground: y, what: { of, kind, x, y, z }, to: { x, y, z } }; } };
      this.living(at.x, at.z, 8.5, (p) => { if (!p.inside) see(p, p.it ? 'person' : 'animal', p.x, p.y + (p.it ? 1.1 : 0.5), p.z); }); for (const b of this.bodies.things) see(b, 'body', b.x, b.y, b.z); for (const p of this.map.trees.close) if (p.picture && !p.gone) see(p, 'tree', p.x, p.y + 1.6 * p.t.scale, p.z); if (!best) break; had.add(best.what.of); out.push(best); at = best.to; } return out;
  },
  sear(a, to, power) { if (!a.what) this.physics?.strike(a.x, a.z, power); const { map } = this, s = this.wet(a.x, a.z); this.into(a.x, a.z); if (s !== null && !a.what) { this.course(a.x, a.z, 0.6); map.stream.drop(a.x, a.z, 0.8, -1.8 * power, 1); map.bits.toss(KIND.spray, 60 * power, { ...to, spread: 0.3, vy: 3.4, wild: 1.8, life: 1.1 }); map.bits.toss(KIND.mist, 5, { ...to, spread: 0.6, vy: 1.2, wild: 0.6, life: 2 }); } else { if (!a.what) map.wind.paint(a.x, a.z, 0.7 + 0.5 * power, { scorch: 0.8, swept: 0.7, frost: -1 }); map.bits.toss(KIND.chip, 16 * power, { ...to, spread: 0.2, vy: 4, wild: 2.6, life: 3 }, true); map.bits.toss(KIND.spark, 26 * power, { ...to, spread: 0.2, vy: 3, wild: 4, life: 1 }); map.bits.toss(KIND.smoke, 3, { ...to, spread: 0.3, vy: 0.9, wild: 0.4, life: 2.4 }); } const p = a.what?.kind === 'tree' ? a.what.of : null; if (p) { this.timber.shed(p, 40); p.vx += rnd(3); p.vz += rnd(3); if (this.hurt(p, rnd(1), rnd(1), 0.30 * power)) return; } this.blast(to.x, to.y + 0.2, to.z, 1.9, 0.9 * power, { out: 1.3, vy: 1 }); },
  // --- out of the sky -------------------------------------------------------------------
  // One where he looks; held, they walk with his eyes, faster and faster.
  stormStrike(o) {
    this.stormLeft = Math.max(this.stormLeft, 7); this.stormWant = Math.max(this.stormWant, 0.62); const h = this.hands.R; this.show.bolt(h, { x: h.x + rnd(1), y: h.y + 14, z: h.z + rnd(1) }, { wide: 0.014, forks: 3, jag: 0.16, life: 0.14, live: true }); this.soon(0.08, () => this.strike(this.onGround(this.look(true), 42))); o.next = 0.5; o.k = 0;
    o.step = (dt) => { this.stormLeft = Math.max(this.stormLeft, 6); if ((o.next -= dt) > 0) return; o.next = Math.max(0.13, 0.36 - o.k++ * 0.02); const a = this.onGround(this.look(), 42), wide = 1.2 + Math.min(5, o.k * 0.35), q = Math.random() * TAU, d = o.k % 3 === 1 ? 0 : wide * Math.sqrt(Math.random()), x = a.x + Math.sin(q) * d, z = a.z + Math.cos(q) * d; this.strike(d ? { x, z, y: this.map.land.height(x, z), what: null } : a, { power: 0.85 }); };
  },
  // --- the weather -----------------------------------------------------------------------
  stormCall(o) {
    if (this.stormWant > 0.9) { this.stormWant = 0; this.stormLeft = 0; o.t = 9; this.stage.sound?.play('rumble2', { gain: 0.4, rate: 0.8 }); return; } const { stage, show, map } = this, { x, y, z } = this.me.pos; stage.sound?.play('rumble2', { gain: 1 }); stage.sound?.play(['thunder1', 'thunder2'], { gain: 0.8, rate: 0.8 }); stage.sound?.shake([20, 40, 60, 30, 90]); this.flash = 1; this.stormWant = 1; this.stormLeft = 75; map.wind.gust({ x, z, r: 6, out: 14, swirl: 8, lift: 4, life: 0.5, fade: 0.5 }); this.frighten(x, z, 45, 0.8);
    for (const S of ['L', 'R']) show.bolt(this.hands[S], { x: x + rnd(8), y: y + 60, z: z + rnd(8) }, { wide: 0.05, forks: 6, jag: 0.13, life: 0.35, live: true }); o.q = Math.random() * TAU; o.next = 0.22; o.step = (dt) => { this.stormWant = 1; this.stormLeft = 75; o.q += dt * 4.4; if ((o.next -= dt) <= 0) { o.next = 0.2; const r = 9 + Math.random() * 8, X = this.me.pos.x + Math.sin(o.q) * r, Z = this.me.pos.z + Math.cos(o.q) * r; this.strike({ x: X, z: Z, y: map.land.height(X, Z), what: null }, { power: 0.8 }); } }; o.last = true;
  },
  // --- rolled into a ball -------------------------------------------------------------------
  // It grows between his hands, flies where he looks and burns what it passes; let go, it runs on and bursts.
  stormBall(o) {
    const { stage, show, me } = this, f = this.toward(this.look(true)); if (this.orbs.length > 2) this.orbEnd(this.orbs[0]); const c = { x: me.pos.x + f.x * 1.2, y: this.hands.B.y, z: me.pos.z + f.z * 1.2, vx: 0, vy: 0, vz: 0, r: 0.14, t: 0, left: 1e9, arc: 0, beat: 0.4, led: true }; this.orbs.push(c); c.noise = stage.sound?.play('rumble2', { at: c, gain: 0.45, rate: 1.9 }); stage.sound?.play(['thunder1', 'thunder2'], { at: c, gain: 0.5, rate: 1.7 }); stage.sound?.shake([14, 14, 30]); this.stormWant = Math.max(this.stormWant, 0.5);
    o.step = (dt, a0) => { if (!this.orbs.includes(c)) return; c.want = Math.min(0.75, 0.32 + o.t * 0.12); const a = this.onGround(a0, 26), s = this.toward(a), d = Math.min(o.t < 0.25 ? 1.4 : 30, s.l), x = me.pos.x + s.x * d, z = me.pos.z + s.z * d, y = a0.sky ? me.pos.y + 1.4 + a0.d.y * 20 : Math.max(this.floor(x, z) + 1.1, a.what ? a.y : 0), v = 15, ex = x - c.x, ey = y - c.y, ez = z - c.z, l = Math.hypot(ex, ey, ez), m = Math.min(v, l * 5) / (l || 1), k = Math.min(1, dt * 6); c.vx += (ex * m - c.vx) * k; c.vy += (ey * m - c.vy) * k; c.vz += (ez * m - c.vz) * k; if (Math.random() < dt * 18) show.bolt(this.hands.B, c, { wide: 0.012, forks: 3, jag: 0.12, life: 0.07, live: true }); };
    o.done = () => { if (!this.orbs.includes(c)) return; c.led = false; c.left = 2.6; const a = this.look(true), dx = a.sky ? a.d.x : a.x - c.x, dy = a.sky ? a.d.y : a.y - c.y, dz = a.sky ? a.d.z : a.z - c.z, l = Math.hypot(dx, dy, dz) || 1, v = 19; if (l > 2.5 || a.sky) { c.vx = dx / l * v; c.vy = dy / l * v; c.vz = dz / l * v; } else c.left = 0.05; this.act({ clip: 'cast', hand: 'B', rate: 1.5, lead: 0.12 }); stage.sound?.play(['swish1', 'swish2'], { gain: 0.8, rate: 0.7 }); stage.sound?.shake(40); };
  },
  orbiting(dt) {
    const { show, map } = this; for (const c of [...this.orbs]) {
      c.t += dt; c.left -= dt; c.r += ((c.want ?? 0.34) - c.r) * Math.min(1, dt * 5); c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const g = this.floor(c.x, c.z); if (c.y < g + c.r + 0.1) { if (!c.led && c.t > 0.3) c.left = 0; c.y = g + c.r + 0.1; } if (!c.led && map.solids.hit(c.x, c.y, c.z, c.r)) c.left = 0; if (c.left <= 0 || !map.ground.has(c.x, c.z)) { this.orbEnd(c); continue; }
      this.stormLeft = Math.max(this.stormLeft, 3); show.shine(1, c.x, c.y, c.z, 9, [7, 10, 17].map((v) => v * (0.8 + c.r * 1.6) * (0.7 + Math.random() * 0.5)), 0.08, false); this.steady = this.t;
      if ((c.arc -= dt) <= 0) { c.arc = 0.04; for (let i = 0; i < 4; i++) { const u = Math.random() * TAU, w = rnd(1), k = Math.sqrt(1 - w * w), r = c.r * (1.1 + Math.random() * 0.6), m = Math.random() * TAU; show.bolt({ x: c.x + Math.sin(m) * c.r * 0.7, y: c.y + rnd(c.r * 0.7), z: c.z + Math.cos(m) * c.r * 0.7 }, { x: c.x + Math.sin(u) * k * r, y: c.y + w * r, z: c.z + Math.cos(u) * k * r }, { wide: 0.012 + c.r * 0.02, forks: 1, jag: 0.35, life: 0.07 }); } if (Math.random() < 0.4) map.bits.toss(KIND.spark, 4, { x: c.x, y: c.y, z: c.z, spread: c.r, vy: 0, wild: 3, life: 0.7 }); }
      if ((c.beat -= dt) <= 0) { c.beat = 0.13 + Math.random() * 0.09; const from = { x: c.x, y: c.y, z: c.z }, hit = this.chain({}, from, 1)[0]; if (hit) { show.bolt(from, hit.to, { wide: 0.02, forks: 4, jag: 0.14, life: 0.14 }); this.sear(hit, hit.to, 0.6); } else if (c.y < g + 4) { const q = Math.random() * TAU, d = Math.random() * 2.2, x = c.x + Math.sin(q) * d, z = c.z + Math.cos(q) * d, a = { x, z, y: map.land.height(x, z), what: null }, to = this.landing(a); show.bolt(from, to, { wide: 0.014, forks: 3, jag: 0.16, life: 0.12 }); this.sear(a, to, 0.35); } this.stage.sound?.crackle('fire', 0.8, c); this.stage.sound?.shake(9); this.flash = Math.max(this.flash, 0.1); this.ruin.strike(c.x, c.y, c.z, 1.6 + c.r, 1.1, { vx: c.vx * 0.3, vz: c.vz * 0.3, out: 1, vy: 1, most: 10 }); }
    }
  },
  orbEnd(c) { const i = this.orbs.indexOf(c); if (i < 0) return; this.orbs.splice(i, 1); c.noise?.stop(0.1); const at = { x: c.x, y: c.y, z: c.z }, g = this.floor(c.x, c.z); this.strike({ x: c.x, z: c.z, y: c.y, what: c.y > g + 1.5 ? { kind: 'air' } : null }, { from: at, power: 0.9 + c.r }); for (let k = 0; k < 9; k++) { const q = Math.random() * TAU, d = 2 + Math.random() * 4, x = c.x + Math.sin(q) * d, z = c.z + Math.cos(q) * d; this.show.bolt(at, { x, y: this.map.land.height(x, z), z }, { wide: 0.022, forks: 4, jag: 0.15, life: 0.2 + Math.random() * 0.15 }); } this.blast(c.x, c.y, c.z, 3.4 + c.r * 2, 1.4 + c.r, { out: 1.7, vy: 1 }); },
};
