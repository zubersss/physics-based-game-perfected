// The land as something that can be changed for good. Mountains are kept whole
// in memory on a net of 1.56 m (the net Verdigris cuts on); everything else is
// read from the fine ground round the player. Blades open trenches in it, falling
// rock leaves craters, and what stands steeper than the soil can hold slides down.
// The picture, the feet, the physics and the shade all read the same land.
//
// All places in here are the map's own metres, not the scene's: the scene is
// moved back by half a kilometre now and then, and a cut must not notice.
import { DataTexture, LinearFilter, Vector2 } from 'three/webgpu';
import { RES, STEP } from '../world/tile.js';
import { splitHeights } from '../world/tilework.js';
import { V3, clamp, rand, smooth, noise2 } from './util.js';
import { CELL, wideHeight } from './net.js';

export { CELL };

export const STONE = 255;                    // STONE marks the bare rock in the face of a cut; up to 250 is how bare soil is
const W = 1024, M = W - 1, B = 64, DEEP = -17, HIGH = 9;    // B: the side of the squares that are sent to the graphics chip
const OFF = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]], DIST = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414].map((d) => d * STEP);
// Two whole numbers, either of them below nought perhaps, as one.
const pair = (n) => ({ join: (i, j) => i * n + j, first: (c) => Math.round((c - (((c % n) + n + n / 2) % n - n / 2)) / n), last: (c) => ((c % n) + n + n / 2) % n - n / 2 });
const TILES = pair(4096), SQUARES = pair(4096), FINE = pair(65536);
const spot = (i, j) => (j & M) * W + (i & M), inTile = (i, j) => (j & (RES - 1)) * RES + (i & (RES - 1)), keyOf = (i, j) => (i >> 8) * 4096 + (j >> 8);

export class Earth {
  constructor(map, { mobile = false } = {}) {
    const g = this.ground = map.ground, { grid } = map.V.layout; this.map = map; this.mobile = mobile; this.size = g.size; this.edge = grid?.edge ?? g.size / 2; this.N = grid?.n ?? Math.ceil(g.size / CELL) + 2; this.top = map.V.layout.high + 20;
    this.peaks = g.atlas.peaks = (g.atlas.peaks ?? []).map((P) => ({ ...P, H: P.H.slice() }));      // the workers keep the land as it was made
    this.any = false; this.tiles = new Map(); this.dirty = new Set(); this.coarse = new Set(); this.list = []; this.mark = new Map(); this.firm = []; this.acc = 0; this.water = { d: 0, half: 0, level: 0, drop: 0 }; this.A0 = this.B0 = 0; this.onSlide = null; this.changed = null; this.bareness = 0;
    this.high = new Uint16Array(B * B * 2); this.flat = new Float32Array(B * B); this.slope = new Uint8Array(B * B * 4); this.skin = new Uint8Array(B * B * 4); this.stagings = new Map(); g.earth = this;
  }
  X(i) { return i * CELL - this.edge; }
  at(v) { return Math.round((v + this.edge) / CELL); }
  // The square of land that a stroke may reach into: 800 m round whoever cuts.
  centre(x, z) { this.A0 = (this.at(x) >> 4 << 4) - 256; this.B0 = (this.at(z) >> 4 << 4) - 256; }
  within(x, z, m = 0) { const a = this.X(this.A0), b = this.X(this.B0), e = this.size / 2 - 4; return x > a + m && z > b + m && x < a + 800 - m && z < b + 800 - m && Math.abs(x) < e && Math.abs(z) < e; }

