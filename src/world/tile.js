// Makes the fine ground of one 128 m tile of the map: its height, what grows
// and lies on it, and how light falls there. The rules are those the hand-made
// plot was drawn by (tools/assets/land.py), so the two meet without a seam.
//
// Nothing here knows about three.js: it runs in a worker, in Node for the asset
// tools, or on the page itself if workers are not allowed. All places are in
// the map's own metres. The hand-made plot, where a map has one, is in the middle.
export const TILE = 128, RES = 256, STEP = TILE / RES, HOME = 128, LIGHT = 128, AIR = 32, HEIGHTS = [0.25, 1.6, 4, 8, 14];
// The trees of the winter country (see woodland.js). Their models are measured in units of `UNIT` metres.
export const WINTER = ['fir', 'fir2', 'ash', 'oak', 'acer', 'hero'], UNIT = 2.5, STONES = 13;      // its stones come first in the list of what lies about there, see tools/maps/dress.py
const BARE = { ash: 1, oak: 1, acer: 1, hero: 1 };
const BRIDGE = 5, LAID = 0.8, LAKE = 24;                               // plan 5 is the footbridge; worn earth fills the scale up to LAID, and paving the rest of it
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;

// The same four numbers for the same square of ground, always.
export function chance(i, j, salt = 0) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt + 1, 0x9e3779b1)) | 0;
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const bell = (r) => Math.sqrt(-2 * Math.log(1 - r() * 0.999)) * Math.cos(6.2832 * r());

