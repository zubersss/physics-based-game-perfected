// A handcart, and a spear. Both are put together here out of planks and poles, in the
// wood and iron the other loose things are made of. A cart is one lot of loose things
// like those that stand about in the hamlets: its bed, its wheels and everything on it
// are pieces of their own, so wind, blows, gravity and Time Back have them as they
// have a barrel.
import * as THREE from 'three/webgpu';

export const BED = 40, WHEEL = 41, FENCE = 42, WOOD = 12;      // kinds after those that were scanned, and the sheet their wood is cut from
const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();

export class Shape {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  // A plank: its size, its middle, how it is turned. The grain runs along its longest side.
  plank(sx, sy, sz, x, y, z, turn = [0, 0, 0], luck = 0) {
    q.setFromEuler(e.set(...turn)); const s = [sx, sy, sz], long = s.indexOf(Math.max(...s)); for (let a = 0; a < 3; a++) for (const d of [1, -1]) {
      const b = (a + 1) % 3, c = (a + 2) % 3, along = a === long ? (s[b] > s[c] ? b : c) : long, over = 3 - a - along, at = this.p.length / 3, k = [0, 0, 0], row = ((luck * 0.37 + a * 0.21) % 1) * 0.14; for (const [g, h] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { k[a] = d * s[a] / 2; k[along] = g * s[along] / 2; k[over] = h * s[over] / 2; v.set(...k).applyQuaternion(q); this.p.push(v.x + x, v.y + y, v.z + z); v.set(a === 0 ? d : 0, a === 1 ? d : 0, a === 2 ? d : 0).applyQuaternion(q); this.n.push(v.x * 127, v.y * 127, v.z * 127, 118); this.u.push(0.04 + (g + 1) / 2 * Math.min(0.5, s[along] * 0.33), 0.44 + row + (h + 1) / 2 * Math.min(0.08, s[over] * 0.33)); }
      const order = ((b === along) === (d > 0)) ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const o of order) this.i.push(at + o);
    }
    return this;
  }
  done() { return { p: new Float32Array(this.p), n: new Int8Array(this.n), u: new Float32Array(this.u), i: new Uint16Array(this.i) }; }
}

// The bed stands on the ground at nought, its axle over the middle; it goes toward +z, and two shafts reach out before it.
export const SHAFT = [0.31, 0.80, 1.52], HIGH = 0.50, TRACK = 0.60;      // where a hand takes the shaft; the axle's height; half the way from wheel to wheel
function bed() {
  const s = new Shape(); for (let i = 0; i < 5; i++) s.plank(0.186, 0.028, 1.56, (i - 2) * 0.19, 0.64, 0, [0, 0, 0], i); for (const z of [-0.62, 0, 0.62]) s.plank(0.94, 0.06, 0.07, 0, 0.60, z, [0, 0, 0], z); s.plank(1.16, 0.065, 0.065, 0, HIGH, 0, [0, 0, 0], 3); for (const x of [-0.31, 0.31]) { s.plank(0.055, 0.06, 2.42, x, 0.62 + 0.085, 0.52, [-0.07, 0, 0], x + 2); s.plank(0.06, 0.10, 0.12, x, 0.555, 0); } for (const x of [-0.45, 0.45]) for (const z of [-0.72, 0.72]) s.plank(0.045, 0.40, 0.045, x, 0.82, z, [0, 0, 0], x + z); s.plank(0.05, 0.34, 0.05, 0.0, 0.46, -0.66, [0.25, 0, 0], 1); return s.done();
}
function fence() { const s = new Shape(); for (const x of [-0.475, 0.475]) for (const y of [0.74, 0.91]) s.plank(0.022, 0.13, 1.56, x, y, 0, [0, 0, 0], x + y); for (const y of [0.74, 0.91]) s.plank(0.92, 0.13, 0.022, 0, y, -0.765, [0, 0, 0], y * 3); return s.done(); }
// Its middle at nought, standing across x.
function wheel(plain) {
  const s = new Shape(), n = plain ? 8 : 14, r = HIGH; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2, l = 2 * r * Math.tan(Math.PI / n) * 0.985; s.plank(0.055, 0.07, l, 0, Math.cos(a) * (r - 0.035), Math.sin(a) * (r - 0.035), [a, 0, 0], i); } for (let i = 0; i < 4; i++) s.plank(0.034, r * 1.88, 0.042, 0, 0, 0, [i / 4 * Math.PI, 0, 0], i + 2); s.plank(0.15, 0.12, 0.12, 0, 0, 0, [0, 0, 0], 5); s.plank(0.15, 0.12, 0.12, 0, 0, 0, [Math.PI / 4, 0, 0], 6); return s.done();
}

