// Who is on the roads to Rookhold. People flee there from Bellwick, Barleycross and
// Cinderwood: families with a handcart, somebody hurt whom another holds up, and those
// who have left everything and run. Far off a party is no more than a place on its road
// that moves on; as you come near it is made of people again, at the very place it has
// got to. And guards hold the gates and the roads before them: they face outward, go to
// meet the dead, and wave the others through.
import { Person, hash, turn, any } from './person.js';
import { Recorded } from './recorded.js';
import { cartParts, SIZE, SHAFT, HIGH, TRACK, WOOD } from '../world/cart.js';
import { KIND } from '../sim/bits.js';
import * as THREE from 'three/webgpu';

const clamp = (a, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, a)), len = Math.hypot, NEAR = 125, FAR = 170, MOST = 3, MAN = ['smith', 'miller'], WOMAN = ['maid', 'maid', 'granny'], ease = (dt, k) => 1 - Math.exp(-dt * k), v = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
// What Rookhold's guards wear over their own clothes: madder red and steel.
const TABARD = [0.36, 0.045, 0.035], STEEL = [0.34, 0.37, 0.41], DARK = [0.055, 0.055, 0.065];

// A line of places with the way along it.
class Route {
  constructor(r) { Object.assign(this, r); this.at = [0]; for (let i = 1; i < r.line.length; i++) this.at.push(this.at[i - 1] + len(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1])); this.long = this.at[this.at.length - 1]; }
  // The place `s` metres along, and which way it goes there, round the corners.
  place(s, out = {}) { const { at, line } = this; let a = 0, b = at.length - 1; s = clamp(s, 0, this.long - 0.01); while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= s) a = m; else b = m; } const k = (s - at[a]) / (at[b] - at[a]); out.x = line[a][0] + (line[b][0] - line[a][0]) * k; out.z = line[a][1] + (line[b][1] - line[a][1]) * k; const e = 3.5, way = (i) => Math.atan2(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]), y = way(a), near = Math.min(0.5, e / (at[b] - at[a])); out.yaw = k < near && a > 0 ? y + turn(way(a - 1) - y) * 0.5 * (1 - k / near) : k > 1 - near && b < line.length - 1 ? y + turn(way(b) - y) * 0.5 * (1 - (1 - k) / near) : y; return out; }
}

// The handcart. It follows whoever has hold of its shafts as a cart does: the axle runs after them.
class Cart {
  constructor(road, luck, x, z, yaw) {
    const { map } = road.home; this.road = road; this.map = map; this.s = map.places.lay(cartParts(luck), SIZE, WOOD); this.x = x - Math.sin(yaw) * SHAFT[2]; this.z = z - Math.cos(yaw) * SHAFT[2]; this.yaw = yaw; this.pitch = 0; this.roll = 0; this.turned = 0; this.by = null; this.y = map.land.height(this.x, this.z); this.box = { x: this.x, z: this.z, c: 1, s: 0, hx: 0.62, hz: 0.95, y0: 0, y1: 0, of: this }; map.solids.moving.add(this.box); road.home.horde.wide.moving.add(this.box); this.set(1);
  }
  get broken() { const live = this.map.powers.ruin.live.get(this.s); return !!live && live.count > 0; }
  // A place on the cart, in the world.
  point(x, y, z, out) { v.set(x, y, z).applyQuaternion(this.s.q); out.x = this.x + v.x; out.y = this.y + v.y; out.z = this.z + v.z; return out; }
  set(k) {
    const { land, ground } = this.map, s = Math.sin(this.yaw), c = Math.cos(this.yaw), l = land.height(this.x - c * TRACK, this.z + s * TRACK), r = land.height(this.x + c * TRACK, this.z - s * TRACK), y = (l + r) / 2, before = land.height(this.x + s * SHAFT[2], this.z + c * SHAFT[2]); this.y += (y - this.y) * k; this.roll += (Math.atan2(r - l, 2 * TRACK) - this.roll) * k;
    const lie = this.by ? Math.atan2(y - before, SHAFT[2]) : 0.36 + Math.atan2(y - before, SHAFT[2]); this.pitch += (lie - this.pitch) * k * (this.by ? 1 : 0.35); const S = this.s; S.q.setFromAxisAngle(Y, this.yaw).multiply(q1.setFromAxisAngle(X, this.pitch)).multiply(q2.setFromAxisAngle(Z, this.roll));
    S.x = this.x + ground.ox; S.y = this.y; S.z = this.z + ground.oz; this.map.places.put(S); Object.assign(this.box, { x: this.x, z: this.z, c, s, y0: this.y - 1, y1: this.y + 1.05 });
  }
  update(dt) {
    const { powers, places, bits } = this.map; if (this.broken) { if (!this.lost) { this.lost = true; if (this.by) { this.by.cart = null; this.by = null; } this.map.solids.moving.delete(this.box); this.road.home.horde.wide.moving.delete(this.box); } return; } if (!this.by && this.rest > 2) return; this.rest = this.by ? 0 : (this.rest ?? 0) + dt; const p = this.by, x0 = this.x, z0 = this.z;
    if (p) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), hx = p.x + s * 0.02, hz = p.z + c * 0.02, dx = hx - this.x, dz = hz - this.z, d = len(dx, dz) || 1; this.x += dx / d * (d - SHAFT[2]); this.z += dz / d * (d - SHAFT[2]); this.yaw = Math.atan2(dx, dz); } this.set(ease(dt, 12));
    // The wheels turn with the way they have gone.
    const on = (this.x - x0) * Math.sin(this.yaw) + (this.z - z0) * Math.cos(this.yaw); this.turned += on / HIGH; const C = this.road.home.stage.camera.position, near = len(this.x - C.x, this.z - C.z); if (near < 34 && !powers.ruin.live.has(this.s)) powers.ruin.open(this.s); else if (near > 48 && powers.ruin.live.has(this.s)) powers.ruin.forget(powers.ruin.live.get(this.s)); const live = powers.ruin.live.get(this.s); if (live && p) { q1.setFromAxisAngle(X, this.turned); for (const w of [1, 2]) places.pieces.put(live.slot, w, 0, 0, 0, q1.x, q1.y, q1.z, q1.w); }
    if (Math.abs(on) > 0.004 && near < 26 && (this.creak = (this.creak ?? 0) - Math.abs(on)) < 0) { this.creak = 0.75 + Math.random() * 0.9; this.road.home.stage.sound?.play(['wood1', 'wood2', 'tap'], { at: { x: this.x, y: this.y + 0.4, z: this.z }, gain: 0.10, rate: 0.55 + Math.random() * 0.3, reach: 9 }); } void bits;
  }
  close() { this.map.solids.moving.delete(this.box); this.road.home.horde.wide.moving.delete(this.box); const r = this.map.powers.ruin, live = r.live.get(this.s); if (live) r.forget(live); this.map.places.lift(this.s); }
}

