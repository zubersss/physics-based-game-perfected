// Small things in great numbers. The plot is cut into squares; the squares in
// view are copied into one list, thinning with distance, so everything of one
// kind on screen is a single draw call.
import * as THREE from 'three/webgpu';
import { bend } from './bend.js';

export const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(), wide = new THREE.PerspectiveCamera();

// When this frame's sowing has to stop.
export const sowing = { until: 0 };

export class Scatter {
  // make(r, x0, z0, size, out) pushes `stride` numbers a piece; number `scaleAt` is its size.
  constructor({ tile = 4, reach, most, stride = 8, scaleAt = 4, full = 7, fall = 1.25, swell = 0.36, height, make, seed = 11, rows = 1, room }) {
    Object.assign(this, { tile, reach, most, stride, scaleAt, full, fall, swell, height, make, seed, ci: 0, cj: 0 });
    this.data = new Float32Array((room ?? most) * stride);
    // DynamicDrawUsage makes three resend the full allocation even on frames
    // that reuse this list. fill() marks the entire live prefix on every change.
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, stride); this.buffer.setUsage(THREE.StreamDrawUsage);
    this.tiles = new Map(); this.last = [1e9, 0, 9, 9]; this.seen = [];
    this.geometry = new THREE.InstancedBufferGeometry();
    const pos = [], idx = [];
    for (let k = 0; k <= rows; k++) { pos.push(-0.5, k / rows, k, 0.5, k / rows, k); if (k) idx.push(k * 2 - 2, k * 2 - 1, k * 2 + 1, k * 2 - 2, k * 2 + 1, k * 2); }
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.geometry.setIndex(idx);
    this.geometry.setAttribute('at', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0)); this.geometry.setAttribute('kind', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
  }
  // Rows are kept from their square's own corner, and squares are counted from
  // the middle of the map, so moving the scene's zero point changes neither.
  square(i, j) {
    const key = (i + this.ci) * 65536 + j + this.cj; let t = this.tiles.get(key);
    if (!t) {
      const out = [], x = i * this.tile, z = j * this.tile; this.make(random((i + this.ci) * 7919 + (j + this.cj) * 104729 + this.seed), x, z, this.tile, out); t = new Float32Array(out); for (let k = 0; k < t.length; k += this.stride) { t[k] -= x; t[k + 2] -= z; }
      this.tiles.set(key, t); if (this.tiles.size > 5200) for (const old of this.tiles.keys()) { this.tiles.delete(old); if (this.tiles.size <= 4400) break; }
    }
    return t;
  }
  shift(dx, dz) { this.ci += dx / this.tile; this.cj += dz / this.tile; this.last[0] = 1e9; }
  fit([reach, most, full]) { this.reach = reach; this.most = Math.min(most, this.data.length / this.stride); this.full = full; this.last[0] = 1e9; }
  forget() { this.tiles.clear(); this.last[0] = 1e9; }
  // Refill the list when the view has moved enough to matter.
  fill(camera, yaw, pitch) {
    const { x, z } = camera.position, L = this.last, { tile, stride, reach } = this;
    if (Math.hypot(x - L[0], z - L[1]) < 0.8 && Math.abs(yaw - L[2]) < 0.06 && Math.abs(pitch - L[3]) < 0.08 && this.stamp === bend.stamp) return;
    L[0] = x; L[1] = z; L[2] = yaw; L[3] = pitch; this.stamp = bend.stamp;
    wide.copy(camera, false); wide.clearViewOffset(); wide.fov = camera.fov + 9; wide.updateProjectionMatrix(); wide.updateMatrixWorld();
    fr.setFromProjectionMatrix(pv.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse), camera.coordinateSystem);
    // Round the eye, and with the land folded also round the place it draws near.
    let count = 0;
    const R = Math.ceil(reach / tile), seen = this.seen, round = (dx, dz) => {
      const X = x + dx, Z = z + dz, ci = Math.floor(X / tile), cj = Math.floor(Z / tile), all = dx || dz ? bend.all : 0; for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        const cx = (i + 0.5) * tile, cz = (j + 0.5) * tile, d = Math.hypot(cx - X, cz - Z); if (d > reach || (bend.focus && bend.moved(cx, cz) !== all)) continue;
        ball.center.set(cx - dx, this.height(cx, cz) - (all ? bend.fall : 0), cz - dz); ball.radius = tile * (all ? 2 : 0.9);
        if (d < tile * 1.3 || fr.intersectsSphere(ball)) {
          const item = seen[count++] ??= {};
          item.d = d; item.i = i; item.j = j;
        }
      }
    };
    round(0, 0); if (bend.focus) round(bend.fx * bend.all, bend.fz * bend.all);
    seen.length = count; seen.sort((a, b) => a.d - b.d);
    // New squares are sown a few milliseconds' worth at a time, the nearest first;
    // all that grows shares those milliseconds.
    let n = 0; const until = Math.max(sowing.until, performance.now() + 1); this.late = false;
    for (const { d, i, j } of seen) {
      let t = this.tiles.get((i + this.ci) * 65536 + j + this.cj);
      if (!t) {
        if (performance.now() > until) { this.late = true; continue; }
        t = this.square(i, j);
      }
      if (n >= this.most || !t.length) continue;
      const near = Math.max(0, d - tile * 0.5), share = near < this.full ? 1 : (this.full / near) ** this.fall, m = Math.min(this.most - n, Math.round(t.length / stride * share)); if (m <= 0) continue;
      this.data.set(t.subarray(0, m * stride), n * stride); const x0 = i * tile, z0 = j * tile, D = this.data; for (let k = n * stride, e = k + m * stride; k < e; k += stride) { D[k] += x0; D[k + 2] += z0; }
      const grow = share ** -this.swell; if (grow > 1.02) for (let k = 0; k < m; k++) this.data[(n + k) * stride + this.scaleAt] *= grow;
      n += m;
    }
    this.geometry.instanceCount = n; this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, n * stride); this.buffer.needsUpdate = true; if (this.late) this.last[0] = 1e9;
  }
}
