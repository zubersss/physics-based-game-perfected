// The wind. Slow gusts cross the whole valley; on top of them lies a square of
// live air around the player that the powers push about. Air piles up where it
// is pushed and spreads as a front you can watch run through the grass. The
// grass answers as a field of springs. A third square remembers what the
// weather and the powers have left behind: wet, frost, bare ground, scorch.
import * as THREE from 'three/webgpu';
import { Loop, uniform, uniformArray, vec2, vec3, vec4, float, sin, dot, exp, max, mix, smoothstep, length, clamp } from 'three/tsl';
import { Field } from './field.js';
import { lens, useMarks } from '../world/light.js';

export const GUSTS = 8, BODIES = 14, PAINTS = 8;
const four = (n) => { const a = Array.from({ length: n }, () => new THREE.Vector4()); return { list: a, node: uniformArray(a, 'vec4') }; };

export class Wind {
  constructor(stage, ground) {
    this.stage = stage; this.ground = ground; this.time = uniform(0); this.was = uniform(0); this.dt = uniform(1 / 30); this.dir = uniform(new THREE.Vector2(0.86, 0.51)); this.speed = uniform(1.7); this.rain = uniform(0); this.slow = uniform(new THREE.Vector4(0, 0, 0, 1)); this.heft = uniform(new THREE.Vector4(0, 0, 0, 1)); this.gusts = []; this.queue = []; this.bodies = [];
    this.g0 = four(GUSTS); this.g1 = four(GUSTS); this.g2 = four(GUSTS); this.b0 = four(BODIES); this.b1 = four(BODIES); this.p0 = four(PAINTS); this.p1 = four(PAINTS); this.nGust = uniform(0, 'int'); this.nBody = uniform(0, 'int'); this.nPaint = uniform(0, 'int');
    this.air = new Field(stage, { name: 'air', size: 128, n: 256 }); this.bend = new Field(stage, { name: 'bend', size: 128, n: 256 }); this.marks = new Field(stage, { name: 'marks', size: 128, n: 256 }); useMarks(this.marks);
    this.rules();
  }
  // Inside a bubble of slowed time everything here takes longer: x, z, how wide, and the pace.
  slowAt(xz) { return mix(this.slow.w, 1, smoothstep(this.slow.z.mul(0.9), this.slow.z, length(xz.sub(this.slow.xy)))); }
  // And how much things weigh where gravity has been changed.
  heftAt(xz) { return mix(this.heft.w, 1, smoothstep(this.heft.z.mul(0.9), this.heft.z, length(xz.sub(this.heft.xy)))); }
  // The gusts that roam the valley, as the graphics chip sees them ...
  roam(xz, t = this.time) {
    const q = xz.add(lens.origin).sub(this.dir.mul(t.mul(5.2))), a = sin(q.x.mul(0.071).add(sin(q.y.mul(0.053).add(0.6)).mul(1.7))).mul(sin(q.y.mul(0.083).add(sin(q.x.mul(0.047)).mul(1.3)))), b = sin(q.x.mul(0.23).add(sin(q.y.mul(0.19)).mul(2))).mul(sin(q.y.mul(0.27).add(sin(q.x.mul(0.21)).mul(1.5))));
    return this.dir.mul(this.speed.mul(smoothstep(-0.25, 0.8, a.mul(0.62).add(b.mul(0.38))).mul(1.7).add(0.3)));
  }
  // ... and the same ones for the processor, with whatever the powers are blowing.
  at(x, z, out = [0, 0, 0], y = 0) {
    const t = this.time.value * 5.2, d = this.dir.value, qx = x + this.ground.ox - d.x * t, qz = z + this.ground.oz - d.y * t, a = Math.sin(qx * 0.071 + Math.sin(qz * 0.053 + 0.6) * 1.7) * Math.sin(qz * 0.083 + Math.sin(qx * 0.047) * 1.3), b = Math.sin(qx * 0.23 + Math.sin(qz * 0.19) * 2) * Math.sin(qz * 0.27 + Math.sin(qx * 0.21) * 1.5);
    const e = Math.min(1, Math.max(0, (a * 0.62 + b * 0.38 + 0.25) / 1.05)), s = this.speed.value * (e * e * (3 - 2 * e) * 1.7 + 0.3); out[0] = d.x * s; out[1] = 0; out[2] = d.y * s;
    for (const g of this.gusts) { const dx = x - g.x, dz = z - g.z, r = g.r * 1.35, w = Math.exp(-(dx * dx + dz * dz) / (r * r)) * g.now; if (w < 0.01) continue; out[0] += (g.vx - dz / g.r * g.swirl + dx / g.r * g.out) * w; out[2] += (g.vz + dx / g.r * g.swirl + dz / g.r * g.out) * w; out[1] += g.lift * w * Math.exp(-Math.max(0, y) / (g.r * 3)); }
    return out;
  }
  // A push of air: where, how wide, which way, how much it lifts, turns
  // (swirl) and bursts outward (out), how long it lasts and where it travels.
  gust({ x, z, r = 3, vx = 0, vz = 0, lift = 0, swirl = 0, out = 0, life = 0.3, mx = 0, mz = 0, fade = 0.5 }) { const g = { x, z, r, vx, vz, lift, swirl, out, life, mx, mz, fade, age: 0, now: 1 }; if (this.gusts.length >= GUSTS) this.gusts.shift(); this.gusts.push(g); return g; }
  // Leaves a mark: wet, frost, swept bare, scorched; each from 0 to 1, or below 0 to undo it.
  paint(x, z, r, { wet = 0, frost = 0, swept = 0, scorch = 0 }) { this.queue.push([x, z, r, wet, frost, swept, scorch]); }
  // Something that moves through the grass and the water this frame.
  body(x, y, z, r, vx = 0, vz = 0, vy = 0) { if (this.bodies.length < BODIES) this.bodies.push([x, y, z, r, vx, vz, vy]); }

