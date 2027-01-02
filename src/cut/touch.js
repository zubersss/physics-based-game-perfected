// The true skin of a piece, for whatever touches it: feet on its top, a shoulder
// against its side, the camera behind him and the eye that aims. The solids in
// slab.js are coarser; the laws of falling go by those.
//
// The triangles are sorted into boxes within boxes once, when the piece is first
// touched. Places here are the piece's own.
const LEAF = 6;

export class Touch {
  constructor(geom) {
    const P = this.P = geom.attributes.position.array, I = geom.index?.array ?? null, n = (I ? I.length : P.length / 3) / 3, at = (k) => (I ? I[k] : k) * 3, mid = new Float32Array(n * 3), T = this.T = new Uint32Array(n * 3), order = new Uint32Array(n);
    for (let t = 0; t < n; t++) { order[t] = t; for (let c = 0; c < 3; c++) mid[t * 3 + c] = (P[at(t * 3) + c] + P[at(t * 3 + 1) + c] + P[at(t * 3 + 2) + c]) / 3; }
    const B = [], L = [], split = (from, to) => {
      const k = L.length / 2; L.push(0, 0); const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], m = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = from; i < to; i++) { const t = order[i] * 3; for (let c = 0; c < 3; c++) { for (let q = 0; q < 3; q++) { const v = P[at(t + q) + c]; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; } const v = mid[t + c]; if (v < m[c]) m[c] = v; if (v > m[c + 3]) m[c + 3] = v; } } for (let c = 0; c < 6; c++) B[k * 6 + c] = b[c];
      const size = [m[3] - m[0], m[4] - m[1], m[5] - m[2]], c = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2; if (to - from <= LEAF || size[c] < 1e-6) { L[k * 2] = -1 - from; L[k * 2 + 1] = to - from; return k; }
      const half = (m[c] + m[c + 3]) / 2; let i = from, j = to - 1; while (i <= j) { if (mid[order[i] * 3 + c] < half) i++; else { const s = order[i]; order[i] = order[j]; order[j--] = s; } } if (i === from || i === to) i = (from + to) >> 1; L[k * 2] = split(from, i); L[k * 2 + 1] = split(i, to); return k;
    };
    split(0, n); this.B = Float32Array.from(B); this.L = Int32Array.from(L); for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) T[i * 3 + q] = at(order[i] * 3 + q);
  }
  // Where a line first meets the skin: how far along, or null. `out` gets the face's normal.
  // `front`: only where it goes in, not where it comes out again.
  ray(o, d, max = 1e9, out = null, front = false) {
    const { P, T, B, L } = this, ix = 1 / (d.x || 1e-12), iy = 1 / (d.y || 1e-12), iz = 1 / (d.z || 1e-12), stack = [0]; let best = max, hit = -1;
    while (stack.length) {
      const k = stack.pop(), b = k * 6, x0 = (B[b] - o.x) * ix, x1 = (B[b + 3] - o.x) * ix, y0 = (B[b + 1] - o.y) * iy, y1 = (B[b + 4] - o.y) * iy, z0 = (B[b + 2] - o.z) * iz, z1 = (B[b + 5] - o.z) * iz, near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); if (near > far + 1e-6 || near > best) continue;
      const l = L[k * 2]; if (l >= 0) { stack.push(l, L[k * 2 + 1]); continue; }
      for (let t = -1 - l, e = t + L[k * 2 + 1]; t < e; t++) {
        const a = T[t * 3], u = T[t * 3 + 1], w = T[t * 3 + 2], ax = P[a], ay = P[a + 1], az = P[a + 2], ex = P[u] - ax, ey = P[u + 1] - ay, ez = P[u + 2] - az, fx = P[w] - ax, fy = P[w + 1] - ay, fz = P[w + 2] - az, px = d.y * fz - d.z * fy, py = d.z * fx - d.x * fz, pz = d.x * fy - d.y * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-12 || (front && det < 0)) continue;
        const s = 1 / det, tx = o.x - ax, ty = o.y - ay, tz = o.z - az, p = (tx * px + ty * py + tz * pz) * s; if (p < -1e-5 || p > 1.00001) continue; const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, q = (d.x * qx + d.y * qy + d.z * qz) * s; if (q < -1e-5 || p + q > 1.00001) continue; const r = (fx * qx + fy * qy + fz * qz) * s; if (r >= 0 && r < best) { best = r; hit = t; }
      }
    }
    if (hit < 0) return null; if (out) this.face(hit, out); return best;
  }
  face(t, out) { const { P, T } = this, a = T[t * 3], u = T[t * 3 + 1], w = T[t * 3 + 2], ex = P[u] - P[a], ey = P[u + 1] - P[a + 1], ez = P[u + 2] - P[a + 2], fx = P[w] - P[a], fy = P[w + 1] - P[a + 1], fz = P[w + 2] - P[a + 2]; return out.set(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx).normalize(); }
  // Every face closer to c than r: fn(its nearest point x, y, z, which face).
  near(c, r, fn) {
    const { P, T, B, L } = this, stack = [0]; while (stack.length) {
      const k = stack.pop(), b = k * 6; if (c.x < B[b] - r || c.y < B[b + 1] - r || c.z < B[b + 2] - r || c.x > B[b + 3] + r || c.y > B[b + 4] + r || c.z > B[b + 5] + r) continue; const l = L[k * 2]; if (l >= 0) { stack.push(l, L[k * 2 + 1]); continue; }
      for (let t = -1 - l, e = t + L[k * 2 + 1]; t < e; t++) { const q = nearest(P, T[t * 3], T[t * 3 + 1], T[t * 3 + 2], c); if ((q[0] - c.x) ** 2 + (q[1] - c.y) ** 2 + (q[2] - c.z) ** 2 < r * r) fn(q[0], q[1], q[2], t); }
    }
  }
}
const Q = [0, 0, 0];
// The point of a triangle that is nearest to c.
function nearest(P, a, b, e, c) {
  const ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[e] - ax, vy = P[e + 1] - ay, vz = P[e + 2] - az, px = c.x - ax, py = c.y - ay, pz = c.z - az, put = (s, t) => { Q[0] = ax + ux * s + vx * t; Q[1] = ay + uy * s + vy * t; Q[2] = az + uz * s + vz * t; return Q; };
  const d1 = ux * px + uy * py + uz * pz, d2 = vx * px + vy * py + vz * pz; if (d1 <= 0 && d2 <= 0) return put(0, 0); const bx = px - ux, by = py - uy, bz = pz - uz, d3 = ux * bx + uy * by + uz * bz, d4 = vx * bx + vy * by + vz * bz; if (d3 >= 0 && d4 <= d3) return put(1, 0); const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return put(d1 / (d1 - d3), 0);
  const cx = px - vx, cy = py - vy, cz = pz - vz, d5 = ux * cx + uy * cy + uz * cz, d6 = vx * cx + vy * cy + vz * cz; if (d6 >= 0 && d5 <= d6) return put(0, 1); const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return put(0, d2 / (d2 - d6)); const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return put(1 - w, w); }
  const s = 1 / (va + vb + vc); return put(vb * s, vc * s);
}
