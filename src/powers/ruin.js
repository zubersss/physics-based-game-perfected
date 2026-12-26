// Houses that come down the way houses do. Blender cut each into its beams,
// panels, bundles of thatch and stones. A blow loosens what it reaches; then
// whatever has lost its footing follows, piece after piece. The largest are
// rigid bodies, the rest fly by simple sums. All of it can be put back.
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { Nearby } from './nearby.js';
import { KIND } from '../sim/bits.js';
import { nearDistance } from './ways.js';

const WOOD = 0, CLAY = 1, STRAW = 2, ROCK = 3, HARD = [2.6, 1.7, 0.8, 2.9], HEAVY = [620, 1500, 140, 2300], BIG = 0.016, AT_ONCE = 48;
const a = new Vector3(), b = new Vector3(), q = new Quaternion(), qi = new Quaternion(), rnd = (n = 1) => (Math.random() - 0.5) * 2 * n, clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

// The main directions of a cloud of points: a box that lies along the piece.
function lie(P, list, mid) {
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (const i of list) { const x = P[i * 3] - mid[0], y = P[i * 3 + 1] - mid[1], z = P[i * 3 + 2] - mid[2]; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
  const S = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let s = 0; s < 12; s++) for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) { if (Math.abs(S[i][j]) < 1e-9) continue; const t = 0.5 * Math.atan2(2 * S[i][j], S[j][j] - S[i][i]), c = Math.cos(t), n = Math.sin(t); for (let k = 0; k < 3; k++) { const u = S[k][i], w = S[k][j]; S[k][i] = c * u - n * w; S[k][j] = n * u + c * w; } for (let k = 0; k < 3; k++) { const u = S[i][k], w = S[j][k]; S[i][k] = c * u - n * w; S[j][k] = n * u + c * w; } for (let k = 0; k < 3; k++) { const u = V[k][i], w = V[k][j]; V[k][i] = c * u - n * w; V[k][j] = n * u + c * w; } }
  const X = new Vector3(V[0][0], V[1][0], V[2][0]), Y = new Vector3(V[0][1], V[1][1], V[2][1]), Z = new Vector3().crossVectors(X, Y), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], p = new Vector3();
  for (const i of list) { p.set(P[i * 3] - mid[0], P[i * 3 + 1] - mid[1], P[i * 3 + 2] - mid[2]); [X, Y, Z].forEach((e, k) => { const d = p.dot(e); lo[k] = Math.min(lo[k], d); hi[k] = Math.max(hi[k], d); }); }
  const c = new Vector3().addScaledVector(X, (lo[0] + hi[0]) / 2).addScaledVector(Y, (lo[1] + hi[1]) / 2).addScaledVector(Z, (lo[2] + hi[2]) / 2); return { half: lo.map((l, k) => Math.max(0.015, (hi[k] - l) / 2)), q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, Z)), at: c.toArray() };
}

// Neighbours never move relative to each other while attached. Cache the two
// parts of each cost separately so each relaxation adds them in its original
// order and rounds to Float32 only when updating the distance to a footing.
function supportLinks(near, mid) {
  const first = new Uint32Array(near.length + 1);
  for (let i = 0; i < near.length; i++) first[i + 1] = first[i] + near[i].length;
  const count = first[near.length], next = new Uint32Array(count), span = new Float64Array(count), drop = new Float64Array(count);
  let edge = 0;
  for (let i = 0; i < near.length; i++) for (const j of near[i]) {
    next[edge] = j;
    span[edge] = Math.hypot(mid[i * 3] - mid[j * 3], mid[i * 3 + 2] - mid[j * 3 + 2]);
    drop[edge] = Math.max(0, mid[i * 3 + 1] - mid[j * 3 + 1]) * 0.7;
    edge++;
  }
  return { first, next, span, drop };
}

