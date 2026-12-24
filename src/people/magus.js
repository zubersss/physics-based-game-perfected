// You. The left thumb walks and runs him, the camera rides behind his
// shoulder with some weight to it, and his hands do the casting.
import * as THREE from 'three/webgpu';
import { KIND } from '../sim/bits.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (dt, k) => 1 - Math.exp(-dt * k), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const WALK = 1.5, RUN = 5.0, BACK = 5.0, SIDE = 0.85, RISE = 1.78;

export class Magus {
  constructor(stage, map, people) {
    this.stage = stage; this.camera = stage.camera; this.map = map; this.people = people; this.me = people.add('magus', { seed: 0 }); this.camera.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.wind = [0, 0, 0]; this.focus = new THREE.Vector3(); this.kick = new THREE.Vector3(); this.kickV = new THREE.Vector3(); this.roll = 0; this.fly = 0; this.calm = 9; this.home();
  }
  async travel(wx, wz, yaw = 0, pitch = -0.05) { await this.map.travel(wx, wz, yaw); this.home({ x: wx, z: wz, yaw, pitch }); this.map.update(0, true); this.send(); }
  // Which way he looks, as the camera sees it.
  home(at = this.map.home) {
    const p = this.map.here(at.x, at.z); this.pos.set(p.x, this.map.land.height(p.x, p.z), p.z); this.vel.set(0, 0, 0); this.yaw = this.tYaw = at.yaw ?? 0; this.pitch = this.tPitch = at.pitch ?? -0.05; this.face = this.yaw + Math.PI; this.back = BACK; this.side = SIDE;
    const { pose } = this.me; pose.fresh = true; if (pose.cloth) pose.cloth.fresh = true; pose.x = this.pos.x; pose.y = this.pos.y; pose.z = this.pos.z; pose.yaw = this.face; pose.speed = 0; this.me.first = true; pose.update(0.001, this.ground, this.wind); this.focus.copy(this.pos); this.place(1);
  }
  // The ground under a foot, or the ice that has closed over the water.
  ground = (x, z) => { const h = this.map.land.height(x, z), ice = this.map.powers?.frozen.length ? this.map.powers.footing(x, z) : null; return ice !== null && ice > h ? ice : h; };
  // Somewhere else, at once.
  leap(x, z) { const { pose } = this.me; this.pos.set(x, this.ground(x, z), z); this.vel.set(0, 0, 0); pose.x = x; pose.y = this.pos.y; pose.z = z; pose.speed = 0; pose.fresh = true; if (pose.cloth) pose.cloth.fresh = true; this.me.first = true; }