  // --- how high it is -----------------------------------------------------------
  // The mountain a point of the net belongs to, if it belongs to one.
  of(i, j) { const P = this.P; if (P && i >= P.i && j >= P.j && i < P.i + P.w && j < P.j + P.h) return P; for (const q of this.peaks) if (i >= q.i && j >= q.j && i < q.i + q.w && j < q.j + q.h) return this.P = q; return null; }
  loaded(i, j) { return this.ground.tiles.has(keyOf(i, j)); }
  // The land on the net, without what the fine ground adds. Null off the mountains.
  net(x, z) {
    const gx = (x + this.edge) / CELL, gz = (z + this.edge) / CELL, i = Math.floor(gx), j = Math.floor(gz), P = this.of(i, j); if (!P || i >= P.i + P.w - 1 || j >= P.j + P.h - 1) return null;
    const f = gx - i, g = gz - j, H = P.H, w = P.w, k = (j - P.j) * w + i - P.i, a = H[k] + (H[k + 1] - H[k]) * f, b = H[k + w] + (H[k + w + 1] - H[k + w]) * f; return a + (b - a) * g;
  }
  fine(x, z) { const g = this.ground; return g.height(x - g.ox, z - g.oz); }
  height(x, z) { const y = this.net(x, z); return y === null ? this.fine(x, z) : this.any || this.P.rough ? y + this.more(x, z) : y; }
  // How far the fine ground lies above or below the net.
  more(x, z) {
    const u = x / STEP - 0.5, v = z / STEP - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; if (!this.P.rough && !this.tiles.has(keyOf(i, j)) && !this.tiles.has(keyOf(i + 1, j + 1))) return 0; if (!this.loaded(i, j) || !this.loaded(i + 1, j + 1) || !this.loaded(i + 1, j) || !this.loaded(i, j + 1)) return 0;
    return (this.over(i, j) * (1 - a) + this.over(i + 1, j) * a) * (1 - b) + (this.over(i, j + 1) * (1 - a) + this.over(i + 1, j + 1) * a) * b;
  }
  over(i, j) { const y = this.net((i + 0.5) * STEP, (j + 0.5) * STEP); return y === null ? 0 : this.ground.H[spot(i, j)] - y; }
  // Height at a point of the net: as stored, and with what has been dug there.
  raw(i, j) { const P = this.of(i, j); return P ? P.H[(j - P.j) * P.w + i - P.i] : this.fine(this.X(i), this.X(j)); }
  h(i, j) { const P = this.of(i, j); if (!P) return this.fine(this.X(i), this.X(j)); const y = P.H[(j - P.j) * P.w + i - P.i]; return this.any ? y + this.more(this.X(i), this.X(j)) : y; }
  normal(x, z, out = V3()) { const e = 1.2; return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize(); }
  slopeAt(x, z) { return this.normal(x, z, this.n ??= V3()).y; }
  level(x, z) { const w = this.ground.atlas.water(x, z, this.water); return w.d < w.half + 0.5 ? w.level : -99; }
  depth(x, z) { const w = this.level(x, z); return w < -50 ? -1 : w - this.height(x, z); }
  // Whether a point of the net so high up has water at its foot. Mountains have none.
  wet(i, j, h) { return this.of(i, j) ? false : this.level(this.X(i), this.X(j)) > h - 0.4; }
  // Steepest slope this ground holds.
  hold(x, z) { return this.map.biomes ? this.map.biomes.hold(x, z) : 0.95; }
  raycast(o, d, max = 400) {
    let t = 0, py = 0;
    for (let i = 0; i < 260 && t < max; i++) {
      const y = o.y + d.y * t - this.height(o.x + d.x * t, o.z + d.z * t);
      if (y < 0) { const pt = t - py; let a = Math.max(0, pt), b = t; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (o.y + d.y * m < this.height(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return b; }
      py = clamp(y * 0.45, 0.25, 9); t += py; if (d.y > 0 && o.y + d.y * t > this.top) return -1;
    }
    return -1;
  }

  // --- changing it ----------------------------------------------------------------
  // What is known of a tile that has been changed: its own heights (NaN where it is
  // as it was made), how bare it is, how it was made, and what is still to be done once it is there.
  tile(key) { let t = this.tiles.get(key); if (!t) { this.tiles.set(key, t = { y: new Float32Array(RES * RES).fill(NaN), f: new Uint8Array(RES * RES), wait: [], h0: null, was: null }); this.any = true; const g = this.ground.tiles.get(key); if (g) this.made(key, t, g); } return t; }
  made(key, t, g) { const H = this.ground.H, x = TILES.first(key) * RES, z = TILES.last(key) * RES; t.was = g.slope.slice(); t.h0 = new Float32Array(RES * RES); for (let v = 0; v < RES; v++) { const o = spot(x, z + v); t.h0.set(H.subarray(o, o + RES), v * RES); } }
  bareAt(x, z) { const i = Math.floor(x / STEP), j = Math.floor(z / STEP), t = this.tiles.get(keyOf(i, j)); return t ? Math.min(1, t.f[inTile(i, j)] / 250) : 0; }
  touch(i, j) {
    const a = i >> 6, b = j >> 6, u = i & 63, v = j & 63, D = this.dirty, k = SQUARES.join(a, b); if (k !== this.last || !D.has(k)) D.add(this.last = k); if (u && v && u < 63 && v < 63) return;
    if (!u) D.add(SQUARES.join(a - 1, b)); if (u === 63) D.add(SQUARES.join(a + 1, b)); if (!v) D.add(SQUARES.join(a, b - 1)); if (v === 63) D.add(SQUARES.join(a, b + 1));
  }
  // A record of changes, so that they can be taken back: for each cell its tile, its
  // place there, how high it was, how bare, and whether nothing had touched it before.
  begin() { return { cells: [], net: [], waits: [] }; }
  // Sets one fine cell that is there.
  set(i, j, y, f, rec) { const key = keyOf(i, j), t = this.tile(key), k = inTile(i, j), o = spot(i, j), H = this.ground.H; rec?.cells.push(key, k, H[o], t.f[k], t.y[k] === t.y[k] ? 0 : 1); H[o] = y; t.y[k] = H[o]; t.f[k] = f; this.touch(i, j); }
  // Takes a record of changes back, the last one first.
  back(rec) {
    const g = this.ground; for (const w of rec.waits) { const t = this.tiles.get(w.key), n = t ? t.wait.indexOf(w) : -1; if (n >= 0) t.wait.splice(n, 1); } rec.waits.length = 0;
    for (let c = rec.cells, q = c.length - 5; q >= 0; q -= 5) { const key = c[q], k = c[q + 1], t = this.tile(key); t.f[k] = c[q + 3]; t.y[k] = c[q + 4] ? NaN : c[q + 2]; if (!g.tiles.has(key)) continue; const i = TILES.first(key) * RES + k % RES, j = TILES.last(key) * RES + Math.floor(k / RES); g.H[spot(i, j)] = c[q + 2]; this.mark.delete(FINE.join(i, j)); this.touch(i, j); }
    const N = [...rec.net].reverse(); this.reshape(N.map((n) => n[0]), N.map((n) => n[1]), null, N.map((n) => n[2]));
  }
  // Gives points of the net new heights, to the centimetre, as they are stored. What a cut has
  // taken off leaves bare stone. With `bare` all is put back as it was.
  reshape(K, H, rec = null, bare = null) {
    const { N, size } = this, c = this.ground.atlas.cell; for (let q = 0; q < K.length; q++) {
      const k = K[q], i = k % N, j = Math.floor(k / N), P = this.of(i, j), u = Math.floor((this.X(i) + size / 2) / c), v = Math.floor((this.X(j) + size / 2) / c); this.coarse.add(v * 4096 + u); if (!P) { rec?.net.push([k, 0, 0]); continue; }
      const o = (j - P.j) * P.w + i - P.i, y = bare ? H[q] : Math.round((H[q] + 50) * 100) * 0.01 - 50, f = P.bare ??= new Uint8Array(P.w * P.h); rec?.net.push([k, P.H[o], f[o]]); f[o] = bare ? bare[q] : this.face(P.H[o] - y, f[o]); P.H[o] = y; this.stale(P, i - P.i, j - P.j);
    }
  }

  // The square of a mountain's picture that holds a point of it is out of date, and with a point on a square's rim the next one.
  stale(P, a, b) { const F = P.fresh ??= new Set(); if (a < 0 || b < 0 || a >= P.w || b >= P.h) return; F.add((a >> 6) * 64 + (b >> 6)); if (!(a & 63) && a) F.add(((a >> 6) - 1) * 64 + (b >> 6)); if (!(b & 63) && b) F.add((a >> 6) * 64 + (b >> 6) - 1); if ((a & 63) === 63) F.add(((a >> 6) + 1) * 64 + (b >> 6)); if ((b & 63) === 63) F.add((a >> 6) * 64 + (b >> 6) + 1); }
  // How high a point of a mountain is with all that has been dug there, for its picture. How bare it is goes to `bareness`.
  seen(P, a, b) { const i = Math.floor(this.X(P.i + a) / STEP), j = Math.floor(this.X(P.j + b) / STEP), t = this.tiles.get(keyOf(i, j)), k = inTile(i, j), o = b * P.w + a; this.bareness = P.bare?.[o] ?? 0; if (!t || !(t.y[k] === t.y[k])) return P.H[o]; this.bareness = Math.max(this.bareness, t.f[k]); return t.y[k]; }

  // Visit the fine cells within R of the line a-b, between t0 and t1 of its length: fn(i, j, t, s) with s the distance to the side.
  strip(ax, az, bx, bz, R, t0, t1, fn) {
    const L = Math.hypot(bx - ax, bz - az) || 1e-3, dx = (bx - ax) / L, dz = (bz - az) / L, g = (v) => v / STEP - 0.5, l0 = t0 * L, l1 = t1 * L, zs = [az + dz * l0, az + dz * l1], z0 = Math.floor(g(Math.min(...zs) - R)), z1 = Math.ceil(g(Math.max(...zs) + R));
    for (let j = z0; j <= z1; j++) {
      const z = (j + 0.5) * STEP, vz = z - az; let lo = -1e9, hi = 1e9; const cut = (k, m, a, b) => { if (Math.abs(k) < 1e-6) { if (m < a || m > b) { lo = 1; hi = 0; } return; } let p = (a - m) / k, q = (b - m) / k; if (p > q) { const s = p; p = q; q = s; } lo = Math.max(lo, p); hi = Math.min(hi, q); };
      cut(-dz, vz * dx, -R, R); cut(dx, vz * dz, l0, l1); if (lo > hi) continue; const x0 = Math.ceil(g(ax + lo)), x1 = Math.floor(g(ax + hi));
      for (let i = x0; i <= x1; i++) { const vx = (i + 0.5) * STEP - ax; fn(i, j, (vx * dx + vz * dz) / L, vz * dx - vx * dz); }
    }
  }
  later(key, w, rec) { this.tile(key).wait.push(w); rec?.waits.push(w); }
  // Changes a set of cells at once: put(i, j, metres, bareness). Where the ground is
  // not there yet, it is kept until it is. Returns the record that takes it back.
  open(run, wake = 14, rec = this.begin()) {
    const late = new Map(), { H } = this.ground;
    run((i, j, dd, bare = 0) => {
      if (!dd && !(bare > 0)) return; const key = keyOf(i, j); if (!this.ground.tiles.has(key)) { let l = late.get(key); if (!l) late.set(key, l = []); l.push(inTile(i, j), dd, bare); return; }
      const t = this.tile(key), k = inTile(i, j), y = H[spot(i, j)], base = this.net((i + 0.5) * STEP, (j + 0.5) * STEP) ?? t.h0[k];
      this.set(i, j, clamp(y + dd, Math.min(base + DEEP, y), Math.max(base + HIGH, y)), bare > 0 ? Math.max(t.f[k], Math.min(250, bare * 250)) : t.f[k], rec); if (dd && wake) { const c = FINE.join(i, j); if (!this.mark.has(c)) this.list.push(c); this.mark.set(c, wake); }
    });
    for (const [key, l] of late) this.later(key, { key, add: Float32Array.from(l), rec }, rec); return rec;
  }
  // A new tile has been made: lay down on it all that has happened there.
  arrive(t) {
    const key = TILES.join(t.i, t.j), e = this.tiles.get(key); for (let k = 0; k < RES * RES; k++) { const o = k * 4 + 3; t.ground[o] = (e && e.f[k]) || Math.min(240, t.ground[o]); } if (!e) return;      // the shade of leaves stays below what bare rock counts for const { y, f } = e, H = t.height; e.h0 = H.slice(); e.was = t.slope.slice();
    for (let k = 0; k < y.length; k++) if (y[k] === y[k]) H[k] = y[k];
    for (const w of e.wait) {
      const put = (k, h, g) => { w.rec?.cells.push(key, k, H[k], f[k], y[k] === y[k] ? 0 : 1); H[k] = h; y[k] = H[k]; f[k] = g; };
      if (w.add) for (let q = 0; q < w.add.length; q += 3) { const k = w.add[q], b = w.add[q + 2]; put(k, H[k] + w.add[q + 1], b > 0 ? Math.max(f[k], Math.min(250, b * 250)) : f[k]); }
      if (w.cap) for (let q = 0; q < w.cap.length; q += 2) { const k = w.cap[q], h = w.cap[q + 1]; if (H[k] > h) put(k, h, this.face(H[k] - h, f[k], w.soil)); }
      if (w.rec) { const n = w.rec.waits.indexOf(w); if (n >= 0) w.rec.waits.splice(n, 1); }
    }
    e.wait.length = 0; splitHeights(H, t.high); const at = (u, v) => H[clamp(v, 0, RES - 1) * RES + clamp(u, 0, RES - 1)];
    for (let v = 0; v < RES; v++) for (let u = 0; u < RES; u++) { const k = v * RES + u; if (!(y[k] === y[k])) continue; this.lean(t.slope, k * 4, at(u - 1, v), at(u + 1, v), at(u, v - 1), at(u, v + 1), (u > 0 && u < RES - 1 ? 2 : 1) * STEP, (v > 0 && v < RES - 1 ? 2 : 1) * STEP); this.worn(t.slope, k * 4, f[k]); t.ground[k * 4 + 3] = f[k]; }
  }
  // How bare a place is once so much has been taken off it.
  face(d, was, soil = false) { return soil ? 250 : d > 0.12 ? Math.max(was, d > 0.7 ? STONE : 170) : was; }
  lean(S, o, l, r, u, d, wx, wz) { const dx = (r - l) / wx, dz = (d - u) / wz, q = 1 / Math.sqrt(dx * dx + 1 + dz * dz); S[o] = (-dx * q * 0.5 + 0.5) * 255 + 0.5; S[o + 1] = (-dz * q * 0.5 + 0.5) * 255 + 0.5; }
  // Soil that has been opened is as bare as a trodden path.
  worn(S, o, f) { if (f && f !== STONE) S[o + 3] = Math.max(S[o + 3], f / 250 * 188); }

  // --- what it is opened by --------------------------------------------------------
  // The line a keen blade leaves along a row of points: straight, narrow and deep, with hardly a lip.
  carve(pts, w, depth, rec) {
    const near = new Map(), hw = w / 2, R = hw + 0.7; let L = 0; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), e = 0.25 / Math.max(l, 0.25), from = L; if (l < 0.01) continue; this.strip(a.x, a.z, b.x, b.z, R, -e, 1 + e, (x, z, t, s) => { const q = Math.abs(s), c = FINE.join(x, z), o = near.get(c); if (!o || q < o[0]) near.set(c, [q, from + t * l]); }); L += l; }
    const tp = Math.min(3.5, L * 0.3); return this.open((put) => { for (const [c, [q, at]] of near) { const i = FINE.first(c), j = FINE.last(c), k = smooth(-0.3, tp, at) * smooth(L + 0.3, L - tp, at); if (q < hw) put(i, j, -depth * k * (1 - Math.pow(q / hw, 3) * 0.7), k); else { const e = (q - hw) / 0.7; put(i, j, 0.05 * k * (1 - e), clamp(0.9 - e) * k); } } }, 0, rec);
  }
  // Takes the fine ground down to a surface: fn(x, z) is its height, or null where nothing is to change.
  cap(fn, x0, z0, x1, z1, rec, soil) {
    const late = new Map(), { H } = this.ground; for (let j = Math.floor(z0 / STEP); j <= Math.floor(z1 / STEP); j++) for (let i = Math.floor(x0 / STEP); i <= Math.floor(x1 / STEP); i++) {
      const y = fn((i + 0.5) * STEP, (j + 0.5) * STEP); if (y === null) continue; const key = keyOf(i, j); if (!this.ground.tiles.has(key)) { let l = late.get(key); if (!l) late.set(key, l = []); l.push(inTile(i, j), y); continue; }
      const h = H[spot(i, j)]; if (y < h) { const k = inTile(i, j); this.mark.delete(FINE.join(i, j)); this.set(i, j, y, this.face(h - y, this.tiles.get(key)?.f[k] ?? 0, soil), rec); }
    }
    for (const [key, l] of late) this.later(key, { key, cap: Float32Array.from(l), soil, rec }, rec); return rec;
  }
  flatten(fn, x0, z0, x1, z1, rec = this.begin()) { return this.cap(fn, x0, z0, x1, z1, rec, true); }
  // Takes the stored land down to the floor of a cut, and the fine ground with it:
  // what the net, a metre and a half wide, cannot say at the rim, the fine ground adds.
  lower(q, fl, rec = this.begin()) {
    const { on } = q, { N } = this, x0 = q.x0 - 1, z0 = q.z0 - 1, w = q.x1 - q.x0 + 2, l = q.z1 - q.z0 + 2, act = new Uint8Array(w * l); for (let j = 0; j < l; j++) for (let i = 0; i < w; i++) { const k = (z0 + j) * N + x0 + i; act[j * w + i] = on.has(k) || on.has(k + 1) || on.has(k + N) || on.has(k + N + 1) ? 1 : 0; }
    this.cap((x, z) => { const a = Math.floor((x + this.edge) / CELL) - x0, b = Math.floor((z + this.edge) / CELL) - z0; return a < 0 || b < 0 || a >= w || b >= l || !act[b * w + a] ? null : fl(x, z); }, this.X(x0), this.X(z0), this.X(x0 + w), this.X(z0 + l), rec, false);
    const K = [], H = []; for (const k of on.keys()) { K.push(k); H.push(fl(this.X(k % N), this.X(Math.floor(k / N)))); } this.reshape(K, H, rec); return rec;
  }
  // A bowl with a rim, and what it threw out lying in rays round it.
  crater(x, z, r, depth, { lip = 0.2, rays = 1 } = {}, rec) {
    const sd = x * 0.31 + z * 0.17; return this.open((put) => this.strip(x - r * 2.4, z, x + r * 2.4, z, r * 2.4, 0, 1, (i, j) => {
      const dx = (i + 0.5) * STEP - x, dz = (j + 0.5) * STEP - z, l = Math.hypot(dx, dz), a = Math.atan2(dz, dx), R = r * (1 + 0.12 * noise2(Math.cos(a) * 1.7 + sd, Math.sin(a) * 1.7)), u = l / R; if (u > 2.4) return;
      if (u < 1) put(i, j, -depth * Math.pow(1 - u * u, 1.35) * (1 + 0.08 * noise2(dx * 0.7, dz * 0.7)), 1); else { const e = u - 1, ray = noise2(a * 5 + sd, 4) * 0.5 + 0.5, c = noise2(dx * 0.9, dz * 0.9) * 0.5 + 0.5; put(i, j, depth * lip * Math.exp(-e * e * 16) * smooth(0, 0.08, e) * (0.5 + c), clamp((1 - e / (0.35 + rays * ray)) * 1.1 - c * 0.35)); }
    }), 16, rec);
  }
  // A ragged mouthful torn out of the ground.
  bite(x, z, r, depth, rec) { return this.open((put) => this.strip(x - r, z, x + r, z, r, 0, 1, (i, j) => { const dx = (i + 0.5) * STEP - x, dz = (j + 0.5) * STEP - z, u = Math.hypot(dx, dz) / r * (1 + 0.35 * noise2(dx * 1.1 + x, dz * 1.1 + z)); if (u < 1) put(i, j, -depth * Math.sqrt(1 - u * u), 1); }), 10, rec); }

