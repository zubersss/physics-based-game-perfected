// What the powers do to one another. A whirlwind takes on whatever it runs
// through: fire, water, frost or lightning. Wind carries a blaze along, a bolt
// runs down the length of the stream, water and frost put flames out, and the
// people of the place come running with buckets.
import { KIND } from '../sim/bits.js';
import { rnd, clamp, TAU } from './ways.js';

const FIRES = 9;                                            // trees alight at once, at most: past that nobody can take it in

export const weave = {
  // Whatever burns within `r` of a place: trees, and what is left of roofs.
  burning(x, z, r) { const out = []; for (const p of this.timber.fires) if (p.fire > 0.03 && p.fire < 1 && Math.hypot(p.ball.center.x - x, p.ball.center.z - z) < r + 1) out.push({ x: p.ball.center.x, y: p.ball.center.y, z: p.ball.center.z, tree: p }); for (const f of this.blazes) if (!f.out && Math.hypot(f.x - x, f.z - z) < r) out.push(f); return out; },
  // Puts out all of it.
  quench(x, z, r) {
    let n = 0; for (const f of this.blazes) if (!f.out && Math.hypot(f.x - x, f.z - z) < r + 1.2) { f.out = true; n++; this.hiss(f.x, f.y + 0.4, f.z, 1); } for (const p of this.timber.fires) if (Math.hypot(p.x - x, p.z - z) < r + 1.5) n++; this.timber.douse(x, z, r); return n;
  },
  hiss(x, y, z, k = 1) { this.map.bits.toss(KIND.mist, Math.round(16 * k), { x, y, z, spread: 0.8, vy: 1.9, wild: 0.7, life: 2.8 }); this.stage.sound?.play('gust2', { at: { x, y, z }, gain: 0.4, rate: 2 }); },

  // --- wind and fire ---------------------------------------------------------------------
  // A gust lays the flames over and throws them on to whatever stands downwind.
  fan(x, z, fx, fz, force, met) {
    const { map, timber, stage } = this; for (const f of this.burning(x, z, 3.6)) {
      const key = f.tree ?? f; if (met.has(key)) continue; met.add(key); const y = f.y; map.bits.toss(KIND.flame, 90, { x: f.x + fx, y, z: f.z + fz, spread: 1.1, vx: fx * 10, vy: 1.4, vz: fz * 10, wild: 1.8, life: 0.8 }); map.bits.toss(KIND.spark, 130, { x: f.x, y, z: f.z, spread: 1.3, vx: fx * 11, vy: 2.6, vz: fz * 11, wild: 3, life: 2.2 }); map.bits.toss(KIND.smoke, 14, { x: f.x, y: y + 0.6, z: f.z, spread: 0.9, vx: fx * 6, vy: 1.4, vz: fz * 6, wild: 0.8, life: 3 });
      stage.sound?.crackle('fire', 1.3, f); stage.sound?.play('gust2', { at: f, gain: 0.7, rate: 0.7 }); this.glare(f.x, y, f.z, 9, 1.6); if (f.tree) f.tree.fire = Math.min(0.9, f.tree.fire + 0.06); if (map.wind.rain.value > 0.3) continue;
      // Downwind, in a widening fan.
      const near = []; for (const p of map.trees.close) { if (!p.picture || p.gone || p.fire > 0 || p.wet > 0.5) continue; const dx = p.x - f.x, dz = p.z - f.z, l = Math.hypot(dx, dz); if (l < 1 || l > 5 + 7 * force) continue; if ((dx * fx + dz * fz) / l > 0.72) near.push([l, p]); }
      near.sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([l, p], i) => { if (timber.fires.size < FIRES && Math.random() < 0.45 + force * 0.3) this.soon(l / 14 + i * 0.1, () => { timber.light(p); p.fire = Math.max(p.fire, 0.05); map.bits.toss(KIND.spark, 60, { x: p.ball.center.x, y: p.ball.center.y, z: p.ball.center.z, spread: 0.8, vy: 2, wild: 3, life: 1.4 }); }); });
      if (!f.tree && this.blazes.length < 6) { const x2 = f.x + fx * 1.7 + rnd(0.5), z2 = f.z + fz * 1.7 + rnd(0.5); if (map.solids.hit(x2, f.y - 0.6, z2, 0.7)) this.fire(x2, f.y + rnd(0.3), z2, 8); }
    }
  },

  // --- what a whirlwind drinks -------------------------------------------------------------
  // Each lasts a while after it has left the place: `heat`, `soak`, `chill`, `charge`, in seconds.
  drink(w, dt) {
    const { map, stage, show } = this, { x, z, y } = w, k = w.force ?? 0.5, water = this.wet(x, z); for (const q of ['heat', 'soak', 'chill', 'charge']) w[q] = Math.max(0, (w[q] ?? 0) - dt);
    if ((w.taste = (w.taste ?? 0) - dt) <= 0) {
      w.taste = 0.2; const fires = w.soak > 0 ? [] : this.burning(x, z, 3.6 + 1.5 * k);
      if (fires.length && w.chill <= 0) { if (w.heat <= 0) { stage.sound?.play('boom2', { at: w.at, gain: 0.8, rate: 0.8 }); stage.sound?.shake([20, 20, 50]); this.frighten(x, z, 34, 1.3); map.bits.toss(KIND.flame, 220, { x, y: y + 0.6, z, spread: 1.4, vy: 5, wild: 3, life: 1 }); } w.heat = 11; }
      if (water !== null) { if (w.heat > 0) { w.heat = 0; this.hiss(x, y + 1, z, 4); } if (w.soak <= 0) stage.sound?.play('splash', { at: w.at, gain: 1, rate: 0.6 }); w.soak = 7; }
      if (this.frozen.some((f) => f.live && Math.hypot(f.x - x, f.z - z) < f.r + 1.5)) { if (w.heat > 0) this.hiss(x, y + 1, z, 3); w.heat = 0; w.chill = 10; }
    }
    // The body changes with it: a column of water, or of dust lit from within.
    const wet = w.soak > 0 && w.chill <= 0; if (wet !== !!w.wet) { w.wet = wet; w.veil?.end(); w.veil = show.veil(wet ? 'swirl' : 'whirl'); w.veil?.set(x, y, z, 3); }
    const v = w.veil, ease = 1 - Math.exp(-dt * 3); if (v?.hot) { v.hot.value += ((w.heat > 0 ? 1 : 0) - v.hot.value) * ease; v.cold.value += ((w.chill > 0 ? 1 : 0) - v.cold.value) * ease; } w.hue = w.heat > 0 ? 'fire' : w.chill > 0 ? 'ice' : null;
    if (w.heat > 0) {
      const H = 3 + 6 * k; for (let i = 0; i < 2; i++) if (Math.random() < dt * 28) { const q = Math.random() * TAU, h = Math.random() ** 1.3 * H, r = 0.5 + h * 0.3; map.bits.toss(KIND.flame, 12, { x: x + Math.sin(q) * r, y: y + 0.2 + h, z: z + Math.cos(q) * r, spread: 0.4, vx: Math.cos(q) * 7, vy: 4.5, vz: -Math.sin(q) * 7, wild: 0.8, life: 0.55 }); map.bits.toss(KIND.spark, 9, { x: x + Math.sin(q) * r, y: y + h, z: z + Math.cos(q) * r, spread: 0.6, vx: Math.cos(q) * 8, vy: 6, vz: -Math.sin(q) * 8, wild: 2, life: 1.8 }); } if (Math.random() < dt * 12) map.bits.toss(KIND.smoke, 5, { x: x + rnd(1), y: y + H * 0.9, z: z + rnd(1), spread: 1.2, vy: 3, wild: 1, life: 3.6 });
      this.glare(x, y + 2, z, 13, 2.2); if (Math.random() < dt * 6) stage.sound?.crackle('fire', 1, w.at); map.wind.paint(x, z, 1.6, { scorch: dt * 3, swept: dt * 2 }); if ((w.lick = (w.lick ?? 0.3) - dt) <= 0) { w.lick = 0.45; for (const p of map.trees.close) if (p.picture && !p.gone && p.fire === 0 && Math.hypot(p.x - x, p.z - z) < 3.6 && this.timber.fires.size < FIRES) { this.timber.light(p); p.fire = 0.05; break; } const h = map.places.homes.find((q) => q.plan !== 5 && !q.down && Math.hypot(q.lx - x, q.lz - z) < 6.5); if (h && this.blazes.length < 5) { const l = Math.hypot(h.lx - x, h.lz - z) || 1; this.fire(x + (h.lx - x) / l * Math.max(0, l - 2.4), h.y + 2.6 + Math.random(), z + (h.lz - z) / l * Math.max(0, l - 2.4), 9); } }
    } else if (wet) {
      if (water !== null && (w.sip = (w.sip ?? 0) - dt) <= 0) { w.sip = 0.12; map.stream.drop(x + rnd(0.8), z + rnd(0.8), 1.3, 2.2, 1); map.bits.toss(KIND.spray, 40, { x, y: y + 0.2, z, spread: 1.2, vx: rnd(3), vy: 4.5, vz: rnd(3), wild: 3, life: 1.2 }); }
      // Off the stream it rains out what it took, all round.
      if (Math.random() < dt * 30) { const q = Math.random() * TAU, r = 1.6 + Math.random() * 3.4; map.bits.toss(KIND.spray, 12, { x: x + Math.sin(q) * r, y: y + 3 + Math.random() * 3, z: z + Math.cos(q) * r, spread: 0.7, vx: Math.cos(q) * 6, vy: -1, vz: -Math.sin(q) * 6, wild: 1.4, life: 1.3 }); } map.wind.paint(x, z, 3.6, { wet: dt * 1.6, scorch: -dt * 2 }); if ((w.lick = (w.lick ?? 0) - dt) <= 0) { w.lick = 0.3; this.quench(x, z, 4.2); }
    }
    if (w.chill > 0) { map.wind.paint(x, z, 3.2, { frost: dt * 2.4, scorch: -dt }); if (Math.random() < dt * 34) { const q = Math.random() * TAU, r = 0.6 + Math.random() * 3; map.bits.toss(KIND.snow, 10, { x: x + Math.sin(q) * r, y: y + 0.4 + Math.random() * 5, z: z + Math.cos(q) * r, spread: 0.6, vx: Math.cos(q) * 7, vy: 2, vz: -Math.sin(q) * 7, wild: 1.4, life: 2.4 }); } if (Math.random() < dt * 5) this.spike(x, z, 2.4, 0.8); if ((w.lick = (w.lick ?? 0) - dt) <= 0) { w.lick = 0.3; this.quench(x, z, 3.6); } }
    if (w.charge > 0 && (w.arc = (w.arc ?? 0) - dt) <= 0) {
      w.arc = 0.07 + Math.random() * 0.08; const H = 3 + 5 * k, q = Math.random() * TAU, p = (h, a) => { const r = 0.4 + h * 0.32; return { x: x + Math.sin(a) * r, y: y + h, z: z + Math.cos(a) * r }; }; show.bolt(p(Math.random() * H * 0.5, q), p(H * (0.5 + Math.random() * 0.5), q + 1.2 + Math.random() * 2), { wide: 0.03, forks: 4, jag: 0.2, life: 0.12 }); show.shine(1, x, y + H * 0.5, z, 11, [9, 12, 20].map((c) => c * (0.6 + Math.random() * 0.8)), 0.1, false); this.flash = Math.max(this.flash, 0.12);
      if (Math.random() < 0.3) { const from = p(H * 0.6, q), hit = this.chain({}, from, 1)[0]; if (hit) { show.bolt(from, hit.to, { wide: 0.022, forks: 4, jag: 0.15, life: 0.14 }); this.sear(hit, hit.to, 0.5); } else { const X = x + rnd(5), Z = z + rnd(5), to = { x: X, y: this.floor(X, Z), z: Z }; show.bolt(from, to, { wide: 0.02, forks: 3, jag: 0.16, life: 0.12 }); this.sear({ x: X, z: Z, what: null }, to, 0.35); } stage.sound?.play(['boom1', 'hit3'], { at: w.at, gain: 0.45, rate: 1.7 }); stage.sound?.shake(10); }
    }
  },
  // A bolt into a whirlwind stays in it.
  into(x, z) { const w = this.twister; if (w && Math.hypot(w.x - x, w.z - z) < 4.5) { w.charge = 7; return true; } return false; },

  // --- lightning in water ------------------------------------------------------------------
  // It runs along the stream both ways, and through whoever stands in it.
  course(x, z, power = 1) {
    if (this.physics) return this.physics.charge.strike(x, z, power);
    const { map, show, stage } = this, y = this.wet(x, z); if (y === null) return; if ((this.coursed ?? 0) > this.t) return; this.coursed = this.t + 0.5; const at = { x, z }, had = new Set(), far = 9 + 8 * power;
    // Points on the water, the nearest first, along the way it lies.
    const run = map.water.reaches.map(([px, py, pz, w]) => ({ x: px, y: py + 0.07, z: pz, w, d: Math.hypot(px - x, pz - z) })).filter((q) => q.d < far).sort((a, b) => a.d - b.d); if (!run.length) return; stage.sound?.crackle('fire', 1.4, at); let next = 0;
    this.during(0.95, (age) => {
      if (age < next) return; next = age + 0.05; const front = age * far * 2.2, live = run.filter((q) => q.d < front); if (!live.length) return; for (let i = 0; i < 3; i++) { const a = live[Math.floor(Math.random() * live.length)], near = live.filter((q) => q !== a && Math.hypot(q.x - a.x, q.z - a.z) < 4.5), b = near[Math.floor(Math.random() * near.length)]; if (!b) continue; const s = () => rnd(0.42 * Math.min(a.w, 3)); show.bolt({ x: a.x + s(), y: a.y, z: a.z + s() }, { x: b.x + s(), y: b.y, z: b.z + s() }, { wide: 0.022 * power, forks: 4, jag: 0.22, life: 0.10 }); if (Math.random() < 0.5) { map.stream.drop(a.x + rnd(0.5), a.z + rnd(0.5), 0.6, (Math.random() < 0.5 ? -1.6 : 1.4) * power, 0.7); map.bits.toss(KIND.spray, 14, { x: a.x, y: a.y, z: a.z, spread: 0.3, vy: 3, wild: 1.2, life: 0.9 }); } if (Math.random() < 0.3) map.bits.toss(KIND.mist, 3, { x: a.x, y: a.y + 0.2, z: a.z, spread: 0.6, vy: 1, wild: 0.4, life: 2 }); }
      const c = live[live.length - 1]; show.shine(1, c.x, c.y + 0.5, c.z, 9, [6, 9, 15].map((v) => v * (1 - age)), 0.1, false);
      this.living(at.x, at.z, Math.min(front, far), (p, d, shove) => { if (had.has(p)) return; const s = this.wet(p.x, p.z); if (s === null || p.y > s + 0.3) return; had.add(p); shove(rnd(3), 4.2, rnd(3)); show.bolt({ x: p.x, y: s, z: p.z }, { x: p.x + rnd(0.3), y: p.y + 1.3, z: p.z + rnd(0.3) }, { wide: 0.02, forks: 5, jag: 0.25, life: 0.2 }); });
      for (const t of this.bodies.things) { if (had.has(t) || Math.hypot(t.x - at.x, t.z - at.z) > front) continue; const s = this.wet(t.x, t.z); if (s === null || t.y - t.size > s + 0.2) continue; had.add(t); this.bodies.kick(t, rnd(1.5), 3.6, rnd(1.5), 5); }
    }, null, (dx, dz) => { at.x -= dx; at.z -= dz; for (const q of run) { q.x -= dx; q.z -= dz; } });
  },
  // On rain-soaked ground a bolt spreads over the surface like roots.
  roots(x, z, power = 1) { const { show, map } = this; if (map.wind.rain.value < 0.4) return; const n = 5; for (let i = 0; i < n; i++) { let q = (i + Math.random() * 0.7) / n * TAU, a = { x, y: this.floor(x, z) + 0.06, z }; for (let k = 0; k < 3; k++) { q += rnd(0.5); const l = 1.5 + Math.random() * 1.6 * power, X = a.x + Math.sin(q) * l, Z = a.z + Math.cos(q) * l, b = { x: X, y: this.floor(X, Z) + 0.06, z: Z }, from = a; this.soon(k * 0.045, () => show.bolt(from, b, { wide: 0.03 - k * 0.007, forks: 4, jag: 0.2, life: 0.2 })); a = b; } } },

  // --- buckets ------------------------------------------------------------------------------
  // While a roof burns and nothing worse is going on, the bravest come to put it out.
  brigade(dt) {
    if ((this.call = (this.call ?? 1) - dt) > 0) return; this.call = 0.8; const f = this.blazes.find((q) => !q.out && q.life - q.age > 2); if (!f) return; if (this.on || this.twister?.heat > 0) return; const folk = this.map.folk?.all ?? [], out = folk.filter((p) => p.job?.kind === 'quench').length; if (out >= 3) return;
    const p = folk.filter((q) => !q.limbo && !q.inside && !q.off && !q.loop && q.who !== 'child' && q.who !== 'granny' && q.job?.kind !== 'quench' && q.fear < 0.95 && Math.hypot(q.x - f.x, q.z - f.z) < 34).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0]; p?.douse(f, this);
  },
};