export class Ruin {
  constructor(stage, map, bodies, fields) {
    this.stage = stage; this.map = map; this.bodies = bodies; this.fields = fields; this.live = new Map(); this.light = []; this.plans = []; this.noise = 0; this.dust = 0;
    // Origin shifts update these objects in place. Keep the same visit order
    // for every impact, even when one of the earlier houses falls.
    this.targets = [...map.places.homes, ...map.places.stands];
    bodies.house = (h, put) => this.solid(h, put);
  }
  // What is worked out once for each plan: how each piece lies, whom it touches, how far it is from a footing.
  plan(k) {
    if (this.plans[k]) return this.plans[k]; const { places, V } = this.map, I = places.plans[k], n = I.stuff.length, { mid, half } = I, P = V.array(`house${k}_1.p`), W = V.array(`house${k}_1.w`), own = Array.from({ length: n }, () => []); for (let i = 0; i < P.length / 3; i++) own[Math.round(W[i * 2])]?.push(i);
    const box = own.map((l, p) => (l.length > 3 ? lie(P, l, mid.subarray(p * 3, p * 3 + 3)) : { half: [...half.subarray(p * 3, p * 3 + 3)].map((v) => Math.max(v, 0.02)), q: new Quaternion(), at: [0, 0, 0] })), size = box.map((o) => o.half[0] * o.half[1] * o.half[2] * 8), near = Array.from({ length: n }, () => []), order = Array.from({ length: n }, (_, i) => i).sort((i, j) => mid[i * 3] - half[i * 3] - mid[j * 3] + half[j * 3]);
    for (let s = 0; s < n; s++) { const i = order[s], end = mid[i * 3] + half[i * 3] + 0.05; for (let t = s + 1; t < n; t++) { const j = order[t]; if (mid[j * 3] - half[j * 3] > end) break; if (Math.abs(mid[i * 3 + 1] - mid[j * 3 + 1]) < half[i * 3 + 1] + half[j * 3 + 1] + 0.05 && Math.abs(mid[i * 3 + 2] - mid[j * 3 + 2]) < half[i * 3 + 2] + half[j * 3 + 2] + 0.05) { near[i].push(j); near[j].push(i); } } }
    const plan = this.plans[k] = { I, n, box, size, links: supportLinks(near, mid), foot: Array.from({ length: n }, (_, i) => mid[i * 3 + 1] - half[i * 3 + 1] < 0.35 && I.stuff[i] !== STRAW), low: null }; plan.low = this.reach(plan, new Uint8Array(n)); return plan;
  }
  // How far, sideways, each piece hangs from something that stands on the ground.
  reach(plan, gone) {
    const { n, foot, links: { first, next, span, drop } } = plan, far = new Float32Array(n).fill(1e9), list = []; for (let i = 0; i < n; i++) if (foot[i] && !gone[i]) { far[i] = 0; list.push(i); }
    for (let s = 0; s < list.length; s++) {
      const i = list[s];
      for (let e = first[i]; e < first[i + 1]; e++) {
        const j = next[e]; if (gone[j]) continue;
        const d = far[i] + span[e] + drop[e];
        if (d < far[j] - 0.05) { far[j] = d; list.push(j); }
      }
      if (list.length > n * 12) break;
    }
    return far;
  }
  // Opens a house (or a hamlet's loose things) to being moved about piece by piece.
  open(h) {
    let r = this.live.get(h); if (r) return r; const { pieces } = this.map.places; let slot = pieces.take(); if (slot < 0) { let old = null, d = 0; for (const o of this.live.values()) { const k = Math.hypot(o.h.lx - this.stage.camera.position.x, o.h.lz - this.stage.camera.position.z); if (k > d) { d = k; old = o; } } if (!old || d < 60) return null; this.forget(old); slot = pieces.take(); if (slot < 0) return null; }
    const plan = h.list ? null : this.plan(h.plan), n = plan ? plan.n : h.list.length;
    // A piece can be in both queues. Track membership independently while
    // keeping their order and the timing of every random draw intact.
    r = {
      h, slot, plan, n, inverse: h.q.clone().invert(), support: null, gone: new Uint8Array(n), things: new Array(n).fill(null), count: 0, check: -1,
      due: [], waiting: new Uint8Array(n), wave: [], queued: new Uint8Array(n), walls: null,
    };
    h.data.slot = slot; h.broken = true; h.changed = true; if (h.level !== undefined) h.level = -1; this.live.set(h, r); if (plan && this.bodies.homes.has(h)) this.bodies.wall(h); this.map.places.pick(this.stage.camera.position.x, this.stage.camera.position.z); return r;
  }
  forget(r) { for (let p = 0; p < r.n; p++) this.drop(r, p); this.sweep(); this.map.places.pieces.give(r.slot); r.h.data.slot = -1; r.h.broken = false; r.h.down = false; r.h.changed = true; r.h.level = -1; this.live.delete(r.h); this.bodies.stale = true; }
  drop(r, p) { const t = r.things[p]; if (!t) return; if (t.body !== undefined && t.shapes) this.bodies.remove(t); else t.rest = true; r.things[p] = null; }
  // Stable compaction after a batch of pieces settles or is put back.
  sweep() {
    let keep = 0;
    for (const t of this.light) if (!t.rest) this.light[keep++] = t;
    this.light.length = keep;
  }
  middle(r, p, out) { const m = r.plan ? r.plan.I.mid : null, o = m ? null : r.h.list[p].mid; return (m ? out.set(m[p * 3], m[p * 3 + 1], m[p * 3 + 2]).applyQuaternion(r.h.q) : out.copy(o)).add(a.set(r.h.lx, r.h.y, r.h.lz)); }
  // Lets one piece go.
  loosen(r, p, vx, vy, vz, spin = 4) {
    if (r.gone[p]) { const t = r.things[p]; if (t?.shapes) { if (t.body) this.bodies.kick(t, vx, vy, vz, spin); } else if (t) { t.vx += vx; t.vy += vy; t.vz += vz; if (t.rest) { t.rest = false; this.light.push(t); } } return t; }
    r.gone[p] = 1; r.support = null; r.count++; const c = r.walls?.get(p); if (c) { r.walls.delete(p); this.bodies.unfix(c); } const { h, plan } = r, { x, y, z } = this.middle(r, p, b), stuff = plan ? plan.I.stuff[p] : h.list[p].stuff, box = plan ? plan.box[p] : null, size = plan ? plan.size[p] : h.list[p].half.reduce((m, v) => m * v * 2, 1); let t = null;
    if (!plan || (size > BIG && !this.bodies.full)) {
      const o = h.list?.[p], shapes = plan ? [{ box: box.half.map((v) => Math.max(0.02, v * 0.86)), q: box.q, at: box.at }] : [this.outline(o)]; t = this.bodies.add({ x, y, z, turn: plan ? h.q : null, shapes, density: plan ? HEAVY[stuff] : stuff === ROCK ? 1400 : 420, vx, vy, vz, spin, size: Math.cbrt(size) / 2, floats: stuff !== ROCK && stuff !== CLAY, stuff, friction: 0.8, drag: stuff === STRAW ? 0.9 : 0.05, soft: stuff === STRAW, hit: (dv) => this.hit(t, dv), write: (t) => this.write(r, p, t), of: h, piece: p, prop: !plan });
      if (t) t.shapes = shapes;
    }
    if (!t) { t = { x, y, z, q: new Quaternion().copy(plan ? h.q : { x: 0, y: 0, z: 0, w: 1 }), vx, vy, vz, sx: rnd(spin), sy: rnd(spin), sz: rnd(spin), spin: null, r: Math.max(0.03, Math.min(...(box?.half ?? [0.05])) + 0.01), stuff, owner: r, piece: p, rest: false, age: 0, h }; this.light.push(t); }
    r.things[p] = t; return t;
  }
  outline(o) { const P = this.map.V.array(`props${o.kind}_3.p`), out = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { b.set(P[i], P[i + 1], P[i + 2]).multiplyScalar(o.scale).applyQuaternion(o.q).add(o.m).sub(o.mid); out[i] = b.x; out[i + 1] = b.y; out[i + 2] = b.z; } return { hull: out }; }
  // Tells the graphics chip where a piece has got to, in the house's own axes.
  write(r, p, t) {
    const { h, slot, plan, inverse } = r;
    // The house can shift with the origin, but its rotation stays fixed.
    a.set(t.x - h.lx, t.y - h.y, t.z - h.lz).applyQuaternion(inverse);
    const m = plan ? plan.I.mid : null, o = m ? null : h.list[p].mid;
    const turn = plan ? q.multiplyQuaternions(inverse, t.q) : t.q;
    this.map.places.pieces.put(slot, p, a.x - (m ? m[p * 3] : o.x), a.y - (m ? m[p * 3 + 1] : o.y), a.z - (m ? m[p * 3 + 2] : o.z), turn.x, turn.y, turn.z, turn.w);
  }

