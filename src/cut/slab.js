// One great piece of rock or hillside that has been cut loose. The body engine
// was made for beams and barrels, so these are not left to it: they have a mass,
// a middle and an inertia of their own, and the laws in peaks.js move them.
//
// Places are the map's own metres. Only the picture, and whatever the body engine
// is told about a piece, are in the scene's.
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { V3 } from './util.js';
import { hull, thin } from './slice.js';
import { Touch } from './touch.js';

const _a = V3(), _b = V3(), _c = V3(), _n = V3(), _p = V3(), _q = new Quaternion(), ONE = V3(1, 1, 1);

export class Slab {
  // `c` is the place its own zero point has in the world.
  constructor(geom, solids, c, more = {}) {
    Object.assign(this, { geom, p: c.clone(), q: new Quaternion(), m: new Matrix4(), v: V3(), fixed: true, enabled: true, gone: false, held: false, mesh: null, giant: null, home: null, cutBy: null, L: 0, vol: 0 }, more);
    this.solids = solids.map((s) => ({ pts: thin(s.pts).map((p) => p.clone().sub(c)), density: s.density })).filter((s) => s.pts.length > 3); geom.computeBoundingBox(); geom.computeBoundingSphere(); this.draw();
  }
  get box() { return this.geom.boundingBox; }
  draw() { this.m.compose(this.p, this.q, ONE); this.moved = true; }
  // How heavy it is, where its middle is and how hard it is to turn, from its solids.
  weigh() {
    let m = 0; const c = V3(), I = new Float64Array(9), parts = []; for (const { pts, density } of this.solids) {
      const v = pts.flatMap((p) => [p.x, p.y, p.z]), t = hull(v); let V = 0; const k = V3(), C = new Float64Array(6), o = pts[0]; for (let i = 0; i < t.length; i += 3) {
        _a.subVectors(pts[t[i]], o); _b.subVectors(pts[t[i + 1]], o); _c.subVectors(pts[t[i + 2]], o); const d = _a.dot(_n.crossVectors(_b, _c)) / 6; V += d; k.addScaledVector(_p.copy(_a).add(_b).add(_c), d / 4);
        const e = (u, w) => d / 20 * (2 * (_a[u] * _a[w] + _b[u] * _b[w] + _c[u] * _c[w]) + _a[u] * _b[w] + _a[w] * _b[u] + _a[u] * _c[w] + _a[w] * _c[u] + _b[u] * _c[w] + _b[w] * _c[u]); C[0] += e('x', 'x'); C[1] += e('y', 'y'); C[2] += e('z', 'z'); C[3] += e('x', 'y'); C[4] += e('x', 'z'); C[5] += e('y', 'z');
      } if (Math.abs(V) < 1e-9) continue; k.multiplyScalar(1 / V); parts.push({ m: Math.abs(V) * density, c: k.clone().add(o), C: C.map((q, i) => (q / V - [k.x * k.x, k.y * k.y, k.z * k.z, k.x * k.y, k.x * k.z, k.y * k.z][i])) });
    }
    for (const p of parts) { m += p.m; c.addScaledVector(p.c, p.m); } c.multiplyScalar(1 / (m || 1)); for (const p of parts) { const d = _a.subVectors(p.c, c), xx = p.C[0] + d.x * d.x, yy = p.C[1] + d.y * d.y, zz = p.C[2] + d.z * d.z, xy = p.C[3] + d.x * d.y, xz = p.C[4] + d.x * d.z, yz = p.C[5] + d.y * d.z; [yy + zz, -xy, -xz, -xy, xx + zz, -yz, -xz, -yz, xx + yy].forEach((q, i) => { I[i] += q * p.m; }); } return { m, c, I: [...I] };
  }
  // The faces of its solids: per solid its box, and a plane (normal, distance) for each face.
  get faces() {
    if (this.f) return this.f; const L = []; for (const { pts } of this.solids) {
      const v = pts.flatMap((p) => [p.x, p.y, p.z]), F = [], box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], mid = V3(); for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], v[i + k]); box[k + 3] = Math.max(box[k + 3], v[i + k]); mid.setComponent(k, mid.getComponent(k) + v[i + k] * 3 / v.length); }
      const t = hull(v); for (let i = 0; i < t.length; i += 3) { _a.fromArray(v, t[i] * 3); _b.fromArray(v, t[i + 1] * 3).sub(_a); _c.fromArray(v, t[i + 2] * 3).sub(_a); _n.crossVectors(_b, _c); const l = _n.length(); if (l < 1e-4) continue; _n.multiplyScalar(1 / l); let d = _n.dot(_a); if (_n.dot(mid) > d) { _n.negate(); d = -d; } let twin = false; for (let k = 0; k < F.length && !twin; k += 4) twin = F[k] * _n.x + F[k + 1] * _n.y + F[k + 2] * _n.z > 0.998 && Math.abs(F[k + 3] - d) < 0.1; if (!twin) F.push(_n.x, _n.y, _n.z, d); } if (F.length > 12) L.push({ F: Float32Array.from(F), box });
    } return this.f = L;
  }
  own(v, out = _p) { return out.copy(v).sub(this.p).applyQuaternion(_q.copy(this.q).conjugate()); }
  // Whether a place in the world is inside it, give or take `r`.
  holds(v, r = 0) { const o = this.own(v); for (const { F, box: b } of this.faces) { if (o.x < b[0] - r || o.y < b[1] - r || o.z < b[2] - r || o.x > b[3] + r || o.y > b[4] + r || o.z > b[5] + r) continue; let on = true; for (let i = 0; i < F.length && on; i += 4) on = F[i] * o.x + F[i + 1] * o.y + F[i + 2] * o.z < F[i + 3] + r; if (on) return true; } return false; }
  // Its true skin, for feet, shoulders and eyes: made when it is first touched.
  get touch() { return this.net ??= new Touch(this.geom); }
  // Where a line meets it: how far along, or null. `out` gets which way it faces there.
  ray(from, dir, max = 1e9, out = null, front = false) { const o = this.own(from, _a), d = _b.copy(dir).applyQuaternion(_q.copy(this.q).conjugate()), t = this.touch.ray(o, d, max, out, front); if (t !== null && out) { out.applyQuaternion(this.q); if (out.dot(dir) > 0) out.negate(); } return t; }
  // The top of it over a place, no higher than `from`: where feet could stand.
  top(x, z, from, out = null) { const s = this.geom.boundingSphere, c = _n.copy(s.center).applyMatrix4(this.m); if ((x - c.x) ** 2 + (z - c.z) ** 2 > s.radius ** 2 || from < c.y - s.radius) return null; const t = this.ray(_c.set(x, from, z), DOWN, 1e9, out, true); return t === null ? null : from - t; }
  // Moves a round thing of width r at p (a place in the world) out of its steep sides. True if it was touched.
  push(p, r) {
    const s = this.geom.boundingSphere, c = _n.copy(s.center).applyMatrix4(this.m); if (c.distanceTo(p) > s.radius + r + 1) return false; let met = false;
    for (let i = 0; i < 4; i++) {
      const o = this.own(p, _a), { touch } = this; let most = 1e-3; touch.near(o, r, (x, y, z, t) => { touch.face(t, _b); const gx = o.x - x, gy = o.y - y, gz = o.z - z, d = Math.hypot(gx, gy, gz), out = gx * _b.x + gy * _b.y + gz * _b.z >= 0, far = out ? r - d : r + d; if (far <= most) return; if (out && d > 1e-4) _b.set(gx / d, gy / d, gz / d); _b.applyQuaternion(this.q); const l = Math.hypot(_b.x, _b.z); if (_b.y > 0.62 || l < 0.2) return; most = far; _c.set(_b.x / l, 0, _b.z / l).multiplyScalar(far / Math.max(0.35, l)); });
      if (most <= 1e-3) return met; met = true; p.x += _c.x; p.z += _c.z;
    } return met;
  }
}
const DOWN = new Vector3(0, -1, 0);
export const turnOf = (q) => new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(q));