// The coarse map: everything known about the whole valley.
export class Atlas {
  constructor(m) {
    Object.assign(this, m); this.n = Math.round(Math.sqrt(m.height.length)); this.cell = m.size / this.n; this.m = Math.round(Math.sqrt(m.covers.length / 4)); this.k = Math.round(Math.sqrt(m.rough.length));
    const bins = (lines, stride) => {                      // which stretches of a line pass near each 32 m square
      const map = new Map();
      lines.forEach((L, l) => { for (let i = 0; i + 1 < L.length / stride; i++) { const x = (L[i * stride] + L[(i + 1) * stride]) / 2, z = (L[i * stride + 1] + L[(i + 1) * stride + 1]) / 2, a = Math.floor(x / 32), b = Math.floor(z / 32); for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const key = (a + p) * 4096 + b + q; let c = map.get(key); if (!c) map.set(key, c = []); c.push(l, i); } } });
      return map;
    };
    // Trees that stand where somebody put them, by the 128 m square they are in.
    if (m.laid) { const P = m.laid, sets = this.laidBins = new Map(); for (let k = 0; k < P.length; k += 7) if (P[k + 6] < STONES) { const key = Math.floor(P[k] / TILE) * 4096 + Math.floor(P[k + 1] / TILE); let c = sets.get(key); if (!c) sets.set(key, c = []); c.push(k); } }
    if (m.planted) { const P = m.planted, sets = this.plantBins = new Map(); for (let k = 0; k < P.length; k += 6) { const key = Math.floor(P[k] / TILE) * 4096 + Math.floor(P[k + 1] / TILE); let c = sets.get(key); if (!c) sets.set(key, c = []); c.push(k); } }
    if (m.lone) { const P = m.lone, sets = this.loneBins = new Map(); for (let k = 0; k < P.length; k += 4) { const key = Math.floor(P[k] / TILE) * 4096 + Math.floor(P[k + 1] / TILE); let c = sets.get(key); if (!c) sets.set(key, c = []); c.push(k); } }
    this.riverBins = bins(m.rivers, 4); this.wayBins = bins(m.ways, 2);
    for (const l of this.lakes ?? []) { const x = l.ring.map((q) => q[0]), z = l.ring.map((q) => q[1]); l.box = [Math.min(...x) - 60, Math.min(...z) - 60, Math.max(...x) + 60, Math.max(...z) + 60]; }
    this.wayHeights = m.ways.map((w) => { const h = new Float32Array(w.length / 2); for (let i = 0; i < h.length; i++) h[i] = this.coarse(w[i * 2], w[i * 2 + 1]); return h; });
  }
  // Mountains are kept on a finer net than the rest, so that a cut through one
  // is exact: `peaks` holds them, each with its corner on the net, its size and
  // its heights. Null where there is none.
  peak(x, z) {
    const { edge, cell } = this.grid, gx = (x + edge) / cell, gz = (z + edge) / cell, i = Math.floor(gx), j = Math.floor(gz);
    for (const { i: a, j: b, w, h, H } of this.peaks) { if (i < a || j < b || i >= a + w - 1 || j >= b + h - 1) continue; const f = gx - i, g = gz - j, k = (j - b) * w + i - a, p = H[k] + (H[k + 1] - H[k]) * f, q = H[k + w] + (H[k + w + 1] - H[k + w]) * f; return p + (q - p) * g; } return null;
  }
  // Height of the coarse map, rounded through its samples.
  coarse(x, z) {
    if (this.peaks) { const y = this.peak(x, z); if (y !== null) return y; }
    const { n, height: H } = this, u = clamp((x + this.size / 2) / this.cell - 0.5, 1, n - 2.001), v = clamp((z + this.size / 2) / this.cell - 0.5, 1, n - 2.001), i = u | 0, j = v | 0, a = u - i, b = v - j;
    const c = (p, q, r, s, t) => q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
    const row = (k) => { const o = k * n + i; return c(H[o - 1], H[o], H[o + 1], H[o + 2], a); };
    return c(row(j - 1), row(j), row(j + 1), row(j + 2), b);
  }
  // 0 woods, 1 meadow tone, 2 red groves, 3 bare rock
  cover(x, z, c) { const { m, covers: C } = this, u = clamp((x / this.size + 0.5) * m - 0.5, 0, m - 1.001), v = clamp((z / this.size + 0.5) * m - 0.5, 0, m - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = (j * m + i) * 4 + c, w = m * 4; return mix(mix(C[o], C[o + 4], a), mix(C[o + w], C[o + w + 4], a), b) / 255; }
  // Rough ground in the small, taken from real high country. Mean 0, spread 1.
  noise(x, z, size, seed) { const { k, rough: R, guest: g } = this; if (g) { x -= g.dx; z -= g.dz; } let u = x / size + 61.7 * seed, v = z / size + 97.3 * seed; const i0 = Math.floor(u), j0 = Math.floor(v), a = u - i0, b = v - j0, w = k - 1, i = i0 & w, j = (j0 & w) * k, p = (i0 + 1) & w, q = ((j0 + 1) & w) * k; return mix(mix(R[j + i], R[j + p], a), mix(R[q + i], R[q + p], a), b) / 40; }
  // The nearest water: how far to its middle, half its width, its level, and how fast it falls there.
  water(x, z, out) {
    out.d = 1e4; const c = this.riverBins.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32)); if (!c) return this.lakes ? this.lake(x, z, out) : out;
    for (let k = 0; k < c.length; k += 2) {
      const L = this.rivers[c[k]], o = c[k + 1] * 4, ax = L[o], az = L[o + 1], bx = L[o + 4] - ax, bz = L[o + 5] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)), dx = x - ax - bx * t, dz = z - az - bz * t, d = Math.sqrt(dx * dx + dz * dz);
      if (d < out.d) { out.d = d; out.half = mix(L[o + 2], L[o + 6], t); out.level = mix(L[o + 3], L[o + 7], t); out.drop = L[o + 3] - L[o + 7]; }
    }
    return this.lakes ? this.lake(x, z, out) : out;
  }
  // Lakes, on maps that have any. `shore` holds how many quarter metres each 8 m of
  // the map lies outside one. They answer as a river of their own would.
  lake(x, z, out) {
    for (const { box: b, level } of this.lakes) {
      if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) continue; const { shore: S } = this, n = Math.round(Math.sqrt(S.length)), u = clamp((x / this.size + 0.5) * n - 0.5, 0, n - 1.001), v = clamp((z / this.size + 0.5) * n - 0.5, 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, o = j * n + i, e = mix(mix(S[o], S[o + 1], a), mix(S[o + n], S[o + n + 1], a), v - j) / 4 - 32;
      if (e < 31 && e < out.d - (out.d < 900 ? out.half : 0)) { out.half = LAKE; out.d = e + LAKE; out.level = level; out.drop = 0; }
    }
    return out;
  }
  // How much of a place belongs to the winter of The Overlook (0) and to the Pall (1).
  region(x, z, c) { const C = this.biomes; if (!C) return 0; const m = Math.round(Math.sqrt(C.length / 2)), u = clamp((x / this.size + 0.5) * m - 0.5, 0, m - 1.001), v = clamp((z / this.size + 0.5) * m - 0.5, 0, m - 1.001), i = u | 0, j = v | 0, a = u - i, o = (j * m + i) * 2 + c, w = m * 2; return mix(mix(C[o], C[o + 2], a), mix(C[o + w], C[o + w + 2], a), v - j) / 255; }
  // A place in the metres of The Overlook's own scene, which lies turned in this map, and how deep inside its square it is.
  // Its heights and how far its river is are its own, read as they were measured.
  native(A, out) { const { n, half: R } = this.inset, u = clamp(out.x + R, 0, n - 1.001), v = clamp(out.z + R, 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, o = j * n + i; return mix(mix(A[o], A[o + 1], a), mix(A[o + n], A[o + n + 1], a), v - j); }
  into(x, z, out) { const { at, turn: T, home, half } = this.inset, e = x - at[0], s = z - at[1]; out.x = T[0] * e + T[2] * s + home[0]; out.z = T[1] * e + T[3] * s + home[1]; out.deep = half - Math.max(Math.abs(out.x), Math.abs(out.z)); return out; }
  way(x, z, out) {
    out.d = 1e4; out.half = 0; const c = this.wayBins.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32)); if (!c) return out;
    for (let k = 0; k < c.length; k += 2) {
      const L = this.ways[c[k]], i = c[k + 1], o = i * 2, ax = L[o], az = L[o + 1], bx = L[o + 2] - ax, bz = L[o + 3] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)), dx = x - ax - bx * t, dz = z - az - bz * t, d = Math.sqrt(dx * dx + dz * dz) - (this.wide?.[c[k]] ?? 0);      // `wide`: how much broader than a footpath it is, to either side
      if (d < out.d) { out.d = d; out.half = this.wide?.[c[k]] ?? 0; out.y = mix(this.wayHeights[c[k]][i], this.wayHeights[c[k]][i + 1], t); }
    }
    return out;
  }
  // How far a place is from the nearest street or square of a town (below 0 on it), and how well that is paved.
  street(g, x, z, out) {
    out.d = 1e4; out.half = 0; out.paved = 0; if (!g.streets) return out; const [sx, sz, sr] = g.square, q = Math.hypot(x - sx, z - sz) - sr; out.d = q; out.paved = g.kind === 'city' ? 1 : g.kind === 'village' ? 0 : 0.96;
    for (const [ax, az, ex, ez, half, paved] of g.streets) { const bx = ex - ax, bz = ez - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)), d = Math.hypot(x - ax - bx * t, z - az - bz * t) - half; if (d < out.d) { out.d = d; out.half = half; out.paved = paved; } }
    return out;
  }
  // A tree of the open woods, one for each square of a grid. Wider grids give
  // the same woods more coarsely, for the distance.
  tree(ci, cj, cell, salt = 0) {
    const r = chance(ci, cj, salt), x = (ci + 0.14 + r() * 0.72) * cell, z = (cj + 0.14 + r() * 0.72) * cell, a = r(), b = r(), c = r(), d = r(), e = r(), f = r();
    if (Math.abs(x) > this.size / 2 - 4 || Math.abs(z) > this.size / 2 - 4 || a > this.cover(x, z, 0) * 1.04) return null;
    if (this.biomes && this.region(x, z, 0) > c) return this.planted ? this.winterTree(x, z, b, d, e, f) : null;
    const hue = this.cover(x, z, 2) + (b - 0.5) * 0.62, spread = c < 0.14, tone = f < 0.055 ? 3 : hue < 0.43 ? 0 : hue < 0.72 ? 1 : 2;
    return { ...this.fate(x, z, e), kind: spread ? 'spread' : 'maple', x, z, scale: spread ? 0.42 + d * 0.2 : 1.9 + d * 1.2, yaw: e * 6.283, a: tone, b: tone === 0 ? 1 : tone === 2 ? 1 : f < 0.5 ? 0 : 2, mix: 0.35, wide: 0.86 + b * 0.25, tilt: (d * 7 % 1) * 0.07, to: e * 19 };
  }
  // In the Pall a tree is dead. Toward its border some still are not, and some hold a few last leaves.
  // Near the kiln every tree leans away from it.
  splay(x, z, tilt, to) { const K = this.heart === undefined ? (this.heart = this.biomes ? this.houses.find((h) => h.plan === 20) ?? null : null) : this.heart; if (!K) return { tilt, to }; const dx = x - K.x, dz = z - K.z, d = Math.hypot(dx, dz); return d < 260 ? { tilt: tilt + 0.46 * smooth(150, 12, d) + 0.10 * smooth(260, 90, d), to: Math.atan2(dx, -dz) + (tilt - 0.03) * 6 } : { tilt, to }; }
  fate(x, z, e) { const p = this.biomes ? this.region(x, z, 1) : 0, a = e * 7.31 % 1; return p > 0.1 + a * 0.55 ? { dead: p > 0.8 || a < 0.4 ? 1 : 0.9 } : null; }
  // One that grows by itself in the winter country: firs on the heights and in stands of their own,
  // ash, maple and a few oaks among them lower down, in the shares The Overlook has them. None on a
  // wall of rock, none where its own trees or those of a picture stand, and fewer toward a summit.
  winterTree(x, z, b, d, e, f) {
    if (this.inset) { const q = this.into(x, z, this.spot ??= { x: 0, z: 0, deep: 0 }); if (q.x > -322 && q.x < 484 && q.z > -330 && q.z < 490) return null; }
    const y = this.coarse(x, z), steep = Math.hypot(this.coarse(x + 4, z) - this.coarse(x - 4, z), this.coarse(x, z + 4) - this.coarse(x, z - 4)) / 8; if (steep > 0.55 + f * 0.3) return null;
    const m = this.onMountain(x, z), high = m ? smooth(0.15, 0.8, m.up) : smooth(90, 150, y); if (m && (m.seen > 0.1 || f < high * 0.9 + 0.15)) return null;
    const stand = 0.5 + 0.5 * Math.sin(x * 0.019 + 1.9 * Math.sin(z * 0.011 + 0.7)) * Math.sin(z * 0.023 + 1.3 * Math.sin(x * 0.014)), fir = b < 0.10 + stand * 0.72 + high, k = (b * 7.13 + f) % 1;
    return this.grown(fir ? (d < 0.42 + high * 0.4 ? 1 : 0) : k < 0.63 ? 2 : k < 0.94 ? 4 : 3, x, z, e * 6.283, (0.72 + d * 0.5) * (1 - high * 0.45), f);
  }
  grown(k, x, z, yaw, scale, tone) { return { kind: WINTER[k], x, z, scale: scale * UNIT, yaw, a: 0, b: 0, mix: 0, wide: 1, tone, hill: this.grid && this.onMountain(x, z) ? 1 : 0 }; }
  // Calls `fn` with every planted tree in a box of the map, and whether it stands there whatever the map says.
  plantedIn(x0, z0, x1, z1, fn) {
    const P = this.planted; if (!P) return; for (let i = Math.floor(x0 / TILE); i <= Math.floor((x1 - 1e-4) / TILE); i++) for (let j = Math.floor(z0 / TILE); j <= Math.floor((z1 - 1e-4) / TILE); j++) for (const k of this.plantBins.get(i * 4096 + j) ?? []) { const x = P[k], z = P[k + 1]; if (x >= x0 && x < x1 && z >= z0 && z < z1) fn(this.grown(P[k + 5] % 10, x, z, P[k + 2], P[k + 3], P[k + 4]), P[k + 5] >= 10, k / 6); }
  }
  // The same for trees that stand by themselves: by a road, in a yard, in an orchard. In the winter country they are of that country.
  lonely(k) {
    const P = this.lone, x = P[k], z = P[k + 1], size = P[k + 2], fresh = P[k + 3], r = chance(Math.round(x * 4), Math.round(z * 4), 23), a = r(), b = r(), c = r(), d = r(); if (this.region(x, z, 0) > 0.25 + b * 0.5) return this.grown(a < 0.5 ? 2 : a < 0.8 ? 4 : a < 0.92 ? 3 : 1, x, z, c * 6.283, size * 0.95, d);
    return { ...this.fate(x, z, c), kind: 'maple', x, z, scale: size * 2.3, yaw: c * 6.283, a: a < 0.45 ? 0 : a < 0.75 ? 1 : a < 0.93 ? 2 : 3, b: b < 0.5 ? 1 : 0, mix: 0.35, wide: 0.9 + d * 0.3, ...this.splay(x, z, d * 0.06, c * 19), ...(fresh > 0 && { fresh }) };
  }
  loneIn(x0, z0, x1, z1, fn) { if (!this.lone) return; for (let i = Math.floor(x0 / TILE); i <= Math.floor((x1 - 1e-4) / TILE); i++) for (let j = Math.floor(z0 / TILE); j <= Math.floor((z1 - 1e-4) / TILE); j++) for (const k of this.loneBins.get(i * 4096 + j) ?? []) { const x = this.lone[k], z = this.lone[k + 1]; if (x >= x0 && x < x1 && z >= z0 && z < z1) fn(this.lonely(k), k / 4); } }
  // Hedges round the fields: bushes one after another, with gaps, and a tree in them now and then.
  hedge(x0, z0, x1, z1, fn) {
    for (const [n, R] of (this.hedges ?? []).entries()) for (let e = 0; e < R.length; e++) {
      const [ax, az] = R[e], [bx, bz] = R[(e + 1) % R.length]; if (Math.max(ax, bx) < x0 - 2 || Math.min(ax, bx) > x1 + 2 || Math.max(az, bz) < z0 - 2 || Math.min(az, bz) > z1 + 2) continue; const long = Math.hypot(bx - ax, bz - az), m = Math.floor(long / 1.5);
      for (let k = 0; k < m; k++) { const t = (k + 0.5) / m, r = chance(n * 61 + e, k, 29), x = ax + (bx - ax) * t + (r() - 0.5) * 0.9, z = az + (bz - az) * t + (r() - 0.5) * 0.9; if (x < x0 || x >= x1 || z < z0 || z >= z1) continue; const gap = Math.sin(k * 0.11 + n * 2.3 + e) + 0.7 * Math.sin(k * 0.047 + n); if (gap > 1.05) continue; fn(x, z, r, k % 11 === 5); }
    }
  }
  // How far up a mountain a place is, 0 to 1, and how much of it the picture of that mountain shows. Null off the mountains.
  onMountain(x, z) {
    const { edge, cell } = this.grid, i = Math.floor((x + edge) / cell), j = Math.floor((z + edge) / cell); for (const p of this.peaks) { if (!p.open || i < p.i || j < p.j || i >= p.i + p.w - 1 || j >= p.j + p.h - 1) continue; if (!p.span) { let lo = 1e9, hi = -1e9; for (const y of p.H) { if (y < lo) lo = y; if (y > hi) hi = y; } p.span = [lo, hi]; } const w = Math.ceil(p.w / 2), o = ((j - p.j >> 1) * w + (i - p.i >> 1)) * 2; return p.span[1] - p.span[0] < 90 ? null : { up: (p.H[(j - p.j) * p.w + i - p.i] - p.span[0]) / (p.span[1] - p.span[0]), seen: p.open[o + 1] / 255 }; } return null;
  }
}

