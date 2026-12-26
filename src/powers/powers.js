// The six powers, and how the world answers them: the wind field, the stream,
// the loose things, the trees, the houses and whoever lives there. How he casts
// is in cast.js, and what each power can do is in a file named after it.
import { Vector3 } from 'three/webgpu';
import { KIND } from '../sim/bits.js';
import { Bodies } from './bodies.js';
import { Nearby } from './nearby.js';
import { Ruin } from './ruin.js';
import { Timber } from './timber.js';
import { Boulders } from './boulders.js';
import { Show } from './show.js';
import { Plates } from './plates.js';
import { core } from './cast.js';
import { space } from './space.js';
import { gravity } from './gravity.js';
import { wind } from './wind.js';
import { storm } from './storm.js';
import { time } from './time.js';
import { water } from './water.js';
import { rnd, clamp, smooth, nearDistance } from './ways.js';

export const POWERS = [['wind', 'Wind'], ['storm', 'Storm'], ['time', 'Time'], ['space', 'Space'], ['gravity', 'Gravity'], ['water', 'Water']].map(([id, name]) => ({ id, name }));
const dir = new Vector3(), at = new Vector3(), hand = new Vector3(), idle = { x: 0, z: 0, r: 0 };

export class Powers {
  constructor(stage, map, walker) {
    this.stage = stage; this.map = map; this.me = walker; this.chosen = 'wind'; this.t = 0; this.calm = 0; this.jobs = []; this.frozen = []; this.slow = null; this.light = null; this.held = null; this.on = null; this.storm = 0; this.stormWant = 0; this.stormLeft = 0; this.next = 4; this.flash = 0; this.finger = null; this.target = null; this.palm = 'R'; this.axis = new Vector3(0, 1, 0); this.loops = []; this.orbs = []; this.river = this.twister = this.serpent = this.bubble = this.fold = this.leap = null; this.stopped = false; this.flow = 1; this.hurry = 0; this.plates = new Plates(stage, map); this.feel();
    const fields = { pace: (x, z) => this.pace(x, z), weight: (x, z, y) => this.weight(x, z, y) }; this.bodies = new Bodies(map, fields); this.ruin = new Ruin(stage, map, this.bodies, fields); this.timber = new Timber(stage, map, this.bodies, fields); this.boulders = new Boulders(stage, map, this.bodies); this.show = new Show(stage, map); map.wind.pace = (x, z) => this.pace(x, z);
    map.splash = (x, y, z, k) => { map.bits.toss(KIND.spray, Math.round(20 + 26 * k), { x, y: y + 0.05, z, spread: 0.2 + k * 0.12, vy: 2 + k * 0.7, wild: 1.2 + k * 0.4, life: 1.1 }); stage.sound?.play('splash', { at: { x, y, z }, gain: 0.25 + k * 0.15, rate: 1.1 - k * 0.1 }); };
  }
  async open() { await this.bodies.open(); this.map.places.plans.forEach((p, k) => { if (k < 5) this.ruin.plan(k); else if (k > 5) setTimeout(() => { if (this.map.powers === this) this.ruin.plan(k); }, 2500 + k * 350); }); for (const k of ['maple', 'spread']) this.timber.shape(k); }      // how a town's houses hold together is worked out a little later
  // How fast time runs at a place, and how much things weigh there.
  pace(x, z) { let k = 1; const s = this.slow; if (s) { const d = nearDistance(x - s.x, z - s.z, s.r); if (d < s.r) k = s.k + (1 - s.k) * smooth((d - s.r * 0.9) / (s.r * 0.1)); } for (const f of this.frozen) if (f.live && nearDistance(x - f.x, z - f.z, f.r) < f.r * 0.92) return 0; return k; }
  weight(x, z, y = null) { const g = this.light; if (!g) return 1; const d = nearDistance(x - g.x, z - g.z, g.r); if (d > g.r) return 1; if (g.k > 1) return g.k; return y !== null && y > g.y + g.r * 0.62 ? 0.25 : g.k; }
  choose(id) { if (this.on || this.finger) this.leave(); if (this.chosen !== id) this.release(); this.chosen = id; this.target = null; }