// Somebody on the road. What they are at is decided by their party or their post; being
// blown over, frightened, struck and talking is as it is with everybody else.
class Walker extends Person {
  constructor(folk, town, who, n, x, z, yaw) { super(folk, town, who, n, null); if (!this.it) return; this.x = x; this.z = z; this.y = folk.ground(x, z); this.yaw = yaw; this.pose.recorded = this.rec = new Recorded(folk.horde.lib, 0); this.rec.free = true; this.hp = 1; this.shy = 1e9; this.tired = hash(this.seed + 21); }
  choose() {} begin() {} take() { return false; }
  get busy() { return this.off || !!this.loop; }
  scare(x, z, power = 1) { if (!this.guard) this.fear = Math.min(1.5, this.fear + power * 0.7); this.from = [x, z]; this.party?.alarm(x, z, this); }
  hide(x, z) { this.scare(x, z, 0.5); }
  lying(dt, far, back) { super.lying(dt, far, back); if (!this.fallen) { this.pose.recorded = this.rec; this.rec.k = 0; this.hp = this.guard ? 2 : 0.6; } }
  // The hands go to two places, or hang free.
  hands(dt, l, r) { const { reach } = this.rec; [l, r].forEach((p, i) => { const q = reach[i]; q.k += ((p ? 1 : 0) - q.k) * ease(dt, 7); if (p) { q.x = p.x; q.y = p.y; q.z = p.z; } }); this.pose.grip.L = l ? 'fist' : this.it.tools.length > 1 ? 'fist' : 'rest'; if (!this.it.tools.length) this.pose.grip.R = r ? 'fist' : 'rest'; }
  update(dt, me, far) {
    const { folk, pose } = this, { map } = folk; dt *= folk.pace(this.x, this.z); if (dt < 1e-4) return; if (this.loop) return this.loop(dt, far); const h = map.land.height(this.x, this.z);
    map.wind.at(this.x, this.z, this.wind, 1.2); const blow = len(this.wind[0], this.wind[2]); if (blow > 9 && !this.off) { const k = (blow - 9) * 0.55 * dt; this.vx += this.wind[0] / blow * k * 6; this.vz += this.wind[2] / blow * k * 6; if (blow > 17) this.shove(this.wind[0] * 0.10, 2.2, this.wind[2] * 0.10); }
    if (this.off) { this.letGo(); return this.tumble(dt, h); } const drag = Math.exp(-dt * 5); this.vx *= drag; this.vz *= drag; this.x += this.vx * dt; this.z += this.vz * dt; this.fear = Math.max(0, this.fear - dt * 0.05); this.awe -= dt; const dm = len(me.x - this.x, me.z - this.z);
    let [want, face, look] = this.go(dt, me, dm); if (this.awe > 0 && !this.fear && !this.foe) { look = this.gaze; if (this.guard) { want = 0; face = Math.atan2(look[0] - this.x, look[1] - this.z); } } this.move(dt, want, face, me, dm); if (this.cart) { const k = clamp(1 - Math.abs(turn(this.yaw - this.cart.yaw)) * 0.5); this.speed *= 1 - (1 - k) * dt * 4; }
    const s = this.cart?.box; if (dm < 60) { if (s) folk.horde.wide.moving.delete(s); (dm < 20 ? map.solids : folk.horde.wide).push(this, 0.28); if (s) folk.horde.wide.moving.add(s); } this.watch(dt, look ?? (dm < 7 ? [me.x, me.z] : null), dm); this.y += (h - this.y) * ease(dt, 13); this.show(dt, far, h);
  }
  letGo() { if (this.cart) { this.cart.by = null; this.cart = null; } }
}