  // --- blows ------------------------------------------------------------------
  // A blow at a place: `r` metres wide, thrown outward and along (vx, vy, vz).
  // A blow on everything within r. Big stones are struck on their face, the rest at their middle; the heavier, the less they fly.
  strike(x, y, z, r, power, { vx = 0, vy = 0, vz = 0, out = 1, straw = 1, most = 260 } = {}) {
    let did = 0; const { places } = this.map;
    const { ox, oz } = this.map.ground;
    if (this.area?.list !== this.targets || ox !== this.ox || oz !== this.oz) {
      this.ox = ox; this.oz = oz;
      this.area = new Nearby(this.targets, 10, true);
    }
    for (const h of this.area.at(x, z, r)) {
      const R = h.list ? h.r + 4 : h.reach + 2; if (nearDistance(h.lx - x, h.lz - z, R + r) > R + r) continue; const list = h.list, n = list ? list.length : places.plans[h.plan].stuff.length; if (!n) continue; let live = this.live.get(h); if (h.plan === 5 && power < 2) continue; const hits = [], turn = live?.inverse ?? qi.copy(h.q).invert(), p0 = new Vector3(x - h.lx, y - h.y, z - h.lz).applyQuaternion(turn);
      const I = list ? null : places.plans[h.plan];
      for (let p = 0; p < n; p++) {
        let mx, my, mz, stuff;
        if (list) { ({ x: mx, y: my, z: mz } = list[p].mid); stuff = WOOD; const t = live?.things[p]; if (t) { mx = t.x - h.lx; my = t.y - h.y; mz = t.z - h.lz; } }
        else { if (live?.gone[p]) { const t = live.things[p]; if (!t) continue; a.set(t.x - h.lx, t.y - h.y, t.z - h.lz).applyQuaternion(turn); mx = a.x; my = a.y; mz = a.z; } else { mx = I.mid[p * 3]; my = I.mid[p * 3 + 1]; mz = I.mid[p * 3 + 2]; } stuff = I.stuff[p]; }
        let dx = mx - p0.x, dy = my - p0.y, dz = mz - p0.z;
        if (I && !live?.gone[p] && stuff === ROCK) {
          dx = Math.max(0, Math.abs(dx) - I.half[p * 3] * 0.8);
          dy = Math.max(0, Math.abs(dy) - I.half[p * 3 + 1] * 0.8);
          dz = Math.max(0, Math.abs(dz) - I.half[p * 3 + 2] * 0.8);
        }
        if (Math.abs(dx) > r || Math.abs(dy) > r || Math.abs(dz) > r) continue;
        const d = Math.hypot(dx, dy, dz); if (d > r) continue; const f = power * (1 - (d / r) ** 2 * 0.8) * (stuff === STRAW ? straw : 1), hard = list ? 0.35 + list[p].half.reduce((m, v) => m * v, 8) * (list[p].stuff === ROCK ? 9 : 1) : live?.gone[p] ? 0.3 : HARD[stuff] * (0.8 + ((p * 7919) % 97) / 240); if (f > hard) hits.push([p, d, f / hard, mx, my, mz]);
      }
      if (!hits.length) continue; live ??= this.open(h); if (!live) continue; hits.sort((i, j) => i[1] - j[1]);
      hits.slice(0, most).forEach(([p, d, f, mx, my, mz], n) => {
        const l = Math.hypot(mx - p0.x, my - p0.y, mz - p0.z), k = Math.min(9, 1.4 * f) * out / Math.max(0.5, l) / (1 + (live.plan?.size[p] ?? 0) * 0.35); a.set((mx - p0.x) * k, (my - p0.y) * k * 0.7, (mz - p0.z) * k).applyQuaternion(h.q); const g = 0.55 + Math.random() * 0.6, go = [a.x * 0.8 + vx * g, a.y * 0.6 + vy * g + Math.random() * 1.2 * out, a.z * 0.8 + vz * g, 3 + f];
        if (n < AT_ONCE || live.gone[p]) this.loosen(live, p, ...go);
        else if (!live.queued[p]) { live.queued[p] = 1; live.wave.push([p, go]); }
        did++;
      });
      if (!list) { this.burst(x, y, z, h, hits.length); live.check = 0.06; this.weigh(live); }
    }
    return did;
  }
  burst(x, y, z, h, n) { const { bits } = this.map, { sound } = this.stage, at = { x, y, z }, k = Math.min(1, n / 40); bits.toss(KIND.dust, Math.round(16 + 60 * k), { x, y, z, spread: 0.9 + k, vy: 0.8, wild: 2.2, life: 2.6 }); bits.toss(KIND.splinter, Math.round(20 + 90 * k), { x, y, z, spread: 0.8 + k, vy: 2.4, wild: 3.6, life: 4 }, true); bits.toss(KIND.straw, Math.round(12 + 70 * k), { x, y: y + 0.6, z, spread: 1 + k, vy: 2.2, wild: 2.8, life: 6 }, true); if (this.noise <= 0) { sound?.play(['wood1', 'wood2', 'hit3', 'hit4'], { at, gain: 0.6 + 0.4 * k, rate: 0.8 }); sound?.crackle('wood', 0.7 + k, at); this.noise = 0.09; } }
  // Which pieces have lost their footing.
  weigh(r) {
    // Strikes on already-loose pieces and delayed checks do not change
    // the support graph. Only separating or reattaching a piece does.
    const { plan, gone, h } = r, far = r.support ??= this.reach(plan, gone), out = r.due;
    for (let p = 0; p < r.n; p++) if (!gone[p] && far[p] > plan.low[p] + 1.5 + ((p * 31) % 17) / 20 && !r.waiting[p]) {
      r.waiting[p] = 1;
      out.push([p, 0.03 + Math.random() * 0.3 + (far[p] > 1e8 ? 0 : 0.15)]);
    }
    if (!h.down && r.count > r.n * 0.42) { h.down = true; this.map.ground.uncover(h.lx, h.lz, 7.5); this.map.solids.gather(this.stage.camera.position.x, this.stage.camera.position.z); }
  }
  hit(t, dv) {
    const { bits } = this.map, { sound } = this.stage; const near = Math.hypot(t.x - this.stage.camera.position.x, t.z - this.stage.camera.position.z); if (near > 60) return; const k = clamp((dv - 1.2) / 6) * clamp(t.mass / 40, 0.15, 1);
    if (this.dust < 14) { this.dust++; if (t.stuff !== ROCK) bits.toss(t.stuff === STRAW ? KIND.straw : KIND.splinter, Math.round(2 + 6 * k), { x: t.x, y: t.y, z: t.z, spread: 0.3, vy: 1.4, wild: 1.8, life: 3 }, true); bits.toss(KIND.dust, Math.round(2 + 7 * k), { x: t.x, y: t.y, z: t.z, spread: 0.45, vy: 0.3, wild: 0.9, life: 1.7 }); }
    if (this.noise <= 0 && k > 0.03) { this.noise = 0.05 + Math.random() * 0.06; sound?.play(t.stuff === WOOD ? ['wood1', 'wood2', 'hit1', 'hit2'] : t.stuff === STRAW ? ['cloth'] : ['hit3', 'hit4', 'hit5'], { at: t, gain: 0.12 + 0.6 * k, rate: 0.75 + Math.random() * 0.5 }); }
  }