// How far a place is from a building's walls.
const boxFar = (x, z, h, plans) => { const c = Math.cos(h.yaw), s = Math.sin(h.yaw), dx = x - h.x, dz = z - h.z, a = dx * c - dz * s, b = dx * s + dz * c; let d = 1e9; for (const [mu, mv, hu, hv] of plans[h.plan].solid) { const u = Math.max(Math.abs(a - mu) - hu, 0), v = Math.max(Math.abs(b - mv) - hv, 0); d = Math.min(d, u * u + v * v); } return Math.sqrt(d); };

export class TileMaker {
  constructor(atlas) { const g = atlas.guest; if (g) this.guest = { ...g, i: g.dx / TILE, j: g.dz / TILE, made: new TileMaker(new Atlas(g.land)) }; if (atlas.inset) this.N = { x: 0, z: 0, deep: -1 }; this.atlas = atlas; this.woods = new Map(); this.W = { d: 0, half: 0, level: 0, drop: 0 }; this.Y = { d: 0, y: 0 }; this.R = { d: 0, paved: 0 }; this.far = (x, z, h) => boxFar(x, z, h, atlas.info.houses); }
  towns(x0, z0, pad) {
    const L = this.atlas.hamlets.filter((g) => { const r = pad + (g.kind ? g.r : 0); return g.x > x0 - r && g.x < x0 + TILE + r && g.z > z0 - r && g.z < z0 + TILE + r; }); if (!this.atlas.biomes) return L;
    return L.map((g) => (g.streets ? { ...g, streets: g.streets.filter(([ax, az, bx, bz]) => Math.max(ax, bx) > x0 - 40 && Math.min(ax, bx) < x0 + TILE + 40 && Math.max(az, bz) > z0 - 40 && Math.min(az, bz) < z0 + TILE + 40) } : g));      // of a great town only the streets that come near
  }
  near(list, x0, z0, pad) { return list.filter((o) => o.x > x0 - pad && o.x < x0 + TILE + pad && o.z > z0 - pad && o.z < z0 + TILE + pad); }
  edge(x, z) { const A = this.atlas, { N } = this; if (N && A.into(x, z, N).deep > 4) { this.W.level = A.inset.up; this.W.half = 8; return clamp(A.native(A.inset.D, N), -8, 90); } const W = A.water(x, z, this.W); return W.d > 900 ? 90 : W.d - W.half - 0.28 * this.atlas.noise(x, z, 2.2, 1) * clamp(W.half / 3, 0.4, 1); }