  rules() {
    this.air.rule(({ P, old, oldAt, inside }) => {
      const dt = this.dt.mul(this.slowAt(P)).toVar();
      const here = old(), L = old(-1, 0), R = old(1, 0), D = old(0, -1), U = old(0, 1), k = 1 / (2 * this.air.cell), C2 = 46;
      const moved = oldAt(P.sub(here.xy.add(this.dir.mul(this.speed).mul(0.5)).mul(dt))), soft = mix(moved, L.add(R).add(D).add(U).mul(0.25), 0.22).toVar();
      const v = soft.xy.sub(vec2(R.w.sub(L.w), U.w.sub(D.w)).mul(k).mul(dt)).toVar(), p = soft.w.sub(R.x.sub(L.x).add(U.y).sub(D.y).mul(k).mul(dt).mul(C2)).toVar(), lift = soft.z.toVar();
      v.mulAssign(exp(dt.mul(-1.15))); p.mulAssign(exp(dt.mul(-2.6))); lift.mulAssign(exp(dt.mul(-2.2)));
      Loop({ start: 0, end: this.nGust, type: 'int' }, ({ i }) => { const a = this.g0.node.element(i), b = this.g1.node.element(i), d = P.sub(a.xy).div(a.z), w = exp(dot(d, d).negate()).mul(a.w), want = b.xy.add(vec2(d.y.negate(), d.x).mul(b.w)).add(d.mul(this.g2.node.element(i).x)); v.addAssign(want.sub(v).mul(w)); lift.addAssign(b.z.sub(lift).mul(w)); });
      return vec4(clamp(v, -30, 30), clamp(lift, -20, 24), clamp(p, -160, 160)).mul(inside);
    });
    this.bend.rule(({ P, old, inside }) => {
      const dt = this.dt.mul(this.slowAt(P)).toVar();
      const s = old(), wind = this.roam(P).add(this.air.at(P).xy), speed = length(wind), want = wind.mul(float(0.055).add(speed.mul(0.010)).div(speed.mul(0.012).add(1))).toVar(), stiff = float(64).toVar();
      Loop({ start: 0, end: this.nBody, type: 'int' }, ({ i }) => { const b = this.b0.node.element(i), v = this.b1.node.element(i), d = P.sub(b.xz), l = max(length(d), 0.05), w = smoothstep(b.w.mul(1.5).add(0.25), b.w.mul(0.4), l).mul(v.w); want.addAssign(d.div(l).mul(2.2).add(v.xy.mul(0.35)).mul(w)); stiff.addAssign(w.mul(260)); });
      const v = s.zw.add(want.sub(s.xy).mul(stiff).sub(s.zw.mul(stiff.sqrt().mul(0.72))).mul(dt)).toVar(), b = s.xy.add(v.mul(dt));
      return mix(vec4(this.roam(P).mul(0.055), 0, 0), vec4(clamp(b, -5, 5), clamp(v, -40, 40)), inside);
    });
    this.marks.rule(({ P, old, inside }) => {
      const dt = this.dt, m = old().toVar(), blow = length(this.air.at(P).xy).add(this.air.at(P).z.abs());
      m.x.addAssign(this.rain.mul(dt).mul(0.12)); m.x.mulAssign(exp(dt.mul(-0.012))); m.y.subAssign(dt.mul(0.018)); m.z.addAssign(smoothstep(4.5, 9, blow).mul(dt).mul(6)); m.z.subAssign(dt.mul(0.012)); m.w.subAssign(dt.mul(0.004));
      Loop({ start: 0, end: this.nPaint, type: 'int' }, ({ i }) => { const a = this.p0.node.element(i), b = this.p1.node.element(i), d = P.sub(a.xy), rag = sin(P.x.mul(3.1).add(sin(P.y.mul(2.3)).mul(2))).mul(sin(P.y.mul(3.7).add(sin(P.x.mul(1.9)).mul(2)))).mul(0.16).add(1); m.addAssign(b.mul(smoothstep(a.z, a.z.mul(0.55), length(d).mul(rag)))); });
      return clamp(m, 0, 1).mul(inside);
    });
    this.fields = [this.air, this.bend, this.marks];
  }