  // --- putting things back -----------------------------------------------------
  // Time runs backward here: each piece flies home, lowest first.
  mend(x, z, r) {
    let did = 0; for (const live of this.live.values()) {
      const { h, plan } = live; if (live.back) continue; const whole = plan && Math.hypot(h.lx - x, h.lz - z) < r + 5; let any = false;
      for (let p = 0; p < live.n; p++) { if (!live.gone[p]) continue; const t = live.things[p]; if (!whole && t && Math.hypot(t.x - x, t.z - z) > r) continue; if (!whole && plan) continue; const m = this.middle(live, p, b), from = { x: t.x, y: t.y, z: t.z, q: t.q.clone() }; this.drop(live, p); (live.home ??= []).push({ p, from, to: { x: m.x, y: m.y, z: m.z }, t: -(plan ? plan.I.mid[p * 3 + 1] * 0.22 : 0) - Math.random() * 0.25, long: 0.75 + Math.random() * 0.4, lift: 0.4 + Math.random() * 1.6 }); any = true; did++; }
      if (any) { live.back = true; live.due.length = live.wave.length = 0; live.waiting.fill(0); live.queued.fill(0); live.check = -1; h.down = false; }
    }
    if (did) this.sweep();
    return did;
  }
  home(live, dt) {
    const { h, plan } = live, o = { x: 0, y: 0, z: 0, q: new Quaternion() }, end = plan ? h.q : new Quaternion(); let left = 0;
    for (const m of live.home) { m.t += dt / m.long; const t = clamp(m.t), e = t * t * (3 - 2 * t); if (m.done) continue; o.x = m.from.x + (m.to.x - m.from.x) * e; o.y = m.from.y + (m.to.y - m.from.y) * e + Math.sin(Math.PI * e) * m.lift; o.z = m.from.z + (m.to.z - m.from.z) * e; o.q.copy(m.from.q).slerp(end, e); this.write(live, m.p, o); if (t >= 1) { m.done = true; live.gone[m.p] = 0; live.support = null; live.things[m.p] = null; live.count--; if (this.noise <= 0) { this.noise = 0.06; this.stage.sound?.play(['wood1', 'wood2', 'tap'], { at: m.to, gain: 0.16, rate: 1.3 + Math.random() * 0.4 }); } } else left++; }
    if (left) return; live.home = null; live.back = false; this.bodies.stale = true; if (live.count <= 0) { this.forget(live); this.map.ground.uncover(h.lx, h.lz, 7.5, true); this.map.solids.gather(this.stage.camera.position.x, this.stage.camera.position.z); }
  }