  // A patch of another map, taken over as it stands: which of its tiles this one is, or null.
  hosts(i, j) { const g = this.guest, [a, b] = g?.tiles ?? [0, 0], u = i - (g?.i ?? 0), v = j - (g?.j ?? 0); return g && u >= a && u < b && v >= a && v < b ? [u, v] : null; }
  lent(i, j) {
    const g = this.guest, t = g.made.make(...this.hosts(i, j)), { dx, dz, up } = g; t.i = i; t.j = j; for (let k = 0; k < t.height.length; k++) t.height[k] += up;
    t.plants = t.plants.map((p) => this.moved(p)); for (const s of t.stones) { s.x += dx; s.z += dz; s.y += up; } return t;
  }
  moved(p) { const { dx, dz, up } = this.guest; return { ...p, x: p.x + dx, z: p.z + dz, ...(p.y !== undefined && { y: p.y + up }), seed: [p.x, p.z] }; }

  // Height at any point, from first principles.
  ground(x, z, e, W, Y, village) {
    const A = this.atlas; let h = A.coarse(x, z);
    const crag = A.cover(x, z, 3), calm = (village > 0 ? 1 - village * 0.8 : 1) * (A.relief ?? 1);      // `relief`: how uneven this map is in the small
    h += (0.24 * A.noise(x, z, 17, 2) + 0.035 * A.noise(x, z, 5, 3) + crag * (0.55 * A.noise(x, z, 9, 5) + 0.16 * A.noise(x, z, 2.7, 6))) * calm;
    if (Y.d < 3.6 && e > 2) h = mix(h, Y.y - 0.07, smooth(3.6, 0.9, Y.d) * smooth(2, 6, e));
    if (e < 30) {
      const near = e < 0 ? W.level - 0.12 - 0.42 * smooth(0, 1.5, -e) + 0.14 * smooth(0.35, 0, -e) - (W.half > 6 ? 0.13 * W.half * smooth(1, W.half * 0.8, -e) : 0) : W.level + 0.02 + 0.44 * smooth(-0.05, 0.62, e) + 0.32 * smooth(0.4, 7, e) + 0.55 * smooth(5, 40, e) + smooth(1, 9, e) * 0.14 * A.noise(x, z, 17, 2);
      h = mix(near, h, smooth(4, 26, e));
    }
    return h;
  }