// Where to head for, to get to a place when a cart or a barricade stands between: a corner of it, the one that is least out of the way.
function round(p, x, z, boxes, not = null) {
  for (const b of boxes) {
    if (b === not || Math.abs(b.x - p.x) > 12 || Math.abs(b.z - p.z) > 12) continue; const loc = (X, Z) => [(X - b.x) * b.c - (Z - b.z) * b.s, (X - b.x) * b.s + (Z - b.z) * b.c], A = loc(p.x, p.z), B = loc(x, z), hits = (P, Q, r) => { let lo = 0, hi = 1; for (const [o, d, h] of [[P[0], Q[0] - P[0], b.hx + r], [P[1], Q[1] - P[1], b.hz + r]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) return false; continue; } const m = (-h - o) / d, n = (h - o) / d; lo = Math.max(lo, Math.min(m, n)); hi = Math.min(hi, Math.max(m, n)); } return lo < hi; };
    if (!hits(A, B, 0.27)) continue; let best = null, least = 1e9; for (const s of [-1, 1]) for (const t of [-1, 1]) { const C = [s * (b.hx + 0.6), t * (b.hz + 0.6)], near = len(C[0] - A[0], C[1] - A[1]); if (near < 0.35 || hits(A, C, 0.2)) continue; const l = near + len(C[0] - B[0], C[1] - B[1]); if (l < least) { least = l; best = C; } } if (best) return [b.x + best[0] * b.c + best[1] * b.s, b.z - best[0] * b.s + best[1] * b.c];
  }
  return [x, z];
}