  update(dt, input) {
    const { pos, vel, map } = this, { pose } = this.me; this.tYaw -= input.look.x * 0.0042; this.tPitch = clamp(this.tPitch - input.look.y * 0.0034, -1.15, 0.95); const k = ease(dt, 20); this.yaw += (this.tYaw - this.yaw) * k; this.pitch += (this.tPitch - this.pitch) * k;
    // --- walking -----------------------------------------------------------
    const push = Math.min(1, Math.hypot(input.x, input.y)), want = push < 0.62 ? push / 0.62 * WALK : WALK + (push - 0.62) / 0.38 * (RUN - WALK), s = Math.sin(this.yaw), c = Math.cos(this.yaw), nx = push ? input.x / push : 0, ny = push ? input.y / push : 0, slow = this.slow ?? 1, wade = clamp((map.land.level(pos.x, pos.z) - pos.y - 0.15) * 0.9, 0, 0.55), top = want * slow * (1 - wade);
    const wx = (c * nx + s * ny) * top, wz = (-s * nx + c * ny) * top, grip = ease(dt, push ? 5.5 : 8); vel.x += (wx - vel.x) * grip; vel.z += (wz - vel.z) * grip; const going = Math.hypot(vel.x, vel.z);
    const m = map.V.layout.size / 2 - 40, w = map.where(pos); pos.x += clamp(w.x + vel.x * dt, -m, m) - w.x; pos.z += clamp(w.z + vel.z * dt, -m, m) - w.z; map.solids?.push(pos, 0.32);
    // He turns toward where he is going; while casting, toward the spell.
    const aim = this.casting ? this.yaw + Math.PI : going > 0.25 ? Math.atan2(vel.x, vel.z) : this.face, by = turn(aim - this.face), step = clamp(by, -9 * dt, 9 * dt) * Math.min(1, 0.35 + Math.abs(by)); this.face += step;
    const h = this.ground(pos.x, pos.z); this.lift = Math.max(0, (this.lift ?? 0) + (this.rise ?? 0) * dt); pos.y += (h + this.lift - pos.y) * ease(dt, 13);
    pose.x = pos.x; pose.y = pos.y; pose.z = pos.z; pose.yaw = this.face; pose.speed += (going - pose.speed) * ease(dt, 10); pose.lean += (clamp(-step / Math.max(dt, 1e-3) * going * 0.012, -0.16, 0.16) - pose.lean) * ease(dt, 6);
    const lx = clamp(turn(this.yaw + Math.PI - this.face), -1.2, 1.2), ly = clamp(-this.pitch, -0.6, 0.6); pose.look[0] += (lx * (going > 0.3 && !this.casting ? 0.35 : 0.9) - pose.look[0]) * ease(dt, 7); pose.look[1] += (ly * 0.8 - pose.look[1]) * ease(dt, 7);
    map.wind.at(pos.x, pos.z, this.wind, 1.2); map.wind.body(pos.x, pos.y, pos.z, 0.42, vel.x, vel.z);
    pose.update(dt, this.ground, this.wind); this.place(dt);
    if (pose.fell) { const w = map.stream.surface(pos.x, pos.z), at = { x: pos.x, y: pos.y, z: pos.z }, deep = w !== null && w > pos.y + 0.05; this.stage.sound?.step(deep ? 'water' : map.land.crag(pos.x, pos.z) > 0.3 ? 'stone' : map.land.litter(pos.x, pos.z) > 0.25 ? 'leaves' : 'grass', Math.min(1, going / 5), at); if (deep) map.bits.toss(KIND.spray, Math.round(5 + going * 6), { x: pos.x, y: w + 0.03, z: pos.z, spread: 0.18, vx: vel.x * 0.4, vy: 0.9 + going * 0.35, vz: vel.z * 0.4, wild: 0.7, life: 0.7 }); pose.fell = 0; }
  }
  // The camera: behind the right shoulder, drawn in by trees, walls and hills.
  place(dt) {
    const { camera, pos, focus, kick, kickV } = this, first = dt >= 1, k = (n) => (first ? 1 : ease(dt, n)); focus.x += (pos.x - focus.x) * k(14); focus.z += (pos.z - focus.z) * k(14); focus.y += (pos.y - focus.y) * k(7);
    kickV.addScaledVector(kick, -150 * Math.min(dt, 0.033)).multiplyScalar(Math.exp(-dt * 11)); kick.addScaledVector(kickV, Math.min(dt, 0.033)); this.roll *= Math.exp(-dt * 7);
    const cy = Math.cos(this.pitch), dx = Math.sin(this.yaw) * cy, dy = -Math.sin(this.pitch), dz = Math.cos(this.yaw) * cy, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), ox = focus.x + rx * SIDE * 0.35, oy = focus.y + RISE, oz = focus.z + rz * SIDE * 0.35; let far = BACK * (1 - Math.max(0, this.pitch) * 0.35);
    // Walk out along the line and stop short of anything solid.
    for (let i = 1; i <= 10; i++) { const d = far * i / 10, x = ox + dx * d + rx * SIDE * 0.65 * i / 10, y = oy + dy * d, z = oz + dz * d + rz * SIDE * 0.65 * i / 10; if (y < this.ground(x, z) + 0.28 || this.map.solids?.hit(x, y, z, 0.16)) { far = Math.max(1.1, far * (i - 1) / 10); break; } }
    this.back += (far - this.back) * k(far < this.back ? 22 : 3); const d = this.back, q = d / BACK * 0.65 + 0.35; let y = oy + dy * d; const x = ox + dx * d + rx * SIDE * (q - 0.35), z = oz + dz * d + rz * SIDE * (q - 0.35); y = Math.max(y, this.ground(x, z) + 0.26);
    camera.position.set(x + kick.x, y + kick.y, z + kick.z); camera.rotation.set(this.pitch, this.yaw, this.roll); camera.updateMatrixWorld(); this.me.hidden = d < 0.9;
  }
  send() { this.map.light.track(this.pos.x, this.pos.y, this.pos.z); this.people.send(this.camera, this.map.frustum); }
  // A blow felt through the camera.
  jolt(power, x = 0, y = 1, z = 0) { this.kickV.x += x * power; this.kickV.y += y * power; this.kickV.z += z * power; this.roll += (Math.random() - 0.5) * power * 0.012; }
  shift(dx, dz) { for (const v of [this.pos, this.focus]) { v.x -= dx; v.z -= dz; } }
  // Where a hand is, for spells to start from.
  hand(S, out) { const { pose } = this.me, i = pose.B.at[`hand${S}`] * 3; return out.set(pose.p[i], pose.p[i + 1], pose.p[i + 2]); }
}