// Makes the shapes known where those of the scanned things are.
export function lendCart(V) {
  const made = {}, real = V.array; for (const [k, f] of [[BED, bed], [WHEEL, wheel], [FENCE, fence]]) for (let L = 0; L < 4; L++) { const g = f(L > 1); for (const a in g) made[`props${k}_${L}.${a}`] = g[a]; } V.array = (n) => made[n] ?? real(n);
}
export const SIZE = { [BED]: [1.16, 2.4, 0.62], [WHEEL]: [0.15, 1.0, 1.0], [FENCE]: [0.97, 1.56, 0.32] };

// What a family takes: each thing with its place on the bed. `luck` from 0 to 1 chooses among the loads.
const LOADS = [
  [[4, 0, 0.66, -0.42, 0, 0.78], [21, -0.19, 0.66, 0.30, 0.4, 0.62], [3, 0.24, 0.66, 0.16, 0.2, 1.5], [2, 0.20, 0.66, 0.52, 1.1, 1.6], [13, 0.10, 1.02, -0.42, 0.7, 1.1]],
  [[0, -0.20, 0.66, -0.44, 0.3, 0.62], [0, 0.22, 0.66, -0.40, 1.4, 0.58], [7, 0, 0.66, 0.34, 0.5, 0.74], [1, 0.30, 0.66, 0.58, 0.2, 0.85]],
  [[9, 0, 1.18, -0.12, 1.571, 0.94, 3.1416], [8, 0.18, 1.19, -0.42, 0.3, 0.9], [3, -0.20, 1.19, 0.18, 0.8, 1.7], [19, 0.18, 1.19, 0.10, 0, 1.0], [2, 0.0, 1.19, 0.40, 0.4, 1.5]],
  [[4, 0, 0.66, -0.40, 0.04, 0.80], [4, 0.02, 0.66, 0.24, -0.05, 0.78], [3, -0.16, 1.03, -0.38, 0.5, 1.6], [6, 0.24, 1.03, 0.24, 0.5, 0.9], [1, -0.22, 1.02, 0.28, 0, 0.8]],
];
export const cartParts = (luck) => [{ kind: BED, x: 0, y: 0, z: 0 }, { kind: WHEEL, x: -TRACK, y: HIGH, z: 0 }, { kind: WHEEL, x: TRACK, y: HIGH, z: 0 }, { kind: FENCE, x: 0, y: 0, z: 0 }, ...LOADS[Math.floor(luck * LOADS.length) % LOADS.length].map(([kind, x, y, z, yaw = 0, scale = 1, roll = 0]) => ({ kind, x, y, z, yaw, scale, roll }))];

// Two metres of ash with an iron head. The people's tools share one sheet; the axe shows where in it there is wood and where iron.
export function spear(L) {
  const p = [], n = [], u = [], t = [], i = [], sides = L ? 5 : 8, ring = (y, r, at, flat = 1) => { const a0 = p.length / 3; for (let k = 0; k <= sides; k++) { const a = k / sides * 6.2832, c = Math.cos(a), s = Math.sin(a); p.push(c * r, y, s * r * flat); n.push(c * 127, 0, s * 127, 105); u.push(at[0] + (at[2] ?? 0) * (k / sides), at[1]); t.push(14, 0, 0, 0); } return a0; }, tube = (a, b) => { for (let k = 0; k < sides; k++) i.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1); };
  const W = [0.262, 0.1, 0.014], I = [0.055, 0.262, 0.008]; let a = ring(0, 0.0165, W); for (const [y, v] of [[0.5, 0.2], [1.0, 0.3], [1.5, 0.2], [2.0, 0.12]]) { const b = ring(y, 0.0165 - y * 0.0015, [W[0], v, W[2]]); tube(a, b); a = b; } a = ring(1.93, 0.021, I); for (const [y, r, f] of [[2.03, 0.019, 1], [2.07, 0.036, 0.35], [2.13, 0.040, 0.30], [2.31, 0.0015, 1]]) { const b = ring(y, r, I, f); tube(a, b); a = b; }
  const g = new THREE.BufferGeometry(), m = p.length / 3, w = new Uint8Array(m * 4); for (let k = 0; k < m; k++) w[k * 4] = 255; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('norm', new THREE.BufferAttribute(new Int8Array(n), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(u), 2)); g.setAttribute('kind', new THREE.BufferAttribute(new Uint8Array(t), 4, true)); g.setAttribute('bone', new THREE.BufferAttribute(new Uint8Array(m * 4), 4, true)); g.setAttribute('tie', new THREE.BufferAttribute(w, 4, true)); g.setIndex(i); return g;
}
