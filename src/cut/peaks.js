// Cutting what is as large as a hill. A pillar of rock, a knoll or a mountain top
// that stands above the plane of a stroke is taken off in one solid piece, and the
// land under it is lowered to exactly that plane: in the stored land itself, so that
// the view from afar, the shade it throws, falling things and everyone's feet agree about it.
// What weighs a hundred thousand tonnes has laws of its own here: it slides, tips over
// the edge, comes down, beds itself into the ground and lies still, and then costs nothing.
//
// Carried over from Verdigris (src/world/peaks.js there): how a top is found, what is
// taken off, and how it moves are its sums, step for step. What belongs to this world
// (trees, houses, dust, sound) goes through the cutter, see cutter.js.
import { Matrix4, Quaternion } from 'three/webgpu';
import { V3, clamp, rand, smooth } from './util.js';
import { CELL } from './earth.js';
import { Slab } from './slab.js';
import { DEEP_ROCK, Soup, plain } from './slice.js';

const NI = [-1, -1, -1, 0, 0, 1, 1, 1], NJ = [-1, 0, 1, -1, 1, -1, 0, 1], RHO = 2300, WIDE = 150, MANY = 7000, UP = V3(0, 1, 0);
const _p = V3(), _r = V3(), _n = V3(), _a = V3(), _b = V3(), _c = V3(), _v = V3(), _w = V3(), _q = new Quaternion(), _m = new Matrix4();
// How long a thing must be to be moved by these laws.
export const GIANT = 13;

export class Peaks {
  constructor(blade) { this.b = blade; this.S = blade.S; this.list = []; this.gone = new Map(); this.acc = 0; }
  X(i) { return i * CELL - this.S.earth.edge; }
  at(v) { return Math.round((v + this.S.earth.edge) / CELL); }