  // The trees of one tile, without their exact height. Kept, because the light
  // on a tile needs its neighbours' trees too.
  trees(i, j) {
    const key = i * 4096 + j; let list = this.woods.get(key); if (list) return list; const own = this.hosts(i, j); if (own) { list = this.guest.made.trees(...own).map((p) => this.moved(p)); this.woods.set(key, list); return list; }
    const A = this.atlas, x0 = i * TILE, z0 = j * TILE, C = 8, n = TILE / C, houses = this.near(A.houses, x0, z0, 16), cliffs = this.near(A.cliffs, x0, z0, 40), greens = this.towns(x0, z0, 20), Y = { d: 0, y: 0 }; list = [];
    const clear = (x, z, room) => this.edge(x, z) > 1.0 + room && A.way(x, z, Y).d > 1.4 + room && greens.every((g) => g.home || (g.kind ? A.street(g, x, z, this.R).d > 0.8 + room : Math.hypot(g.x - x, g.z - z) > 11 + room)) && houses.every((h) => this.far(x, z, h) > (h.plan > 5 ? 2.6 : 2) + room) && cliffs.every((c) => { const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), dx = x - c.x, dz = z - c.z, u = Math.abs(dx * cs - dz * sn), v = dx * sn + dz * cs; return u > (c.kind ? 4.6 : 10.5) * c.scale || v < -4.2 * c.scale || v > 7 + c.scale * 2; });
    if (A.home && Math.abs(x0 + 64) < HOME && Math.abs(z0 + 64) < HOME) for (const t of [...A.home.trees, ...A.home.shrubs]) { if (t.x >= x0 && t.x < x0 + TILE && t.z >= z0 && t.z < z0 + TILE) list.push(t); }
    A.plantedIn?.(x0, z0, x0 + TILE, z0 + TILE, (t, sure) => { if (sure || clear(t.x, t.z, 1.2)) list.push(t); });
    A.loneIn?.(x0, z0, x0 + TILE, z0 + TILE, (t) => { if (clear(t.x, t.z, 0.5)) list.push(t); });
    if (A.hedges) A.hedge(x0, z0, x0 + TILE, z0 + TILE, (x, z, r, tall) => {
      if (!clear(x, z, 0.3)) return; if (A.region(x, z, 0) > 0.3 + r() * 0.4) { if (tall) list.push(A.grown(r() < 0.5 ? 2 : 4, x, z, r() * 6.283, 0.45 + r() * 0.35, r())); return; } const a = r();
      if (tall && a < 0.35) list.push({ ...A.fate(x, z, r()), kind: 'maple', x, z, scale: 1.3 + r() * 0.9, yaw: r() * 6.283, a: r() < 0.5 ? 0 : 1, b: 1, mix: 0.35, wide: 1, tilt: 0.04, to: r() * 19 }); else list.push({ ...A.fate(x, z, a), kind: a < 0.6 ? 'shrub' : 'shrub2', x, z, scale: 0.62 + r() * 0.42, yaw: r() * 6.283, a: r() < 0.5 ? 0 : r() < 0.6 ? 3 : 1, b: 1, mix: 0.35, wide: 1 });
    });
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const t = A.tree(i * n + a, j * n + b, C); if (!t || (A.home && Math.abs(t.x) < 125 && Math.abs(t.z) < 125) || !clear(t.x, t.z, t.kind === 'spread' ? 2.4 : 1.2)) continue;
      if (chance(i * n + a, j * n + b, 11)() < 0.66 * smooth(30, 8, this.edge(t.x, t.z))) continue;      // woods open up along the streams, so the hills show
      list.push(t); const r = chance(i * n + a, j * n + b, 9); if (r() > 0.27 || t.tone !== undefined) continue;
      const w = r() * 6.283, q = 1 + r() * 2.5, x = t.x + Math.cos(w) * q, z = t.z + Math.sin(w) * q; if (!clear(x, z, 0.3)) continue;
      list.push({ ...A.fate(x, z, q), kind: r() < 0.5 ? 'shrub' : 'shrub2', x, z, scale: 0.5 + r() * 0.5, yaw: r() * 6.283, a: r() < 0.6 ? t.a : r() < 0.5 ? 1 : 2, b: 1, mix: 0.35, wide: 1 });
    }
    for (const g of greens) if (g.tree && g.tree[0] >= x0 && g.tree[0] < x0 + TILE && g.tree[1] >= z0 && g.tree[1] < z0 + TILE) list.push(A.region(...g.tree, 0) > 0.5 ? A.grown(3, ...g.tree, g.x, 1.15, 0.5) : { ...A.fate(...g.tree, 0.5), kind: 'spread', x: g.tree[0], z: g.tree[1], scale: 0.62, yaw: g.x, a: Math.abs(Math.round(g.x)) % 3, b: 1, mix: 0.42, wide: 2.6, hero: true });
    this.woods.set(key, list); if (this.woods.size > 400) this.woods.delete(this.woods.keys().next().value);
    return list;
  }

  make(i, j) {
    if (this.hosts(i, j)) return this.lent(i, j); const A = this.atlas, x0 = i * TILE, z0 = j * TILE, P = RES + 2, H = new Float32Array(P * P), E = new Float32Array(RES * RES), ground = new Uint8Array(RES * RES * 4), slope = new Uint8Array(RES * RES * 4), W = this.W, Y = this.Y, N = A.inset && this.N;
    const houses = this.near(A.houses, x0, z0, A.biomes ? 18 : 6), greens = this.towns(x0, z0, 60).filter((g) => !g.home), home = !!A.home && Math.abs(x0 + 64) < HOME && Math.abs(z0 + 64) < HOME, near9 = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const t of this.trees(i + a, j + b)) if (t.x > x0 - 30 && t.x < x0 + TILE + 30 && t.z > z0 - 30 && t.z < z0 + TILE + 30) near9.push(t);
    const canopy = this.canopy(near9, x0, z0, RES, STEP, 0);
    for (let v = -1; v <= RES; v++) for (let u = -1; u <= RES; u++) {
      const x = x0 + (u + 0.5) * STEP, z = z0 + (v + 0.5) * STEP, o = (v + 1) * P + u + 1, inner = u >= 0 && v >= 0 && u < RES && v < RES;
      // Inside the hand-made plot its own maps rule, easing off at the rim.
      const own = home || (A.home && Math.abs(x) < HOME && Math.abs(z) < HOME) ? smooth(HOME, HOME - 15, Math.max(Math.abs(x), Math.abs(z))) : 0;
      const hu = clamp(Math.round((x + HOME) / STEP - 0.5), 0, 511), hv = clamp(Math.round((z + HOME) / STEP - 0.5), 0, 511), ho = hv * 512 + hu;
      let h = 0, e = 0, way = 1e3, village = 0;
      if (own < 1) {
        e = this.edge(x, z); A.way(x, z, Y); way = Y.d; for (const g of greens) village = Math.max(village, g.kind ? smooth(g.r + 24, g.r - 4, Math.hypot(g.x - x, g.z - z)) : smooth(46, 27, Math.hypot(g.x - x, g.z - z)));
        h = this.ground(x, z, e, W, Y, village); if (N && A.into(x, z, N).deep > 0) { const k = smooth(0, 9, N.deep); h = mix(h, A.native(A.inset.H, N) + A.inset.up, k); e = mix(e, clamp(A.native(A.inset.D, N), -8, 90), k); }
      }
      if (own > 0) h = mix(h, A.home.height[ho], own);
      if (A.biomes && village > 0) for (const b of houses) if (b.plan < 15 && b.plan !== 5 && Math.abs(b.x - x) < 17 && Math.abs(b.z - z) < 17) { const d = this.far(x, z, b); if (d < 2.4) h = mix(h, b.y + 0.1, smooth(2.4, 0.4, d)); }      // the ground is level under a house and before its door
      H[o] = h; if (!inner) continue;
      const k = v * RES + u, q = k * 4, shade = canopy[k]; let litter = 0, meadow = 0, worn = 0, laid = 0;
      if (own < 1) {
        const crag = A.cover(x, z, 3), n4 = A.noise(x, z, 5, 2);
        worn = smooth(1.35, 0.35, way + 0.30 * A.noise(x, z, 1.6, 4) + 0.25 * n4) * smooth(-0.4, 0.8, e);
        if (village > 0) {
          for (const g of greens) {
            if (g.fire) worn = Math.max(worn, smooth(7, 3, Math.hypot(g.fire[0] - x, g.fire[1] - z) + 0.8 * A.noise(x, z, 3, 4)) * 0.8);
            if (g.streets) { const R = A.street(g, x, z, this.R), rag = R.d + 0.22 * A.noise(x, z, 1.4, 5) + 0.12 * n4; worn = Math.max(worn, smooth(1.0, -0.2, rag)); if (R.paved > 0) laid = Math.max(laid, smooth(0.3, -0.15, rag) * smooth(1.05, 1.3, R.paved + 0.3 + 0.20 * A.noise(x, z, 6, 8))); }
          }
          for (const b of houses) {
            let d = this.far(x, z, b), reach = 1.25; if (b.plan >= 20) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, [w, l] = A.info.houses[b.plan].size; d = Math.min(d, Math.hypot(Math.max(Math.abs(dx * c - dz * s) - w / 2, 0), Math.max(Math.abs(dx * s + dz * c) - l / 2, 0))) + (b.was === undefined ? 1.1 * A.noise(x, z, 3, 4) : 0); if (b.was === undefined) reach = b.plan === 20 ? 9 : 4.5; }      // nothing grows on the floor of a ruin, nor round the kiln
            worn = Math.max(worn, smooth(reach, reach * 0.28, d + 0.25 * A.noise(x, z, 1.7, 3)));
          }
        }
        litter = clamp(shade * 1.12 + 0.30 * A.noise(x, z, 5, 6) + 0.14 * A.noise(x, z, 1.5, 7) - 0.24) * smooth(0.3, 1.6, e) * (1 - crag * 0.6) * (1 - 0.55 * laid);
        meadow = clamp(0.5 + (A.cover(x, z, 1) - 0.5) * 0.9 + 0.26 * A.noise(x, z, 11, 8) + 0.16 * A.noise(x, z, 3.5, 9));
        if (A.biomes) {
          litter *= 1 - A.region(x, z, 0);
          // In the Pall the same number says how near the middle of a road or a street a place lies: 1 on it, 0 from four metres off. The ruts are drawn by that.
          const p = A.region(x, z, 1); if (p > 0.02) { let off = Y.d + Y.half; for (const g of greens) if (g.streets) { const R = A.street(g, x, z, this.R); if (R.half) off = Math.min(off, R.d + R.half); } litter = mix(litter, clamp(1 - off / 4), smooth(0.02, 0.3, p)); }
        }
      }
      if (own > 0) { const G = A.home.ground, p = ho * 4; e = mix(clamp(e, -4, 4), (G[p] / 255 - 0.5) * 8, own); litter = mix(litter, G[p + 1] / 255, own); meadow = mix(meadow, G[p + 2] / 255, own); worn = mix(worn, A.home.worn[ho] / 255, own); }
      E[k] = e; ground[q] = clamp(e / 8 + 0.5) * 255 + 0.5; ground[q + 1] = litter * 255 + 0.5; ground[q + 2] = meadow * 255 + 0.5; ground[q + 3] = shade * 255 + 0.5; slope[q + 3] = (laid > 0 ? mix(worn * LAID, 1, laid) : worn * LAID) * 255 + 0.5;
    }
    for (let v = 0; v < RES; v++) for (let u = 0; u < RES; u++) { const o = (v + 1) * P + u + 1, dx = H[o + 1] - H[o - 1], dz = H[o + P] - H[o - P], l = 1 / Math.sqrt(dx * dx + 1 + dz * dz), q = (v * RES + u) * 4; slope[q] = (-dx * l * 0.5 + 0.5) * 255 + 0.5; slope[q + 1] = (-dz * l * 0.5 + 0.5) * 255 + 0.5; }
    const height = new Float32Array(RES * RES); for (let v = 0; v < RES; v++) height.set(H.subarray((v + 1) * P + 1, (v + 1) * P + 1 + RES), v * RES);
    const at = (x, z) => { const u = clamp((x - x0) / STEP + 0.5, 0, P - 1.001), v = clamp((z - z0) / STEP + 0.5, 0, P - 1.001), a = u | 0, b = v | 0, s = u - a, t = v - b, o = b * P + a; return mix(mix(H[o], H[o + 1], s), mix(H[o + P], H[o + P + 1], s), t); };
    const plants = this.trees(i, j).map((t) => ({ ...t, y: at(t.x, t.z) - (t.hero ? 0.1 : t.kind.startsWith('shrub') ? 0.03 : 0.06) }));
    return { i, j, height, ground, slope, plants, stones: this.stones(i, j, E, at, home), ...this.light(i, j, near9, home), near9 };
  }

  // How much leaf hangs over each point, 0 to 1.
  canopy(trees, x0, z0, n, step, pad) {
    const out = new Float32Array(n * n);
    for (const t of trees) {
      if (t.kind.startsWith('shrub')) continue;
      const R = t.scale * (t.kind === 'spread' ? 12 : 1.7), r = R * 1.9, a = Math.max(0, Math.ceil((t.x - r - x0) / step + pad - 0.5)), b = Math.min(n - 1, Math.floor((t.x + r - x0) / step + pad - 0.5)), c = Math.max(0, Math.ceil((t.z - r - z0) / step + pad - 0.5)), d = Math.min(n - 1, Math.floor((t.z + r - z0) / step + pad - 0.5));
      for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) { const dx = x0 + (u - pad + 0.5) * step - t.x, dz = z0 + (v - pad + 0.5) * step - t.z, g = Math.exp(-(dx * dx + dz * dz) / (R * R)) * (BARE[t.kind] || t.dead ? 0.4 : 1), o = v * n + u; if (g > out[o]) out[o] = g; }
    }
    return out;
  }

  stones(i, j, E, at, home) {
    const A = this.atlas, inTown = (x, z) => A.hamlets.some((g) => g.kind && Math.hypot(g.x - x, g.z - z) < g.r + 4), x0 = i * TILE, z0 = j * TILE, out = [], N = A.inset && this.N, add = (r, x, z, m, sink) => { if (N && (A.into(x, z, N).deep > 0 || (A.bare && Math.hypot(x - A.bare[0], z - A.bare[1]) < 40))) return; const k = Math.floor(r() * 13), cold = A.coldRocks && A.region(x, z, 0) > 0.5; out.push({ kind: cold ? A.coldRocks + k : k, x, z, y: at(x, z) - m * (cold ? sink * 0.5 : sink), scale: cold ? m * 1.25 : m, yaw: r() * 6.283 }); };
    // The winter country's own, each where its scene or its picture has it.
    for (const k of this.atlas.laidBins?.get(i * 4096 + j) ?? []) { const P = A.laid, x = P[k], z = P[k + 1]; out.push({ kind: A.coldRocks + P[k + 6], x, z, y: P[k + 2] < -900 ? at(x, z) + P[k + 2] + 999 : P[k + 2], scale: P[k + 4], yaw: P[k + 3] }); }
    if (home) for (const s of A.home.rocks) if (s.x >= x0 && s.x < x0 + TILE && s.z >= z0 && s.z < z0 + TILE) out.push(s);
    const inHome = (x, z) => A.home && Math.abs(x) < 125 && Math.abs(z) < 125;
    const r = chance(i, j, 21);                         // one long draw for the tile
    for (let v = 0; v < RES; v++) for (let u = 0; u < RES; u++) {
      const e = E[v * RES + u]; if (e < -0.75 || e > 0.8) continue;
      const a = r(), x = x0 + (u + r()) * STEP, z = z0 + (v + r()) * STEP; if (inHome(x, z)) continue;
      if (e > -0.45 && e < 0.42 && a < 0.30) add(r, x, z, clamp(Math.exp(-2.75 + 0.4 * bell(r)), 0.035, 0.16), 0.25);
      else if (a > 0.962) add(r, x, z, clamp(Math.exp(-1.9 + 0.55 * bell(r)), 0.07, 0.55), 0.2);
    }
    // Broken rows of larger stones where the bank meets the water.
    for (const L of A.rivers) for (let k = 0; k + 1 < L.length / 4; k++) {
      const x = L[k * 4], z = L[k * 4 + 1]; if (x < x0 - 6 || x >= x0 + TILE + 6 || z < z0 - 6 || z >= z0 + TILE + 6) continue;
      const tx = L[k * 4 + 4] - x, tz = L[k * 4 + 5] - z, l = Math.hypot(tx, tz) || 1, w = L[k * 4 + 2], q = chance(Math.round(x * 8), Math.round(z * 8), 12), bunch = chance(Math.floor(x / 9), Math.floor(z / 9), 13)();
      for (const side of [1, -1]) for (let g = 0; g < l; g += 0.75) {
        let e = w * 0.35; while (e < w + 1.2 && at(x + tx / l * g - tz / l * side * e, z + tz / l * g + tx / l * side * e) < L[k * 4 + 3] - 0.05) e += 0.12;      // out to the waterline
        const p = q(), s = side * (e + bell(q) * 0.24 - (p < 0.09 ? q() * e * 0.75 : 0)),      // some lie out in the stream
           m = clamp(Math.exp(-1.35 + 0.40 * bell(q)), 0.12, 0.5), X = x + tx / l * g - tz / l * s, Z = z + tz / l * g + tx / l * s, r2 = chance(Math.round(X * 16), Math.round(Z * 16), 14); if (p > 0.16 + bunch * 0.5 || X < x0 || X >= x0 + TILE || Z < z0 || Z >= z0 + TILE) continue;
        if (inHome(X, Z) && (Math.hypot(X - A.home.eye[0], Z - A.home.eye[1]) < 5 || A.home.rocks.some((o) => Math.hypot(o.x - X, o.z - Z) < 0.3 + (m + o.scale) * 0.9))) continue; add(r2, X, Z, m, 0.3);
      }
    }
    // Boulders where the water drops.
    for (const L of A.rivers) for (let k = 0; k + 1 < L.length / 4; k++) {
      const x = L[k * 4], z = L[k * 4 + 1]; if (x < x0 || x >= x0 + TILE || z < z0 || z >= z0 + TILE || inHome(x, z)) continue; const drop = L[k * 4 + 3] - L[k * 4 + 7]; if (drop < 0.25) continue;
      const tx = L[k * 4 + 4] - x, tz = L[k * 4 + 5] - z, l = Math.hypot(tx, tz) || 1, w = L[k * 4 + 2];
      for (let q = 0; q < 9; q++) { const s = (r() * 2 - 1) * (w + 0.8), f = r() * l * 1.1, m = 0.22 + r() * 0.36 * Math.min(1.6, 0.7 + drop * 0.5); add(r, clamp(x + tx / l * f - tz / l * s, x0, x0 + TILE - 0.01), clamp(z + tz / l * f + tx / l * s, z0, z0 + TILE - 0.01), m, Math.abs(s) < w * 0.55 ? 0.42 : 0.2); }
    }
    // Big ones out in the woods, more on rocky slopes, and fallen blocks under the cliffs.
    for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
      const x = x0 + (a + r()) * 16, z = z0 + (b + r()) * 16, c = A.cover(x, z, 3), p = r(), m = 0.28 + r() ** 2 * (0.6 + c); if (p > 0.09 + c * 0.75 || inHome(x, z) || E[Math.floor((z - z0) / STEP) * RES + Math.floor((x - x0) / STEP)] < 2 || A.way(x, z, this.Y).d < 2.2 || inTown(x, z)) continue; add(r, x, z, m, 0.28);
    }
    for (const c of this.near(A.cliffs, x0, z0, 34)) { const q = chance(Math.round(c.x), Math.round(c.z), 5); for (let k = 0; k < 10; k++) { const u = (q() * 2 - 1) * 9 * c.scale, v = (2.4 + q() * 3.2) * c.scale, m = clamp(Math.exp(-0.9 + 0.55 * bell(q)), 0.15, 1.3), x = c.x + u * Math.cos(c.yaw) + v * Math.sin(c.yaw), z = c.z - u * Math.sin(c.yaw) + v * Math.cos(c.yaw), w = chance(k, Math.round(c.x), 6); if (x < x0 || x >= x0 + TILE || z < z0 || z >= z0 + TILE || inHome(x, z) || A.way(x, z, this.Y).d < 2) continue; add(w, x, z, m, 0.3); } }
    return out;
  }

  // What a point's light depends on: leaves right above, around, and farther off.
  features(trees, x0, z0) {
    const pad = 28, n = LIGHT + pad * 2, c = this.canopy(trees, x0, z0, n, 1, pad); for (const h of this.near(this.atlas.houses, x0, z0, pad + 6)) if (h.plan > BRIDGE && this.atlas.info.houses[h.plan].size[2] > 6) {      // tall walls keep the sky off too
      const R = Math.hypot(...this.atlas.info.houses[h.plan].size.slice(0, 2)) / 2 + 1; for (let v = Math.max(0, Math.floor(h.z - R - z0 + pad)); v <= Math.min(n - 1, h.z + R - z0 + pad); v++) for (let u = Math.max(0, Math.floor(h.x - R - x0 + pad)); u <= Math.min(n - 1, h.x + R - x0 + pad); u++) if (this.far(x0 + u - pad + 0.5, z0 + v - pad + 0.5, h) < 0.6) c[v * n + u] = Math.max(c[v * n + u], 0.72);
    }
    const blur = (a, r) => { for (let k = 0; k < 2; k++) for (const along of [1, n]) { const across = along === 1 ? n : 1, out = new Float32Array(n * n); for (let q = 0; q < n; q++) { let s = 0; const at = (p) => a[q * across + clamp(p, 0, n - 1) * along]; for (let p = -r; p <= r; p++) s += at(p); for (let p = 0; p < n; p++) { out[q * across + p * along] = s / (2 * r + 1); s += at(p + r + 1) - at(p - r); } } a = out; } return a; };
    return { n, pad, c0: blur(c, 1), c1: blur(c, 4), c2: blur(c, 13) };
  }
  // The light of a tile once more, without the trees and houses that have gone.
  relit(i, j, lost) {
    const x0 = i * TILE, z0 = j * TILE, list = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const t of this.trees(i + a, j + b)) if (t.x > x0 - 30 && t.x < x0 + TILE + 30 && t.z > z0 - 30 && t.z < z0 + TILE + 30 && !lost.some((q) => Math.hypot(q[0] - t.x, q[1] - t.z) < 0.3)) list.push(t);
    return this.light(i, j, list, !!this.atlas.home && Math.abs(x0 + 64) < HOME && Math.abs(z0 + 64) < HOME, lost);
  }
  static terms(f, o, out) { const a = f.c0[o], b = f.c1[o], c = f.c2[o]; out[0] = 1; out[1] = a; out[2] = b; out[3] = c; out[4] = b * b; out[5] = c * c; out[6] = a * c; out[7] = b * c; return out; }

  // The four light numbers for each metre of ground, and for the air above it
  // at five heights: Blender's own over the hand-made plot, and elsewhere what
  // Blender's light turned out to depend on.
  light(i, j, trees, home, lost = []) {
    const A = this.atlas, fit = A.fit; if (!fit) return {}; const x0 = i * TILE, z0 = j * TILE, f = this.features(trees, x0, z0), t = new Float32Array(8), glow = new Uint8Array(LIGHT * LIGHT * 4), air = [new Uint8Array(AIR * AIR * 5 * 4), new Uint8Array(AIR * AIR * 5 * 4)];
    // Blender's own answer no longer holds where something has been knocked down.
    const kept = (x, z) => { let k = 1; for (const q of lost) k = Math.min(k, smooth(q[2] * 0.6, q[2] * 1.3, Math.hypot(q[0] - x, q[1] - z))); return k; };
    const work = (w, k) => { let s = 0; for (let q = 0; q < 8; q++) s += w[k * 8 + q] * t[q]; return clamp(s) * 255 + 0.5; };
    for (let v = 0; v < LIGHT; v++) for (let u = 0; u < LIGHT; u++) {
      TileMaker.terms(f, (v + f.pad) * f.n + u + f.pad, t); const o = (v * LIGHT + u) * 4, x = x0 + u + 0.5, z = z0 + v + 0.5, own = home ? smooth(HOME, HOME - 15, Math.max(Math.abs(x), Math.abs(z))) * kept(x, z) : 0;
      for (let k = 0; k < 4; k++) { const g = own < 1 ? work(fit.ground, k) : 0; glow[o + k] = own > 0 ? mix(g, A.home.glow[(clamp(Math.floor(z + HOME), 0, 255) * 256 + clamp(Math.floor(x + HOME), 0, 255)) * 4 + k], own) : g; }
    }
    for (let v = 0; v < AIR; v++) for (let u = 0; u < AIR; u++) {
      TileMaker.terms(f, (v * 4 + 2 + f.pad) * f.n + u * 4 + 2 + f.pad, t); const x = x0 + u * 4 + 2, z = z0 + v * 4 + 2, own = home ? smooth(HOME, HOME - 15, Math.max(Math.abs(x), Math.abs(z))) * kept(x, z) : 0;
      for (let s = 0; s < 2; s++) for (let h = 0; h < 5; h++) { const w = fit.air.subarray((s * 5 + h) * 32), o = ((h * AIR + v) * AIR + u) * 4, p = (((s * 5 + h) * 64 + clamp(Math.floor((z + HOME) / 4), 0, 63)) * 64 + clamp(Math.floor((x + HOME) / 4), 0, 63)) * 4; for (let k = 0; k < 4; k++) { const g = own < 1 ? work(w, k) : 0; air[s][o + k] = own > 0 ? mix(g, A.home.air[p + k], own) : g; } }
    }
    return { glow, up: air[0], down: air[1] };
  }

  // Where the sun reaches the ground of a tile, from the crowns and roofs it
  // has to pass. Worked out afresh as the sun moves.
  shade(i, j, sun, trees = null, houses = null) {
    const x0 = i * TILE, z0 = j * TILE, A = this.atlas, out = new Float32Array(RES * RES).fill(1), y = Math.max(sun[1], 0.2), l = Math.hypot(sun[0], sun[2]), ux = sun[0] / l, uz = sun[2] / l, cot = l / y, size = A.info;
    const cast = (x, z, up, rx, ry, dense, edge = 0.35) => {
      const cx = x - ux * cot * up, cz = z - uz * cot * up, L = Math.sqrt(rx * rx + ry * cot * ry * cot), r = Math.max(L, rx), a = Math.max(0, Math.ceil((cx - r - x0) / STEP - 0.5)), b = Math.min(RES - 1, Math.floor((cx + r - x0) / STEP - 0.5)), c = Math.max(0, Math.ceil((cz - r - z0) / STEP - 0.5)), d = Math.min(RES - 1, Math.floor((cz + r - z0) / STEP - 0.5));
      for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) { const dx = x0 + (u + 0.5) * STEP - cx, dz = z0 + (v + 0.5) * STEP - cz, p = (dx * ux + dz * uz) / L, q = (dx * uz - dz * ux) / rx, g = p * p + q * q; if (g < 1) out[v * RES + u] *= 1 - dense * smooth(1, edge, g); }
    };
    if (!trees) { trees = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) trees.push(...this.trees(i + a, j + b)); }
    // A crown is a heap of leafy clumps with gaps between them, not one ball, and
    // from afar it is that ragged outline on the grass that makes a tree stand there.
    for (const t of trees) {
      const I = size[t.kind], s = t.scale, R = I.reach * s, T = I.height * s;
      if (t.kind.startsWith('shrub')) { cast(t.x, t.z, T * 0.5, R * 0.86, T * 0.42, t.dead ? 0.3 : 0.7, 0.6); continue; }
      if (Math.max(Math.abs(t.x - x0 - TILE / 2), Math.abs(t.z - z0 - TILE / 2)) > TILE / 2 + R + T * cot + 2) continue;
      // A fir is a spire of boughs, and a bare tree lets most of the light through.
      if (t.tone !== undefined || t.dead) { const bare = t.dead || BARE[t.kind]; for (let k = 0; k < 6; k++) { const a = t.yaw + k * 2.4, u = (k + 0.6) / 6; cast(t.x + (bare ? Math.cos(a) * R * 0.4 : 0), t.z + (bare ? Math.sin(a) * R * 0.4 : 0), T * (0.12 + u * 0.78), R * (bare ? 0.45 : 0.92 * (1 - u) + 0.08), T * 0.15, bare ? 0.24 : 0.62, 0.5); } cast(t.x, t.z, T * 0.2, 0.3, T * 0.2, 0.5, 0.5); continue; }
      cast(t.x, t.z, T * 0.66, R * 0.46, T * 0.24, 0.62, 0.55); const m = 7, r0 = Math.abs(Math.sin(t.x * 12.9 + t.z * 78.2)) * 6.283;
      for (let k = 0; k < m; k++) { const a = r0 + k * 6.283 / m, v = Math.abs(Math.sin(r0 * 31.7 + k * 4.71)), w = 0.60 + v * 0.20; cast(t.x + Math.cos(a) * R * w, t.z + Math.sin(a) * R * w, T * (0.50 + ((k * 3) % m) / m * 0.34), R * (0.27 + v * 0.13), T * 0.13, 0.66, 0.62); }
      for (let k = 0; k < 3; k++) cast(t.x, t.z, T * (0.06 + k * 0.13), 0.34 + s * 0.12, T * 0.09, 0.5, 0.5);
    }
    for (const h of houses ?? this.near(A.houses, x0, z0, 46)) {
      if (h.plan === BRIDGE) continue; if (h.plan < BRIDGE) { cast(h.x, h.z, 1.9, 4.1, 2.6, 0.95); continue; }
      const { solid, size: [, , tall] } = A.info.houses[h.plan], c = Math.cos(h.yaw), s = Math.sin(h.yaw); if (tall < 3) continue;
      for (const [mu, mv, hu, hv] of solid) { const n = Math.max(1, Math.round(hu / hv)), m = Math.max(1, Math.round(hv / hu)); for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) { const u = mu + ((a + 0.5) / n * 2 - 1) * hu, v = mv + ((b + 0.5) / m * 2 - 1) * hv, r = Math.max(hu / n, hv / m); cast(h.x + u * c + v * s, h.z - u * s + v * c, tall * 0.42, r * 1.15, tall * 0.44, 0.95); } }
    }
    for (const h of A.farms ?? []) { if (Math.hypot(h.x - x0 - TILE / 2, h.z - z0 - TILE / 2) > TILE + 20) continue; const c = Math.cos(h.yaw), s = Math.sin(h.yaw), hu = h.size[0] / 2, hv = h.size[1] / 2, n = Math.max(1, Math.round(hu / hv)), tall = 7.5 * h.scale[1]; for (let a = 0; a < n; a++) { const u = ((a + 0.5) / n * 2 - 1) * hu; cast(h.x + u * c, h.z - u * s, tall * 0.42, hv * 1.15, tall * 0.44, 0.95); } }
    const b = new Uint8Array(RES * RES); for (let k = 0; k < b.length; k++) b[k] = out[k] * 255 + 0.5;
    return b;
  }
}

