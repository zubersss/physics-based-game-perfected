// The spatial cut in this world. blade.js and peaks.js know how a cut goes through the
// land and how what comes off it falls; they ask here for everything else: what time,
// weight and wind are at a place, and what there is to see, to hear and to feel.
//
// In here places are the map's own metres, as they are for the blade. Only what is
// drawn, and what the other powers are told, is in the scene's.
import * as THREE from 'three/webgpu';
import { KIND } from '../sim/bits.js';
import { STEP } from '../world/tile.js';
import { V3, clamp, rand } from './util.js';
import { Blade } from './blade.js';
import { Dust } from './dust.js';
import { Threads } from './threads.js';
import { Picture, scrap, skinOf } from './skin.js';
import { Voice } from './voice.js';

const W = 1024, M = W - 1, NEAR = 130, _p = V3(), _v = V3(), _m = new THREE.Matrix4();

export class Cutter {
  constructor(stage, map, powers) {
    const g = this.ground = map.ground, air = [0, 0, 0]; this.stage = stage; this.map = map; this.powers = powers; this.earth = map.earth; this.mobile = map.earth.mobile; this.frame = 0; this.clock = { t: 0 }; this.tasks = []; this.eye = V3(); this.focus = V3();
    this.group = new THREE.Group(); this.group.name = 'cut pieces'; stage.scene.add(this.group); this.material = skinOf(map.V, g); this.seen = new Map(); this.threads = new Threads(this.group, { most: this.mobile ? 3000 : 5000 }); this.clouds = new Dust(this.group, { most: this.mobile ? 480 : 1000 });
    this.voice = new Voice(stage.sound, (p) => { const e = stage.sound.ear, dx = p.x - g.ox - e.x, dy = p.y - e.y, dz = p.z - g.oz - e.z, d = Math.hypot(dx, dy, dz); return [d, (dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw)) / Math.max(d, 2)]; });
    // How time, weight and wind are at a place. `on`: one of them is not as it always is.
    this.fields = { get on() { return !!(powers.light || powers.twister || powers.slow || powers.frozen.length || powers.flow !== 1); }, pace: (p) => powers.pace(p.x - g.ox, p.z - g.oz) * Math.min(1, powers.flow), pull: (p, out) => { out.set(0, 0, 0); return powers.weight(p.x - g.ox, p.z - g.oz, p.y); }, wind: (p, out) => { map.wind.at(p.x - g.ox, p.z - g.oz, air, 2); return out.set(air[0], air[1], air[2]); } };
    this.blade = new Blade(this); stage.slit = stage.parted ??= { t: 9 }; this.under = null; this.beat = 0; this.stale = null; this.busy = false;
    // Soil that runs down after a cut belongs to that cut, so that it can be taken back with it.
    this.earth.changed = (rec, x, z, sum) => { const c = this.by(x, z); if (c) c.rec.push(rec); if (sum > 0.5) this.again(x - 6, z - 6, x + 6, z + 6); }; this.earth.onSlide = (x, h, z, o) => { this.dust(V3(x, h + 0.25, z), V3(o[0] * 0.9, 0.5, o[1] * 0.9), 1.5, 0.35 + rand() * 0.35); if (rand() < 0.3) this.sound('dig', V3(x, h, z), 0.25); };
  }
  get pieces() { return this.blade.blocks; }
  by(x, z) { let best = null, far = 1e9; for (const c of this.blade.cuts) { const d = Math.hypot(c.p.x - x, c.p.z - z) - (c.made[0]?.L ?? 40) - 30; if (d < far) { far = d; best = c; } } return far < 60 ? best : null; }

  // --- the stroke ------------------------------------------------------------------------
  // Where he is and where he looks from, on the map.
  look() { const { camera } = this.stage, { ground: g } = this, { pos } = this.powers.me; this.eye.set(camera.position.x + g.ox, camera.position.y, camera.position.z + g.oz); this.focus.set(pos.x + g.ox, pos.y, pos.z + g.oz); }
  // a and b: the directions from the eye to the two ends of the line. k: how large it was drawn, from 0 to 3.
  strike(a, b, k = 1) { this.look(); return this.blade.strike(this.eye.clone(), a.clone(), b.clone(), k, this.eye.distanceTo(this.focus) + 0.4); }
  flash(o, a, b) {
    const { show } = this.powers, { ox, oz } = this.ground, m = V3().addVectors(a, b).normalize(); this.sound('blade', o.clone().addScaledVector(m, 0.6), 1); this.shake(0.12); show.shine(0, o.x - ox + m.x * 7, o.y + m.y * 7, o.z - oz + m.z * 7, 16, [1.9, 1.3, 4.2], 0.3);
    for (let i = 0; i < 22; i++) { const e = a.clone().lerp(b, rand()).normalize(); this.threads.spark(o.clone().addScaledVector(e, 5 + rand() * 16), m.clone().multiplyScalar(5), 0.5 + rand() * 0.4); }
  }
  // What else it meets on its way. The land and its pieces the blade finds by itself.
  meets() {}
  one() { return 0; }
  felt() {}
  built(x, z, r) { const L = []; for (const h of this.ground.atlas.houses ?? []) { const [, , w = 6, l = 6] = this.ground.atlas.info?.houses?.[h.plan]?.size ?? []; if (Math.hypot(h.x - x, h.z - z) < r + 12) L.push([h.x, h.z, Math.max(w, l) * 0.6]); } return L; }

  // --- what it does to the land --------------------------------------------------------------
  // What grew and lay at each place, for the top of a piece.
  skin(E) { const { G, S } = this.ground; return (a, o, x, z) => { const i = Math.floor(x / STEP), j = Math.floor(z / STEP); if (E.loaded(i, j)) { const k = ((j & M) * W + (i & M)) * 4; a[o] = G[k] / 255; a[o + 1] = G[k + 1] / 255; a[o + 2] = G[k + 2] / 255; a[o + 3] = S[k + 3] / 255; } else { a[o] = 1; a[o + 1] = 0; a[o + 2] = 0.6; a[o + 3] = 0; } }; }
  // Grass, fallen leaves and what stands on the ground have to be looked through again here.
  again(x0, z0, x1, z1) { const s = this.stale; if (s) { s[0] = Math.min(s[0], x0); s[1] = Math.min(s[1], z0); s[2] = Math.max(s[2], x1); s[3] = Math.max(s[3], z1); } else this.stale = [x0, z0, x1, z1, 0.12]; }
  refresh(dt) { const s = this.stale; if (!s || (s[4] -= dt) > 0) return; this.stale = null; const { ox, oz } = this.ground, { grass, fallen } = this.map; for (const f of [grass.field, fallen.field]) f.mow(s[0] - ox - 2, s[1] - oz - 2, s[2] - ox + 2, s[3] - oz + 2); this.map.late = this.map.shade = true; this.relay(); }
  // What the body engine takes for the ground is laid out anew.
  relay() { const b = this.powers.bodies; b.x = 1e9; b.stale = true; }
  lowered(q) { const E = this.earth, net = Number.isInteger(q.x0) && q.on; if (net) this.again(E.X(q.x0), E.X(q.z0), E.X(q.x1), E.X(q.z1)); else this.again(q.x0, q.z0, q.x1, q.z1); }
  trenched(pts) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pts) { a = Math.min(a, p.x); b = Math.min(b, p.z); c = Math.max(c, p.x); d = Math.max(d, p.z); } this.again(a - 2, b - 2, c + 2, d + 2); }
  restored(c) { const r = (c.made[0]?.L ?? c.took[0]?.L ?? 40) * 0.6 + 12; this.again(c.p.x - r, c.p.z - r, c.p.x + r, c.p.z + r); }

  // --- pieces ----------------------------------------------------------------------------------
  draw(b) { this.seen.set(b, null); }
  undraw(b) { const q = this.seen.get(b); if (q) { this.group.remove(q.mesh); q.close(); } this.seen.delete(b); if (this.under === b) this.under = null; }
  hide() {} show() {}                                        // the picture follows `enabled`, see `place`
  place(b, all) {
    let q = this.seen.get(b); const on = b.enabled && !b.gone; if (!q) { if (!on) return; this.seen.set(b, q = new Picture(b, this.material)); this.group.add(q.mesh); } else if (q.mesh.visible !== on) { q.mesh.visible = on; b.moved = true; }
    if (!on || !(b.moved || all)) return; b.moved = false; q.place(b, this.ground.ox, this.ground.oz); if (b.p.distanceTo(this.focus) < NEAR + b.L) { this.stir = true; }
  }
  riders() { return []; }
  plough() {}
  // No piece closes over him: whoever stands in its way is carried out of it, and thrown.
  clear(b, g) {
    const { me } = this.powers, { ox, oz } = this.ground, c = g?.x ?? b.p, R = g?.R ?? b.L * 0.6, p = _p.set(me.pos.x + ox, me.pos.y + 1, me.pos.z + oz); if (me.lift > 1.5 || p.distanceTo(c) > R + 3 || !b.holds(p)) return;
    const u = _v.set(p.x - c.x, 0, p.z - c.z); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize(); for (let i = 0; i < 60 && b.holds(p); i++) p.addScaledVector(u, 2); p.addScaledVector(u, 1.5); p.y = Math.max(p.y - 1, this.earth.height(p.x, p.z) + 0.3);
    me.feet?.thrown(p.x - ox, p.y, p.z - oz, u.x * 9, 5, u.z * 9); for (let i = 0; i < 30; i++) this.threads.spark(V3(p.x, p.y + 1, p.z), V3(rand() - 0.5, rand() - 0.3, rand() - 0.5).multiplyScalar(9), 0.7, 0.7); this.sound('slip', p.clone(), 0.9);
  }
  // The air that a falling hill pushes out from under it.
  shove(p, r, power, k, g) {
    const { powers, ground: { ox, oz }, stage } = this, x = p.x - ox, z = p.z - oz, far = (g?.R ?? 20) * 0.8 + 3; for (const t of powers.bodies.things) { const dx = t.x - x, dy = t.y - p.y, dz = t.z - z, d = Math.hypot(dx, dy, dz); if (d > r || t === powers.held?.t) continue; const q = (1 - d / r) * power * Math.min(1, 9 / Math.sqrt(t.mass + 4)), l = Math.max(d, 1); powers.bodies.kick(t, dx / l * q, (dy / l * 0.6 + 0.5) * q, dz / l * q, 4); }
    powers.living(x, z, far, (q, d, throwing) => { const l = Math.max(d, 0.5); throwing((q.x - x) / l * (5 + 6 * k), 5, (q.z - z) / l * (5 + 6 * k)); }); powers.frighten(x, z, 140, 1); if (p.distanceTo(this.focus) < 200) stage.sound?.shake(k > 0.5 ? [60, 30, 120] : 40); this.map.wind.gust({ x, z, r: Math.min(r, 40), out: 6 + 10 * k, lift: 2 + 3 * k, life: 1.1, fade: 0.8 });
  }

  // --- what there is to see, to hear and to feel --------------------------------------------------
  dust(p, v, life, size, thick = false) { this.clouds.toss(p, v, life, size, thick, (this.map.biomes?.snow(p.x, p.z) ?? 0) > 0.6); }
  chips(p, n, r, speed, up, v) { this.map.bits.toss(KIND.chip, n, { x: p.x - this.ground.ox, y: p.y, z: p.z - this.ground.oz, spread: r, vx: v?.x ?? 0, vy: up, vz: v?.z ?? 0, wild: speed, life: 6 }, true); }
  splash(p, k) { this.map.splash?.(p.x - this.ground.ox, p.y, p.z - this.ground.oz, k); }
  shake(k) { const { me } = this.powers; me.tremble = Math.max(me.tremble ?? 0, k); }
  // `near`: what is as large as a hill is heard from no farther than 45 m off.
  sound(name, p, k, x, near = false) { if (near && p.distanceTo(this.eye) > 45) p = V3().subVectors(p, this.eye).setLength(45).add(this.eye); this.voice.play(name, p, k, x); }

  // --- every picture --------------------------------------------------------------------------------
  update(dt) {
    this.look(); this.frame++; this.clock.t += dt; const { flow } = this.powers, h = dt * Math.max(1, flow), was = this.stood(), jobs = this.tasks; this.tasks = []; for (const f of jobs) if (f(h)) this.tasks.push(f); this.blade.peaks.run(h); this.earth.tick(dt * flow); this.carry(was);
    this.refresh(dt); this.threads.update(this.clock.t); this.clouds.update(dt, this.fields, this.ground.ox, this.ground.oz); this.stir = false; for (const b of this.seen.keys()) this.place(b);
    // The shade of what moves near him is drawn again a few times each second.
    if (this.stir ? (this.beat = (this.beat + 1) % 3) === 0 : this.busy) this.map.shade = true; this.busy = this.stir;
  }
  // What he stands on takes him along.
  stood() { const { me } = this.powers, { pos } = me; this.under = null; if (!this.pieces.length || me.lift > 0.1 || me.feet?.air) return null; const y = this.top(pos.x, pos.z, pos.y + 0.6), b = this.topped; if (y === null || Math.abs(y - pos.y) > 0.4 || y < this.earth.height(this.focus.x, this.focus.z)) return null; this.under = b; return [b, b.m.clone()]; }
  carry(was) { if (!was) return; const [b, m] = was; if (b.gone || !b.enabled || !b.moved || b.m.equals(m)) return; const { me } = this.powers, { ox, oz } = this.ground, p = _p.set(me.pos.x + ox, me.pos.y, me.pos.z + oz).applyMatrix4(_m.copy(m).invert()).applyMatrix4(b.m); me.borne(p.x - ox - me.pos.x, p.y - me.pos.y, p.z - oz - me.pos.z); }
  // The top of whatever piece lies here, if it is no higher than `from`. In the scene's metres.
  top(x, z, from, out = null) { let best = null; const X = x + this.ground.ox, Z = z + this.ground.oz; this.topped = null; for (const b of this.pieces) { if (!b.enabled || b.gone) continue; const y = b.top(X, Z, from, out); if (y !== null && (best === null || y > best)) { best = y; this.topped = b; } } return best; }
  // Where a line meets a piece: how far along, or null.
  ray(o, d, max = 1e9, out = null) { let best = null; _v.set(o.x + this.ground.ox, o.y, o.z + this.ground.oz); const from = _v.clone(); for (const b of this.pieces) { if (!b.enabled || b.gone) continue; const s = b.geom.boundingSphere, c = _p.copy(s.center).applyMatrix4(b.m).sub(from), along = c.dot(d); if (along < -s.radius || along - s.radius > (best ?? max) || c.lengthSq() - along * along > s.radius * s.radius) continue; const t = b.ray(from, d, best ?? max, out); if (t !== null) best = t; } return best; }
  // Keeps a round thing of width r out of the steep sides of pieces. `p` is changed.
  push(p, r, heights = [0.5, 1.3]) { const { ox, oz } = this.ground; let met = false; for (const b of this.pieces) if (b.enabled && !b.gone) for (const h of heights) { _p.set(p.x + ox, p.y + h, p.z + oz); if (b.push(_p, r)) { p.x = _p.x - ox; p.z = _p.z - oz; met = true; } } return met; }

  // --- going back, and the end of it ------------------------------------------------------------------
  // Time runs back: the last cut he made comes together again, and after it the one before, for as long as it runs. As in Verdigris it does not matter where he stands, if it is within reach of the blade.
  mend() { const { cuts } = this.blade; if (cuts.some((c) => c.homing && !c.undone)) return 0; this.look(); for (let i = cuts.length - 1; i >= 0; i--) { const c = cuts[i], p = c.made.find((b) => b.enabled)?.p ?? c.p; if (c.undone || Math.min(c.p.distanceTo(this.focus), p.distanceTo(this.focus)) > 340) continue; c.homing = true; this.blade.home(c); return 1; } return 0; }
  // Near him the pieces are solid to everything loose as well.
  solid(bodies, me) { const { ox, oz } = this.ground, x = me.x + ox, z = me.z + oz; bodies.stand(this.pieces.filter((b) => b.enabled && !b.gone && Math.hypot(b.p.x - x, b.p.z - z) < 62 + b.L * 0.6), ox, oz); }
  undoAll() { for (const c of [...this.blade.cuts].reverse()) this.blade.undo(c); this.tasks.length = 0; this.blade.line.length = 0; this.threads.clear(); this.clouds.clear(); this.powers.me.tremble = 0; }
  // The scene's zero point has moved; on the map nothing has.
  shift() { for (const b of this.seen.keys()) this.place(b, true); }
  // Something of each kind, to make ready what it takes to draw them.
  rehearse() { const m = scrap(this.material); m.position.set(0, -60, 0); this.group.add(m); this.threads.mesh.visible = this.clouds.mesh.visible = true; this.clouds.geometry.instanceCount = 1; return () => { this.group.remove(m); m.geometry.dispose(); this.threads.mesh.visible = this.clouds.mesh.visible = false; this.clouds.geometry.instanceCount = 0; }; }
  close() { for (const b of [...this.seen.keys()]) this.undraw(b); this.earth.changed = this.earth.onSlide = null; this.stage.scene.remove(this.group); this.stage.slit = null; }
}