// Those who go together. `s` is how far along their road the first of them is.
class Party {
  constructor(road, route, n) { this.road = road; this.route = route; this.n = n; this.people = []; this.cart = null; this.fresh(((n + hash(n * 3.7 + route.long)) / route.flow) * route.long); }
  // Another party sets out.
  fresh(s = 0) { const r = hash(this.n * 9.1 + (this.turns = (this.turns ?? 0) + 1) * 3.3 + this.route.long); this.seed = r; this.s = s; this.kind = r < 0.45 ? 'cart' : r < 0.70 ? 'hurt' : 'run'; this.pace = { cart: 1.02, hurt: 0.62, run: 2.9 }[this.kind] * (0.92 + hash(r * 71) * 0.16); this.breath = 0; this.fear = 0; this.side = 0; this.aside = 0; this.late = 0; this.without = false; }
  roster() {
    const h = (k) => hash(this.seed * 97 + k * 5.3), man = MAN[Math.floor(h(1) * 2)], woman = WOMAN[Math.floor(h(2) * 3)]; if (this.kind === 'cart') return [{ who: man, back: 0, aside: 0, cart: true }, { who: woman, back: 0.9, aside: 1.25 }, ...(h(3) > 0.35 ? [{ who: 'child', back: 0.1, aside: 1.5, by: 1 }] : []), ...(h(4) > 0.4 ? [{ who: h(5) > 0.5 ? 'elder' : 'granny', back: 2.9, aside: -0.35 }] : [])];
    if (this.kind === 'hurt') return [{ who: man, back: 0, aside: 0, hurt: true }, { who: h(3) > 0.5 ? 'maid' : MAN[Math.floor(h(6) * 2)], back: 0.05, aside: 0.50, holds: 0 }, ...(h(4) > 0.55 ? [{ who: 'child', back: 1.5, aside: 0.2 }] : [])]; return [{ who: man, back: 0, aside: 0.3 }, { who: 'maid', back: 1.3, aside: -0.6 }, ...(h(4) > 0.5 ? [{ who: MAN[Math.floor(h(7) * 2)], back: 2.6, aside: 0.5 }] : []), ...(h(8) > 0.6 ? [{ who: 'child', back: 1.9, aside: 0.2 }] : [])];
  }
  wake() {
    const { road, route } = this, { home: folk } = road, { ground } = folk.map, list = this.roster(); if (folk.people.free.length < list.length + 30) return; this.awake = true; for (const [i, r] of list.entries()) { const o = route.place(this.s - r.back), c = Math.cos(o.yaw), s = Math.sin(o.yaw), p = new Walker(folk, road.town, r.who, this.n * 40 + this.turns * 9 + i, o.x + c * -r.aside - ground.ox, o.z + s * r.aside - ground.oz, o.yaw); if (!p.it) continue; Object.assign(p, { party: this, slot: r, go: (...a) => this.lead(p, ...a) }); this.people.push(p); }
    const first = this.people[0]; if (list[0].cart && first?.slot.cart && !this.without) { this.cart = new Cart(road, this.seed * 7.7 % 1, first.x, first.z, first.yaw); this.cart.by = first; first.cart = this.cart; this.pusher = null; } for (const p of this.people) if (p.slot.hurt) { p.rec.free = false; p.rec.k = 1; p.rec.play('drag', { at: Math.random(), rate: 0.9 }); }
  }
  sleep() { for (const p of this.people) this.road.home.people.remove(p.it); this.people = []; this.cart?.close(); this.cart = null; this.awake = false; }
  // Something has frightened one of them: they all know.
  alarm(x, z, who) { const d = len(who.x - x, who.z - z); this.fear = Math.max(this.fear, 1); this.from = [x, z]; if (this.cart?.by && d < 11 && Math.random() < 0.34) { this.cart.by.letGo(); this.without = true; this.pace = 2.4; } if (Math.random() < 0.3) any(this.people)?.say('fright'); }
  // A trunk across the way, or anything as big: on which side they pass it.
  blocked(s, side) { const { map } = this.road.home, { ox, oz } = map.ground, o = {}; for (let d = 1.5; d < 9; d += 1.2) { this.route.place(s + d, o); const c = Math.cos(o.yaw), n = Math.sin(o.yaw), x = o.x - c * side - ox, z = o.z + n * side - oz; if (map.land.level(x, z) > map.land.height(x, z) + 0.1 && !map.ground.atlas.onBridge?.(x, z)) { if (side) return true; } for (const b of map.solids.posts) if (len(b.x - x, b.z - z) < b.r + 0.7) return true; for (const t of map.powers.bodies.things) { if (t.size < 0.14 || (t.mass ?? 0) < 30) continue; const half = t.tree ? 3.2 * (t.size / 0.3) : t.size, u = v.set(0, 1, 0).applyQuaternion(t.q), f = clamp(((x - t.x) * u.x + (z - t.z) * u.z) / (u.x * u.x + u.z * u.z || 1), -half, half); if (len(t.x + u.x * f - x, t.z + u.z * f - z) < 1.1 && t.y < map.land.height(x, z) + 2) return true; } } return false; }
  // Where one of them should be, and how fast they go to it.
  lead(p, dt, me) {
    const { route, slot } = { route: this.route, slot: p.slot }, { ox, oz } = this.road.home.map.ground, run = this.fear > 0.15, loose = this.without && slot.cart, thin = this.cart && !slot.cart ? 1 - clamp((Math.abs(this.s - 2 - route.gate) - 4) / 5) : 0, o = route.place(this.s - slot.back * (run && !this.cart ? 1.4 : 1) - thin * (2.9 - Math.min(slot.back, 1.6)), (p.o ??= {})), c = Math.cos(o.yaw), s = Math.sin(o.yaw), a = slot.aside * (1 - 0.6 * thin) + this.aside +      /* through the gate they go behind the cart */ (loose ? 0.4 : 0); let tx = o.x - c * a - ox, tz = o.z + s * a - oz, dx = tx - p.x, dz = tz - p.z; const d = len(dx, dz), on = dx * s + dz * c; p.gap = on;
    if (p.slot.hurt) { const { rec } = p; rec.k = Math.min(1, rec.k + dt * 2); rec.rate = clamp(0.95 + on * 0.25, 0.5, 1.5); rec.step(dt); const S = Math.sin(p.yaw), C = Math.cos(p.yaw), L = p.pose.B.leg; p.x += (S * rec.ahead + C * rec.side) * L; p.z += (C * rec.ahead - S * rec.side) * L; rec.lean = 0.12; p.hands(dt, null, null); return [0, d > 0.3 ? Math.atan2(dx, dz) : o.yaw, null]; }
    if (p.slot.holds !== undefined) { const f = this.people[p.slot.holds]; if (f && !f.off && !f.loop && len(f.x - p.x, f.z - p.z) < 1.3) { const q = f.pose.p, B = f.pose.B.at, h = B.armR * 3, e = B.spine * 3, C = Math.cos(f.yaw), S = Math.sin(f.yaw); tx = f.x - C * 0.48; tz = f.z + S * 0.48; p.hands(dt, { x: q[h] + S * 0.10, y: q[h + 1] - 0.06, z: q[h + 2] + C * 0.10 }, { x: q[e] - S * 0.12, y: q[e + 1] + 0.10, z: q[e + 2] - C * 0.12 }); const ex = tx - p.x, ez = tz - p.z, k = ease(dt, 5); p.x += ex * k; p.z += ez * k; return [len(ex, ez) * 5 * k / Math.max(dt, 1e-3) * 0.2 + this.now * 0.9, f.yaw, null]; } p.hands(dt, null, null); }
    if (p.cart) { const l = p.cart.point(SHAFT[0], SHAFT[1], SHAFT[2] - 0.02, (p.l ??= {})), r = p.cart.point(-SHAFT[0], SHAFT[1], SHAFT[2] - 0.02, (p.r ??= {})); p.hands(dt, l, r); } else p.hands(dt, null, null);
    const [hx, hz] = p.cart || d < 1 ? [tx, tz] : round(p, tx, tz, this.road.home.map.solids.moving, this.cart?.by ? this.cart.box : null), turns = hx !== tx || hz !== tz; if (turns) { dx = hx - p.x; dz = hz - p.z; }
    const top = run ? 3.9 : this.kind === 'run' || this.without ? 3.4 : 1.9, want = d < 0.12 ? 0 : clamp(this.now + on * 0.9 + (d - Math.abs(on)) * 0.3, 0, p.who === 'child' ? top + 0.3 : top), face = this.now < 0.1 && d < 0.5 ? o.yaw : turns ? Math.atan2(dx, dz) : Math.atan2(dx + s * 2.2, dz + c * 2.2), back = run && p.from && p.tired > 0.5 && Math.sin(this.road.t * 1.3 + p.seed) > 0.75 ? p.from : null; if (this.now < 0.1 && this.breath < 0 && d < 1) return [0, o.yaw, null]; return [want, face, back];
  }
  update(dt, me) {
    const { route, road } = this, { home: folk } = road, { ox, oz } = folk.map.ground, { bodies, ruin } = folk.map.powers; void ruin; void bodies; const o = route.place(this.s, (this.o ??= {})), d = len(o.x - ox - me.x, o.z - oz - me.z); this.d = d;
    if (!this.awake) { this.s += this.pace * dt * (this.kind === 'run' ? 0.7 : 1); if (this.s >= route.long - 6) this.fresh(); if (d < NEAR && road.awake < MOST && folk.map.ground.has(o.x - ox, o.z - oz)) this.wake(); return; }
    if (d > FAR || !folk.map.ground.has(o.x - ox, o.z - oz)) return this.sleep(); this.fear = Math.max(0, this.fear - dt * 0.06); const standing = this.people.filter((p) => !p.off && !p.fallen && !p.loop); let lag = 0; for (const p of standing) lag = Math.max(lag, Math.min(p.gap ?? 0, 14)); const down = this.people.some((p) => p.fallen || p.off);
    // Those who run stop for breath now and then; nobody is left behind, unless the dead are at their heels.
    this.breath += dt; if (this.kind === 'run' && this.fear < 0.1) { if (this.breath > 13 + this.seed * 9) this.breath = -5 - this.seed * 4; } else if (this.breath < 0) this.breath = 0; let now = (this.breath < 0 ? 0 : this.fear > 0.15 ? (this.cart ? 1.7 : 3.5) : this.pace) * (this.fear > 0.15 && !this.cart?.by ? clamp(2.6 - lag * 0.2, 0, 1) : clamp(1.5 - lag * 0.45, 0, 1)); if (down && this.fear < 0.4) now = 0;
    // Round what lies in the way.
    if ((this.look = (this.look ?? 0) - dt) < 0) { this.look = 0.5; let best = 0; if (this.blocked(this.s, 0)) { best = null; for (const k of [2, -2, 3.5, -3.5, 5, -5, 7, -7, 9, -9]) if (!this.blocked(this.s, k)) { best = k; break; } } this.stuck = best === null; this.side = best ?? this.side; } if (this.stuck) now = 0; this.aside += clamp(this.side - this.aside, -dt * 0.9, dt * 0.9); this.now = (this.now ?? now) + (now - (this.now ?? now)) * ease(dt, 2.5); this.s += this.now * dt;
    if (this.s > route.long - 3) { if (this.people.every((p) => !folk.map.frustum.intersectsSphere(p.it.ball) || p.near > 60)) { this.sleep(); this.fresh(); } else this.s = route.long - 3; } this.cart?.update(dt); if ((this.talk = (this.talk ?? 4) - dt) < 0) { this.talk = 7 + Math.random() * 9; any(this.people)?.say(this.fear > 0.3 ? 'fright' : 'road'); }
  }
}