// Joins the stones of one 16 m square into a single shape, in the square's own
// metres. Small stones get plainer shapes sooner, and far pebbles, less than a
// dot wide by then, are left out.
export function joinStones(stones, L, rocks, layer, ox, oz) {
  const wide = (s) => s.scale * 2.4, least = [0, 0, 0.12, 0.24][L], seen = stones.filter((s) => wide(s) > least), cold = !!rocks[stones[0].kind][0].c, parts = (seen.length ? seen : stones.slice(0, 1)).map((s) => { const size = wide(s), lv = Math.min(3, Math.max(0, L + (size < 0.2 ? 3 : size < 0.42 ? 2 : size < 0.8 ? 1 : size > 4 ? -1 : 0))); return { s, ...rocks[s.kind][lv], y: layer[s.kind] }; });
  const nv = parts.reduce((a, p) => a + p.p.length / 3, 0), ni = parts.reduce((a, p) => a + p.i.length, 0), pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), dye = cold ? new Uint8Array(nv * 4) : null; let v = 0, t = 0;
  for (const { s, p, n, u, i, y, c } of parts) {
    if (dye) dye.set(c, v * 4);
    const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), m = p.length / 3;
    for (let q = 0; q < m; q++) {
      const x = p[q * 3], z = p[q * 3 + 2], a = v + q, nx = n[q * 4], nz = n[q * 4 + 2];
      pos[a * 3] = s.x - ox + (x * cs + z * sn) * s.scale; pos[a * 3 + 1] = s.y + p[q * 3 + 1] * s.scale; pos[a * 3 + 2] = s.z - oz + (z * cs - x * sn) * s.scale;
      nor[a * 4] = nx * cs + nz * sn; nor[a * 4 + 1] = n[q * 4 + 1]; nor[a * 4 + 2] = nz * cs - nx * sn; nor[a * 4 + 3] = y ? 127 : 0;
    }
    uv.set(u, v * 2); for (let q = 0; q < i.length; q++) idx[t + q] = i[q] + v; v += m; t += i.length;
  }
  return { pos, nor, uv, idx, dye };
}

// Where hills keep the sun off the whole map, one look for each 16 m.
export function hillShade(atlas, sun) {
  const n = atlas.n / 2, out = new Uint8Array(n * n), { height: H, n: N } = atlas, l = Math.hypot(sun[0], sun[2]), rise = Math.max(sun[1], 0.06) / l * atlas.cell, dx = sun[0] / l, dz = sun[2] / l;
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
    const i = u * 2 + 1, j = v * 2 + 1, y = H[j * N + i] + 3; let s = 1;
    for (let k = 3; k < 90; k += 1 + (k >> 4)) { const a = Math.round(i + dx * k), b = Math.round(j + dz * k); if (a < 0 || b < 0 || a >= N || b >= N) break; const over = H[b * N + a] - y - rise * k; if (over > 0) { s = Math.min(s, 1 - over / (1.2 + 0.12 * k)); if (s <= 0) { s = 0; break; } } }
    out[v * n + u] = s * 255;
  }
  return out;
}
