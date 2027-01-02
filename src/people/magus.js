// You. The left thumb walks and runs him, the camera rides behind his
// shoulder with some weight to it, and his hands do the casting.
import * as THREE from 'three/webgpu';
import { KIND } from '../sim/bits.js';
import { spring } from './turns.js';
import { SLIM } from '../world/solids.js';
import { Footing } from './footing.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (dt, k) => 1 - Math.exp(-dt * k), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// How fast he goes, how briskly he picks up speed and stops, and how fast he turns.
const TRAIL = [['x', 14], ['z', 14], ['y', 7]], at = new THREE.Vector3();
const WALK = 1.6, RUN = 4.5, REAR = 2.4, GO = 9, STOP = 12, TURN = 8.5, BACK = 5.0, SIDE = 0.85, RISE = 1.78, SOAR = 11;

export class Magus {
  constructor(stage, map, people) {
    this.stage = stage; this.camera = stage.camera; this.map = map; this.people = people; this.me = people.add('magus', { seed: 0 }); this.camera.rotation.order = 'YXZ';
    this.pos = Object.assign(new THREE.Vector3(), { yV: 0 }); this.vel = new THREE.Vector3(); this.wind = [0, 0, 0]; this.focus = new THREE.Vector3(); this.led = new THREE.Vector3(); this.kick = new THREE.Vector3(); this.kickV = new THREE.Vector3(); this.drift = { x: 0, z: 0 }; this.fov = stage.camera.fov; this.wide = this.wideV = this.wideTo = 0; this.roll = 0; this.aloft = this.lift = this.liftV = 0; this.tremble = 0; this.feet = map.earth ? new Footing(this) : null; this.home();
  }
  async travel(wx, wz, yaw = 0, pitch = -0.05) { await this.map.travel(wx, wz, yaw); this.home({ x: wx, z: wz, yaw, pitch }); this.map.update(0, true); this.send(); }
  // Which way he looks, as the camera sees it.
  home(at = this.map.home) {
    const p = this.map.here(at.x, at.z); this.pos.set(p.x, this.map.land.height(p.x, p.z), p.z); this.vel.set(0, 0, 0); this.aloft = this.lift = this.liftV = 0; this.feet?.reset(); this.yaw = this.tYaw = at.yaw ?? 0; this.pitch = this.tPitch = at.pitch ?? -0.05; this.face = this.yaw + Math.PI; this.back = BACK; this.side = SIDE;
    const { pose } = this.me; pose.fresh = true; if (pose.cloth) pose.cloth.fresh = true; pose.x = this.pos.x; pose.y = this.pos.y; pose.z = this.pos.z; pose.yaw = this.face; pose.speed = 0; this.me.first = true; pose.update(0.001, this.ground, this.wind); this.focus.copy(this.pos); this.place(1);
  }
  // The ground under a foot, or the ice that has closed over the water.
  ground = (x, z) => { const h = this.map.land.height(x, z), P = this.map.powers, ice = P?.physics || P?.frozen.length ? P.footing(x, z) : null, top = P?.cutter?.pieces.length ? P.cutter.top(x, z, this.pos.y + 0.9) : null, g = ice !== null && ice > h ? ice : h; return top !== null && top > g ? top : g; };
  // Up in the air his feet find nothing.
  air = () => this.pos.y;
  // Somewhere else, at once.
  leap(x, z) { const { pose } = this.me; this.pos.y = 1e4; this.pos.set(x, this.ground(x, z), z); this.vel.set(0, 0, 0); this.feet?.reset(); pose.x = x; pose.y = this.pos.y; pose.z = z; pose.speed = 0; pose.fresh = true; if (pose.cloth) pose.cloth.fresh = true; this.me.first = true; }

  // Somewhere far off on the map, between two pictures. `whole`: he and the
  // view arrive exactly as they left, so that nothing is seen to change.
  hop(wx, wz, whole = false) {
    const { map, pos, me: { pose } } = this, from = map.where(pos), high = pos.y; map.hop(wx, wz); this.feet?.reset(); pos.y = 1e4; const p = map.here(wx, wz), y = this.ground(p.x, p.z) + this.lift, back = map.here(from.x, from.z), dx = p.x - back.x, dz = p.z - back.z, dy = y - high; pos.set(p.x, y, p.z); for (const v of [this.focus, this.led]) { v.x += dx; v.y += dy; v.z += dz; }
    if (whole) pose.carryTo(dx, dy, dz); else { pose.x = p.x; pose.y = y; pose.z = p.z; pose.speed = 0; pose.fresh = true; if (pose.cloth) pose.cloth.fresh = true; this.me.first = true; this.vel.set(0, 0, 0); } this.place(1 / 30);
  }

