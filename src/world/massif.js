// Mountains, on the maps that have any. Each stands whole in the chip's memory on
// the net of a metre and a half that the cut works on, so it has its true shape
// from any distance, and a cut shows from wherever it can be seen.
//
// They are drawn in squares that get twice as wide with every step away. The
// first begin where the fine rings round the player leave off; from there on the
// rings dive under (see land.js).
import * as THREE from 'three/webgpu';
import { Fn, attribute, positionGeometry, vec3, float, length, smoothstep, abs, max, min, uniform } from 'three/tsl';
import { splitHeights } from './tilework.js';
import { lens, placed, groundHeight, ranges } from './light.js';
import { detail } from '../engine/detail.js';
import { CELL } from '../cut/net.js';

const B = 64, LEVELS = 4, SEG = 32, MOST = 400, SINK = 80;      // B: the side of the squares that are sent anew after a cut; SEG: cells along a drawn square
const up = (v) => Math.ceil(v / B) * B;
// Where the rings round the player hand over to the squares, in metres from the eye.
// The squares rise out of the ground over the first stretch. Only some steps farther
// on do the rings dive, so that one of the two always lies where the ground is.
const NEAR = [24, 30, 36, 48], hand = uniform(2.1);

// --- what the chip knows of them ---------------------------------------------------
// Two pictures with a dot for every point of the net, all mountains one below the
// other: how high it is, and which way it faces, how bare it is and what lies on it.
export class Massifs {
  constructor(ground) {
    const { peaks, grid } = ground.atlas; this.ground = ground; this.edge = grid.edge; this.rows = []; let w = 0, h = 0; for (const P of peaks) { this.rows.push(h); w = Math.max(w, up(P.w)); h += up(P.h); } this.w = w; this.h = h; this.tall = peaks.map((P) => new Float32Array(P.w * P.h)); this.sunny = peaks.map((P) => new Uint8Array(P.w * P.h).fill(255)); this.dim = new Set();
    this.high = new Uint16Array(B * B * 2); this.flat = new Float32Array(B * B); this.lies = Array.from({ length: LEVELS }, (_, l) => new Uint8Array((B >> l) ** 2 * 4)); this.staging = new Map();
    const H = new Uint16Array(w * h * 2), R = this.R = Array.from({ length: LEVELS }, (_, l) => new Uint8Array((w >> l) * (h >> l) * 4)); this.spans = peaks.map((P) => this.measure(P));
    peaks.forEach((P, q) => { for (let b = 0; b * B < P.h; b++) for (let a = 0; a * B < P.w; a++) {
      this.square(P, a, b); for (let v = 0; v < B; v++) H.set(this.high.subarray(v * B * 2, (v + 1) * B * 2), ((this.rows[q] + b * B + v) * w + a * B) * 2);
      this.keep(q, a, b);
    } });
    const edge = THREE.ClampToEdgeWrapping, make = (data, format, type) => { const t = new THREE.DataTexture(data, w, h, format, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = edge; t.needsUpdate = true; return t; };
    this.peak = make(H, THREE.RGFormat, THREE.HalfFloatType); this.ridge = make(R[0], THREE.RGBAFormat, THREE.UnsignedByteType); this.ridge.mipmaps = R.map((data, l) => ({ data, width: w >> l, height: h >> l })); this.ridge.minFilter = THREE.LinearMipmapLinearFilter; this.ridge.anisotropy = 4;
    // How much of the sky each place sees, at half the fineness, and how well it is seen from where its portrait was made.
    // Land that only lies among them and is no mountain sees none: that is how the ground knows to light it like any field.
    if (peaks.some((P) => P.open)) { const O = new Uint8Array((w >> 1) * (h >> 1) * 2).fill(255); peaks.forEach((P, q) => { const n = (P.w + 1) >> 1; if (!P.open) O.fill(0, (this.rows[q] >> 1) * (w >> 1) * 2, ((this.rows[q] + up(P.h)) >> 1) * (w >> 1) * 2); for (let j = 0; j < (P.h + 1) >> 1 && P.open; j++) O.set(P.open.subarray(j * n * 2, (j + 1) * n * 2), ((this.rows[q] >> 1) + j) * (w >> 1) * 2); }); this.sky = make(O, THREE.RGFormat, THREE.UnsignedByteType); this.sky.image.width = w >> 1; this.sky.image.height = h >> 1; }
    ranges.count = peaks.length; ranges.size.value.set(w, h); peaks.forEach((P, q) => { ranges.edge.array[q].set(this.X(P.i), this.X(P.j), this.X(P.i + P.w - 1), this.X(P.j + P.h - 1)); ranges.row.array[q] = this.rows[q]; });
  }
  X(i) { return i * CELL - this.edge; }
  keep(q, a, b) { for (let l = 0; l < LEVELS; l++) { const n = B >> l, W = this.w >> l; for (let v = 0; v < n; v++) this.R[l].set(this.lies[l].subarray(v * n * 4, (v + 1) * n * 4), (((this.rows[q] >> l) + b * n + v) * W + a * n) * 4); } }
  // Where the sun gets to on the mountains themselves. The shadow is drawn along from
  // place to place, away from the sun, sinking as it goes: once over the net and it is done.
  shine(q, sun) {
    const P = this.ground.atlas.peaks[q], { w, h } = P, H = this.tall[q], out = this.sunny[q], far = Math.hypot(sun[0], sun[2]), ax = Math.abs(sun[0]), az = Math.abs(sun[2]), swap = ax > az, rows = swap ? w : h, n = swap ? h : w, sr = Math.sign(swap ? sun[0] : sun[2]) || 1, lean = (swap ? sun[2] : sun[0]) / Math.max(ax, az), drop = CELL * Math.max(sun[1], 0.05) / Math.max(ax, az) , at = swap ? (r, k) => k * w + r : (r, k) => r * w + k;
    let past = new Float32Array(n).fill(-1e9), now = new Float32Array(n);
    for (let c = 0, r = sr > 0 ? rows - 1 : 0; c < rows; c++, r -= sr) {
      for (let k = 0; k < n; k++) { const u = Math.min(n - 1.001, Math.max(0, k + lean)), a = u | 0, f = u - a, s = past[a] + (past[a + 1] - past[a]) * f - drop, o = at(r, k), y = H[o], over = s - y; now[k] = over > 0 ? s : y; out[o] = over <= -0.6 ? 255 : over >= 1.6 ? 0 : 255 * (1.6 - over) / 2.2; }
      [past, now] = [now, past];
    }
    for (let j = 0; j < h; j++) for (let i = 0, o = ((this.rows[q] + j) * this.w) * 4 + 3; i < w; i++, o += 4) this.R[0][o] = out[j * w + i];
    for (let l = 1; l < LEVELS; l++) { const A = this.R[l - 1], D = this.R[l], W = this.w >> l, V = this.w >> (l - 1); for (let j = this.rows[q] >> l, e = j + (h >> l); j < e; j++) for (let i = 0; i < w >> l; i++) { const o = (j * 2 * V + i * 2) * 4 + 3; D[(j * W + i) * 4 + 3] = (A[o] + A[o + 4] + A[o + V * 4] + A[o + V * 4 + 4] + 2) >> 2; } }
  }
  // One mountain a picture, until all of them are lit anew. At the start: all at once.
  relight(all = false) { for (const q of this.tall.keys()) this.dim.add(q); if (all) while (this.dim.size) this.light(false); }
  light(send = true) { const q = this.dim.values().next().value; if (q === undefined) return; this.dim.delete(q); const { sun, stage } = this.ground; this.shine(q, (this.sky && !this.ground.atlas.peaks[q].open ? null : stage.country?.dusk(sun)) ?? sun); if (send || !this.dim.size) this.ridge.needsUpdate = true; }
  // One square of a mountain, for both pictures, with each of its smaller versions.
  square(P, a, b) {
    const { earth } = this.ground, { w, h, H } = P, L = this.lies[0], q = this.ground.atlas.peaks.indexOf(P), tall = this.tall[q], sunny = this.sunny[q], at = (i, j) => { i = Math.min(w - 1, Math.max(0, i)); j = Math.min(h - 1, Math.max(0, j)); return earth ? earth.seen(P, i, j) : H[j * w + i]; };
    for (let v = 0, o = 0; v < B; v++) for (let u = 0; u < B; u++, o++) {
      const i = a * B + u, j = b * B + v, dx = at(i - 1, j) - at(i + 1, j), dz = at(i, j - 1) - at(i, j + 1), r = 0.5 / Math.hypot(dx, dz, 2 * CELL), y = this.flat[o] = at(i, j), s = i < w && j < h ? j * w + i : -1; if (s >= 0) tall[s] = y;
      L[o * 4] = (dx * r + 0.5) * 255 + 0.5; L[o * 4 + 1] = (dz * r + 0.5) * 255 + 0.5; L[o * 4 + 2] = Math.max(earth ? earth.bareness : 0, P.rock && s >= 0 ? P.rock[s] * 0.667 : 0); L[o * 4 + 3] = s >= 0 ? sunny[s] : 255;      // up to two thirds: rock that always lay open; all of it: cut
    }
    splitHeights(this.flat, this.high);
    for (let l = 1; l < LEVELS; l++) { const n = B >> l, A = this.lies[l - 1], D = this.lies[l]; for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) for (let c = 0; c < 4; c++) { const o = (v * 2 * n * 2 + u * 2) * 4 + c; D[(v * n + u) * 4 + c] = (A[o] + A[o + 4] + A[o + n * 8] + A[o + n * 8 + 4] + 2) >> 2; } }
  }
  // What a cut has changed is sent to the chip again.
  again(P) {
    const q = this.ground.atlas.peaks.indexOf(P); for (const k of P.fresh) { const a = k >> 6, b = k & 63; if (a * B >= P.w || b * B >= P.h) continue; this.square(P, a, b); this.keep(q, a, b); this.patch(this.peak, this.high, 0, a * B, this.rows[q] + b * B); for (let l = 0; l < LEVELS; l++) this.patch(this.ridge, this.lies[l], l, (a * B) >> l, (this.rows[q] + b * B) >> l); } this.measure(P, this.spans[q], P.fresh); P.fresh.clear(); this.dim.add(q);
  }
  patch(map, data, l, x, y) { const key = map.id * 8 + l, n = B >> l; let s = this.staging.get(key); if (!s) { s = new THREE.DataTexture(data, n, n, map.format, map.type); s.minFilter = s.magFilter = THREE.LinearFilter; this.staging.set(key, s); } s.needsUpdate = true; this.ground.stage.renderer.copyTextureToTexture(s, map, null, new THREE.Vector2(x, y), 0, l); }
  // How low and how high each square of it reaches, for every width of square.
  measure(P, S = null, fresh = null) {
    const n0 = (v) => Math.ceil((v - 1) / SEG); if (!S) { S = []; for (let w = n0(P.w), h = n0(P.h); ; w = (w + 1) >> 1, h = (h + 1) >> 1) { S.push({ w, h, lo: new Float32Array(w * h).fill(1e9), hi: new Float32Array(w * h).fill(-1e9) }); if (w === 1 && h === 1) break; } }
    const { w, h, lo, hi } = S[0]; for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { if (fresh && ![0, 1].some((u) => [0, 1].some((v) => fresh.has(((a + u) >> 1) * 64 + ((b + v) >> 1))))) continue; let l = 1e9, t = -1e9; for (let j = b * SEG; j <= Math.min(P.h - 1, (b + 1) * SEG); j++) for (let i = a * SEG; i <= Math.min(P.w - 1, (a + 1) * SEG); i++) { const y = P.H[j * P.w + i]; if (y < l) l = y; if (y > t) t = y; } lo[b * w + a] = l - 1; hi[b * w + a] = t + 1; }
    for (let k = 1; k < S.length; k++) { const A = S[k - 1], D = S[k]; D.lo.fill(1e9); D.hi.fill(-1e9); for (let b = 0; b < A.h; b++) for (let a = 0; a < A.w; a++) { const o = (b >> 1) * D.w + (a >> 1); D.lo[o] = Math.min(D.lo[o], A.lo[b * A.w + a]); D.hi[o] = Math.max(D.hi[o], A.hi[b * A.w + a]); } } return S;
  }
  close() { this.sky?.dispose(); for (const s of this.staging.values()) s.dispose(); ranges.count = 0; }
}