  // --- what gravity does with it -------------------------------------------------------
  loosen(g) { const i = this.firm.indexOf(g); if (i >= 0) this.firm.splice(i, 1); if (g.kept) { for (const c of g.kept) this.list.push(c); g.kept = null; } }
  slide() {
    const { list, mark, firm } = this, cap = this.mobile ? 7000 : 16000; if (!list.length) return; const H = this.ground.H, next = [], rec = this.begin(), slack = 0.05 + Math.min(0.13, list.length / (this.mobile ? 30000 : 80000)), start = list.length > cap ? (this.turn = ((this.turn || 0) + cap) % list.length) : 0, n = Math.min(cap, list.length); let shown = 0, sum = 0, mx = 0, mz = 0;
    const base = (i, j) => this.net((i + 0.5) * STEP, (j + 0.5) * STEP) ?? this.tiles.get(keyOf(i, j))?.h0?.[inTile(i, j)] ?? H[spot(i, j)];      // a slope that always stood may stand
    for (let q = 0; q < list.length; q++) {
      const c = list[(q + start) % list.length]; if (q >= n) { next.push(c); continue; } const life = mark.get(c); if (life === undefined) continue; const i = FINE.first(c), j = FINE.last(c), t = this.tiles.get(keyOf(i, j)); if (!t || !this.loaded(i, j) || t.f[inTile(i, j)] === STONE) { mark.delete(c); continue; } if (rand() < 0.45) { next.push(c); continue; }
      const x = (i + 0.5) * STEP, z = (j + 0.5) * STEP; if (firm.length) { const g = firm.find((g) => x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1 && g.in(x, z, -1.3)); if (g) { (g.kept ||= []).push(c); continue; } }
      const h = H[spot(i, j)], hold = this.hold(x, z), b0 = base(i, j); let best = 0, to = -1; for (let k = 0; k < 8; k++) { const a = i + OFF[k][0], b = j + OFF[k][1]; if (!this.loaded(a, b)) continue; const ex = h - H[spot(a, b)] - Math.max(hold * DIST[k], b0 - base(a, b) + 0.03); if (ex > best * 1.0001) { best = ex; to = k; } }
      if (best > slack) {
        // walls stand for a moment, then a bite of them goes
        const m = Math.min(best * 0.5, 0.12 + best * 0.3), a = i + OFF[to][0], b = j + OFF[to][1], e = FINE.join(a, b), g = this.tile(keyOf(a, b)).f[inTile(a, b)], f = t.f[inTile(i, j)];
        this.set(i, j, h - m, Math.max(f, Math.min(250, f + m * 420)), rec); this.set(a, b, H[spot(a, b)] + m, g === STONE ? g : Math.max(g, Math.min(250, 90 + m * 500)), rec); sum += m; mx += x * m; mz += z * m;
        if ((mark.get(e) ?? 0) < 12) { if (!mark.has(e)) next.push(e); mark.set(e, 12); } for (let k = 0; k < 4; k++) { const o = FINE.join(i + OFF[k][0], j + OFF[k][1]); if (!mark.has(o)) { mark.set(o, 6); next.push(o); } } mark.set(c, 14); next.push(c);
        if (shown < 5 && m > 0.1 && rand() < 0.03) { shown++; this.onSlide?.(x, h, z, OFF[to]); }
      } else if (life > 5) { mark.set(c, life - 5); next.push(c); } else mark.delete(c);
    }
    this.list = next; if (rec.cells.length) this.changed?.(rec, mx / sum, mz / sum, sum);
  }