// One of the guards. He has a place, and a way he faces.
class Guard {
  constructor(post, n) { Object.assign(this, post); this.n = n; this.p = null; this.hurt = 0; this.away = 0; }
  wake(road) {
    const { home: folk } = road, { ground } = folk.map; if (folk.people.free.length < 34) return; const p = new Walker(folk, road.town, MAN[this.n % 2], 9000 + this.n, this.x - ground.ox, this.z - ground.oz, this.yaw); if (!p.it) return; p.guard = true; p.hp = 2; p.go = (...a) => this.act(p, ...a); this.p = p; const d = folk.people.dyes.image.data, at = p.it.row * 64, set = (k, c) => { for (let i = 0; i < 3; i++) d[at + k * 4 + i] = c[i] * (0.9 + hash(this.n + k) * 0.2); }; set(2, STEEL); set(3, DARK); set(8, TABARD); set(9, STEEL); for (const k of [6, 7]) set(k, [0.07, 0.05, 0.04]); folk.people.dyes.needsUpdate = true; folk.people.give(p.it, this.n % 4 === 3 ? 'axe' : 'spear'); p.pose.grip.R = 'fist';
  }
  sleep(road) { if (!this.p) return; road.home.people.remove(this.p.it); this.p = null; }
  // The nearest of the dead he has to deal with.
  seek(p, horde) { let best = null, near = 21; for (const b of horde.all) { if (b.state === 'sleep' || b.state === 'buried' || b.state === 'broken' || b.gone) continue; const d = len(b.x - p.x, b.z - p.z), home = len(b.x - this.lx, b.z - this.lz); if (home < 26 && d < near) { near = d; best = b; } } return best; }
  act(p, dt, me, dm) {
    const { folk } = p, { horde } = folk, { ground } = folk.map; this.lx = this.x - ground.ox; this.lz = this.z - ground.oz; if (!p.it.tools.length && !p.off) { folk.people.give(p.it, this.n % 4 === 3 ? 'axe' : 'spear'); p.pose.grip.R = 'fist'; } const spear = p.it.tools[0]?.name === 'spear'; if ((this.think = (this.think ?? 0) - dt) < 0) { this.think = 0.3; p.foe = this.seek(p, horde); } this.rest = (this.rest ?? 0) - dt; const b = p.foe, home = len(this.lx - p.x, this.lz - p.z); p.hands(dt, null, null);
    if (p.it.tools[0]) p.it.tools[0].level += ((b && len(b.x - p.x, b.z - p.z) < 9 ? 1 : 0) - p.it.tools[0].level || 0) * ease(dt, 5);
    // The blow lands a moment after it is begun.
    if (this.blow > 0 && (this.blow -= dt) <= 0 && b && !b.off) { const dx = b.x - p.x, dz = b.z - p.z, d = len(dx, dz) || 1; if (d < (spear ? 3.1 : 2.3)) { const hard = b.hp < 0.5 ? 1.5 : 1; b.hp -= spear ? 0.34 : 0.40; b.shove(dx / d * 4.2 * hard, 1.6 * hard, dz / d * 4.2 * hard); folk.map.bits.toss(KIND.dust, 5, { x: b.x, y: b.y + 1.1, z: b.z, spread: 0.2, vy: 0.4, wild: 1, life: 0.9 }); horde.voices.play('thud', 0.7, 1, { x: b.x, y: b.y + 1, z: b.z }); if (b.hp <= 0) horde.slain = (horde.slain ?? 0) + 1; } }
    if (b) { const dx = b.x - p.x, dz = b.z - p.z, d = len(dx, dz), way = d > 3 ? round(p, b.x, b.z, folk.map.solids.moving) : [b.x, b.z], face = Math.atan2(way[0] - p.x, way[1] - p.z), hit = spear ? 2.3 : 1.6; if (d < hit + 0.3) { if (this.rest < 0 && !p.pose.act) { this.rest = 1.25 + Math.random() * 0.5; if (spear) { p.pose.play('push', { rate: 1.5, from: 0.25, fade: 0.1, out: 0.25, legs: true }); this.blow = 0.36; } else { p.pose.play('hew', { rate: 1.15, fade: 0.1, out: 0.25, legs: true }); this.blow = 0.55; } if (Math.random() < 0.3) p.say('guard'); } return [d < hit * 0.55 ? 0 : d > hit ? 1.2 : 0, face, [b.x, b.z]]; } return [home < 15 || d < 7 ? (d > 8 ? 2.9 : 1.8) : 0, face, [b.x, b.z]]; }
    if (home > 0.5) { const [x, z] = round(p, this.lx, this.lz, folk.map.solids.moving); return [home > 6 ? 2.2 : clamp(home * 0.9, 0.5, 1.4), Math.atan2(x - p.x, z - p.z), null]; }
    // Those by the lane wave the travellers on.
    if (this.usher) { let near = 7.5, who = null; for (const o of folk.road.folk) if (!o.guard) { const d = len(o.x - p.x, o.z - p.z); if (d < near) { near = d; who = o; } } if (who) { if ((this.wave = (this.wave ?? 0) - dt) < 0) { this.wave = 5 + Math.random() * 4; p.pose.play('usher', { legs: true, fade: 0.25, out: 0.4 }); if (Math.random() < 0.6) p.say('usher'); } return [0, this.yaw + clamp(turn(Math.atan2(who.x - p.x, who.z - p.z) - this.yaw), -0.7, 0.7), [who.x, who.z]]; } } void me; void dm; return [0, this.yaw, null];
  }
}