// --- drawing them ------------------------------------------------------------------
// A square of 32 by 32, with a short apron hanging from its rim.
function sheet() {
  const pos = [], idx = [], n = SEG + 1; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(i, 0, j);
  for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * n + i; if ((i + j) & 1) idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); else idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1); }
  const rim = []; for (let i = 0; i < SEG; i++) rim.push([i, 0]); for (let j = 0; j < SEG; j++) rim.push([SEG, j]); for (let i = SEG; i > 0; i--) rim.push([i, SEG]); for (let j = SEG; j > 0; j--) rim.push([0, j]);
  const from = pos.length / 3; for (const [i, j] of rim) pos.push(i, 1, j); rim.forEach(([i, j], k) => { const [p, q] = rim[(k + 1) % rim.length], a = j * n + i, b = q * n + p, c = from + k, d = from + (k + 1) % rim.length; idx.push(a, b, c, c, b, d); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

// `paint` makes the material of the ground; only where its corners lie is different here.
export function buildMassifs(stage, ground, paint) {
  const M = ground.massifs, g = sheet(), D = new Float32Array(MOST * 8), buffer = new THREE.InstancedInterleavedBuffer(D, 8); g.setAttribute('spot', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('brim', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); g.instanceCount = 0;
  const mat = paint(); mat.positionNode = placed(Fn(() => {
    // Toward the next wider square every other corner slides onto its neighbour, so that nothing jumps.
    const s = attribute('spot', 'vec4'), e = attribute('brim', 'vec4'), g = positionGeometry.xz, p = s.xy.add(g.mul(s.z)).toVar(), far = length(p.sub(lens.eye.xz)).div(s.z.mul(SEG * 2).mul(hand));
    p.subAssign(g.mod(2).mul(s.z).mul(smoothstep(0.70, 0.96, far)).mul(s.w)); p.assign(min(p, e.xy)); const d = abs(p.sub(lens.eye.xz)), low = smoothstep(NEAR[1], NEAR[0], max(d.x, d.y)).mul(SINK).add(positionGeometry.y.mul(s.z.mul(2).add(0.5)));
    return vec3(p.x, groundHeight(vec3(p.x, 0, p.y)).sub(low), p.y);
  })());
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'mountains'; mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.layers.enable(2); mesh.renderOrder = 4; stage.scene.add(mesh); const fwd = new THREE.Vector3();
  return {
    mesh, count: 0,
    show(camera) {
      const { ox, oz } = ground, x = camera.position.x + ox, z = camera.position.z + oz, F = hand.value = 1.4 + detail.now.reach * 0.75; let n = 0;
      camera.getWorldDirection(fwd); const flat = Math.hypot(fwd.x, fwd.z), yaw = Math.atan2(fwd.x, fwd.z), half = flat < 0.55 ? 9 : Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) / Math.max(flat, 0.3) + 0.14;
      ground.atlas.peaks.forEach((P, q) => {
        const S = M.spans[q], X = M.X(P.i), Z = M.X(P.j), X1 = M.X(P.i + P.w - 1), Z1 = M.X(P.j + P.h - 1), top = S.length - 1;
        const visit = (l, a, b) => {
          const size = SEG * CELL * 2 ** l, x0 = X + a * size, z0 = Z + b * size, x1 = Math.min(X1, x0 + size), z1 = Math.min(Z1, z0 + size), dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1), cx = (x0 + x1) / 2 - x, cz = (z0 + z1) / 2 - z, c = Math.hypot(cx, cz), r = Math.hypot(x1 - x0, z1 - z0) / 2;
          if (c > r + 2 && half < 3) { const turn = Math.abs(((Math.atan2(cx, cz) - yaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); if (turn - Math.asin(Math.min(1, r / c)) > half) return; }
          if (Math.max(Math.abs(cx) + (x1 - x0) / 2, Math.abs(cz) + (z1 - z0) / 2) < NEAR[0]) return;      // the rings cover all of it
          if (l && Math.hypot(dx, dz) < size * F) { const { w, h } = S[l - 1]; for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (a * 2 + u < w && b * 2 + v < h) visit(l - 1, a * 2 + u, b * 2 + v); return; }
          if (n < MOST) D.set([x0 - ox, z0 - oz, CELL * 2 ** l, l < top ? 1 : 0, X1 - ox, Z1 - oz, 0, 0], n++ * 8);
        }; visit(top, 0, 0);
      });
      this.count = g.instanceCount = n; mesh.visible = n > 0; buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * 8); buffer.needsUpdate = true;
    },
    close() { M.close(); },
  };
}
// How far the rings round the player dive under a mountain, `cell` being how wide their own squares are there.
export const dive = (p, q, cell) => { const d = abs(p.sub(lens.eye.xz)); return smoothstep(NEAR[2], NEAR[3], max(d.x, d.y)).mul(smoothstep(cell.mul(1.5), cell.mul(2.5), q.w)).mul(float(SINK)); };