  // --- finding -------------------------------------------------------------------------
  h(i, j) { return this.S.earth.h(i, j); }
  // Everything joined to a point that stands higher than `floor`, or null if there is no
  // end to it. The points stay in the queue until they are asked for: most floods are only a question.
  flood(i0, j0, floor, dead, wide = WIDE) {
    const E = this.S.earth, { N } = E, W = this.W ||= new Uint32Array(65536), Y = this.Y ||= new Float32Array(65536), Q = this.Q0 ||= new Int32Array(MANY + 4096), g = this.gen = (this.gen || 0) + 1, L = this.left, lim = wide / CELL, a0 = E.A0 + 8, b0 = E.B0 + 8, a1 = a0 + 496, b1 = b0 + 496; let n = 0, at = 0, x0 = i0, x1 = i0, z0 = j0, z1 = j0, top = -1e9, si = i0, sj = j0, vol = 0, most = 0, open = false;
    { const y = this.h(i0, j0), k = (j0 & 255) << 8 | i0 & 255; W[k] = g; Y[k] = y; Q[n++] = j0 * N + i0; }
    while (at < n) {
      const c = Q[at++], j = c / N | 0, i = c - j * N, h = Y[(j & 255) << 8 | i & 255], f = floor(i, j); vol += h - f; if (h - f > most) most = h - f; if (h > top) { top = h; si = i; sj = j; }
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < z0) z0 = j; if (j > z1) z1 = j; if (x1 - x0 > lim || z1 - z0 > lim || n > MANY || i < a0 || i > a1 || j < b0 || j > b1 || E.wet(i, j, h)) { open = true; break; }
      for (let q = 0; q < 8; q++) { const a = i + NI[q], b = j + NJ[q], k = (b & 255) << 8 | a & 255; if (W[k] === g) continue; const y = this.h(a, b); if (y <= floor(a, b) + 0.03) continue; if (dead && L[(b - b0 + 8) * 512 + a - a0 + 8]) { open = true; at = n; break; } W[k] = g; Y[k] = y; Q[n++] = b * N + a; }
    }
    if (open) { if (dead) this.mark(n, 1); return null; } return { n, x0, x1, z0, z1, top, si, sj, vol: vol * CELL * CELL, most, wide: Math.max(x1 - x0, z1 - z0) * CELL };
  }
  mark(n, v) { const { A0: a, B0: b, N } = this.S.earth, L = this.left, Q = this.Q0; for (let q = 0; q < n; q++) { const j = Q[q] / N | 0, i = Q[q] - j * N - a, m = j - b; if (i >= 0 && m >= 0 && i < 512 && m < 512) L[m * 512 + i] = v; } }
  each(n, f) { const { N } = this.S.earth, Q = this.Q0, Y = this.Y; for (let q = 0; q < n; q++) { const c = Q[q], j = c / N | 0, i = c - j * N; f(i, j, Y[(j & 255) << 8 | i & 255], c); } }
  // What the plane n·p = d takes off within a stroke: a list, nearest first. Goes in
  // steps: a stroke across broken country asks a great many questions.
  *find(o, n, d, mid, ea, eb, reach, near) {
    const S = this.S, E = S.earth, { N, A0, B0 } = E, X = (i) => i * CELL - E.edge, AT = (v) => Math.round((v + E.edge) / CELL), x0 = X(A0), z0 = X(B0), out = [], steep = n.y < 0.07, py = (i, j) => (d - n.x * X(i) - n.z * X(j)) / n.y, L = this.left ||= new Uint8Array(262144), seen = (i, j) => L[(j - B0) * 512 + i - A0]; L.fill(0); const asked = []; let tries = 16;
    const a = V3().crossVectors(ea, n), b = V3().crossVectors(n, eb), P = [o, ...[a, b, mid].map((e) => o.clone().addScaledVector(e, reach * (e.dot(mid) > 0 ? 1 : -1)))], lo = (k) => Math.min(...P.map((p) => p[k])), hi = (k) => Math.max(...P.map((p) => p[k])), i0 = AT(Math.max(lo('x'), x0 + 14)) | 1, i1 = AT(Math.min(hi('x'), x0 + 786)), j0 = AT(Math.max(lo('z'), z0 + 14)) | 1, j1 = AT(Math.min(hi('z'), z0 + 786)), seeds = [];
    // where the plane meets the ground inside the stroke
    for (let j = j0; j <= j1; j += 2) {
      let was = 0; const z = X(j) - o.z; for (let i = i0; i <= i1; i += 2) { const x = X(i) - o.x; if (x * x + z * z > reach * reach) { was = 0; continue; } const y = E.raw(i, j) - o.y, on = n.x * x + n.y * y + n.z * z > 0 ? 1 : -1; if (was && on !== was) { const e = x * mid.x + y * mid.y + z * mid.z; if (e > near && x * ea.x + y * ea.y + z * ea.z > -4 && x * eb.x + y * eb.y + z * eb.z > -4) seeds.push([e, on > 0 ? i : i - 2, j]); } was = on; }
      if ((j - j0) % 64 === 62) yield;
    }
    const hl = Math.hypot(n.x, n.z), hx = n.x / (hl || 1), hz = n.z / (hl || 1), slope = steep || hl < 0.17 ? 0 : 0.2;
    seeds.sort((p, q) => p[0] - q[0]); yield;
    for (const [far, i, j] of seeds) {
      if (!tries) break; const open = seen(i, j) === 1; if ((seen(i, j) && !open) || asked.some(([a, b]) => Math.abs(a - i) + Math.abs(b - j) < 9)) continue; asked.push([i, j]); if (tries < 16) yield; tries--; let q = null, floor = py, foot = -1e9, base = null;
      if (!steep && !open) q = this.flood(i, j, py, true);      // open country is asked only once; but there may be more than one summit in it
      if (!q) {                                                 // the plane runs out into the ground on one side: then it is what stands above the land round it, if it stands at all
        let u = i, v = j, h = this.h(i, j);                     // up to the top of what the plane would take: the summit itself may be on its other side
        for (let g = 0; g < 60; g++) { let b = h, U = u, W = v; for (let dv = -2; dv <= 2; dv++) for (let du = -2; du <= 2; du++) { const y = this.h(u + du, v + dv); if (y > b && (steep || y > py(u + du, v + dv))) { b = y; U = u + du; W = v + dv; } } if (b <= h) break; h = b; u = U; v = W; }
        if (seen(u, v) > 1) { if (seen(u, v) === 3) tries++; continue; } if (u < A0 + 9 || v < B0 + 9 || u > A0 + 503 || v > B0 + 503) continue; const no = () => { L[(v - B0) * 512 + u - A0] = 3; L[(j - B0) * 512 + i - A0] ||= 1; };
        const fl = (F) => (steep ? () => F : (a, b) => Math.max(F, py(a, b))); let A = h - 90, B = h - 9, best = null; for (let g = 0; g < 7; g++) { const F = g ? (A + B) / 2 : B, r = this.flood(u, v, fl(F), false, 96); if (r) { best = r; foot = F; B = F; } else { if (!g) break; A = F; } }
        if (!best || best.top - foot < Math.max(9, best.wide * 0.4)) { no(); continue; } foot = Math.max(foot, best.top - 90) + 0.6;
        // how much of it does the plane itself cut, and how much would only be lifted off its foot? The foot goes up until the plane has the larger part
        for (let g = 0; ; g++) { floor = fl(foot); q = this.flood(u, v, floor); if (!q) break; let c = 0; if (steep) { this.each(q.n, (a, b, y) => { if (n.x * X(a) + n.y * (y + foot) / 2 + n.z * X(b) > d) c++; }); if (c < q.n * 0.04 || c > q.n * 0.96) q = null; break; } this.each(q.n, (a, b) => { if (py(a, b) < foot) c++; }); if (n.y < 0.42 || c < q.n * 0.7) break; foot += (q.top - foot) * 0.22; if (g > 3 || q.top - foot < 12) { q = null; break; } }
        // its foot is not cut level but falls the way the cut leans, so that it goes where the stroke sends it
        if (q && slope) { let m = -1e9; this.each(q.n, (a, b) => { m = Math.max(m, X(a) * hx + X(b) * hz); }); const up = foot + slope * m; floor = (a, b) => Math.max(up - slope * (X(a) * hx + X(b) * hz), py(a, b)); base = { up, s: slope, hx, hz, n: V3(hx * slope, 1, hz * slope).normalize() }; q = this.h(q.si, q.sj) > floor(q.si, q.sj) + 2 ? this.flood(q.si, q.sj, floor) : null; }
        if (!q) { no(); continue; }
      }
      { let had = 0; this.each(q.n, (a, b) => { if (seen(a, b) === 2) had++; }); if (had) { L[(j - B0) * 512 + i - A0] ||= 1; continue; } }      // another way up to what this stroke has already taken
      const slight = q.most < Math.max(2, q.wide * 0.09) || q.vol < 90; this.mark(q.n, slight ? 1 : 2); if (slight) continue; const on = new Map(); this.each(q.n, (a, b, y, c) => on.set(c, y)); const P = (x, z) => (d - n.x * x - n.z * z) / n.y, B = base ? (x, z) => base.up - base.s * (x * base.hx + z * base.hz) : () => foot;
      Object.assign(q, { on, floor, foot, far, steep, n, d, base, fl: steep ? B : (x, z) => Math.max(P(x, z), B(x, z)), nor: steep ? () => UP : (x, z) => (P(x, z) > B(x, z) ? n : base ? base.n : UP) }); { let c = 0; for (const k of on.keys()) if (q.nor(X(k % N), X(k / N | 0)) !== n) c++; q.low = c / on.size; } out.push(q); if (out.length >= (S.mobile ? 3 : 6)) break;
    }
    return out;
  }

  // --- taking it off ----------------------------------------------------------------------
  // Cuts one of them. Goes in steps, a few a frame, so that no single picture has to wait for all of it.
  *cut(q, eye) {
    const S = this.S, E = S.earth, { N } = E, X = (i) => i * CELL - E.edge, { on } = q, sub = (on.size < 900 && !S.mobile) || on.size < 420 ? 2 : 1, x0 = q.x0 - 1, z0 = q.z0 - 1, w = q.x1 - q.x0 + 3, l = q.z1 - q.z0 + 3, H = new Float32Array(w * l), nx = new Float32Array(w * l), nz = new Float32Array(w * l), keys = [...on.keys()];
    for (let j = 0; j < l; j++) for (let i = 0; i < w; i++) { const u = x0 + i, v = z0 + j; H[j * w + i] = on.get(v * N + u) ?? this.h(u, v); const a = E.raw(u - 1, v) - E.raw(u + 1, v), b = E.raw(u, v - 1) - E.raw(u, v + 1), r = 1 / Math.hypot(a, b, 2 * CELL); nx[j * w + i] = a * r; nz[j * w + i] = b * r; }
    // the skin as it lies, cut where it dips under the floor; and the same net again, laid flat on the floor
    const G = new Soup('clod', 12 * sub * sub * (on.size + 2 * (w + l))), rim = [], close = Math.hypot(X(q.si) - eye.x, X(q.sj) - eye.z) < 150, lerp4 = (A, i, j, f, g) => { const o = j * w + i; return (A[o] * (1 - f) + A[o + 1] * f) * (1 - g) + (A[o + w] * (1 - f) + A[o + w + 1] * f) * g; }, { fl, nor: under } = q, skin = S.skin(E, q);
    const put = (p, low) => { const o = G.add(p[0], low ? p[6] : p[1], p[2]), a = G.a; if (low) { const m = under(p[0], p[2]); a[o + 3] = -m.x; a[o + 4] = -m.y; a[o + 5] = -m.z; } else { a[o + 3] = p[3]; a[o + 4] = p[4]; a[o + 5] = p[5]; } a[o + 6] = p[0]; a[o + 7] = low ? p[6] : p[1]; a[o + 8] = p[2]; a[o + 9] = low ? DEEP_ROCK : 0; skin(a, o + 10, p[0], p[2], p[4]); };
    const mix = (p, r) => { const s = p[1] - p[6], t = r[1] - r[6], u = s / (s - t), m = p.map((v, i) => v + (r[i] - v) * u); m[1] = m[6]; return m; }, tri = (a, b, c) => {
      const A = a[1] > a[6], B = b[1] > b[6], C = c[1] > c[6]; if (!A && !B && !C) return; if (A && B && C) { put(a, 0); put(b, 0); put(c, 0); put(a, 1); put(c, 1); put(b, 1); return; }
      const P = []; for (const [p, r, on, no] of [[a, b, A, B], [b, c, B, C], [c, a, C, A]]) { if (on) P.push(p); if (on !== no) { const m = on ? mix(p, r) : mix(r, p); P.push(m); m.e = 1; } }
      for (let k = 1; k + 1 < P.length; k++) { put(P[0], 0); put(P[k], 0); put(P[k + 1], 0); put(P[0], 1); put(P[k + 1], 1); put(P[k], 1); } const e = P.filter((p) => p.e); if (e.length === 2) rim.push([e[0][0], e[0][1], e[0][2]], [e[1][0], e[1][1], e[1][2]]);
    }, grid = Array.from({ length: 9 }, () => new Array(7)), rough = close && E.P?.rough; let had = 0;
    for (let j = 0; j < l - 1; j++) {
      for (let i = 0; i < w - 1; i++) {
        const a = (z0 + j) * N + x0 + i; if (!on.has(a) && !on.has(a + 1) && !on.has(a + N) && !on.has(a + N + 1)) continue;
        const at = (p, f, g) => { const x = X(x0 + i + f), z = X(z0 + j + g), a = lerp4(nx, i, j, f, g), b = lerp4(nz, i, j, f, g); let y = lerp4(H, i, j, f, g); if (rough) y = E.height(x, z); p[0] = x; p[1] = y; p[2] = z; p[3] = a; p[4] = Math.sqrt(Math.max(0.0001, 1 - a * a - b * b)); p[5] = b; p[6] = fl(x, z); };
        for (let v = 0; v < sub; v++) for (let u = 0; u < sub; u++) { const f = u / sub, g = v / sub, e = 1 / sub, k = v * 3 + u, A = grid[k], B = grid[k + 1], C = grid[k + 3], D = grid[k + 4]; if (!u && !v) at(A, f, g); if (!v) at(B, f + e, g); if (!u) at(C, f, g + e); at(D, f + e, g + e); tri(A, C, B); tri(B, C, D); }
      } if ((had += w) > (S.mobile ? 900 : 2600)) { had = 0; yield; }
    }
    if (G.n < 12) return null;
    // solid blocks for whatever stands or falls on it
    const solids = [], big = Math.max(w, l), k = clamp(Math.round(big * CELL / 15), 1, 4), step = big > 34 ? 3 : big > 16 ? 2 : 1; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const pts = [], a0 = Math.floor(u * (w - 1) / k), a1 = Math.ceil((u + 1) * (w - 1) / k), b0 = Math.floor(v * (l - 1) / k), b1 = Math.ceil((v + 1) * (l - 1) / k); let thick = 0; for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) { const y = on.get((z0 + j) * N + x0 + i); if (y === undefined || ((i - a0) % step && i !== a1) || ((j - b0) % step && j !== b1)) continue; const x = X(x0 + i), z = X(z0 + j), f = fl(x, z); thick = Math.max(thick, y - f); pts.push(V3(x, y, z), V3(x, f + 0.02, z)); } if (pts.length > 5 && thick > 0.5) solids.push({ pts, density: RHO }); }
    yield; if (!solids.length) return null; const B = this.b, slab = B.raise(G, solids, { name: 'hill', vol: q.vol, stone: true }); slab.home = slab.m.clone(); slab.enabled = false; yield;      // not yet part of the world
    // the mass, where its middle is, and how hard it is to turn
    { let m = 0; const c = V3(); for (const [k, y] of on) { const x = X(k % N), z = X(k / N | 0), f = fl(x, z), t = Math.max(0.05, y - f); m += t; c.x += x * t; c.z += z * t; c.y += (y + f) / 2 * t; } c.multiplyScalar(1 / m); let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0; for (const [k, y] of on) { const x = X(k % N) - c.x, z = X(k / N | 0) - c.z, f = fl(x + c.x, z + c.z), t = Math.max(0.05, y - f), v = (y + f) / 2 - c.y, h = t * t / 12; xx += t * (v * v + h + z * z); yy += t * (x * x + z * z); zz += t * (x * x + v * v + h); xy -= t * x * v; xz -= t * x * z; yz -= t * v * z; } const s = CELL * CELL * RHO; this.adopt(slab, { m: m * s, c: c.sub(slab.p), I: [xx, xy, xz, xy, yy, yz, xz, yz, zz].map((v) => v * s) }); }
    yield;
    // and now, all in one picture: the land goes down to the cut, and the piece is a thing of its own
    if (slab.gone || !E.within(X(q.x0), X(q.z0), 4) || !E.within(X(q.x1), X(q.z1), 4)) { B.drop(slab); return null; } slab.enabled = true; this.rest(slab); slab.draw(); const rec = E.lower(q, fl), root = keys.map((k) => this.gone.get(k)).find((c) => c && !c.undone)?.root;
    const cut = B.keep({ made: [slab], took: [], p: slab.p.clone(), root, rec: [rec], hill: true, peak: true, back: () => { for (const r of slab.giant.riders) r.back?.(); for (const k of keys) if (this.gone.get(k) === cut) this.gone.delete(k); } }); slab.cutBy = cut; for (const k of keys) this.gone.set(k, cut); q.slab = slab;
    slab.giant.on = q; S.lowered(q, rec); B.seam(rim, 2.6); S.sound('dig', slab.p, 1, undefined, true); const c = slab.p; for (let i = 0; i < rim.length; i += Math.max(2, 2 * Math.round(rim.length / 2 / 40))) S.dust(V3(...rim[i]), V3(rim[i][0] - c.x, 0, rim[i][2] - c.z).normalize().multiplyScalar(1.5).setY(0.4), 2.2, 0.9 + rand()); return slab;
  }

  // --- what so heavy a thing does -----------------------------------------------------------
  // Gives a piece the laws of its size. `o` holds its mass, middle and inertia; without it they are worked out from its solids.
  adopt(b, o = null) {
    const P = b.geom.attributes.position, V = P.count, cand = [], area = []; o ??= b.weigh();
    // where it can touch: corners, and places spread over its faces
    const st = Math.max(1, Math.floor(V / 900)); for (let i = 0; i < V; i += st) cand.push(P.getX(i), P.getY(i), P.getZ(i)); let sum = 0; for (let t = 0; t + 2 < V; t += 3) { _a.fromBufferAttribute(P, t); _b.fromBufferAttribute(P, t + 1).sub(_a); _c.fromBufferAttribute(P, t + 2).sub(_a); sum += _b.cross(_c).length(); area.push(sum); }
    for (let k = 0, t = 0; k < 500; k++) { const s = (k + 0.5) / 500 * sum; while (area[t] < s) t++; let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; } _a.fromBufferAttribute(P, t * 3); _b.fromBufferAttribute(P, t * 3 + 1).sub(_a); _c.fromBufferAttribute(P, t * 3 + 2).sub(_a); _a.addScaledVector(_b, u).addScaledVector(_c, v); cand.push(_a.x, _a.y, _a.z); }
    const n = cand.length / 3, D = new Float32Array(n).fill(1e9), most = this.S.mobile ? 96 : 150, pts = []; let at = 0, far = 1e9, R = 0; for (let i = 0; i < n; i++) { const r = Math.hypot(cand[i * 3] - o.c.x, cand[i * 3 + 1] - o.c.y, cand[i * 3 + 2] - o.c.z); if (r > R) { R = r; at = i; } }
    while (pts.length < most * 3 && far > 0.6) { const x = cand[at * 3], y = cand[at * 3 + 1], z = cand[at * 3 + 2]; pts.push(x - o.c.x, y - o.c.y, z - o.c.z); far = 0; for (let i = 0; i < n; i++) { const e = (cand[i * 3] - x) ** 2 + (cand[i * 3 + 1] - y) ** 2 + (cand[i * 3 + 2] - z) ** 2; if (e < D[i]) D[i] = e; if (D[i] > far) { far = D[i]; at = i; } } }
    const I = o.I, det = I[0] * (I[4] * I[8] - I[5] * I[7]) - I[1] * (I[3] * I[8] - I[5] * I[6]) + I[2] * (I[3] * I[7] - I[4] * I[6]), J = [I[4] * I[8] - I[5] * I[7], I[2] * I[7] - I[1] * I[8], I[1] * I[5] - I[2] * I[4], I[5] * I[6] - I[3] * I[8], I[0] * I[8] - I[2] * I[6], I[2] * I[3] - I[0] * I[5], I[3] * I[7] - I[4] * I[6], I[1] * I[6] - I[0] * I[7], I[0] * I[4] - I[1] * I[3]].map((v) => v / det * o.m);      // per unit of mass
    const g = b.giant = { c: o.c.clone(), m: o.m, J, pts: Float32Array.from(pts), R, v: V3(), w: V3(), x: V3(), live: false, still: 0, age: 0, slick: 0, sink: 0.12, riders: [], hits: 0, ploughT: 0, path: [] }; b.L = Math.max(b.L || 0, R * 1.6); g.x.copy(g.c).applyQuaternion(b.q).add(b.p); this.list.push(b); return g;
  }
  // A power that takes hold of it, or throws something at it.
  drive(b, v, k = 1) { const g = b.giant; if (b.gone || !(v.lengthSq() < 1e9)) return; this.wake(b); if (b.held) { g.v.lerp(_v.copy(v).clampLength(0, 16), 0.09 * k); g.w.multiplyScalar(0.96); } else g.v.copy(v).clampLength(0, 45); }
  knock(b, v) { const g = b.giant, k = v.length() / 260 * 0.16 * clamp(30 / g.R, 0.4, 2); if (!(k > 0.35)) return; this.wake(b); _v.copy(v).normalize(); g.v.addScaledVector(_v, Math.min(9, k)); _w.set(rand() - 0.5, 0, rand() - 0.5).addScaledVector(_v.cross(UP), -0.6); g.w.addScaledVector(_w, Math.min(0.5, k * 0.05)); }
  // What pulls at it while it lies: wind far above a storm's, or no weight.
  pull(b, a, left, wind) { return Math.hypot(a.x, Math.max(0, a.y), a.z) + (left < 0.45 ? 9 * (1 - left) : 0) + Math.pow(wind / 46, 2) * 5 * clamp(26 / b.giant.R, 0.35, 1.8); }
  // One of them has itself been cut in two. Returns what gives its riders back.
  halve(b, made, n, d) {
    const g = b.giant, live = !b.fixed, was = g.riders.filter((r) => r.on), inv = made.map((m) => m.m.clone().invert()), got = []; made.forEach((m, i) => { const k = this.adopt(m); if (g.on && !g.mounted) { k.on = g.on; k.part = { n: n.clone(), d, up: i === 1 }; } this.rest(m); if (live || m.L < GIANT) { this.wake(m); k.v.crossVectors(g.w, _a.subVectors(k.x, g.x)).add(g.v); k.w.copy(g.w); } });
    for (const r of was) { r.on = false; const w = b.m.clone().multiply(r.m), e = w.elements, i = e[12] * n.x + e[13] * n.y + e[14] * n.z > d ? 1 : 0, c = Object.assign(Object.create(r), { m: inv[i].clone().multiply(w), on: true }); made[i].giant.riders.push(c); got.push(c); } return () => { for (const r of was) r.on = true; for (const c of got) c.on = false; };
  }
  // Lies still: as firm as the hill it came from, until something pulls hard enough.
  rest(b) { const g = b.giant; g.live = false; g.v.set(0, 0, 0); g.w.set(0, 0, 0); g.still = 0; b.fixed = true; b.v.set(0, 0, 0); this.S.rested?.(b); }
  wake(b) { const g = b.giant; if (g.live || b.gone || !b.enabled) return; b.fixed = false; g.live = true; g.still = g.age = g.down = 0; g.hits = 0; g.sink = 0.12; g.x.copy(g.c).applyQuaternion(b.q).add(b.p); if (g.on && !g.mounted) { g.mounted = true; g.riders = this.S.riders(b, g, this.on(b)); } this.S.woken?.(b); }
  // Whether a place on the land belongs to what this piece was cut from.
  on(b) { const g = b.giant, q = g.on, { N } = this.S.earth; return (x, z) => q.on.has(this.at(z) * N + this.at(x)) && !(g.part && (g.part.n.x * x + g.part.n.y * (q.on.get(this.at(z) * N + this.at(x)) ?? 0) + g.part.n.z * z > g.part.d) !== g.part.up); }
  // After a cut: a level one stays where it is. A leaning one waits a moment, as if it had
  // not noticed, and then goes. `q` is what it was cut from, if that was the land.
  go(b, n, d, wait, q) {
    const S = this.S, lean = Math.hypot(n.x, n.z); if (lean < 0.17 || n.y < 0.07) return; const B = q?.low > 0.3 ? q.base?.n : null, m = B || n; let t = -wait;
    S.tasks.push((h) => { if (b.gone || b.cutBy?.undone) return false; if (!b.enabled) return true; if (!b.fixed) return false; t += h * S.fields.pace(b.p); if (t < 0) return true; this.wake(b); const g = b.giant; g.slick = 1; g.lie = q || (n.y > 0.2 ? { fl: (x, z) => (d - n.x * x - n.z * z) / n.y, nor: () => n } : null); g.from = g.x.clone(); g.v.set(m.x * m.y, m.y * m.y - 1, m.z * m.y).normalize().multiplyScalar(0.6); S.sound('slip', b.p, 1, clamp(1.6 / Math.sqrt(lean), 1.4, 3.6), true); return false; });
  }
  // What rode on it is thrown off.
  shed(b, n) { const g = b.giant; for (const r of g.riders) { if (!r.on || !n--) continue; r.on = false; r.off?.(_v.crossVectors(g.w, _a.setFromMatrixPosition(r.at ?? b.m).sub(g.x)).add(g.v).clone()); } }

  // --- moving ------------------------------------------------------------------------------
  // The engine's steps: a sixtieth of a second each, or two at once where pictures come slowly.
  run(dt) { const wide = dt > 1 / 45 && dt < 0.06, H = wide ? 1 / 30 : 1 / 60, max = wide ? 2 : 3; this.list = this.list.filter((b) => !b.gone); if (!this.list.some((b) => !b.fixed && b.enabled) && !this.S.fields.on) { this.acc = 0; return; } this.acc = Math.min(this.acc + dt, H * max); while (this.acc >= H * 0.999) { this.step(H); this.acc -= H; } }
  step(H) {
    for (const b of [...this.list]) {
      const g = b.giant; if (!b.enabled || b.gone) { g.live = false; continue; } if (b.fixed) { g.live = false; if (this.S.fields.on) this.stir(b, g); if (b.fixed) continue; } if (!g.live) { g.live = true; g.still = g.down = 0; }
      const ts = this.S.fields.on ? Math.max(0.015, this.S.fields.pace(g.x)) : 1, k = H > 0.02 ? 2 : 1; for (let i = 0; i < k; i++) if (g.live) this.move(b, g, H / k * ts); b.p.copy(g.c).applyQuaternion(b.q).negate().add(g.x); b.v.copy(g.v); b.draw(); this.trail(b, g, H * ts); this.wear(b, g, H * ts);
    }
  }
  // Whether the powers pull hard enough at one that lies still.
  stir(b, g) { const F = this.S.fields, left = F.pull(g.x, _a.set(0, 0, 0)), wind = F.wind(g.x, _w).length(); if (this.pull(b, _a, left, wind) > 6) this.wake(b); }
  // The way it has gone, so that it can go back the same way.
  trail(b, g, h) { g.pathT = (g.pathT ?? 0) + h; const P = g.path; if (!P.length || g.pathT > 0.1) { g.pathT = 0; P.push([b.p.clone(), b.q.clone()]); if (P.length > 600) for (let i = P.length - 2; i > 0; i -= 2) P.splice(i, 1); } }
  // One small step: what pulls at it, where it touches, and what the ground answers.
  move(b, g, h) {
    const S = this.S, E = S.earth, Fd = S.fields, { v, w, x, J, pts } = g, C = this.C ||= [], q = b.q; let n = 0; g.age += h;
    if (!b.held) { let left = 1; _a.set(0, 0, 0); if (Fd.on) { left = Fd.pull(x, _a); Fd.wind(x, _w); const s = _w.length(); if (s > 20) { const k = Math.pow(s / 46, 2) * 3.2 * clamp(26 / g.R, 0.35, 1.8) / s; v.addScaledVector(_w, k * h); w.addScaledVector(_b.crossVectors(UP, _w), k * h * 0.5 / g.R); } if (left < 0.45) { w.x += (rand() - 0.5) * h * 0.02; w.z += (rand() - 0.5) * h * 0.02; v.multiplyScalar(Math.exp(-h * 0.35)); w.multiplyScalar(Math.exp(-h * 0.2)); } } v.addScaledVector(_a, h); v.y -= 9.81 * left * h; }
    w.multiplyScalar(Math.exp(-h * 0.22)); const W = w.length(); if (W > 2.2) w.multiplyScalar(2.2 / W); const sp = v.length(); if (sp > 62) v.multiplyScalar(62 / sp);
    // the way things turn: J in the frame of the world
    const e = _m.makeRotationFromQuaternion(q).elements, R = [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]], K = this.K ||= new Float64Array(9), Q = this.Q ||= new Float64Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Q[i * 3 + j] = R[i * 3] * J[j] + R[i * 3 + 1] * J[3 + j] + R[i * 3 + 2] * J[6 + j]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) K[i * 3 + j] = Q[i * 3] * R[j * 3] + Q[i * 3 + 1] * R[j * 3 + 1] + Q[i * 3 + 2] * R[j * 3 + 2];
    const touch = (rx, ry, rz, nx, ny, nz, dep, other, push = 0) => { const c = C[n] ||= {}; n++; c.push = push; c.rx = rx; c.ry = ry; c.rz = rz; c.nx = nx; c.ny = ny; c.nz = nz; c.d = dep; c.o = other; c.cap = 1e9; c.mu = 0.55; c.j = c.jx = c.jy = c.jz = 0; const ax = ry * nz - rz * ny, ay = rz * nx - rx * nz, az = rx * ny - ry * nx; c.ax = K[0] * ax + K[1] * ay + K[2] * az; c.ay = K[3] * ax + K[4] * ay + K[5] * az; c.az = K[6] * ax + K[7] * ay + K[8] * az; c.k = 1 / (1 + ax * c.ax + ay * c.ay + az * c.az); c.f = 1 / (1 + (rx * rx + ry * ry + rz * rz) * (K[0] + K[4] + K[8]) / 3 * 0.67); };
    const stub = Math.min(7, g.R * 0.24), lie = g.slick > 0 && g.lie;      // on its own cut it knows the face it lies on better than the land does
    let low = 1e9, hit = 0, hx = 0, hz = 0, hy = 0; for (let i = 0; i < pts.length; i += 3) {
      const a = pts[i], c = pts[i + 1], d = pts[i + 2], rx = R[0] * a + R[1] * c + R[2] * d, ry = R[3] * a + R[4] * c + R[5] * d, rz = R[6] * a + R[7] * c + R[8] * d, y = x.y + ry, gy = E.height(x.x + rx, x.z + rz), up = y - gy; if (up < low) low = up; if (up > 1 + Math.max(0, -v.y) * h) continue;
      E.normal(x.x + rx, x.z + rz, _n); let own = false; if (lie) { const X0 = x.x + rx, Z0 = x.z + rz; if (Math.abs(gy - lie.fl(X0, Z0)) < 0.7) { own = true; _n.copy(lie.nor(X0, Z0)); } } const dep = -up * _n.y; if (dep < -0.6) continue; touch(rx, ry, rz, _n.x, _n.y, _n.z, dep, null); C[n - 1].mu = own ? 0.02 : g.age > 16 ? 1.4 : 0.75; if (!own && _n.y < 0.62 && up > -stub) C[n - 1].cap = 0.055 * 9.81 * h; if (dep > -0.1) { const s = -((v.x + w.y * rz - w.z * ry) * _n.x + (v.y + w.z * rx - w.x * rz) * _n.y + (v.z + w.x * ry - w.y * rx) * _n.z); if (s > hit) { hit = s; hx = x.x + rx; hy = gy; hz = x.z + rz; } } if (n > 70) break;
    }
    g.low = low; if (this.list.length > 1) hit = Math.max(hit, this.meet(b, g, touch));
    const slick = g.slick > 0, sink = g.sink; if (n) for (let it = 0; it < 7; it++) for (let i = 0; i < n; i++) {
      const c = C[i], ux = v.x + w.y * c.rz - w.z * c.ry, uy = v.y + w.z * c.rx - w.x * c.rz, uz = v.z + w.x * c.ry - w.y * c.rx, un = ux * c.nx + uy * c.ny + uz * c.nz, want = (c.d > sink ? Math.min((c.d - sink) * 3, 2.4) : (c.d < 0 ? c.d / h : 0)) + c.push; let dj = (want - un) * c.k; const j0 = c.j; c.j = Math.min(c.cap, Math.max(0, j0 + dj)); dj = c.j - j0; v.x += dj * c.nx; v.y += dj * c.ny; v.z += dj * c.nz; w.x += dj * c.ax; w.y += dj * c.ay; w.z += dj * c.az;
      if (c.j <= 0) continue; const vx = v.x + w.y * c.rz - w.z * c.ry, vy = v.y + w.z * c.rx - w.x * c.rz, vz = v.z + w.x * c.ry - w.y * c.rx, vn = vx * c.nx + vy * c.ny + vz * c.nz; let tx = c.jx - (vx - vn * c.nx) * c.f, ty = c.jy - (vy - vn * c.ny) * c.f, tz = c.jz - (vz - vn * c.nz) * c.f; const l = Math.hypot(tx, ty, tz), top = c.mu * c.j; if (l > top) { const s = top / l; tx *= s; ty *= s; tz *= s; } const dx = tx - c.jx, dy = ty - c.jy, dz = tz - c.jz; c.jx = tx; c.jy = ty; c.jz = tz; v.x += dx; v.y += dy; v.z += dz; const px = c.ry * dz - c.rz * dy, py = c.rz * dx - c.rx * dz, pz = c.rx * dy - c.ry * dx; w.x += K[0] * px + K[1] * py + K[2] * pz; w.y += K[3] * px + K[4] * py + K[5] * pz; w.z += K[6] * px + K[7] * py + K[8] * pz;
    }
    for (let i = 0; i < n; i++) { const c = C[i]; if (c.cap < 1e8 && c.j > c.cap * 0.95 && c.d > 0.3) { const B = g.bites ||= []; if (B.length < 24) B.push(x.x + c.rx, x.y + c.ry, x.z + c.rz); } }
    // Rock that size grinds what it touches to gravel, and that takes the swing out of it: the longer it has been down, the more.
    if (n > 1 && !slick && !b.held) { g.down = (g.down || 0) + h; const k = 0.3 + Math.min(1.5, g.down * 0.3); w.multiplyScalar(Math.exp(-h * k * 1.2)); v.multiplyScalar(Math.exp(-h * k * 0.4)); }
    x.addScaledVector(v, h); const l = w.length(); if (l > 1e-5) { _q.setFromAxisAngle(_a.copy(w).multiplyScalar(1 / l), l * h); q.premultiply(_q).normalize(); }
    if (slick && ((g.from && x.distanceTo(g.from) > g.R * 0.75) || g.age > 9)) g.slick = 0; if (hit > 4.5 && !(slick && g.age < 0.5)) this.slam(b, g, hx, hy, hz, hit); g.n = n;
    const lax = slick ? 0.316 : 0.316 + clamp((g.down || 0) - 5, 0, 8) * 0.15, quiet = v.lengthSq() < lax * lax && w.lengthSq() < lax * lax * 0.008 && n > 2;      // wedged, after a while, is as good as lying
    g.still = quiet ? g.still + h : 0; if (quiet && g.still > 0.25) { v.multiplyScalar(0.8); w.multiplyScalar(0.8); } if (g.still > 0.6 && !b.held) { b.p.copy(g.c).applyQuaternion(q).negate().add(x); this.rest(b); b.draw(); }
  }
  // The nearest way out for a point in a piece's own frame: how deep it is, with the normal in _n;
  // 0 if it is outside. A face that only parts one solid from the next is no way out.
  depth(L, x, y, z) {
    for (const { F, box } of L) {
      if (x < box[0] || y < box[1] || z < box[2] || x > box[3] || y > box[4] || z > box[5]) continue; let best = 1e9, at = -1, second = 1e9, at2 = -1, out = false; for (let i = 0; i < F.length; i += 4) { const e = F[i + 3] - F[i] * x - F[i + 1] * y - F[i + 2] * z; if (e <= 0) { out = true; break; } if (e < best) { second = best; at2 = at; best = e; at = i; } else if (e < second) { second = e; at2 = i; } } if (out) continue;
      if (L.length > 1) for (let k = 0; k < 2 && at >= 0; k++) { const e = best + 0.15, u = x + F[at] * e, v = y + F[at + 1] * e, w = z + F[at + 2] * e; if (!L.some((o) => o.F !== F && within(o, u, v, w))) break; best = second; at = at2; second = 1e9; at2 = -1; }
      if (at < 0) return 0; _n.set(F[at], F[at + 1], F[at + 2]); return best;
    } return 0;
  }
  // Where two of them touch: the corners of each inside the other. Rock does not stop for
  // a piece of hillside, which is soil and turf: it goes on as if that were not there. A
  // piece that lies stays where it lies; one that is on the move is pushed out of the way.
  meet(b, g, touch) {
    let hit = 0; for (const o of this.list) {
      if (o === b || !o.enabled || o.gone || (b.stone && !o.stone)) continue; const k = o.giant, under = !b.stone && o.stone && k.live; if (!k.live) k.x.copy(k.c).applyQuaternion(o.q).add(o.p); if (k.x.distanceToSquared(g.x) > (k.R + g.R) ** 2) continue; let left = 26; const side = (A, a, B, B0, sg) => {
        const L = B0.faces, P = A.pts, r2 = B.R * B.R; _q.copy(B0.q).conjugate(); for (let i = 0; i < P.length && left; i += 3) {
          _p.set(P[i], P[i + 1], P[i + 2]).applyQuaternion(a.q).add(A.x); if (_p.distanceToSquared(B.x) > r2) continue; _r.copy(_p).applyQuaternion(_q); _c.copy(B.x).applyQuaternion(_q); const d = this.depth(L, _r.x - _c.x + B.c.x, _r.y - _c.y + B.c.y, _r.z - _c.z + B.c.z); if (d < 1e-4 || d > 6) continue;
          _n.applyQuaternion(B0.q).multiplyScalar(sg); _r.subVectors(_p, g.x); left--; touch(_r.x, _r.y, _r.z, _n.x, _n.y, _n.z, Math.min(d, 1.5), o, under ? Math.max(0, _v.crossVectors(k.w, _a.subVectors(_p, k.x)).add(k.v).dot(_n)) : 0); const s = -(_v.crossVectors(g.w, _r).add(g.v).dot(_n)); if (s > hit) hit = s * 0.6;
        }
      }; side(g, b, k, o, 1); side(k, o, g, b, -1); if (!k.live && hit > 7 && k.m < g.m * 4) { this.wake(o); k.v.copy(g.v).multiplyScalar(0.25 * Math.min(1, g.m / k.m)); }
    } return hit;
  }
  // It comes down. The harder, the deeper it beds itself, and the further off it is felt.
  slam(b, g, x, y, z, s) {
    const S = this.S, E = S.earth, t = S.clock.t; g.sink = Math.min(0.9, Math.max(g.sink, 0.1 + s * 0.035)); if (t < (g.next || 0)) return; g.next = t + 0.35; g.hits++; const p = V3(x, y, z), k = clamp(s / 24) * clamp(g.R / 24, 0.35, 1.4), far = p.distanceTo(S.eye), wet = E.depth(x, z) > 0.4;
    S.shake(Math.min(1.5, k * 1.7 * smooth(420, 30, far) + 0.1), p); S.sound('quake', p, clamp(0.4 + k), clamp(k), true); if (g.hits < 9) { const r = clamp(g.R * 0.16 * (0.5 + k), 1.4, 7); if (wet) S.splash(p, Math.min(9, r * 1.6)); else this.b.dug(b, E.crater(x, z, r, clamp(r * 0.24 * (0.5 + k), 0.25, 1.6), { lip: 0.25 })); }
    // the air under it has to go somewhere: a wall of dust rolls out from beneath, and stands for a while over the trees
    if (!wet) {
      const n = Math.round((S.mobile ? 36 : 64) * (0.4 + k)), big = Math.min(17, 1.5 + far * 0.13) * (0.5 + 0.6 * k), foot = []; for (let i = 0; i < g.pts.length; i += 3) { _a.set(g.pts[i], g.pts[i + 1], g.pts[i + 2]).applyQuaternion(b.q).add(g.x); if (_a.y - E.height(_a.x, _a.z) < 3 + g.R * 0.08) foot.push(_a.x, _a.z); }
      for (let i = 0; i < n; i++) { const q = foot.length ? Math.floor(rand() * foot.length / 2) * 2 : 0, X0 = foot[q] ?? x, Z0 = foot[q + 1] ?? z, u = V3(X0 - g.x.x, 0, Z0 - g.x.z).normalize(), up = rand(); S.dust(V3(X0 + u.x * 2, E.height(X0, Z0) + 1 + big * 0.3 + rand() * 7 * k, Z0 + u.z * 2), u.multiplyScalar((10 + 30 * k) * (0.35 + rand() * 0.65)).setY((6 + 30 * k) * up), 4 + rand() * 4.5, big * (0.5 + rand() * 0.6), true); }
    }
    S.chips(p, Math.round(12 + 26 * k), 2 + 3 * k, 7 + 9 * k, 6 * k + 2); if (k > 0.2) { S.shove(V3(x, y + 2, z), clamp(g.R * 2.2, 14, 70), 9 + 22 * k, k, g); this.shed(b, 99); }
  }
  // While it moves: what stands in its way goes down before it, and what stands on it holds on for as long as it can.
  wear(b, g, h) {
    if (!g.live) return; const S = this.S, E = S.earth, sp = g.v.length() + g.w.length() * g.R * 0.5; _a.set(0, 1, 0).applyQuaternion(b.q); if (g.riders.length && (_a.y < 0.86 || g.w.length() > 0.5) && rand() < h * 14) this.shed(b, 2); if ((g.ploughT -= h) > 0) return; g.ploughT = 0.1;
    S.clear(b, g);                                          // it never closes over the one who cut it: he is carried out of its way
    // rock that stands in the way of so much weight gives: it is crushed down to where the piece passes
    if (g.bites?.length) { const B = g.bites, k = S.mobile ? 3 : 6; for (let i = 0; i < k && B.length; i++) { const j = Math.floor(rand() * B.length / 3) * 3, [x, y, z] = B.splice(j, 3), w = clamp(g.R * 0.10, 1.6, 4.5), up = E.height(x, z) - y; if (up < 0.2) continue; this.b.dug(b, E.bite(x, z, w, Math.min(up + 0.5, 3.2))); const o = V3(x, y + up, z), a = V3(g.v.x, 0, g.v.z).multiplyScalar(0.6); S.chips(o, 3, w * 0.5, 6, 6, a); for (let q = 0; q < 2; q++) S.dust(o.clone().add(V3((rand() - 0.5) * w, rand(), (rand() - 0.5) * w)), a.clone().add(V3((rand() - 0.5) * 7, 3 + rand() * 6, (rand() - 0.5) * 7)), 2.4, 1.6 + rand() * 2); if (!i && rand() < 0.5) S.sound('stone', o, 0.8, undefined, true); } B.length = 0; }
    if (sp < 1) return; const at = [], e = _m.makeRotationFromQuaternion(b.q).elements; for (let i = 0; i < g.pts.length; i += 3) { const a = g.pts[i], c = g.pts[i + 1], d = g.pts[i + 2]; at.push(g.x.x + e[0] * a + e[4] * c + e[8] * d, g.x.y + e[1] * a + e[5] * c + e[9] * d, g.x.z + e[2] * a + e[6] * c + e[10] * d); }
    S.plough(b, g, at, sp);
    if (g.low < 0.5) for (let i = 0; i < 3; i++) { const j = Math.floor(rand() * at.length / 3) * 3, X0 = at[j], Z0 = at[j + 2], y = E.height(X0, Z0); if (at[j + 1] - y < 1.5) S.dust(V3(X0, y + 0.4, Z0), V3(g.v.x * 0.3 + (rand() - 0.5) * 3, 0.8 + rand() * 2, g.v.z * 0.3 + (rand() - 0.5) * 3), 3, (1.4 + rand() * 2) * clamp(g.R / 22, 0.6, 1.8)); } S.shake(Math.min(0.3, sp * 0.02 * smooth(200, 20, g.x.distanceTo(S.focus))), g.x, true); if (g.low < 0.5 && (g.rumble = (g.rumble || 0) - 0.1) < 0) { g.rumble = 0.55; S.sound('dig', b.p, clamp(sp * 0.12, 0.2, 1), undefined, true); }
  }
  // Makes the solids and the skin of a new piece one body.
  static body(G, solids, size) { const c = G.lo.clone().add(G.hi).multiplyScalar(0.5); return new Slab(G.geom(c), plain(solids, true, size), c); }
}
const within = ({ F, box }, x, y, z) => { if (x < box[0] || y < box[1] || z < box[2] || x > box[3] || y > box[4] || z > box[5]) return false; for (let i = 0; i < F.length; i += 4) if (F[i] * x + F[i + 1] * y + F[i + 2] * z >= F[i + 3]) return false; return true; };