  update(dt) {
    this.was.value = this.time.value; this.time.value += dt; this.dt.value = Math.min(dt, 1 / 30);
    for (const g of this.gusts) { g.age += dt; g.x += g.mx * dt; g.z += g.mz * dt; g.now = g.age < g.life ? 1 : Math.exp(-(g.age - g.life) / g.fade); }
    this.gusts = this.gusts.filter((g) => g.now > 0.03);
    let n = 0; for (const g of this.gusts) if (g.age <= g.life + dt) { this.g0.list[n].set(g.x, g.z, g.r, Math.min(1, this.dt.value * 16)); this.g2.list[n].x = g.out; this.g1.list[n++].set(g.vx, g.vz, g.lift, g.swirl); } this.nGust.value = n;
    n = 0; for (const b of this.bodies) { this.b0.list[n].set(b[0], b[1], b[2], b[3]); const h = this.ground.height(b[0], b[2]); this.b1.list[n++].set(b[4], b[5], b[6], Math.max(0, 1 - Math.max(0, b[1] - h) / (0.5 + b[3]))); } this.nBody.value = n; this.bodies.length = 0;
    n = 0; while (n < PAINTS && this.queue.length) { const [x, z, r, ...m] = this.queue.shift(); this.p0.list[n].set(x, z, r, 0); this.p1.list[n++].set(...m); } this.nPaint.value = n;
  }
  shift(dx, dz) { for (const g of this.gusts) { g.x -= dx; g.z -= dz; } for (const q of this.queue) { q[0] -= dx; q[1] -= dz; } }
  dispose() { for (const f of this.fields) f.dispose(); }
}

// How a stem stands when its field leans it by `b`: it turns, it does not stretch.
export const stem = (up, b, high) => { const s = up.add(vec3(b.x, 0, b.y).mul(high)); return s.div(max(length(s), 1e-3)).mul(length(up)); };