  update(dt) {
    this.noise -= dt; this.dust = Math.max(0, this.dust - dt * 40); const { ground, wind } = this.map;
    for (const live of [...this.live.values()]) {
      if (live.home) { this.home(live, dt); continue; }
      if (live.wave.length) for (const [p, go] of live.wave.splice(0, AT_ONCE)) {
        live.queued[p] = 0;
        if (!live.gone[p]) this.loosen(live, p, ...go);
      }
      if (!live.plan) continue;
      const k = this.fields.pace(live.h.lx, live.h.lz);
      let keep = 0;
      for (const d of live.due) {
        d[1] -= dt * k;
        if (d[1] > 0) { live.due[keep++] = d; continue; }
        const p = d[0]; live.waiting[p] = 0;
        if (!live.gone[p]) { this.loosen(live, p, rnd(0.4), -0.3, rnd(0.4), 1.2); if (Math.random() < 0.3 && this.dust < 10) { this.dust++; const m = this.middle(live, p, b); this.map.bits.toss(KIND.dust, 3, { x: m.x, y: m.y, z: m.z, spread: 0.4, vy: -0.2, wild: 0.5, life: 1.8 }); } }
      }
      if (keep < live.due.length) { live.due.length = keep; live.check = 0.13; }
      if (live.check > 0 && (live.check -= dt * k) <= 0) { live.check = -1; this.weigh(live); }
    }
    for (const t of this.bodies.things) if (t.write && t.moved) t.write(t);
    // The small pieces: thrown, turning, one bounce, then still.
    let settled = false;
    const air = [0, 0, 0]; for (let i = this.light.length - 1; i >= 0; i--) {
      const t = this.light[i], k = this.fields.pace(t.x, t.z), h = dt * k, w = this.fields.weight(t.x, t.z, t.y), g = ground.height(t.x, t.z) + t.r; t.age += h; const cling = t.stuff === STRAW ? 1.3 : 0.12; wind.at(t.x, t.z, air, t.y - g); t.vx += (air[0] - t.vx) * cling * h * 0.6; t.vz += (air[2] - t.vz) * cling * h * 0.6; t.vy += (air[1] - t.vy) * cling * h * (air[1] > 1 ? 0.8 : 0.3) - 9.81 * w * h; t.x += t.vx * h; t.y += t.vy * h; t.z += t.vz * h;
      const s = t.spin ??= Math.hypot(t.sx, t.sy, t.sz); if (s > 0.01) t.q.premultiply(q.setFromAxisAngle(a.set(t.sx / s, t.sy / s, t.sz / s), s * h)); if (t.y < g && t.vy < 0) { t.y = g; if (t.vy < -2.4) { t.vy *= -0.24; t.vx *= 0.55; t.vz *= 0.55; } else { t.vy = 0; const f = Math.exp(-h * 9); t.vx *= f; t.vz *= f; } t.sx *= 0.5; t.sy *= 0.5; t.sz *= 0.5; t.spin = null; if (Math.hypot(t.vx, t.vz) < 0.1 && t.vy === 0 && w > 0.5) t.rest = true; } this.write(t.owner, t.piece, t); if (t.rest) settled = true;
    }
    if (settled) this.sweep();
  }
  // The walls that still stand, for bodies to run into.
  solid(h, put) {
    if (h.plan === 5) { const s = h.I.size; b.set(0, 0.2, 0).applyQuaternion(h.q); put([h.lx + b.x, h.y + b.y, h.lz + b.z], [s[0] / 2, 0.15, s[1] / 2], h.q); return; }
    const live = this.live.get(h), s = h.I.size; if (!live && h.plan > 5) { const up = h.tall * (h.plan < 12 ? 0.4 : 0.5); for (const [u, v, hu, hv] of h.I.solid) { b.set(u, up, v).applyQuaternion(h.q); put([h.lx + b.x, h.y + b.y, h.lz + b.z], [Math.max(0.05, hu - 0.12), up, Math.max(0.05, hv - 0.12)], h.q); } return; }
    if (!live) { put([h.lx, h.y + 1.3, h.lz], [s[0] / 2 - 0.15, 1.3, s[1] / 2 - 0.15], h.q); for (const k of [-1, 1]) { const w = s[1] / 2, rise = 1.35, l = Math.hypot(w, rise * 1.5) / 2; q.setFromAxisAngle(a.set(1, 0, 0), k * Math.atan2(rise * 1.5, w)); const turn = h.q.clone().multiply(q); b.set(0, 2.6 + rise * 0.7, k * w / 2).applyQuaternion(h.q); put([h.lx + b.x, h.y + b.y, h.lz + b.z], [s[0] / 2, 0.12, l], turn); } return; }
    live.walls = new Map(); if (live.back) return; const { plan, gone } = live; let n = 0; for (let p = 0; p < live.n && n < 170; p++) { if (gone[p] || plan.size[p] < BIG) continue; const o = plan.box[p], turn = h.q.clone().multiply(o.q); this.middle(live, p, b); const c = new Vector3(...o.at).applyQuaternion(h.q).add(b); live.walls.set(p, put(c.toArray(), o.half.map((v) => Math.max(0.03, v * 0.85)), turn)); n++; }
  }
  // The same for whoever walks: what is left of the walls at knee height.
  walls(h) { const live = this.live.get(h); if (!live) return null; const out = [], { plan, gone } = live; if (live.back) return out; for (let p = 0; p < live.n; p++) { const I = plan.I, y = I.mid[p * 3 + 1], hy = I.half[p * 3 + 1]; if (gone[p] || y - hy > 1.5 || y + hy < 0.45 || plan.size[p] < 0.01) continue; this.middle(live, p, b); out.push({ x: b.x, z: b.z, hx: I.half[p * 3], hz: I.half[p * 3 + 2], yaw: h.yaw, y0: h.y + y - hy, y1: h.y + y + hy }); } return out; }
}
export { WOOD, CLAY, STRAW, ROCK };