export class Road {
  constructor(folk) {
    const { map } = folk, list = map.V.layout.routes ?? []; this.home = folk; this.folk = []; this.t = 0; this.tick = 0; this.routes = list.map((r) => new Route(r)); this.parties = []; this.guards = []; this.heaps = []; this.posts = []; this.awake = 0;
    // To the people of the road a town is only a name: everywhere is open to them.
    this.town = { seed: 71.3, lx: 0, lz: 0, hour: 'day', shaken: 0, spots: {}, folk: [], paths: { near: (x, z) => [x, z], find: (x, z, a, b) => [[a, b]], clear: () => true, within: () => false, isOpen: () => true }, roam: (p) => ({ x: p.x, z: p.z, yaw: null }), undo() {} };
    for (const r of this.routes) { for (let i = 0; i < r.flow; i++) this.parties.push(new Party(this, r, i)); this.post(r); } this.folk.length = 0;
  }
  // Who stands where: two before the gate, two within it who keep the lane; and a roadblock farther out, with room left to pass.
  post(r) {
    const put = (s, aside, back = false, usher = false) => { const o = r.place(s), c = Math.cos(o.yaw), n = Math.sin(o.yaw); this.guards.push(new Guard({ x: o.x - c * aside, z: o.z + n * aside, yaw: o.yaw + (back ? Math.PI : 0), usher }, this.guards.length)); }, heap = (s, aside, yaw, list) => { const o = r.place(s), c = Math.cos(o.yaw), n = Math.sin(o.yaw); this.heaps.push({ x: o.x - c * aside, z: o.z + n * aside, yaw: o.yaw + yaw, list, s: null }); };
    const stop = (s, n = 3) => { put(s - 2.2, 2.9, true); put(s - 1.4, -3.6, true); if (n > 2) put(s + 5, 2.6, true, true); heap(s, 3.4, 0.08, BLOCK[0]); heap(s + 0.6, -3.5, -0.10, BLOCK[1]); this.posts.push({ r, s, wait: 9 + 20 * hash(s) }); }; put(r.gate - 7, 3.4, true); put(r.gate - 7.5, -3.4, true); put(r.gate + 7, 2.5, true, true); for (const s of r.posts) stop(s); if (r.bridge) { stop(r.bridge - 16); put(r.bridge + 14, 2.8, true, true); }
  }
  update(dt, me) {
    const { home: folk } = this, { map } = folk, { ground, frustum } = map, C = folk.stage.camera.position; if (!folk.horde) return; this.tick++; this.t += dt; this.awake = this.parties.reduce((n, p) => n + (p.awake ? 1 : 0), 0); for (const p of this.parties) p.update(dt, me); this.raid(dt, me);
    if (this.tick % 12 === 1) { for (const g of this.guards) { const d = len(g.x - ground.ox - me.x, g.z - ground.oz - me.z), has = ground.has(g.x - ground.ox, g.z - ground.oz); if (!g.p && d < 105 && has) g.wake(this); else if (g.p && (d > 140 || !has)) g.sleep(this); } for (const h of this.heaps) { const d = len(h.x - ground.ox - me.x, h.z - ground.oz - me.z); if (!h.s && d < 115 && ground.has(h.x - ground.ox, h.z - ground.oz)) { h.s = map.places.lay(h.list, SIZE, WOOD); Object.assign(h.s, { x: h.x, z: h.z, y: map.land.height(h.x - ground.ox, h.z - ground.oz) }); h.s.q.setFromAxisAngle(Y, h.yaw); map.places.put(h.s); h.box = { x: h.x - ground.ox, z: h.z - ground.oz, c: Math.cos(h.yaw), s: Math.sin(h.yaw), hx: 1.15, hz: 0.45, y0: h.s.y - 1, y1: h.s.y + 0.9, of: h }; map.solids.moving.add(h.box); folk.horde.wide.moving.add(h.box); } else if (h.s && d > 150) this.clearHeap(h); else if (h.s && h.box && map.powers.ruin.live.get(h.s)?.count > 1) { map.solids.moving.delete(h.box); folk.horde.wide.moving.delete(h.box); h.box = null; } } }
    this.folk = [...this.parties.flatMap((p) => p.people), ...this.guards.flatMap((g) => (g.p ? [g.p] : []))]; for (const p of this.folk) { const d = p.near = len(p.x - C.x, p.z - C.z), seen = frustum.intersectsSphere(p.it.ball); p.pose.light = d > 20 || !seen; p.nap = (p.nap ?? 0) + dt; if (!seen && d > 26 && !p.off && (this.tick + Math.floor(p.seed)) % 3) continue; const n = p.nap; p.nap = 0; p.update(n, me, d > 90 ? 4 : d > 55 ? 3 : d > 32 ? 2 : 0); }
  }
  // A roadblock is there because they come. While you are within sight of one, every minute or so a few of
  // the dead come up the road or over the fields to it, more of them the nearer it lies to the Pall.
  raid(dt, me) {
    const { home: { horde, map } } = this, { ground, land } = map; if (!horde.on || horde.fate?.over) return; for (const p of this.posts) {
      const o = p.r.place(p.s, (p.o ??= {})), x = o.x - ground.ox, z = o.z - ground.oz; if (len(x - me.x, z - me.z) > 85) continue; if (horde.all.some((b) => b.near < 110 && b.state !== 'sleep' && b.state !== 'broken' && len(b.x - x, b.z - z) < 30)) continue; if ((p.wait -= dt) > 0) continue; p.wait = 35 + Math.random() * 35; const many = 1 + Math.floor(Math.random() * (1.9 + 2 * land.pall(x, z)) + horde.night * 0.6);
      for (let i = 0; i < many; i++) for (let n = 0; n < 8; n++) { const d = 25 + Math.random() * 14, a = o.yaw + Math.PI + (Math.random() - 0.5) * 1.9, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (!ground.has(X, Z) || len(X - me.x, Z - me.z) < 26 || !horde.open(X, Z) || (n < 6 && len(X - me.x, Z - me.z) < 60 && !horde.hidden(X, Z))) continue; const b = horde.make(Math.random() < 0.3 ? 'husk' : 'walker', X, Z, a + Math.PI, 'still'); if (b) { b.goalX = x; b.goalZ = z; b.march = true; b.lair = [x, z]; b.set('roam'); this.raids = (this.raids ?? 0) + 1; } break; }
    }
  }
  clearHeap(h) { const { map, horde } = this.home, r = map.powers.ruin, live = r.live.get(h.s); if (live) r.forget(live); map.places.lift(h.s); map.solids.moving.delete(h.box); horde?.wide.moving.delete(h.box); h.s = h.box = null; }
  alarm(x, z, reach, power) { for (const p of this.folk) { if (p.off) continue; const d = len(p.x - x, p.z - z); if (d < reach) p.scare(x, z, power * (1.2 - d / reach)); else if (d < reach * 2 + 14 && p.awe < -9) { p.awe = 2 + Math.random() * 2; p.gaze = [x, z]; } } }
  shift(dx, dz) { for (const p of this.folk) { p.shift(dx, dz); if (p.from) p.from = [p.from[0] - dx, p.from[1] - dz]; } for (const p of this.parties) if (p.cart) { p.cart.x -= dx; p.cart.z -= dz; } for (const h of this.heaps) if (h.box) { h.box.x -= dx; h.box.z -= dz; } }
  close() { for (const p of this.parties) if (p.awake) p.sleep(); for (const g of this.guards) g.sleep(this); for (const h of this.heaps) if (h.s) this.clearHeap(h); this.folk = []; }
}
// What they have thrown across the road: crates, barrels, a table on its side.
const BLOCK = [[{ kind: 4, x: -0.62, y: 0, z: 0, yaw: 0.06 }, { kind: 4, x: 0.62, y: 0, z: 0.05, yaw: -0.09 }, { kind: 4, x: 0.02, y: 0.46, z: 0, yaw: 0.12 }, { kind: 0, x: 1.55, y: 0, z: 0.1, yaw: 0.5 }, { kind: 6, x: 0.45, y: 0.92, z: 0, yaw: 0.3, scale: 1 }], [{ kind: 21, x: -1.0, y: 0, z: 0, yaw: 0.3 }, { kind: 0, x: -0.18, y: 0, z: 0.08, yaw: 1.2 }, { kind: 9, x: 0.95, y: 0.36, z: 0, yaw: 0, roll: 0, lean: 1.5 }, { kind: 21, x: -0.6, y: 0.90, z: 0.02, yaw: 0.9, scale: 0.72 }]];
