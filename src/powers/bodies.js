// Big loose things: beams, wall panels, trunks, boulders, barrels. A rigid
// body engine moves these and nothing else; everything smaller is worked out
// more cheaply elsewhere. The engine only knows the 90 m around the player.
import { Quaternion, Vector3 } from 'three/webgpu';

// Who runs into whom: thatch passes through thatch, everything else meets.
const group = (is, meets) => (is << 16) | meets, STILL = group(1, 15), HARD = group(2, 15), SOFT = group(4, 11), YOU = group(8, 6);
const CELLS = 60, SPAN = 90, MOST = 180, v = new Vector3(), q = new Quaternion();
let R = null;

export class Bodies {
  constructor(map, fields) { this.map = map; this.fields = fields; this.things = []; this.fixed = new Set(); this.floor = null; this.homes = new Map(); this.posts = new Map(); this.rocks = new Map(); this.x = 1e9; this.z = 0; this.stale = true; this.left = 0; this.me = null; this.world = null; this.awake = 0; }
  async open() {
    R ??= await import('@dimforge/rapier3d-simd-compat').then(async (m) => { await m.init(); return m; }); if (this.closed) return;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = 1 / 60; this.world.numSolverIterations = 2; this.rock = this.world.createRigidBody(R.RigidBodyDesc.fixed()); this.me = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0)); this.world.createCollider(R.ColliderDesc.capsule(0.55, 0.34).setFriction(0.3).setCollisionGroups(YOU), this.me);
    // The engine's code is only made ready the first time it runs, so it runs once here rather than under the first blow.
    const far = -400, heap = Array.from({ length: 40 }, (_, i) => { const b = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation((i % 4) * 0.4, far + 0.3 + i * 0.16, (i % 3) * 0.4)); this.world.createCollider(i % 5 ? R.ColliderDesc.cuboid(0.3, 0.1, 0.2) : R.ColliderDesc.convexHull(new Float32Array([0, 0, 0, 0.3, 0, 0, 0, 0.3, 0, 0, 0, 0.3])), b); return b; }), pan = this.world.createCollider(R.ColliderDesc.heightfield(4, 4, new Float32Array(25), { x: 20, y: 1, z: 20 }).setTranslation(0, far, 0), this.rock); for (let i = 0; i < 45; i++) this.world.step(); for (const b of heap) this.world.removeRigidBody(b); this.world.removeCollider(pan, false);
  }
  close() { this.closed = true; this.sheets?.reset(); this.stasis?.held.clear(); this.world?.free(); this.world = null; }
  iceTile(x, y, z) {
    const slab = R.ColliderDesc.cuboid(0.5, 0.015, 0.5).setTranslation(x, y - 0.015, z);
    return this.world.createCollider(slab.setFriction(0.09).setCollisionGroups(STILL), this.rock);
  }
  get full() { return this.things.length >= MOST; }

  // What stands still: trunks, big stones, houses as far as they still stand; and the ground, which only changes when you walk on.
  // With nothing loose it is laid out bit by bit, a millisecond a frame.
  settle(x, z) { for (const _ of this.lay(x, z)); this.laying = null; }
  *lay(x, z) {
    const { world, rock, map, fixed } = this; for (const c of fixed) world.removeCollider(c, false); fixed.clear(); this.stale = false;
    if (!this.floor || Math.hypot(x - this.x, z - this.z) > 18) { this.x = x; this.z = z; const H = new Float32Array((CELLS + 1) ** 2), step = SPAN / CELLS; for (let i = 0; i <= CELLS; i++) { for (let j = 0; j <= CELLS; j++) H[j + i * (CELLS + 1)] = map.ground.height(x - SPAN / 2 + i * step, z - SPAN / 2 + j * step); yield; } if (this.floor) world.removeCollider(this.floor, false); this.floor = world.createCollider(R.ColliderDesc.heightfield(CELLS, CELLS, H, { x: SPAN, y: 1, z: SPAN }).setTranslation(x, 0, z).setFriction(0.9).setCollisionGroups(STILL), rock); } else { x = this.x; z = this.z; }
    const put = (d) => { const c = world.createCollider(d.setCollisionGroups(STILL), rock); fixed.add(c); return c; }, near = (a, b, r = 40) => Math.abs(a - x) < r && Math.abs(b - z) < r;
    yield; this.posts.clear(); for (const p of map.trees.plants) if (p.picture && near(p.x, p.z) && !p.hidden) this.post(p); yield;
    for (const c of map.stones.cells.values()) if (near(c.cx - map.ground.ox, c.cz - map.ground.oz, 48)) for (const s of c.stones) { const r = map.stones.size(s); if (r > 0.4) put(R.ColliderDesc.ball(r * 0.72).setTranslation(s.x - map.ground.ox, s.y, s.z - map.ground.oz)); }
    this.homes.clear(); for (const h of map.places.homes) if (near(h.lx, h.lz, 46)) { yield; this.wall(h); }
    for (const c of map.places.cliffs) if (near(c.lx, c.lz, 60)) { const s = map.V.layout.info.cliff[c.kind].size; put(R.ColliderDesc.cuboid(s[0] * c.scale * 0.4, s[2] * c.scale * 0.46, s[1] * c.scale * 0.3).setTranslation(c.lx, c.y + s[2] * c.scale * 0.46, c.lz).setRotation(q.setFromAxisAngle(v.set(0, 1, 0), c.yaw))); }
  }
  // The standing parts of one house, put in afresh.
  wall(h) { const old = this.homes.get(h); if (old) for (const c of old) if (this.fixed.delete(c)) this.world.removeCollider(c, false); const list = []; this.homes.set(h, list); this.house?.(h, (at, half, turn) => { const c = this.world.createCollider(R.ColliderDesc.cuboid(...half).setTranslation(...at).setRotation(turn).setFriction(0.8).setCollisionGroups(STILL), this.rock); this.fixed.add(c); list.push(c); this.impacts?.wall(c, h); return c; }); }
  // All of it laid out before play begins.
  // The engine makes parts of itself ready only when they are first needed, so
  // it is taken through what play will ask: moving house, and something falling.
  ready({ x, z }) {
    const { world, map } = this; if (!world) return;
    for (let i = 0; i < 8; i++) { this.stale = true; this.settle(x + (i % 2 ? 20 : 0), z); const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x + 3, map.ground.height(x + 3, z) + 0.6, z)); world.createCollider(R.ColliderDesc.cuboid(0.3, 0.3, 0.3), b); for (let k = 0; k < 6; k++) world.step(); world.removeRigidBody(b); world.step(); }
    for (let i = 0; i < 4; i++) { this.settle(x, z); for (let k = 0; k < 3; k++) world.step(); }      // and laid anew on the spot, as after something has changed
  }
  // One trunk, as high as it still stands; and what is left of it once it has been cut.
  post(p) { const s = p.t.scale, h = p.cut ? p.cut[1] * s * 0.5 : 2.2 * s, r = p.t.kind === 'spread' ? 0.85 * s : 0.09 * s, c = this.world.createCollider(R.ColliderDesc.cylinder(h, r).setTranslation(p.x, p.y + h, p.z).setFriction(0.8).setCollisionGroups(STILL), this.rock); this.fixed.add(c); this.posts.set(p, c); this.impacts?.post(c, p); }
  trunk(p) { if (!this.world) return; const c = this.posts.get(p); if (c) { this.unfix(c); this.posts.delete(p); } if (!p.hidden && this.floor && Math.abs(p.x - this.x) < 40 && Math.abs(p.z - this.z) < 40) this.post(p); }
  // One standing piece has gone; the rest stays as it is.
  unfix(c) { if (this.fixed.delete(c)) this.world.removeCollider(c, true); }

  // The pieces cut out of the land (cut/cutter.js), wherever they lie or slide: as solid as the ground, and led by their own laws.
  stand(list, ox, oz) {
    const { world, rocks } = this; for (const [b, t] of rocks) if (!list.includes(b)) { world.removeRigidBody(t); rocks.delete(b); }
    for (const b of list) { const at = { x: b.p.x - ox, y: b.p.y, z: b.p.z - oz }; let t = rocks.get(b); if (t) { t.setNextKinematicTranslation(at); t.setNextKinematicRotation(b.q); continue; } t = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z).setRotation(b.q)); for (const s of b.solids) { const d = R.ColliderDesc.convexHull(Float32Array.from(s.pts.flatMap((p) => [p.x, p.y, p.z]))); if (d) world.createCollider(d.setFriction(0.8).setCollisionGroups(STILL), t); } rocks.set(b, t); }
  }

  // A thing: where it is, how it is turned, and the shapes it is made of, in
  // its own axes. `density` in kilos a cubic metre.
  add({ x, y, z, turn = null, shapes, density = 600, vx = 0, vy = 0, vz = 0, spin = 0, friction = 0.75, bounce = 0.08, drag = 0.05, soft = false, ...more }) {
    if (!this.world) return null; if (this.full) { const old = this.things.find((t) => t.still > 3 && !t.keep) ?? null; if (!old) return null; this.remove(old); old.rest?.(); }
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(turn ?? { x: 0, y: 0, z: 0, w: 1 }).setLinvel(vx, vy, vz).setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin }).setLinearDamping(drag).setAngularDamping(0.25));
    for (const s of shapes) { const d = s.box ? R.ColliderDesc.cuboid(...s.box) : s.ball ? R.ColliderDesc.ball(s.ball) : s.rod ? R.ColliderDesc.capsule(s.rod[0], s.rod[1]) : R.ColliderDesc.convexHull(s.hull); if (!d) continue; if (s.at) d.setTranslation(...s.at); if (s.q) d.setRotation(s.q); this.world.createCollider(d.setDensity(density * (s.dense ?? 1)).setFriction(friction).setRestitution(bounce).setCollisionGroups(soft ? SOFT : HARD), body); }
    const t = { body, x, y, z, q: new Quaternion().copy(turn ?? { x: 0, y: 0, z: 0, w: 1 }), vx, vy, vz, pace: 1, heavy: 1, still: 0, age: 0, hits: 0, mass: body.mass(), size: 0.5, ...more }; this.things.push(t); return t;
  }
  remove(t) { const i = this.things.indexOf(t); if (i < 0) return; this.things.splice(i, 1); this.stasis?.held.delete(t); this.world.removeRigidBody(t.body); t.body = null; }
  // Some spells run before the physics step. Capture the first one too.
  suspended(t, pace = this.fields.pace(t.x, t.z)) {
    return this.stasis.sync(t, pace, this.map.powers, R.RigidBodyType.Fixed);
  }
  // A sudden change of speed.
  kick(t, vx, vy, vz, spin = 0) {
    const held = this.stasis && this.suspended(t);
    if (held) { t.still = 0; return held.kick(vx, vy, vz, spin); }
    const b = t.body, l = b.linvel(), a = b.angvel(), k = t.pace, r = () => (Math.random() - 0.5) * spin * k; b.setLinvel({ x: l.x + vx * k, y: l.y + vy * k, z: l.z + vz * k }, true); if (spin) b.setAngvel({ x: a.x + r(), y: a.y + r(), z: a.z + r() }, true); t.still = 0; }
  // Draws a thing toward a speed; `k` from 0 to 1 is how firmly.
  steer(t, vx, vy, vz, k, calm = 0) {
    const held = this.stasis && this.suspended(t);
    if (held) { t.still = 0; return held.steer(vx, vy, vz, k, calm); }
    const b = t.body, l = b.linvel(), p = t.pace; b.setLinvel({ x: l.x + (vx * p - l.x) * k, y: l.y + (vy * p - l.y) * k, z: l.z + (vz * p - l.z) * k }, true); if (calm) { const a = b.angvel(); b.setAngvel({ x: a.x * (1 - calm), y: a.y * (1 - calm), z: a.z * (1 - calm) }, true); } t.still = 0; }
  move(t, x, y, z) { t.body.setTranslation({ x, y, z }, true); t.x = x; t.y = y; t.z = z; }

  update(dt, me) {
    const { world, things } = this; if (!world) return;
    this.sheets?.prepare(dt);
    // With nothing loose, the still world is kept ready all the same, a moment after each change.
    if (!things.length) { const far = Math.hypot(me.x - this.x, me.z - this.z) > 18; if (this.stale || far) { this.idle = (this.idle ?? 0) + dt; if (this.idle > 0.7) { this.idle = 0; this.laying = this.lay(me.x, me.z); } } if (this.laying) { const until = performance.now() + 1; while (performance.now() < until) if (this.laying.next().done) { this.laying = null; world.step(); break; } } return; }
    if (this.laying) this.settle(this.x, this.z); if (this.stale || Math.hypot(me.x - this.x, me.z - this.z) > 18) this.settle(me.x, me.z); this.me.setNextKinematicTranslation({ x: me.x, y: me.y + 0.92, z: me.z });
    this.map.powers?.cutter?.solid(this, me);
    // Where time runs slowly a thing keeps its path and only takes longer over it.
    for (const t of things) {
      const k = this.fields.pace(t.x, t.z);
      if (this.stasis && this.suspended(t, k)) continue;
      const w = this.fields.weight(t.x, t.z, t.y) * (t.lift ?? 1); if (k !== t.pace) { const f = k / t.pace, l = t.body.linvel(), a = t.body.angvel(); t.body.setLinvel({ x: l.x * f, y: l.y * f, z: l.z * f }, true); t.body.setAngvel({ x: a.x * f, y: a.y * f, z: a.z * f }, true); t.pace = k; t.body.wakeUp(); } const g = w * k * k; if (g !== t.heavy) { t.body.setGravityScale(g, true); t.heavy = g; t.body.wakeUp(); } else if (g < 0.5) t.body.wakeUp();      // hanging in the air is not lying still
      // Water bears wood up and slows everything.
      const s = this.map.stream.surface(t.x, t.z);
      if (s === null && this.sheets?.immerse(t, dt)) continue;
      if (s !== null && t.y < s + 0.1) { const l = t.body.linvel(), deep = Math.min(1, (s + 0.1 - t.y) / Math.max(0.2, t.size)), f = this.map.stream.current(t.x, t.z); if (!t.wet && l.y < -1.5) { const p = Math.min(4, t.size * 3); this.map.stream.drop(t.x, t.z, 0.5 + t.size, -2.2, 0.9); this.map.splash?.(t.x, s, t.z, p); } t.wet = true; const up = t.floats ? 19 : 5; t.body.setLinvel({ x: l.x + (f[0] - l.x) * deep * 0.08, y: l.y * (1 - deep * 0.12) + up * deep * dt, z: l.z + (f[1] - l.z) * deep * 0.08 }, true); } else t.wet = false;
    }
    this.left = Math.min(0.05, this.left + dt); const crowd = things.length > 30, h = crowd ? 1 / 30 : 1 / 60; world.timestep = h; while (this.left >= h * 0.98) { world.step(); this.impacts?.collect(h); this.left -= h; }
    this.awake = 0;
    for (const t of things) {
      if (this.stasis?.held.has(t)) continue;
      t.age += dt; if (t.body.isSleeping()) { t.still += dt; t.moved = false; continue; } this.awake++; t.moved = true; const p = t.body.translation(), r = t.body.rotation(), l = t.body.linvel(), k = 1 / t.pace, dv = Math.hypot(l.x * k - t.vx, l.y * k - t.vy + 9.81 * t.heavy * k * k * dt, l.z * k - t.vz); t.x = p.x; t.y = p.y; t.z = p.z; t.q.set(r.x, r.y, r.z, r.w); if (dv > 1.3 && t.age > 0.07) t.hit?.(dv, l); t.vx = l.x * k; t.vy = l.y * k; t.vz = l.z * k; const fast = Math.hypot(l.x, l.y, l.z); t.still = fast < 0.08 ? t.still + dt : 0;
      // Past the edge of the ground the engine knows, or once pressed through it, it comes to rest on the real ground.
      const g = this.map.ground.height(p.x, p.z), off = Math.max(Math.abs(p.x - this.x), Math.abs(p.z - this.z)) > SPAN / 2 - 1; if (p.y < (off ? g + t.size * 0.6 : g - 1)) { this.move(t, p.x, g + t.size * (off ? 0.6 : 1), p.z); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); if (off) { t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); t.body.sleep(); } }
    }
    for (const t of [...things]) if (t.gone || Math.hypot(t.x - me.x, t.z - me.z) > 85) { this.remove(t); t.rest?.(); }
  }
  shift(dx, dz) { this.laying = null; this.x = 1e9; this.stale = true; for (const t of this.rocks.values()) this.world.removeRigidBody(t); this.rocks.clear(); for (const t of this.things) { t.x -= dx; t.z -= dz; t.body.setTranslation({ x: t.x, y: t.y, z: t.z }, false); } }
}