  update(dt, input) {
    const { pos, vel, map } = this, { pose } = this.me; this.tYaw -= input.look.x * 0.0042; this.tPitch = clamp(this.tPitch - input.look.y * 0.0034, -1.15, 0.95); const k = ease(dt, 20); this.yaw += (this.tYaw - this.yaw) * k; this.pitch += (this.tPitch - this.pitch) * k;
    // --- walking -----------------------------------------------------------
    const up = clamp(this.lift / 1.2, 0, 1), push = Math.min(1, Math.hypot(input.x, input.y)), want = up > 0.3 ? push * SOAR : push < 0.62 ? push / 0.62 * WALK : WALK + (push - 0.62) / 0.38 * (RUN - WALK), s = Math.sin(this.yaw), c = Math.cos(this.yaw), nx = push ? input.x / push : 0, ny = push ? input.y / push : 0, slow = (this.slow ?? 1) * (this.hurtPace ?? 1), wade = up > 0.3 ? 0 : clamp((map.land.level(pos.x, pos.z) - pos.y - 0.15) * 0.9, 0, 0.55), top = want * slow * (1 - wade);
    // --- which way he faces: where he is going; while casting, toward the spell,
    // his legs still going his way and his back turned between the two. Going
    // away from the spell he steps backward.
    const { casting } = this, course = push ? Math.atan2(c * nx + s * ny, -s * nx + c * ny) : this.course ?? this.face, spell = this.yaw + Math.PI; this.course = course; const aside = casting && push ? turn(course - spell) : 0; this.rear = Math.abs(aside) > (this.rear ? 1.5 : 2.0);
    const aim = casting ? (push ? spell + (this.rear ? turn(aside + Math.PI) : aside) : spell) : push ? course : this.face, fast = this.rear ? Math.min(top, REAR) : top;
    // --- speed: gathered and lost at a rate legs can manage ---------------------
    const wx = Math.sin(course) * fast, wz = Math.cos(course) * fast, ex = wx * !!push - vel.x, ez = wz * !!push - vel.z, el = Math.hypot(ex, ez), most = (push && vel.x * wx + vel.z * wz > -0.1 ? GO : STOP) * dt * (this.feet?.air ? 0.25 : 1), take = el > 1e-5 ? Math.min(1, Math.max(0, most / el), ease(dt, 14)) : 0, ax = ex * take, az = ez * take; vel.x += ax; vel.z += az; const going = Math.hypot(vel.x, vel.z);
    const m = map.V.layout.size / 2 - 40, w = map.where(pos), was = [pos.x, pos.z]; const { drift } = this; pos.x += clamp(w.x + (vel.x + drift.x) * dt, -m, m) - w.x; pos.z += clamp(w.z + (vel.z + drift.z) * dt, -m, m) - w.z; map.solids?.push(pos, 0.32); this.feet?.climb(was[0], was[1]);
    // Turning gathers and dies away too. Anything he runs into takes his speed.
    const by = turn(aim - this.face), body = { a: 0, v: this.spin ?? 0 }; spring(body, 'a', 'v', by, 0.075, dt); body.v = clamp(body.v, -TURN, TURN); this.spin = body.v; this.face = turn(this.face + clamp(body.a, -TURN * dt, TURN * dt));
    const real = Math.hypot(pos.x - was[0], pos.z - was[1]) / Math.max(dt, 1e-3); if (real < going * 0.8) { const f = clamp(real / Math.max(going, 1e-3) + 0.1, 0, 1); vel.x *= 1 - (1 - f) * ease(dt, 12); vel.z *= 1 - (1 - f) * ease(dt, 12); }
    const h = this.ground(pos.x, pos.z), falls = !!this.feet?.fall(dt, h); if (this.aloft || this.lift) { spring(this, 'lift', 'liftV', this.aloft, 0.34, dt); if (this.lift < 0.02 && !this.aloft) this.lift = this.liftV = 0; } if (!falls) spring(pos, 'y', 'yV', h + Math.max(0, this.lift), up > 0.3 ? 0.16 : 0.055, dt);
    pose.x = pos.x; pose.y = pos.y; pose.z = pos.z; pose.yaw = this.face; pose.back = this.rear; pose.speed += ((up > 0.3 || falls ? 0 : Math.min(going, real)) - pose.speed) * ease(dt, 22); const sf = Math.sin(this.face), cf = Math.cos(this.face), inv = 1 / Math.max(dt, 1e-3), fwd = (ax * sf + az * cf) * inv, side = (ax * cf - az * sf) * inv + (this.spin * going) * 0.6;
    this.tip ??= { l: 0, lV: 0, p: 0, pV: 0 }; spring(this.tip, 'l', 'lV', clamp(-side * 0.012, -0.17, 0.17), 0.11, dt); spring(this.tip, 'p', 'pV', clamp(fwd * 0.011, -0.13, 0.12) + up * (vel.x * sf + vel.z * cf) / SOAR * 0.55, up ? 0.22 : 0.10, dt); pose.lean = this.tip.l; pose.pitch = this.tip.p;
    const wring = casting ? clamp(turn(spell - this.face), -1.35, 1.35) : 0; this.wring ??= { a: 0, v: 0 }; spring(this.wring, 'a', 'v', wring, 0.07, dt); pose.twist = this.wring.a;
    const lx = clamp(turn(this.yaw + Math.PI - this.face - pose.twist), -1.2, 1.2), ly = clamp(-this.pitch, -0.6, 0.6); pose.look[0] += (lx * (going > 0.3 && !this.casting ? 0.35 : 0.9) - pose.look[0]) * ease(dt, 7); pose.look[1] += (ly * 0.8 - pose.look[1]) * ease(dt, 7);
    map.wind.at(pos.x, pos.z, this.wind, 1.2); if (up) this.wind[1] = Math.min(this.wind[1], 2.5) + 1.4 * up; map.wind.body(pos.x, pos.y, pos.z, 0.42, vel.x, vel.z);
    pose.update(dt, up > 0.05 || falls ? this.air : this.ground, this.wind); this.place(dt);
    if (pose.fell) { const w = map.stream.surface(pos.x, pos.z), at = { x: pos.x, y: pos.y, z: pos.z }, deep = w !== null && w > pos.y + 0.05; this.stage.sound?.step(deep ? 'water' : map.land.crag(pos.x, pos.z) > 0.3 ? 'stone' : map.land.litter(pos.x, pos.z) > 0.25 ? 'leaves' : 'grass', Math.min(1, going / 5), at); if (deep) map.bits.toss(KIND.spray, Math.round(5 + going * 6), { x: pos.x, y: w + 0.03, z: pos.z, spread: 0.18, vx: vel.x * 0.4, vy: 0.9 + going * 0.35, vz: vel.z * 0.4, wild: 0.7, life: 0.7 }); pose.fell = 0; }
  }
  // How far back the camera can go before a piece of cut rock is in its way.
  clear(eye, far) { const cut = this.map.powers?.cutter; if (!cut?.pieces.length) return far; const a = eye(0).clone(), d = eye(far).clone().sub(a), l = d.length(), t = cut.ray(a, d.multiplyScalar(1 / l), l + 0.35); return t === null ? far : Math.max(0.9, far * (t - 0.35) / l); }
  // What he stands on moves, and he with it.
  borne(dx, dy, dz) { const { camera } = this; for (const v of [this.pos, this.focus, this.led, camera.position]) { v.x += dx; v.y += dy; v.z += dz; } this.me.pose.carryTo(dx, dy, dz); if (this.feet) this.feet.was = null; camera.updateMatrixWorld(); }
  // The camera: behind the right shoulder. It goes round trunks as it passes
  // them, and is drawn in by walls, rocks and hills a little before they reach it.
  place(dt) {
    const { camera, pos, focus, led, kick, kickV } = this, first = dt >= 1; if (first) { led.copy(pos); focus.copy(pos); }
    // Trails him by the same distance however long or short each frame is.
    for (const [a, k] of TRAIL) { const v = (pos[a] - led[a]) / dt / k; focus[a] = pos[a] - v + (focus[a] - led[a] + v) * Math.exp(-k * dt); } led.copy(pos);
    kickV.addScaledVector(kick, -150 * Math.min(dt, 0.033)).multiplyScalar(Math.exp(-dt * 11)); kick.addScaledVector(kickV, Math.min(dt, 0.033)); this.roll *= Math.exp(-dt * 7);
    const cy = Math.cos(this.pitch), dx = Math.sin(this.yaw) * cy, dy = -Math.sin(this.pitch), dz = Math.cos(this.yaw) * cy, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), oy = focus.y + RISE, eye = (d) => { const s = SIDE * (d / BACK * 0.65 + 0.35); return at.set(focus.x + dx * d + rx * s, oy + dy * d, focus.z + dz * d + rz * s); }, reach = BACK * (1 - Math.max(0, this.pitch) * 0.35), full = this.clear(eye, reach);
    const { solids } = this.map, shut = (d, wide) => { eye(d); return at.y < this.ground(at.x, at.z) + 0.28 || !!solids?.hit(at.x, at.y, at.z, 0.18 + wide * d, true); };
    const room = (wide) => { for (let i = 1; i <= 10; i++) if (shut(full * i / 10, wide)) { let a = full * (i - 1) / 10, b = full * i / 10; for (let n = 0; n < 4; n++) { const m = (a + b) / 2; if (shut(m, wide)) b = m; else a = m; } return Math.max(1.1, a); } return full; };
    const soon = room(0.15); if (first) { this.back = soon; this.backV = this.aside = this.asideV = 0; } spring(this, 'back', 'backV', soon, soon < this.back ? (shut(this.back, 0) ? 0.09 : 0.14) : 0.3, dt); if (this.back < 1) { this.back = 1; this.backV = Math.max(0, this.backV); }
    let slip = 0; const d = this.back; eye(d); for (const o of solids?.posts ?? []) { if (o.r >= SLIM || at.y > o.y1 || at.y < o.y0) continue; const x = at.x - o.x, z = at.z - o.z, near = 1 - Math.abs(x * dx + z * dz) / 1.7; if (near <= 0) continue; const across = x * rx + z * rz, need = (o.r + 0.34) * near * near * (3 - 2 * near) - Math.abs(across); if (need > Math.abs(slip)) slip = across < 0 ? -need : need; }
    spring(this, 'aside', 'asideV', slip, 0.06, dt); at.x += rx * this.aside; at.z += rz * this.aside; at.y = Math.max(at.y, this.ground(at.x, at.z) + 0.26);
    // The view opens out or draws in as he is flung through space.
    if (this.wideTo || this.wide || this.wideV) { spring(this, 'wide', 'wideV', this.wideTo, 0.055, dt); if (!this.wideTo && Math.abs(this.wide) < 0.05) this.wide = this.wideV = 0; camera.fov = this.fov + this.wide; camera.updateProjectionMatrix(); }
    camera.position.copy(at).add(kick); camera.rotation.set(this.pitch, this.yaw, this.roll); if (this.tremble > 0) this.quiver(dt); camera.updateMatrixWorld(); this.me.hidden = d < 0.9;
  }
  send() { this.map.light.track(this.pos.x, this.pos.y, this.pos.z); this.people.send(this.camera, this.map.frustum); }
  // The ground itself shakes: as in Verdigris, by a strength from 0 to 1 that dies away in half a second.
  quiver(dt) { const k = this.tremble ** 2 * 0.24, t = (this.beat = ((this.beat ?? 0) + dt) % 1e4) * 31, { position: p, rotation: r } = this.camera; p.x += Math.sin(t) * k; p.y += Math.sin(t * 1.3 + 2) * k; p.z += Math.cos(t * 0.9) * k; r.z += Math.sin(t * 0.7) * k * 0.12; this.tremble = Math.max(0, this.tremble - dt * 1.8); }
  // A blow felt through the camera.
  jolt(power, x = 0, y = 1, z = 0) { this.kickV.x += x * power; this.kickV.y += y * power; this.kickV.z += z * power; this.roll += (Math.random() - 0.5) * power * 0.012; }
  shift(dx, dz) { for (const v of [this.pos, this.focus, this.led]) { v.x -= dx; v.z -= dz; } }
  // Where a hand is, for spells to start from.
  hand(S, out) { const { pose } = this.me, i = pose.B.at[`hand${S}`] * 3; return out.set(pose.p[i], pose.p[i + 1], pose.p[i + 2]); }
}