  // --- showing it ------------------------------------------------------------------------
  patch(map, data, x, y) { const { stage } = this.ground; let s = this.stagings.get(map); if (!s) { s = new DataTexture(data, B, B, map.format, map.type); s.minFilter = s.magFilter = LinearFilter; this.stagings.set(map, s); } s.image.data = data; s.needsUpdate = true; stage.renderer.copyTextureToTexture(s, map, null, new Vector2(x, y)); }
  // Sends what has changed to the graphics chip, so many squares at a time.
  show(most = this.mobile ? 6 : 12) {
    const { ground: g, high, slope, skin } = this, { H, S, G } = g, m = g.maps;
    for (const c of this.dirty) {
      if (!most--) break; this.dirty.delete(c); const i0 = SQUARES.first(c) * B, j0 = SQUARES.last(c) * B, key = keyOf(i0, j0), t = g.tiles.get(key); if (!t) continue; const e = this.tiles.get(key), y = (i, j, k) => (this.loaded(i, j) ? H[spot(i, j)] : k);
      for (let v = 0, o = 0; v < B; v++) for (let u = 0; u < B; u++, o++) {
        const i = i0 + u, j = j0 + v, p = spot(i, j), k = inTile(i, j), q = k * 4, h = H[p]; this.flat[o] = h; this.lean(t.slope, q, y(i - 1, j, h), y(i + 1, j, h), y(i, j - 1, h), y(i, j + 1, h), 2 * STEP, 2 * STEP); if (e) { t.slope[q + 3] = e.was[q + 3]; this.worn(t.slope, q, e.f[k]); } S[p * 4] = t.slope[q]; S[p * 4 + 1] = t.slope[q + 1]; S[p * 4 + 3] = t.slope[q + 3];
        for (let n = 0; n < 4; n++) { slope[o * 4 + n] = t.slope[q + n]; skin[o * 4 + n] = G[p * 4 + n]; } skin[o * 4 + 3] = e ? e.f[k] : 0;
      }
      for (const P of this.peaks) { const q = (v) => Math.round((v * STEP + this.edge) / CELL), a = q(i0) - P.i, b = q(j0) - P.j; if (a > -B && b > -B && a < P.w && b < P.h) for (const u of [0, B / 2]) for (const v of [0, B / 2]) this.stale(P, q(i0 + u) - P.i, q(j0 + v) - P.j); }
      splitHeights(this.flat, high); const x = i0 & M, z = j0 & M; this.patch(m.high, high, x, z); this.patch(m.slope, slope, x, z); this.patch(m.ground, skin, x, z);
    }
    if (this.coarse.size) this.far(); for (const P of this.peaks) if (P.fresh?.size) g.peakAgain(P);
  }
  // The land as it is seen from afar follows the mountain, and so does the shade it throws.
  far() {
    const g = this.ground, { atlas: A } = g, n = A.n, C = A.height, done = []; for (const k of this.coarse) { const j = Math.floor(k / 4096), i = k % 4096; if (i < 0 || j < 0 || i >= n || j >= n) continue; const x = (i + 0.5) * A.cell - this.size / 2, z = (j + 0.5) * A.cell - this.size / 2; C[j * n + i] = wideHeight((u, v) => this.net(u, v) ?? this.fine(u, v), x, z); done.push([i, j]); } this.coarse.clear(); g.topAgain(done);
  }
  tick(dt) { this.acc += Math.min(dt, 0.1); if (this.acc > 0.05) { this.acc = 0; this.slide(); } if (this.dirty.size || this.coarse.size || this.peaks.some((P) => P.fresh?.size)) this.show(); }
  close() { for (const s of this.stagings.values()) s.dispose(); this.ground.earth = null; }
}