  // --- where the thumb points ---------------------------------------------------
  ray(sx, sy) { const { camera, canvas } = this.stage, w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; dir.set(sx / w * 2 - 1, 1 - sy / h * 2, 0.5).unproject(camera).sub(camera.position).normalize(); return dir; }
  // The first house a line runs into, no nearer than `past` and no farther than `near`.
  wall(o, d, far, past = 0, near = 1e9, whole = false) {
    let what = null, houses = this.map.places.homes;
    // All normal aim and sight rays start at the camera. Keep a generous
    // margin for walking, with exact range and damaged-state checks below.
    if (far <= 95) {
      const last = this.viewHouses;
      if (last?.source !== houses || Math.abs(last.x - o.x) > 12 || Math.abs(last.z - o.z) > 12) {
        const list = houses.filter((h) => Math.abs(h.lx - o.x) <= 116 && Math.abs(h.lz - o.z) <= 116);
        this.viewHouses = { source: houses, x: o.x, z: o.z, list };
      }
      houses = this.viewHouses.list;
    }
    const iy = 1 / (Math.abs(d.y) < 1e-6 ? 1e-6 : d.y);
    for (const h of houses) {
      if (h.plan === 5 || h.down || (whole && h.broken) || nearDistance(h.lx - o.x, h.lz - o.z, far + 8) > far + 8) continue;
      const C = h.cos, N = h.sin, px = o.x - h.lx, py = o.y - h.y, pz = o.z - h.lz;
      const x = px * C - pz * N, z = px * N + pz * C, dx = d.x * C - d.z * N, dz = d.x * N + d.z * C;
      const ix = 1 / (Math.abs(dx) < 1e-6 ? 1e-6 : dx), iz = 1 / (Math.abs(dz) < 1e-6 ? 1e-6 : dz);
      const y0 = (-0.5 - py) * iy, y1 = (h.tall - py) * iy;
      for (const [mu, mv, hu, hv] of h.I.solid) {
        const x0 = (mu - hu - x) * ix, x1 = (mu + hu - x) * ix;
        let a = Math.max(0, Math.min(x0, x1)), b = Math.min(far, Math.max(x0, x1));
        a = Math.max(a, Math.min(y0, y1)); b = Math.min(b, Math.max(y0, y1));
        if (a >= b || a >= near) continue;
        const z0 = (mv - hv - z) * iz, z1 = (mv + hv - z) * iz;
        a = Math.max(a, Math.min(z0, z1)); b = Math.min(b, Math.max(z0, z1));
        if (a < b && a > past && a < near) {
          near = a;
          what = { of: h, kind: 'house', x: o.x + d.x * a, y: o.y + d.y * a, z: o.z + d.z * a };
        }
      }
    }
    return what && { near, what };
  }
  // Whether a point can be seen: no whole house and no rise of the ground before it.
  seen(x, y, z) {
    const o = this.stage.camera.position, l = Math.hypot(x - o.x, y - o.y, z - o.z) || 1, d = { x: (x - o.x) / l, y: (y - o.y) / l, z: (z - o.z) / l }; if (this.wall(o, d, l - 0.3, 0, 1e9, true)) return false;
    for (let i = 1; i < 10; i++) { const t = l * i / 10; if (this.map.land.height(o.x + d.x * t, o.z + d.z * t) > o.y + d.y * t + 0.15) return false; } return true;
  }
  aim(sx, sy, far = 95) {
    const { camera } = this.stage, d = this.ray(sx, sy).clone(), o = camera.position, { land, solids, folk, animals, trees } = this.map; let hit = null, t = 0.6; const past = this.me.pos.distanceTo(o) * 0.8;
    // Whoever and whatever is on the line, before the ground is.
    let near = 1e9, what = null;
    const ball = (x, y, z, r, of, kind) => {
      const u = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z;
      if (u < 1 || u > far || u > near) return;
      const dx = o.x + d.x * u - x, dy = o.y + d.y * u - y, dz = o.z + d.z * u - z;
      if (Math.abs(dx) > r || Math.abs(dy) > r || Math.abs(dz) > r) return;
      if (Math.hypot(dx, dy, dz) < r) { near = u; what = { of, kind, x, y, z }; }
    };
    for (const p of folk?.all ?? []) if (!p.limbo) ball(p.x, p.y + 0.95, p.z, 0.75, p, 'person'); for (const a of animals?.all ?? []) if (!a.limbo) ball(a.x, a.y + 0.45, a.z, a.kind === 'stag' || a.kind === 'doe' ? 0.9 : 0.4, a, 'animal'); for (const b of this.bodies.things) if (b !== this.held?.t) ball(b.x, b.y, b.z, Math.max(0.35, b.size * 1.15), b, 'body');
    for (const p of trees.close) if (!p.gone && p.picture) { const s = p.t.scale; ball(p.x, p.y + 0.9 * s, p.z, p.t.kind === 'spread' ? 1.4 * s : 0.34 * s, p, 'tree'); ball(p.ball.center.x, p.y + (p.t.kind === 'spread' ? 9 : 2.9) * s, p.ball.center.z, (p.t.kind === 'spread' ? 6 : 1.1) * s, p, 'tree'); }
    const wall = this.wall(o, d, far, past, near); if (wall) { near = wall.near; what = wall.what; }
    while (t < far) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, height = land.height(x, z), g = Math.max(height, this.wet(x, z, height) ?? -1e9); if (y < g) { let a = t - 0.6 - t * 0.02, b = t; for (let i = 0; i < 8; i++) { const m = (a + b) / 2, X = o.x + d.x * m, Z = o.z + d.z * m, h = land.height(X, Z); if (o.y + d.y * m < Math.max(h, this.wet(X, Z, h) ?? -1e9)) b = m; else a = m; } hit = b; break; } const w = t > past && t < 60 ? solids.hit(x, y, z, 0.05) : null; if (w && !(w.of?.t && !w.of.gone) && w.of?.plan === undefined) { if (t < near) { near = t; what = { of: w.of, kind: 'solid', x, y, z }; } break; } t += 0.22 + t * 0.018; }
    const ground = hit !== null && hit < near, u = ground ? hit : what ? near : far, out = { d: { x: d.x, y: d.y, z: d.z }, far: u, x: o.x + d.x * u, y: o.y + d.y * u, z: o.z + d.z * u, what: ground ? null : what, sky: !ground && !what }; if (out.what && (what.kind === 'tree' || what.kind === 'person' || what.kind === 'animal' || what.kind === 'body')) { out.x = what.x; out.y = what.kind === 'tree' ? Math.min(out.y, what.of.p ?? out.y) : what.y; out.z = what.z; } out.ground = land.height(out.x, out.z); return out;
  }
  // The water's surface here, if there is any.
  wet(x, z, height) { const s = this.map.stream.surface(x, z, height); if (s !== null) return s; const h = this.map.land.level(x, z); return h > (height ?? this.map.land.height(x, z)) ? h : null; }
  // Ice bears a man's weight.
  footing(x, z) { for (const f of this.frozen) if (f.r > 0.8 && nearDistance(x - f.x, z - f.z, f.r) < f.r) { const s = this.wet(x, z); if (s !== null) return s + 0.02; } return null; }

  // --- what a blow does to everything ----------------------------------------------
  living(x, z, r, f, y = null, crowd = null) {
    const { folk, animals } = this.map;
    for (const p of crowd?.people.at(x, z, r) ?? folk?.all ?? []) {
      if (p.limbo) continue;
      const d = nearDistance(p.x - x, p.z - z, r);
      if (d < r && (y === null || Math.abs(p.y + 0.9 - y) < r)) f(p, d, (vx, vy, vz) => p.shove(vx, vy, vz));
    }
    for (const a of crowd?.animals.at(x, z, r) ?? [...(animals?.all ?? [])]) {
      if (a.limbo) continue;
      const d = nearDistance(a.x - x, a.z - z, r);
      if (d < r && (y === null || Math.abs(a.y + 0.4 - y) < r)) f(a, d, (vx, vy, vz) => animals.shove(a, vx, Math.max(vy, 0.9), vz));
    }
  }
  frighten(x, z, reach, power = 1) { this.map.folk?.alarm(x, z, reach, power); this.map.animals?.alarm(x, z, reach, power); }
  // A falling tree can trigger a new pick, which replaces the close list.
  // Iteration keeps the original array and therefore the original hit order.
  trees(x, z, r, f) {
    const close = this.map.trees.close;
    if (this.grove?.list !== close) this.grove = null;
    const candidates = this.grove?.at(x, z, r) ?? close;
    for (const p of candidates) {
      if (p.lies || p.gone) continue;
      const d = nearDistance(p.x - x, p.z - z, r);
      if (d < r) f(p, d);
    }
  }
  // Wears a tree down until it gives.
  hurt(p, dx, dz, n) { if (!p.picture) return false; p.hurt = (p.hurt ?? 0) + n / (p.t.kind === 'spread' ? 6 : Math.max(0.6, p.t.scale / 2.6)); if (p.hurt < 1) return false; return this.timber.snap(p, dx, dz, 1 + n); }
  // A blow felt through the ground: the camera has weight, the phone buzzes.
  shock(x, y, z, power, reach = 30) { const p = this.me.pos, d = Math.hypot(p.x - x, p.y - y, p.z - z), k = power * clamp(1 - d / reach); if (k < 0.02) return; const l = Math.max(d, 1); this.me.jolt(k * 2.6, (p.x - x) / l * 0.6, 0.8, (p.z - z) / l * 0.6); if (k > 0.12) this.stage.sound?.shake(Math.round(12 + 70 * Math.min(1, k))); }
  blast(x, y, z, r, power, { vx = 0, vy = 0, vz = 0, out = 1, straw = 1, snap = 0 } = {}) {
    for (const t of this.bodies.things) { if (t === this.held?.t) continue; const dx = t.x - x, dy = t.y - y, dz = t.z - z, d = Math.hypot(dx, dy, dz); if (d > r) continue; const k = (1 - d / r * 0.7) * Math.min(3.2, 14 / Math.sqrt(t.mass + 4)) * power, l = Math.max(d, 0.4); this.bodies.kick(t, (dx / l * 3.4 * out + vx) * k * 0.6, (dy / l * 2 * out + 1.4 * out + vy) * k * 0.6, (dz / l * 3.4 * out + vz) * k * 0.6, 5); }
    this.living(x, z, r, (p, d, shove) => { const l = Math.max(d, 0.3), k = (1 - d / r * 0.6) * power; shove(((p.x - x) / l * 3 * out + vx) * k, (2.2 * out + vy) * k, ((p.z - z) / l * 3 * out + vz) * k); }, y);
    this.trees(x, z, r + 1, (p, d) => { const l = Math.max(d, 0.5), k = (1 - d / (r + 1.5)) * power, tx = (p.x - x) / l * out * 2 + vx * 0.4, tz = (p.z - z) / l * out * 2 + vz * 0.4; p.vx += tx * k * 1.6; p.vz += tz * k * 1.6; if (snap) this.hurt(p, tx, tz, snap * k); }); return this.ruin.strike(x, y, z, r, power, { vx, vy, vz, out, straw });
  }
  // Impacts can change velocities and reactions, but the people and
  // animals do not move until their own updates. Keep this index local to
  // the batch, and only build it when many bodies are moving at once.
  collisions() {
    let crowd = null, count = 0;
    for (const t of this.bodies.things) {
      if (!t.moved || t.tree || t === this.held?.t || (t.dent ?? 0) > this.t) continue;
      const hurled = t.hurled > this.t;
      if (!hurled && !(t.mass > 60)) continue;
      const v = Math.hypot(t.vx, t.vy, t.vz);
      if (!hurled && !(v > 6)) continue;
      if (++count === 10) {
        const { folk, animals } = this.map;
        crowd = { people: new Nearby(folk?.all ?? [], 4), animals: new Nearby(animals?.all ?? [], 4) };
      }
      this.crash(t, null, v, crowd);
    }
  }
  // Something heavy and fast has run into a house, a tree or a person.
  crash(t, log = null, speed = null, crowd = null) {
    if ((t.dent ?? 0) > this.t) return; const v = speed ?? Math.hypot(t.vx, t.vy, t.vz), force = v * Math.sqrt(t.mass) / 95; if (v < 3 || force < 0.35) return; const spots = log ? [log.ball.center, at.copy(log.ball.center).lerp(log.root, 0.5)] : [t];
    const homes = this.map.places.homes;
    if (this.houses?.list !== homes) this.houses = new Nearby(homes, 1, true);
    for (const s of spots) for (const h of this.houses.at(s.x, s.z, 1)) {
      if (h.plan === 5 || h.down || s.y > h.y + h.tall + 0.8 || nearDistance(h.lx - s.x, h.lz - s.z, h.reach + 3) > h.reach + 3) continue;
      const c = h.cos, n = h.sin, dx = s.x + t.vx * 0.04 - h.lx, dz = s.z + t.vz * 0.04 - h.lz, u = dx * c - dz * n, w = dx * n + dz * c, R = log ? 1.6 : t.size * 0.8;
      if (h.I.solid.every(([a, b, hu, hv]) => Math.abs(u - a) > hu + R || Math.abs(w - b) > hv + R)) continue;
      const did = this.ruin.strike(s.x + t.vx * 0.045, s.y, s.z + t.vz * 0.045, log ? 2.4 : 1.1 + t.size * 1.3, clamp(force * (t.hurled > this.t ? 2.6 : 1.6), 0.8, 6), { vx: t.vx * 0.45, vy: t.vy * 0.2, vz: t.vz * 0.45, out: 0.5 });
      if (did) { t.dent = this.t + 0.12; this.shock(s.x, s.y, s.z, 0.5, 26); if (!log) this.bodies.steer(t, t.vx * 0.6, t.vy * 0.6, t.vz * 0.6, 1); this.frighten(s.x, s.z, 22, 1); }
    }
    if (!log && v > 6) {
      const close = this.map.trees.close;
      if (crowd && this.grove?.list !== close) this.grove = new Nearby(close, 4);
      this.trees(t.x, t.z, 1.2 + t.size, (p) => { if (p.picture && t.y < p.y + 3 * p.t.scale) { t.dent = this.t + 0.2; this.hurt(p, t.vx, t.vz, force); p.vx += t.vx * 0.4; p.vz += t.vz * 0.4; } });
    }
    if (v > 4) this.living(t.x, t.z, 0.6 + t.size, (p, d, shove) => { if (Math.abs(p.y + 0.8 - t.y) < 1.4 + t.size && (p.struck ?? 0) < this.t) { p.struck = this.t + 0.5; shove(t.vx * 0.5, 2.4, t.vz * 0.5); } }, null, crowd);
  }

  // --- casting ---------------------------------------------------------------------
  // Runs `f(age, dt)` every frame for a while.
  during(life, f, done = null, shift = null) { this.jobs.push({ age: 0, life, f, done, shift }); }

  // Wind ------------------------------------------------------------------------------
  // A gust that sets out from a place (a hand, or far off) toward another.
  blow(from, a, force = 1, { more = 5, broad = 1, far = 0, rise = null, back = false } = {}) {
    const { map, show, me, stage } = this, { x, z } = from, dx = a.sky ? a.d.x : a.x - x, dz = a.sky ? a.d.z : a.z - z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, base = map.land.height(x, z), pace = 27; far ||= clamp(l + more, 12, 38); rise ??= a.sky ? clamp(a.d.y, 0, 0.7) : clamp((a.y - base - 1) / l, -0.3, 0.6); const life = far / pace;
    map.wind.gust({ x: x + fx * 1.6, z: z + fz * 1.6, r: 2.7 * broad, vx: fx * 23 * Math.sqrt(force), vz: fz * 23 * Math.sqrt(force), lift: 4.5, life, mx: fx * pace, mz: fz * pace, fade: 0.35 }); map.wind.gust({ x: x + fx * 3.2, z: z + fz * 3.2, r: 3.4 * broad, vx: fx * 16, vz: fz * 16, lift: 3, life: 0.35, mx: fx * 10, mz: fz * 10, fade: 0.3 });
    for (let i = 0; i < 7; i++) { const s = rnd(1.7 * broad), h = 0.5 + Math.random() * 1.9; show.streak({ x: x + fx * 0.4 - fz * s, y: base + h, z: z + fz * 0.4 + fx * s, bx: fx * far * 0.95, by: rise * far + rnd(1), bz: fz * far * 0.95, r0: 0.1, r1: 0.25 + Math.random() * 0.5, turns: rnd(0.4), wide: 0.22 + Math.random() * 0.34, hue: [0.62, 0.62, 0.58], soft: 0.45, age: 0.05 + Math.random() * 0.12, life: life * (0.8 + Math.random() * 0.4) }); }
    map.bits.toss(KIND.leaf, 340, { x: x + fx * 2.4, y: base + 0.3, z: z + fz * 2.4, spread: 1.5, vx: fx * 12, vy: 3.2, vz: fz * 12, wild: 3, life: 9 }, true); map.bits.toss(KIND.dust, 40, { x: x + fx * 2, y: base + 0.25, z: z + fz * 2, spread: 1, vx: fx * 8, vy: 1, vz: fz * 8, wild: 1.6, life: 1.5 });
    for (let i = 0; i < 15; i++) { const s = rnd(1.5 * broad), h = 0.35 + Math.random() * 2.1; show.streak({ x: x + fx * 0.8 - fz * s, y: base + h, z: z + fz * 0.8 + fx * s, bx: fx * far * (0.75 + Math.random() * 0.3), by: rise * far + rnd(0.8), bz: fz * far * (0.75 + Math.random() * 0.3), r0: 0.05 + Math.random() * 0.2, r1: 0.15 + Math.random() * 0.45, turns: rnd(0.55), wide: 0.04 + Math.random() * 0.09, life: life * (0.75 + Math.random() * 0.6) + 0.1 }); }
    // It leaves his hands as a rush of thin lines that open out.
    if (!back) for (let i = 0; i < 8; i++) show.streak({ x, y: from.y + rnd(0.1), z, bx: fx * (3 + Math.random() * 3), by: rnd(0.6) + rise * 4, bz: fz * (3 + Math.random() * 3), r0: 0.04, r1: 0.5 + Math.random() * 0.6 * broad, turns: rnd(1), wide: 0.03 + Math.random() * 0.06, life: 0.2 + Math.random() * 0.12 });
    stage.sound?.play(['gust1', 'gust2', 'gust3'], { gain: 0.95 }); stage.sound?.play(['swish1', 'swish2'], { gain: 0.45, rate: 0.8 }); stage.sound?.shake(28); me.jolt(0.8, -fx * 0.5, 0.2, -fz * 0.5); this.frighten(x + fx * far * 0.5, z + fz * far * 0.5, 16, 0.8); const met = new Set(), path = { x, z };
    this.during(life, (age, dt) => {
      const d = 1.6 + age * pace, px = path.x + fx * d, pz = path.z + fz * d, g = map.land.height(px, pz), py = Math.max(g + 0.9, base + 1 + rise * d); if (Math.random() < dt * 40) { const s = rnd(1.8); map.bits.toss(KIND.leaf, 14, { x: px - fz * s, y: g + 0.2, z: pz + fx * s, spread: 0.9, vx: fx * 9, vy: 2.6, vz: fz * 9, wild: 2.4, life: 9 }, true); map.bits.toss(KIND.dust, 4, { x: px - fz * s, y: g + 0.2, z: pz + fx * s, spread: 0.7, vx: fx * 7, vy: 0.8, vz: fz * 7, wild: 1.2, life: 1.5 }); }
      for (const t of this.bodies.things) if (!met.has(t) && t !== this.held?.t && Math.hypot(t.x - px, t.y - py, t.z - pz) < 3 * broad) { met.add(t); const k = Math.min(1.5, 9 / Math.sqrt(t.mass + 6)) * force, go = back ? Math.min(1, (far - d) / 12) : 1; this.bodies.kick(t, fx * 13 * k * go, 3.4 * k, fz * 13 * k * go, 7); }
      this.living(px, pz, 2.6 * broad, (p, q, shove) => { if (met.has(p)) return; met.add(p); const go = force * (back ? Math.min(1, (far - d) / 14) : 1); shove(fx * 7.5 * go, 3.6 * Math.sqrt(force), fz * 7.5 * go); }, py); this.trees(px, pz, 3.4 * broad, (p) => { if (met.has(p)) return; met.add(p); p.vx += fx * 13 * force; p.vz += fz * 13 * force; const was = p.bare; if (p.picture) { p.bare = Math.min(0.9, p.bare + 0.16); this.timber.shed(p, 90, was); } this.hurt(p, fx, fz, 0.42 * force); }); const near = map.places.homes.find((h) => !met.has(h) && nearDistance(h.lx - px, h.lz - pz, 5.2) < 5.2) ?? null; if (near || (this.beat = !this.beat)) { const n = this.ruin.strike(px, near ? near.y + 2.9 : py, pz, (near ? 3.4 : 2.4) * broad, 1.15 * force, { vx: fx * 8, vy: 3.4, vz: fz * 8, out: 0.35, straw: 1.5, most: 90 }); if (near && n) met.add(near); }
    }, null, (ox, oz) => { path.x -= ox; path.z -= oz; });
  }
  whirlStart(o, a, kind = 'whirl') { const { map, stage } = this; o.x = a.x; o.z = a.z; o.y = a.sky ? 0 : a.ground; if (a.sky) { o.x = this.me.pos.x + a.d.x * 14; o.z = this.me.pos.z + a.d.z * 14; } o.y = map.land.height(o.x, o.z); o.gust = map.wind.gust({ x: o.x, z: o.z, r: 2.6, swirl: 7, lift: 6, out: -3, life: 1e9, fade: 0.8 }); o.at = { x: o.x, y: o.y, z: o.z }; o.noise = stage.sound?.play('rumble', { at: o.at, gain: 0.5, rate: 1.4, reach: 22 }); stage.sound?.play(['gust1', 'gust3'], { at: o.at, gain: 0.8 }); this.frighten(o.x, o.z, 26, 1); o.veil = this.show.veil(kind === 'spout' ? 'swirl' : kind); o.veil?.set(o.x, o.y, o.z, 2.4); for (let i = 0; i < 12; i++) this.twist(o); }
  // Hoops of dusty air, narrow at the foot and wide at the top.
  twist(o) { const k = clamp(0.4 + o.t / 2.2), H = 3.6 + 5 * k, y = Math.random() ** 1.2 * H, R = (h) => 0.35 + h * 0.30 * (0.7 + 0.5 * k), thin = Math.random() < 0.35, r = R(y) * (0.8 + Math.random() * 0.4); this.show.streak({ of: o.at, x: 0, y, z: 0, by: 0.7 + Math.random() * 1.6, r0: r, r1: r * 1.18 + 0.1, turns: 0.75 + Math.random() * 0.8, wide: thin ? 0.04 + Math.random() * 0.07 : 0.3 + Math.random() * 0.6, hue: o.wet ? (thin ? [0.95, 1.05, 1.1] : [0.45, 0.58, 0.60]) : thin ? [0.9, 0.86, 0.76] : Math.random() < 0.7 ? [0.40, 0.32, 0.22] : [0.62, 0.57, 0.49], life: 0.5 + Math.random() * 0.45 }); }
  whirl(o, a, dt) {
    const { map } = this, tx = a.sky ? this.me.pos.x + a.d.x * 18 : a.x, tz = a.sky ? this.me.pos.z + a.d.z * 18 : a.z, dx = tx - o.x, dz = tz - o.z, l = Math.hypot(dx, dz), go = Math.min(l, (o.pace ?? 8.5) * dt); if (l > 0.01) { o.x += dx / l * go; o.z += dz / l * go; } const { x, z } = o, y = map.land.height(x, z) + (o.high ?? 0), k = clamp(0.35 + o.t / 2.2), g = o.gust; o.y = y; o.at.x = x; o.at.y = y; o.at.z = z; g.x = x; g.z = z; g.age = 0; g.life = 1; g.r = 2.6 + 1.8 * k; g.swirl = (9 + 13 * k) * -(o.bend ?? -1); g.lift = (8 + 10 * k) / (1 + (o.high ?? 0) * 0.15); g.out = -4 - 5 * k; g.vx = dx * 0.3; g.vz = dz * 0.3; o.force = k; o.veil?.set(x, y, z, o.wet ? 3 + 6.5 * k : 4 + 10 * k);
    for (let i = 0; i < 2; i++) if (Math.random() < dt * 24) this.twist(o); if (!o.wet && Math.random() < dt * 26) { const q = Math.random() * 6.28, r = 0.6 + Math.random() * 2.6; map.bits.toss(KIND.dust, 11, { x: x + Math.sin(q) * r, y: y + 0.2 + Math.random() * 3 * k, z: z + Math.cos(q) * r, spread: 0.6, vx: Math.cos(q) * 8, vy: 4, vz: -Math.sin(q) * 8, wild: 1, life: 1.9 }); map.bits.toss(KIND.leaf, 30, { x: x + Math.sin(q) * r, y: y + 0.2 + Math.random() * 4 * k, z: z + Math.cos(q) * r, spread: 1.1, vx: Math.cos(q) * 7, vy: 5, vz: -Math.sin(q) * 7, wild: 2, life: 10 }, true); }
    this.spin(o, dt, k); if ((o.bite = (o.bite ?? 0) - dt) <= 0) { o.bite = 0.22; this.ruin.strike(x, y + 2.2, z, 2.4 + 1.6 * k, 0.75 + 1.5 * k * k, { vx: rnd(3), vy: 5 * k + 1, vz: rnd(3), out: 0.5, straw: 1.5, most: 26 }); } this.trees(x, z, 4.2, (p, d) => { this.hurt(p, p.x - x + dz * 0.1, p.z - z - dx * 0.1, dt * 0.55 * k * (1.3 - d / 4.4)); if (Math.random() < dt * 9 && p.picture && p.bare < 0.85) { this.timber.shed(p, 22); p.bare += 0.03; } }); if (Math.random() < dt * 3) this.shock(x, y, z, 0.16 * k, 26); this.frighten(x, z, 14, 0.5 * dt * 10);
  }
  // Loose things and people go round, inward and up.
  spin(o, dt, k) { const w = -(o.bend ?? -1), go = (x, y, z, d) => { const l = Math.max(d, 0.4), nx = (x - o.x) / l, nz = (z - o.z) / l, h = y - o.y, s = 6 + 5 * k, pull = d > 1.4 ? -3.2 : 1.6; return [-nz * s * w + nx * pull, h > 5.5 + 3 * k ? -1 : 3.2 + 2.6 * k, nx * s * w + nz * pull]; }; for (const t of this.bodies.things) { const d = Math.hypot(t.x - o.x, t.z - o.z); if (d > 3.4 + 2 * k || t === this.held?.t) continue; const f = Math.min(0.5, dt * 90 / Math.sqrt(t.mass + 30) * k); this.bodies.steer(t, ...go(t.x, t.y, t.z, d), f); } this.living(o.x, o.z, 2.8 + 1.6 * k, (p, d) => { const [vx, vy, vz] = go(p.x, p.y, p.z, d), f = Math.min(1, dt * 7 * k); if (p.shove) { p.shove((vx - p.vx) * f, (vy - p.vy) * f + 0.33 * k, (vz - p.vz) * f); p.off = true; } else this.map.animals.shove(p, (vx - p.vx) * f, Math.max(0.9, (vy - p.vy) * f + 0.33), (vz - p.vz) * f); }); }
  whirlEnd(o) { o.veil?.end(); o.gust.age = o.gust.life; o.gust.fade = 0.9; o.noise?.stop(0.8); this.stage.sound?.play('gust2', { at: o.at, gain: 0.7, rate: 0.8 }); this.blast(o.x, o.y + 1.5, o.z, 5, 0.5, { out: 1.3 }); }

  // Storm -------------------------------------------------------------------------------
  // One bolt, and all it does where it lands.
  // It comes down out of the sky, or out of a hand.
  strike(a, { from = null, power = 1 } = {}) {
    const { map, stage, show } = this, { sound } = stage, tree = a.what?.kind === 'tree' ? a.what.of : null, { x, z } = a, g = map.land.height(x, z), y = tree ? tree.y + 3.4 * tree.t.scale * (tree.t.kind === 'spread' ? 4 : 1) : a.what ? a.y : g, d = Math.hypot(x - this.me.pos.x, z - this.me.pos.z), top = { x: x + rnd(14), y: y + 62, z: z + rnd(14) }, end = { x, y: tree && !from ? g : from && tree ? tree.y + 1.8 * tree.t.scale : y, z }; if (from) { show.bolt(from, end, { wide: 0.045 * power, forks: 7, jag: 0.11, life: 0.32, live: true }); show.bolt(from, end, { wide: 0.016, forks: 5, jag: 0.17, life: 0.22, live: true }); } else show.bolt(top, end, { wide: 0.05 + 0.05 * clamp(d / 40), forks: 6, jag: 0.13, life: 0.36 }); this.flash = Math.max(this.flash, from ? 0.45 * power : 1); show.shine(0, x, y + 2.2, z, 9, [42, 52, 78].map((v) => v * Math.min(1.3, power)), 0.34);
    sound?.play(['thunder1', 'thunder2'], { gain: clamp(1.25 - d / 160, 0.25, 1) * (from ? 0.7 : 1), rate: from ? 1.35 : 1, reach: 200, at: a, delay: 0 }); sound?.play(['boom1', 'slam2'], { at: a, gain: 1, rate: 0.9, reach: 34 }); this.shock(x, y, z, 1.25 * Math.min(1, power), 60); this.frighten(x, z, 42, 1.2);
    const s = this.wet(x, z); if (s !== null && !a.what) { map.stream.drop(x, z, 1.6, -3.5, 1); map.stream.drop(x, z, 0.6, 5, 1); map.bits.toss(KIND.spray, 240, { x, y: s + 0.1, z, spread: 0.5, vy: 5.5, wild: 2.6, life: 1.6 }); map.bits.toss(KIND.mist, 26, { x, y: s + 0.3, z, spread: 1.2, vy: 1.6, wild: 1, life: 3 }); } else { map.wind.paint(x, z, 1.5, { scorch: 0.95, swept: 1, frost: -1 }); map.bits.toss(KIND.chip, 60, { x, y: g + 0.1, z, spread: 0.3, vy: 5, wild: 3.4, life: 4 }, true); map.bits.toss(KIND.dust, 26, { x, y: g + 0.3, z, spread: 0.6, vy: 1.4, wild: 1.8, life: 2.6 }); map.bits.toss(KIND.spark, 70, { x, y: y + 0.2, z, spread: 0.3, vy: 3.5, wild: 5, life: 1.3 }); map.bits.toss(KIND.smoke, 12, { x, y: g + 0.4, z, spread: 0.5, vy: 1, wild: 0.5, life: 3.4 }); }
    map.wind.gust({ x, z, r: 2.4, out: 16, lift: 6, life: 0.14, fade: 0.3 }); if (tree) { if (tree.t.kind === 'spread' && !tree.hurt) { tree.hurt = 0.6; this.timber.light(tree); this.timber.shed(tree, 260); tree.vx += rnd(9); tree.vz += rnd(9); } else this.timber.cleave(tree); } this.blast(x, y, z, 2.9, (a.what?.kind === 'house' ? 3.4 : 1.7) * power, { out: 1.5, vy: 1.2 }); if (a.what?.kind === 'house') this.fire(x, y, z, 9);
  }
  // A blaze that is not a tree's: thatch and beams.
  fire(x, y, z, life) { const f = { x, y, z }; this.during(life, (age, dt) => { if (this.map.wind.rain.value > 0.5) age += dt; const k = Math.min(1, age * 2) * clamp((life - age) / 3); if (Math.random() < dt * 24 * k) { const p = { x: f.x + rnd(0.9), y: f.y + rnd(0.4), z: f.z + rnd(0.9) }; this.map.bits.toss(KIND.flame, 5, { ...p, spread: 0.35, vy: 1.4, wild: 0.5, life: 0.75 }); if (Math.random() < 0.6) this.map.bits.toss(KIND.smoke, 2, { ...p, y: p.y + 1, spread: 0.5, vy: 1.8, wild: 0.4, life: 3.6 }); if (Math.random() < 0.3) this.map.bits.toss(KIND.spark, 4, { ...p, spread: 0.3, vy: 2.6, wild: 1.4, life: 1.6 }); } if (Math.random() < dt * 4) this.stage.sound?.crackle('fire', 0.5, f); this.glare(f.x, f.y + 0.6, f.z, 5, k); }, null, (dx, dz) => { f.x -= dx; f.z -= dz; }); }
  glare(x, y, z, r, k) { if ((this.warm ?? 0) < k) { this.warm = k; const w = 0.8 + Math.random() * 0.4; this.show.shine(1, x, y, z, r, [2.6 * k * w, 0.95 * k * w, 0.2 * k * w], 0.09, false); } }
  weather(dt) {
    if (this.stormLeft > 0) this.stormLeft -= dt; else this.stormWant = 0; const want = this.stormWant, s = this.storm += clamp(want - this.storm, -dt * 0.09, dt * (want > 0.9 ? 0.55 : 0.9)), { wind, hours } = this.map; if (s < 0.001 && !this.flash && !this.gloom) return; this.gloom = s > 0.001; wind.rain.value = smooth((s - 0.42) / 0.5); wind.speed.value = 1.7 + 6.4 * smooth(s); hours.storm = smooth(s);
    this.flash = this.flash > 0.02 ? this.flash * Math.exp(-dt * (this.flash > 0.5 ? 9 : 6)) : 0; hours.flash = this.flash * (0.55 + Math.random() * 0.45); hours.apply();
    if (s > 0.62 && (this.next -= dt) <= 0 && !this.on) { this.next = 3 + Math.random() * 7; const a = this.me.yaw + Math.PI + rnd(1.5), d = 70 + Math.random() * 130, x = this.me.pos.x + Math.sin(a) * d, z = this.me.pos.z + Math.cos(a) * d, y = this.map.land.height(x, z); this.show.bolt({ x: x + rnd(30), y: y + 120, z: z + rnd(30) }, { x, y, z }, { wide: 0.16, forks: 7, life: 0.4 }); this.flash = 0.55; this.stage.sound?.play(['thunder1', 'thunder2'], { at: { x, y, z }, gain: 0.75, rate: 0.85, reach: 160 }); }
  }

  // Time ----------------------------------------------------------------------------------
  // A bubble in which time runs at another pace.
  slowAt(a, r = 7.5, k = 0.055, left = 9) {
    const { show, stage, map } = this, x = a.sky ? this.me.pos.x + a.d.x * 16 : a.x, z = a.sky ? this.me.pos.z + a.d.z * 16 : a.z, y = map.land.height(x, z); this.slow?.veil.end(); const veil = show.veil('time'); if (!veil) return; const s = this.slow = { x, z, y, r, k, left, veil }; veil.set(x, y, z, 0.8); stage.sound?.play('clock', { at: s, gain: 0.9 }); stage.sound?.play('deep1', { at: s, gain: 0.7 }); stage.sound?.shake([12, 60, 12]); show.shine(0, x, y + 2, z, 9, [5, 3.6, 1.6], 0.5);
    for (let i = 0; i < 10; i++) show.streak({ x, y: y + 0.2 + i * 0.22, z, by: 0.01, r0: k > 1 ? r : 0.4, r1: k > 1 ? 0.4 : r, turns: 0.5 + Math.random() * 0.4, wide: 0.05, hue: [1.7, 1.15, 0.45], glow: 1, life: 0.6 + Math.random() * 0.3 }); map.bits.toss(KIND.glint, 90, { x, y: y + 1.6, z, spread: 4.5, vy: 0.3, wild: 0.6, life: 3 });
  }
  rewindStart(o, a) {
    o.sun = a.sky; o.x = a.x; o.z = a.z; const { stage } = this; o.noise = stage.sound?.play('rise', { gain: 0.7, rate: 0.7 }); stage.sound?.play('clock', { gain: 0.7, rate: 1.4 }); if (a.sky) return; o.y = a.ground; o.veil = this.show.veil('time'); o.r = 1.5; o.veil?.set(o.x, o.y, o.z, 1.5); this.show.shine(0, o.x, o.y + 2, o.z, 8, [5, 3.6, 1.6], 0.5);
  }
  rewind(o, a, dt) {
    const { map, show } = this; if (o.sun) { const h = map.hours; h.set((h.time - dt * Math.min(2.4, 0.5 + o.t) + 24) % 24); this.turned?.(h.time); return; }
    o.r = Math.min(o.most ?? 15, o.r + dt * 13); o.veil?.set(o.x, o.y, o.z, o.r); map.wind.paint(o.x, o.z, o.r, { wet: -dt * 1.5, frost: -dt * 2, swept: -dt * 1.6, scorch: -dt * 1.6 }); if (Math.random() < dt * 20) { const q = Math.random() * 6.28; show.streak({ x: o.x, y: o.y + 0.2 + Math.random() * 2.5, z: o.z, by: 0.6, r0: o.r * (0.6 + Math.random() * 0.4), r1: 0.2, turns: -0.8 - Math.random() * 0.6, wide: 0.05 + Math.random() * 0.05, hue: [1.7, 1.15, 0.45], glow: 1, life: 0.8 }); map.bits.toss(KIND.glint, 8, { x: o.x + Math.sin(q) * o.r * 0.7, y: o.y + 0.3, z: o.z + Math.cos(q) * o.r * 0.7, spread: 1.5, vy: 1.4, wild: 0.6, life: 1.8 }); }
    if ((o.pulse = (o.pulse ?? 0) - dt) <= 0) { o.pulse = 0.2; const n = this.ruin.mend(o.x, o.z, o.r) + this.timber.mend(o.x, o.z, o.r) + this.boulders.mend(o.x, o.z, o.r); if (n) { this.stage.sound?.play(['shimmer1', 'shimmer2'], { at: o, gain: 0.5 }); this.stage.sound?.shake(14); } this.frozen = this.frozen.filter((f) => Math.hypot(f.x - o.x, f.z - o.z) > o.r); for (const c of show.crystals) if (Math.hypot(c.x - o.x, c.z - o.z) < o.r) c.t = Math.max(c.t, c.life - 1.2); for (const p of map.folk?.all ?? []) if (Math.hypot(p.x - o.x, p.z - o.z) < o.r) { p.fear = 0; if (p.off) p.lie = Math.max(p.lie ?? 0, 1.4); } }
  }
  rewindEnd(o) { o.noise?.stop(0.4); o.veil?.end(); this.stage.sound?.play('tap', { gain: 0.6, rate: 0.5 }); }

  // Works loose what lies about: barrels, baskets, stones.
  loose(x, y, z, r, stones = 0, power = 0.5) { this.ruin.strike(x, this.map.land.height(x, z) + 0.4, z, r, power, { out: 0, vy: 0.6, straw: 0 }); for (let i = 0; i < stones && this.boulders.list.length < 14; i++) { const s = this.boulders.find(x + rnd(r * 0.6), z + rnd(r * 0.6), r * 0.45, 0.26); if (!s) break; if (stoneSize(this, s) < 0.75) this.boulders.lift(s); } }

  // Gravity ---------------------------------------------------------------------------------
  // Takes hold of what is there, or says there is nothing.
  pick(a) {
    const { stage, show, map } = this, { sound } = stage;
    // What is there to lift: what the thumb is on, or else the nearest loose thing.
    let t = null, w = a.what; if (w?.kind === 'body' && w.of.mass < 9000) t = w.of; else if (w?.kind === 'person' || w?.kind === 'animal') t = { live: w.of, x: w.of.x, y: w.of.y, z: w.of.z, size: 0.8, mass: 70 }; else if (!a.sky && w?.kind !== 'house' && w?.kind !== 'tree') { const near = this.bodies.things.filter((q) => Math.hypot(q.x - a.x, q.y - a.y, q.z - a.z) < 1.6 + q.size && !q.gulped).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0]; const prop = near ? null : this.prop(a.x, a.y, a.z, 1.1), s = near || prop ? null : this.boulders.find(a.x, a.z, 1.0); t = near ?? prop ?? (s ? this.boulders.lift(s) : null); }
    if (!t) return false; this.hang(t); return true;
  }
  // It hangs in the air before him.
  hang(t) {
    const { stage, show, map } = this, { sound } = stage; if (t.body) t.lift = 0; const veil = show.veil('gravity'), size = Math.min(2.6, t.size ?? 0.5); this.held = { t, veil, age: 0, far: clamp(3.8 + size * 1.7, 3.8, 9) }; if (t.live) { if (t.live.it) t.live.off = true; } sound?.play('deep2', { at: t, gain: 0.9, rate: 1.2 }); sound?.play('rise', { at: t, gain: 0.4, rate: 1.2 }); sound?.shake([15, 20, 25]); this.shock(t.x, t.y, t.z, 0.3, 40); show.shine(0, t.x, t.y, t.z, 5, [2.6, 1.8, 5], 0.4); map.wind.gust({ x: t.x, z: t.z, r: 1.6, out: 6, lift: 5, life: 0.15, fade: 0.3 }); if (t.body) this.bodies.kick(t, 0, Math.min(5, 3 + 1 / (t.size + 0.1)), 0, 3); this.frighten(t.x, t.z, 9, 0.6);
  }
  prop(x, y, z, r) { let best = null, near = r; for (const s of this.map.places.stands) if (Math.hypot(s.lx - x, s.lz - z) < 36) for (const o of s.list) { const live = this.ruin.live.get(s); if (live?.gone[o.piece]) continue; const d = Math.max(0, Math.hypot(s.lx + o.mid.x - x, s.y + o.mid.y - y, s.lz + o.mid.z - z) - Math.max(...o.half)); if (d < near) { near = d; best = [s, o.piece]; } } if (!best) return null; const live = this.ruin.open(best[0]); return live ? this.ruin.loosen(live, best[1], 0, 1, 0, 2) : null; }
  carry(dt) {
    const h = this.held, { t } = h, c = this.stage.camera; if ((!t.body && !t.live) || t.live?.gone || t.live?.limbo) { this.release(); return; } h.age += dt; dir.set(0, 0, -1).applyQuaternion(c.quaternion); const back = this.me.back, X = c.position.x + dir.x * (back + h.far) + Math.cos(this.me.yaw) * (h.side ?? 0), side = h.side = (h.side ?? 0) + ((h.aside ?? 0) - (h.side ?? 0)) * Math.min(1, dt * 6), Z = c.position.z + dir.z * (back + h.far) - Math.sin(this.me.yaw) * side, Y = Math.max(this.map.land.height(X, Z) + Math.min(2.4, t.size) + 0.35, c.position.y + dir.y * (back + h.far) + 0.4 + (h.high ?? 0) + Math.sin(this.t * 1.7) * 0.08);
    if (t.body) this.bodies.steer(t, (X - t.x) * 7, (Y - t.y) * 7, (Z - t.z) * 7, Math.min(1, dt * 11), 0.04); else { const p = t.live, f = Math.min(1, dt * 9), vx = (X - p.x) * 6 - p.vx, vy = (Y - 0.6 - p.y) * 6 - p.vy, vz = (Z - p.z) * 6 - p.vz; if (p.it) { p.shove(vx * f, vy * f + 9.8 * dt, vz * f); p.off = true; } else { this.map.animals.shove(p, vx * f, 0, vz * f); p.vy += vy * f + 9.8 * dt; p.mode = 'fall'; } t.x = p.x; t.y = p.y + 0.6; t.z = p.z; } h.veil?.set(t.x, t.y, t.z, Math.max(0.6, Math.min(4, t.size * 1.75))); if (Math.random() < dt * 10) this.map.bits.toss(KIND.dust, 1, { x: t.x, y: t.y - t.size, z: t.z, spread: t.size * 0.6, vy: -0.6, wild: 0.2, life: 0.9 });
  }
  release() { const h = this.held; if (!h) return; this.held = null; h.veil?.end(); if (h.t.body) h.t.lift = 1; }
  fling(a, k = 1) { const { t } = this.held, v = (t.body ? clamp(34 - Math.sqrt(t.mass) * 0.22, 13, 30) : 13) * k, tx = a.sky ? a.d.x * 60 : a.x - t.x, ty = a.sky ? a.d.y * 60 : a.y - t.y, tz = a.sky ? a.d.z * 60 : a.z - t.z, l = Math.hypot(tx, ty, tz) || 1, drop = 0.5 * 9.81 * (l / v); this.release(); if (t.body) { this.bodies.steer(t, tx / l * v, ty / l * v + Math.min(drop, 6), tz / l * v, 1); t.hurled = this.t + 3; } else if (t.live.it) { t.live.vx = t.live.vy = t.live.vz = 0; t.live.shove(tx / l * v, ty / l * v + drop, tz / l * v); } else { t.live.vx = t.live.vz = 0; this.map.animals.shove(t.live, tx / l * v, ty / l * v + drop, tz / l * v); } const { sound } = this.stage; sound?.play('boom1', { at: t, gain: 0.8, rate: 1.2 }); sound?.play(['swish1', 'swish2'], { at: t, gain: 0.7, rate: 0.7 }); sound?.shake(45); this.me.jolt(1.4, -tx / l * 0.6, 0.2, -tz / l * 0.6); this.map.wind.gust({ x: t.x, z: t.z, r: 1.8, vx: tx / l * 14, vz: tz / l * 14, lift: 2, life: 0.18, fade: 0.25, mx: tx / l * v, mz: tz / l * v }); for (let i = 0; i < 7; i++) this.show.streak({ x: t.x + rnd(0.5), y: t.y + rnd(0.5), z: t.z + rnd(0.5), bx: tx / l * 9, by: ty / l * 9, bz: tz / l * 9, r0: t.size, r1: t.size * 1.4, turns: 0.5, wide: 0.05, hue: [0.62, 0.44, 1.2], glow: 1, life: 0.35 }); this.frighten(a.x, a.z, 14, 0.8); }
  // The whole weight of the sky on one spot.
  crush(a, k = 1) {
    if (a.sky) return; const { map, stage, show } = this, { x, z } = a, g = map.land.height(x, z), y = a.what ? a.y : g; stage.sound?.play(['slam1', 'slam2'], { at: a, gain: 1, rate: 0.65, reach: 34 }); stage.sound?.play('sub', { at: a, gain: 1, reach: 40 }); this.shock(x, y, z, 1.1 * k, 46); show.shine(0, x, g + 1.4, z, 7, [3, 2, 6.4], 0.4); map.wind.gust({ x, z, r: 3.2, lift: -18, out: 17, life: 0.22, fade: 0.35 }); map.wind.paint(x, z, 3.4, { swept: 1 }); map.bits.toss(KIND.dust, 70, { x, y: g + 0.2, z, spread: 1.8, vy: 0.6, wild: 3, life: 2.4 }); map.bits.toss(KIND.chip, 80, { x, y: g + 0.1, z, spread: 1.4, vy: 3.4, wild: 3.2, life: 4 }, true);
    for (let i = 0; i < 12; i++) show.streak({ x: x + rnd(2.4), y: g + 7 + Math.random() * 3, z: z + rnd(2.4), by: -7.5, r0: 0.1, r1: 0.1, turns: 0.2, wide: 0.06 + Math.random() * 0.08, hue: [0.62, 0.44, 1.2], glow: 1, life: 0.22 + Math.random() * 0.12 }); for (let i = 0; i < 8; i++) show.streak({ x, y: g + 0.15 + Math.random() * 0.4, z, by: 0.01, r0: 0.4, r1: 5.5, turns: 0.35, wide: 0.1, hue: [0.75, 0.66, 0.52], life: 0.45 }); const s = this.wet(x, z); if (s !== null) { map.stream.drop(x, z, 2.2, -5, 1); map.splash(x, s, z, 4); }
    this.blast(x, y + 0.4, z, 3.6, 3.1 * k, { vy: -5, out: 0.7, snap: 0.6 }); const h = map.places.homes.find((q) => q.plan !== 5 && Math.hypot(q.lx - x, q.lz - z) < 5.5); if (h) this.ruin.strike(h.lx, h.y + 4, h.lz, 4.6, 3.6, { vy: -7, out: 0.4 }); this.frighten(x, z, 34, 1.2);
  }
  // Water -----------------------------------------------------------------------------------
  bowl(a) {
    const { map, show, stage, me } = this, from = me.pos.clone(); hand.copy(this.palmAt); let tx = a.sky ? from.x + a.d.x * 26 : a.x, tz = a.sky ? from.z + a.d.z * 26 : a.z; const ty = a.sky ? map.land.height(tx, tz) : a.y, dx = tx - from.x, dz = tz - from.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, y0 = Math.max(hand.y, from.y + 0.8), time = clamp(l / 21, 0.16, 1.4), up = (ty - y0) / time + 4.9 * time, ball = show.take('balls'), r = 0.62; let x0 = hand.x + fx * 0.25, z0 = hand.z + fz * 0.25; stage.sound?.play('splash', { gain: 0.8, rate: 0.75 }); stage.sound?.play(['swish1', 'swish2'], { gain: 0.5, rate: 0.7 }); stage.sound?.shake(24); me.jolt(0.8, -fx * 0.5, 0.2, -fz * 0.5); map.bits.toss(KIND.spray, 90, { x: x0, y: y0, z: z0, spread: 0.4, vx: fx * 5, vy: 1, vz: fz * 5, wild: 2, life: 0.7 }); ball?.at.value.set(x0, y0, z0, r); ball?.run.value.set(fx, 0, fz, 0.9);
    // Water drawn up out of the stream, if he stands by it.
    if (this.wet(from.x, from.z) !== null) map.stream.drop(from.x + fx, from.z + fz, 1, -2.4, 0.8);
    this.during(time, (age, dt) => { const t = Math.min(age, time), x = x0 + (tx - x0) * t / time, z = z0 + (tz - z0) * t / time, y = y0 + up * t - 4.9 * t * t, vy = up - 9.8 * t, v = Math.hypot(l / time, vy); ball?.at.value.set(x, y, z, r * (0.75 + Math.min(0.35, age * 3))); ball?.run.value.set(fx * l / time / v, vy / v, fz * l / time / v, 1.5); if (Math.random() < dt * 40) map.bits.toss(KIND.spray, 9, { x, y, z, spread: 0.3, vx: fx * 7, vy: vy * 0.5, vz: fz * 7, wild: 1.6, life: 0.9 }); }, () => { ball?.give(); this.burst(tx, ty, tz, fx, fz, a); }, (ox, oz) => { x0 -= ox; z0 -= oz; tx -= ox; tz -= oz; });
  }
  burst(x, y, z, fx, fz, a) {
    const { map, stage, show } = this, s = this.wet(x, z), g = map.land.height(x, z); stage.sound?.play('splash', { at: { x, y, z }, gain: 1, rate: 0.6, reach: 24 }); stage.sound?.play('slam2', { at: { x, y, z }, gain: 0.4, rate: 0.9 }); this.shock(x, y, z, 0.6, 30); map.bits.toss(KIND.spray, 420, { x, y: y + 0.3, z, spread: 0.7, vx: fx * 2.5, vy: 4.4, vz: fz * 2.5, wild: 3.4, life: 1.4 }); map.bits.toss(KIND.mist, 22, { x, y: y + 0.5, z, spread: 1.2, vy: 0.9, wild: 1.2, life: 2.4 }); map.wind.paint(x, z, 3.2, { wet: 1, scorch: -0.4, frost: -1 }); this.timber.douse(x, z, 3.6); this.frighten(x, z, 16, 0.8); this.blast(x, y + 0.3, z, 3.4, 1.15, { vx: fx * 4, vy: 1.4, vz: fz * 4, out: 0.9, snap: 0.25 }); if (s !== null) { map.stream.drop(x, z, 1.7, -4.2, 1); return; }
    if (a.what && (y > g + 2.4 || a.what.kind === 'none')) return; this.roll(x, z, fx, fz);
  }
  // A wall of water that runs over the ground.
  roll(x, z, fx, fz, far = 13, tall = 1.55, grown = 0, wide = 1) {
    const { map, show } = this, wave = show.take('waves'), pace = 9.5; let px = x, pz = z, d = 0, last = 0; const met = new Set(); wave?.dir.value.set(fx, 0, fz, 2.6 * wide); this.during(far / pace, (age, dt) => { d = Math.min(far, age * pace); const k = clamp(grown + age * 7) * clamp((far - d) / 5) ** 0.7; px = x + fx * d; pz = z + fz * d; const h = map.land.height(px, pz); wave?.at.value.set(px, h, pz, tall * k); wave?.dir.value.set(fx, 0, fz, (2.9 + d * 0.10) * wide); if (d - last > 0.9) { last = d; map.wind.paint(px, pz, 2.6 * wide, { wet: 1, swept: 0.5, scorch: -0.4 }); this.timber.douse(px, pz, 2.4); const q = this.wet(px, pz); if (q !== null) map.stream.drop(px, pz, 1.4, 2.6, 0.9); } if (Math.random() < dt * 40) map.bits.toss(KIND.spray, 24, { x: px - fz * rnd(2.3 * wide), y: h + 0.45 * tall * k, z: pz + fx * rnd(2.3 * wide), spread: 0.5, vx: fx * 8, vy: 2 * k + 0.5, vz: fz * 8, wild: 1.6, life: 0.8 }); map.wind.body(px, h, pz, 1.6 * wide, fx * pace, fz * pace);
      for (const t of this.bodies.things) { const u = (t.x - px) * fx + (t.z - pz) * fz, w = Math.abs(-(t.x - px) * fz + (t.z - pz) * fx); if (Math.abs(u) < 1.3 && w < 2.6 * wide && t.y < h + tall) this.bodies.steer(t, fx * pace * 0.8, 0.8, fz * pace * 0.8, Math.min(0.5, dt * 200 / Math.sqrt(t.mass + 60) * k)); } this.living(px, pz, 2.6 * wide, (p, q, shove) => { if (met.has(p) || Math.abs((p.x - px) * fx + (p.z - pz) * fz) > 1.2) return; met.add(p); shove(fx * 6.5, 2.4, fz * 6.5); }, h + 0.8); if ((this.beat = !this.beat)) this.ruin.strike(px, h + 0.45 * tall, pz, 2.1 * wide, 0.78 * tall * k, { vx: fx * 5, vz: fz * 5, vy: 0.8, out: 0.2, most: 14 }); this.trees(px, pz, 2.6 * wide, (p) => { if (!met.has(p)) { met.add(p); p.vx += fx * 7; p.vz += fz * 7; this.hurt(p, fx, fz, 0.3); } }); }, () => { wave?.give(); map.bits.toss(KIND.spray, 60, { x: px, y: map.land.height(px, pz) + 0.2, z: pz, spread: 1.6, vx: fx * 3, vy: 0.8, vz: fz * 3, wild: 0.9, life: 0.7 }); }, (dx, dz) => { x -= dx; z -= dz; });
  }
  frostStart(o, a) { o.x = a.x; o.z = a.z; if (a.sky) { o.x = this.me.pos.x + a.d.x * 12; o.z = this.me.pos.z + a.d.z * 12; } this.chill(o); this.stage.sound?.play(['glass1', 'glass2'], { at: o, gain: 0.5, rate: 0.8 }); this.stage.sound?.crackle('ice', 1.2, o); this.stage.sound?.shake([10, 15, 10, 15, 10]); this.show.shine(0, o.x, this.map.land.height(o.x, o.z) + 1.4, o.z, 7, [2.2, 4.4, 6.4], 0.5); }
  chill(o) { o.f = { x: o.x, z: o.z, r: 0.6, live: true, left: 18, met: new Set() }; this.frozen.push(o.f); if (this.frozen.length > 9) this.frozen.shift(); this.map.wind.paint(o.x, o.z, 1.6, { frost: 0.9, wet: 0.4 }); for (let i = 0; i < 7; i++) this.spike(o.x, o.z, 1.0, 1); }
  spike(x, z, r, k) { const { map } = this, a = Math.random() * 6.28, d = r * Math.sqrt(Math.random()), X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d, s = this.wet(X, Z), y = s ?? map.land.height(X, Z), lean = 0.25 + Math.random() * 0.55, nx = Math.sin(a) * lean, nz = Math.cos(a) * lean, l = Math.hypot(nx, 1, nz), tall = (0.22 + Math.random() ** 2 * 1.05) * k * (s !== null ? 0.5 : 1); this.show.crystal(X, y, Z, nx / l, 1 / l, nz / l, tall * (0.20 + Math.random() * 0.10), tall, Math.random() * 0.12, 13 + Math.random() * 5); }
  frost(o, a, dt) {
    const { map, stage } = this, f = o.f, d = Math.hypot(a.x - f.x, a.z - f.z); f.r = Math.min(4.6, f.r + dt * 4.2); if (!a.sky && d > f.r + 0.4) { o.x = f.x + (a.x - f.x) / d * Math.min(d, 3.2); o.z = f.z + (a.z - f.z) / d * Math.min(d, 3.2); this.chill(o); return; } map.wind.paint(f.x, f.z, f.r * 1.08, { frost: dt * 5, scorch: -dt }); if (f.r < 4.5 ? Math.random() < dt * 34 : Math.random() < dt * 5) this.spike(f.x, f.z, f.r, clamp(0.5 + f.r / 5)); if (Math.random() < dt * 14) map.bits.toss(KIND.snow, 7, { x: f.x + rnd(f.r), y: map.land.height(f.x, f.z) + 0.8 + Math.random() * 1.4, z: f.z + rnd(f.r), spread: 0.8, vy: 0.2, wild: 0.6, life: 2.2 }); if (Math.random() < dt * 6) { map.bits.toss(KIND.mist, 2, { x: f.x + rnd(f.r), y: map.land.height(f.x, f.z) + 0.3, z: f.z + rnd(f.r), spread: 0.6, vy: 0.1, wild: 0.3, life: 2.6 }); stage.sound?.crackle('ice', 0.4, f); } this.timber.douse(f.x, f.z, f.r); this.living(f.x, f.z, f.r * 0.9, (p) => { if (f.met.has(p)) return; f.met.add(p); for (let i = 0; i < 5; i++) this.spike(p.x, p.z, 0.45, 0.8); stage.sound?.play(['glass1', 'glass2'], { at: p, gain: 0.5, rate: 1.1 }); });
  }

  // --- every frame ---------------------------------------------------------------------------
  update(dt) {
    this.t += dt; this.warm = 0; const { map, me } = this; if (this.calm > 0 && (this.calm -= dt) <= 0) { me.casting = false; me.me.pose.grip.L = me.me.pose.grip.R = 'rest'; } this.feel();
    // What he is casting, and all that goes on by itself afterwards.
    const a = this.look(), o = this.on; if (o) { o.t += dt; o.a = a; o.step?.(dt, a); if (o.last && this.on === o && o.t >= (o.M.least ?? 0)) this.leave(); }
    this.folding(dt); this.leaping(dt); this.looping(dt); this.weighing(dt); this.flowing(dt); this.twisting(dt); this.orbiting(dt); this.winding(dt); this.bobbing(dt); this.running(dt); this.aloft(dt); this.plates.update(dt); for (const j of [...this.jobs]) { j.age += dt; if (j.age >= j.life) { j.f(j.life, dt); this.jobs.splice(this.jobs.indexOf(j), 1); j.done?.(); } else j.f(j.age, dt); }
    if (this.slow) { const s = this.slow; s.left -= dt; s.now = Math.min(s.r, (s.now ?? 0.8) + dt * 60); s.veil.set(s.x, s.y, s.z, s.now); if (s.left <= 0) { s.veil.end(); this.slow = null; this.stage.sound?.play('fall', { at: s, gain: 0.4, rate: 1.5 }); } } const q = this.slow ?? idle; map.wind.slow.value.set(q.x, q.z, q.r || 1, this.slow ? this.slow.k : 1);
    if (this.frozen.length) for (const f of [...this.frozen]) { f.left -= dt; if (f.left < 7 && f.live) { f.live = false; this.stage.sound?.play(['glass1', 'glass2'], { at: f, gain: 0.4 }); for (const p of f.met) if (!p.limbo) { if (p.it) p.scare?.(me.pos.x, me.pos.z, 1); } } if (f.left <= 0) this.frozen.splice(this.frozen.indexOf(f), 1); }
    if (this.held) this.carry(dt); this.weather(dt); this.aura(dt); const ran = dt * this.flow; this.bodies.update(ran, me.pos); this.collisions(); this.ruin.update(ran); this.timber.update(ran); this.boulders.update(ran); const fire = this.timber.blaze; if (fire) this.glare(fire.x, fire.y, fire.z, 5.5, fire.k); this.show.update(dt);
    // Shade follows what falls: the large shadow map is drawn again now and then.
    const busy = this.bodies.things.some((t) => t.moved && !t.stone) || this.ruin.light.length > 0 || [...this.ruin.live.values()].some((r) => r.home); if (busy ? (this.beat2 = (this.beat2 ?? 0) + 1) % 4 === 0 : this.busy) { map.light.follow(this.stage.camera, true); if (!busy) map.solids.gather(this.stage.camera.position.x, this.stage.camera.position.z); } this.busy = busy;
  }
  shift(dx, dz) { this.viewHouses = this.houses = this.grove = null; this.bodies.shift(dx, dz); for (const t of this.ruin.light) { t.x -= dx; t.z -= dz; } for (const r of this.ruin.live.values()) for (const m of r.home ?? []) { m.from.x -= dx; m.from.z -= dz; m.to.x -= dx; m.to.z -= dz; } this.timber.shift(dx, dz); this.boulders.shift(dx, dz); this.show.shift(dx, dz); const w = this.twister, S = this.serpent, R = this.river; for (const o of new Set([this.slow, this.light, this.on, this.on?.a, this.on?.c, this.target, this.fold, this.rolled, this.bubble, this.bubble?.to, w, w?.at, w?.to, S, S?.a, S?.dive, ...(R?.p ?? []), ...this.loops, ...this.orbs, ...this.frozen])) if (o) { o.x -= dx; o.z -= dz; } for (const q of S?.p ?? []) { q[0] -= dx; q[2] -= dz; } for (const at of this.past ?? []) for (const q of at.values()) { q[0] -= dx; q[2] -= dz; } this.plates.shift(dx, dz); this.jobs = this.jobs.filter((j) => { if (j.shift) j.shift(dx, dz); return !!j.shift; }); }
  // Everything back as it was, at once.
  calmDown() {
    this.leave(); this.release(); this.letFold(false); this.leap = null; this.me.slow = 1; this.me.wideTo = 0; this.me.aloft = 0; for (const c of [...this.loops]) this.freeLoop(c); if (this.light) this.gravityEnd(this.light, true); if (this.bubble) this.pop(); if (this.serpent) { this.serpent.mesh?.give(); this.serpent.noise?.stop(0.1); this.serpent = null; } for (const c of this.orbs.splice(0)) c.noise?.stop(0.1); if (this.river) this.river.left = 0; this.flowing(0.01); if (this.twister) { this.whirlEnd(this.twister); this.twister = null; } this.unreel(); this.stopped = false; this.hurry = 0; this.flow = this.map.flow = 1; this.stage.tone.value = 1; this.past = []; this.plates.clear(); for (const j of this.jobs.splice(0)) if (j.shift) { j.f(j.life, 0.03); j.done?.(); } for (const k of ['waves', 'balls', 'streams', 'roads']) for (const w of this.show.water[k]) if (w.busy) w.give(); this.slow?.veil.end(); this.slow = this.light = null; this.frozen.length = 0; this.show.crystals.length = 0; this.stormWant = this.stormLeft = this.flash = 0; this.storm = 0.0011; this.weather(1);
    this.timber.mend(0, 0, 1e9); for (let i = 0; i < 4; i++) this.timber.heal(9); this.boulders.mend(0, 0, 1e9); this.boulders.update(9); for (const r of [...this.ruin.live.values()]) { const { h } = r; r.home = null; this.ruin.forget(r); this.map.ground.uncover(h.lx, h.lz, 7.5, true); } this.bodies.stale = true; this.me.casting = false; this.calm = 0; this.map.solids.gather(this.me.pos.x, this.me.pos.z);
  }
  close() { this.leave(); this.letFold(false); this.stage.tone.value = 1; this.bodies.close(); this.show.close(); }
}
for (const part of [core, space, gravity, wind, storm, time, water]) Object.defineProperties(Powers.prototype, Object.getOwnPropertyDescriptors(part));
const stoneSize = (P, s) => P.map.stones.size(s.s);
