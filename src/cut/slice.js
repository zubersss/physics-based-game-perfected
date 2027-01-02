// Cutting shapes with a plane: heaps of triangles, closed with a clean face where
// the plane went through them, and the few corners that stand for a thing as a solid.
//
// Carried over from Verdigris (src/world/blade.js and src/world/peaks.js there),
// with its sums left exactly as they are, so that a cut falls the same way here.
import { BufferAttribute, BufferGeometry, Matrix3, ShapeUtils, Vector2 } from 'three/webgpu';
import { V3 } from './util.js';

// What each kind of surface carries besides its place and its normal. A piece of
// land remembers where every point of it came from, and how deep that lay; `aS`
// is what grew and lay there: see skin.js.
export const KIND = { clod: [['aO', 4], ['aS', 4]] };
export const DEEP_ROCK = 9;                                 // how deep the face of a cut through rock is said to lie

const _v = V3(), _w = V3();

// A heap of triangles that can grow: place, normal, and whatever else the surface needs.
export class Soup {
  constructor(kind, capacity = 3072) { this.kind = kind; this.w = 6 + KIND[kind].reduce((n, e) => n + e[1], 0); this.n = 0; this.a = new Float32Array(this.w * capacity); this.lo = V3(1e9, 1e9, 1e9); this.hi = V3(-1e9, -1e9, -1e9); }
  // Room for one more corner; returns where it goes.
  add(x, y, z) { const o = this.n * this.w; if (o + this.w > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.n++; this.a[o] = x; this.a[o + 1] = y; this.a[o + 2] = z; const l = this.lo, h = this.hi; if (x < l.x) l.x = x; if (y < l.y) l.y = y; if (z < l.z) l.z = z; if (x > h.x) h.x = x; if (y > h.y) h.y = y; if (z > h.z) h.z = z; return o; }
  // As a shape round c.
  geom(c) {
    const g = new BufferGeometry(), n = this.n, w = this.w, a = this.a, P = new Float32Array(n * 3), N = new Float32Array(n * 3); for (let i = 0, o = 0; i < n; i++, o += w) { P[i * 3] = a[o] - c.x; P[i * 3 + 1] = a[o + 1] - c.y; P[i * 3 + 2] = a[o + 2] - c.z; N[i * 3] = a[o + 3]; N[i * 3 + 1] = a[o + 4]; N[i * 3 + 2] = a[o + 5]; }
    g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); let k = 6; for (const [name, s] of KIND[this.kind]) { const b = new Float32Array(n * s); for (let i = 0, o = k; i < n; i++, o += w) for (let j = 0; j < s; j++) b[i * s + j] = a[o + j]; g.setAttribute(name, new BufferAttribute(b, s)); k += s; } return g;
  }
}

let scratch = new Float32Array(0);
function transformed(size) { if (size <= scratch.length) return scratch; if (size > 262144) return new Float32Array(size); return scratch = new Float32Array(Math.min(262144, Math.max(size, scratch.length * 2))); }
export const capacityFor = (g) => Math.min(3072, Math.max(96, g.index ? g.index.count : g.attributes.position.count));

const bucket = (p) => Math.imul(p[0] * 65536, 73856093) ^ Math.imul(p[1] * 65536, 19349663) ^ Math.imul(p[2] * 65536, 83492791);
const same = (a, b) => a === b || Object.is(a, b);
function continuation(at, p) { const list = at.get(bucket(p)); if (!list) return undefined; let first; for (const s of list) { const a = s[0]; if (!same(a[0], p[0]) || !same(a[1], p[1]) || !same(a[2], p[2])) continue; if (!s.done) return s; first ||= s; } return first; }

// Sorts the triangles of one thing into what is above the plane n·p = d and what is
// below it, and closes both with a clean face. `src` is { geom, m, face }: its shape,
// where it stands, and face(a, o, p, side), which fills in what a new corner carries
// after its place and normal. The outline of the cut is added to `rim` as pairs of points.
export function part(src, n, d, up, low, rim) {
  const { geom, m } = src, G = geom.attributes, P = G.position, N = G.normal, I = geom.index, e = m.elements, V = P.count, cnt = I ? I.count : V, kind = up.kind, X = KIND[kind].map(([name, s]) => [G[name], s]), ew = up.w - 6, nm = new Matrix3().getNormalMatrix(m).elements;
  const tmp = transformed(V * (7 + ew)), W = tmp.subarray(0, V * 3), Q = tmp.subarray(V * 3, V * 6), D = tmp.subarray(V * 6, V * 7), ex = tmp.subarray(V * 7, V * (7 + ew));
  for (let i = 0; i < V; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = N.getX(i), b = N.getY(i), c = N.getZ(i), X0 = e[0] * x + e[4] * y + e[8] * z + e[12], Y0 = e[1] * x + e[5] * y + e[9] * z + e[13], Z0 = e[2] * x + e[6] * y + e[10] * z + e[14], j = i * 3; W[j] = X0; W[j + 1] = Y0; W[j + 2] = Z0;
    const p = nm[0] * a + nm[3] * b + nm[6] * c, q = nm[1] * a + nm[4] * b + nm[7] * c, r = nm[2] * a + nm[5] * b + nm[8] * c, l = 1 / (Math.hypot(p, q, r) || 1); Q[j] = p * l; Q[j + 1] = q * l; Q[j + 2] = r * l; const s = W[j] * n.x + W[j + 1] * n.y + W[j + 2] * n.z - d; D[i] = Math.abs(s) < 2e-5 ? 2e-5 : s;      // no corner lies on the plane itself
  }
  { let k = 0; for (const [A, s] of X) { for (let i = 0; i < V; i++) for (let c = 0; c < s; c++) ex[i * ew + k + c] = A.getComponent(i, c); k += s; } }
  if (!I && V > 6144 && !up.n && !low.n) {
    let above = 0, below = 0; for (let i = 0; i < V; i += 3) { const count = (D[i] > 0) + (D[i + 1] > 0) + (D[i + 2] > 0); if (count === 3) above++; else if (!count) below++; else { above += count + 1; below += 4 - count; } }
    if (above * 3 * up.w > up.a.length) up.a = new Float32Array(above * 3 * up.w); if (below * 3 * low.w > low.a.length) low.a = new Float32Array(below * 3 * low.w);
  }
  const put = (S, i) => { const j = i * 3, o = S.add(W[j], W[j + 1], W[j + 2]), a = S.a; a[o + 3] = Q[j]; a[o + 4] = Q[j + 1]; a[o + 5] = Q[j + 2]; for (let k = 0; k < ew; k++) a[o + 6 + k] = ex[i * ew + k]; };
  // Where an edge meets the plane. It is always worked out from the same end, so that both triangles beside it find the very same point.
  const cut = (i, j) => { let a = i * 3, b = j * 3; if (W[a] > W[b] || (W[a] === W[b] && (W[a + 1] > W[b + 1] || (W[a + 1] === W[b + 1] && W[a + 2] > W[b + 2])))) { const t = i; i = j; j = t; a = i * 3; b = j * 3; } const u = D[i] / (D[i] - D[j]); return [W[a] + (W[b] - W[a]) * u, W[a + 1] + (W[b + 1] - W[a + 1]) * u, W[a + 2] + (W[b + 2] - W[a + 2]) * u, i, j, u]; };
  const put2 = (S, c) => { const o = S.add(c[0], c[1], c[2]), a = S.a, i = c[3], j = c[4], u = c[5]; for (let k = 0; k < 3; k++) a[o + 3 + k] = Q[i * 3 + k] + (Q[j * 3 + k] - Q[i * 3 + k]) * u; for (let k = 0; k < ew; k++) a[o + 6 + k] = ex[i * ew + k] + (ex[j * ew + k] - ex[i * ew + k]) * u; };
  const segs = []; for (let t = 0; t < cnt; t += 3) {
    let a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2; const A = D[a] > 0, B = D[b] > 0, E = D[c] > 0; if (A === B && B === E) { const S = A ? up : low; put(S, a); put(S, b); put(S, c); continue; }
    if (A !== B && B === E) { /* a is alone */ } else if (B !== A && A === E) { const q = a; a = b; b = c; c = q; } else { const q = c; c = b; b = a; a = q; }
    const on = D[a] > 0, S = on ? up : low, T = on ? low : up, x = cut(a, b), y = cut(a, c); put(S, a); put2(S, x); put2(S, y); put2(T, x); put(T, b); put(T, c); put2(T, x); put(T, c); put2(T, y); segs.push(on ? [x, y, a] : [y, x, a]);
  }
  if (!segs.length) return 0; const at = new Map(); for (const s of segs) { const k = bucket(s[0]), l = at.get(k); if (l) l.push(s); else at.set(k, [s]); if (rim) rim.push(s[0], s[1]); }
  // The outline, followed round until it closes; what has no inside stays open.
  const ux = V3(n.z, 0, -n.x); if (ux.lengthSq() < 1e-5) ux.set(1, 0, 0); ux.normalize(); const uy = V3().crossVectors(n, ux), loops = [];
  for (const s of segs) {
    if (s.done) continue; const ring = []; let q = s, shut = false; while (q && !q.done) { q.done = true; ring.push(q[0]); q = continuation(at, q[1]); if (q === s || (!q && Math.hypot(ring[0][0] - s[1][0], ring[0][1] - s[1][1], ring[0][2] - s[1][2]) < 0.02)) shut = true; } if (!shut || ring.length < 3) continue;
    const pt = ring.map((p) => new Vector2(p[0] * ux.x + p[1] * ux.y + p[2] * ux.z, p[0] * uy.x + p[1] * uy.y + p[2] * uy.z)), keep = []; for (let i = 0; i < pt.length; i++) { const a = pt[(i + pt.length - 1) % pt.length], b = pt[i], c = pt[(i + 1) % pt.length]; if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-7) keep.push(i); } if (keep.length < 3) continue; const p2 = keep.map((i) => pt[i]), area = ShapeUtils.area(p2); if (Math.abs(area) < 1e-5) continue; loops.push({ p2, p3: keep.map((i) => ring[i]), area, i: s[2], holes: [] });
  }
  const within = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i].y > p.y !== l[j].y > p.y && p.x < (l[j].x - l[i].x) * (p.y - l[i].y) / (l[j].y - l[i].y) + l[i].x) c = !c; return c; }, outer = loops.filter((l) => l.area > 0).sort((a, b) => a.area - b.area); for (const h of loops) if (h.area < 0) outer.find((l) => l.area > -h.area && within(h.p2[0], l.p2))?.holes.push(h);
  for (const l of outer) {
    // Faces that overlap are laid a hair apart, the smaller one on top.
    const lift = 0.0004 + 0.0022 / (1 + l.area * 4), all = [...l.p3, ...l.holes.flatMap((h) => h.p3)], flat = [...l.p2, ...l.holes.flatMap((h) => h.p2)], from = ex.slice(l.i * ew, l.i * ew + ew);
    let faces; try { faces = ShapeUtils.triangulateShape(l.p2, l.holes.map((h) => h.p2)); } catch { continue; }
    const cap = (S, s, i) => { const p = all[i], o = lift * s, k = S.add(p[0] + n.x * o, p[1] + n.y * o, p[2] + n.z * o), a = S.a; a[k + 3] = n.x * s; a[k + 4] = n.y * s; a[k + 5] = n.z * s; src.face(a, k + 6, p, s, flat[i], from); }, triangle = [];
    for (const f of faces) { triangle[0] = flat[f[0]]; triangle[1] = flat[f[1]]; triangle[2] = flat[f[2]]; const ccw = ShapeUtils.area(triangle) > 0, a = f[0], b = f[ccw ? 1 : 2], c = f[ccw ? 2 : 1]; cap(low, 1, a); cap(low, 1, b); cap(low, 1, c); cap(up, -1, a); cap(up, -1, c); cap(up, -1, b); }
  }
  return 1;
}

// --- solids -------------------------------------------------------------------------
// Of many points in one plane, only the outline: a cut joins every corner above with
// every one below, and kept whole they would multiply with every further cut.
function rimOf(c, n) {
  if (c.length < 4) return c; const ux = (Math.abs(n.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0)).cross(n).normalize(), uy = V3().crossVectors(n, ux), q = c.map((p) => ({ p, x: p.dot(ux), y: p.dot(uy) })).sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (L) => { const h = []; for (const p of L) { while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 1e-7) break; h.pop(); } h.push(p); } h.pop(); return h; };
  const o = [...half(q), ...half(q.reverse())].filter((p, i, L) => { const k = L[(i + 1) % L.length]; return Math.abs(p.x - k.x) + Math.abs(p.y - k.y) > 0.004; }), step = Math.max(1, o.length / 24), r = []; if (o.length < 3) return [q[0].p, q[q.length - 1].p]; for (let i = 0; i < o.length - 1e-6; i += step) r.push(o[Math.floor(i)].p); return r;
}
// Splits the corners of a solid by the plane: [above, below], either of them empty.
export function split(pts, n, d) { const u = [], l = [], s = pts.map((p) => p.dot(n) - d); pts.forEach((p, i) => (s[i] >= 0 ? u : l).push(p)); if (!u.length || !l.length) return [u, l]; const c = []; for (let i = 0; i < pts.length; i++) for (let j = 0; j < pts.length; j++) if (s[i] >= 0 && s[j] < 0 && s[i] - s[j] > 1e-6) c.push(pts[i].clone().lerp(pts[j], s[i] / (s[i] - s[j]))); const r = rimOf(c, n); return [u.concat(r), l.concat(r)]; }
// A solid needs few corners: those that stick out furthest, all round.
const FEW = 26, WAYS = [...Array(72)].map((_, i) => { const y = 1 - (i + 0.5) / 36, r = Math.sqrt(1 - y * y), t = i * 2.39996; return [r * Math.cos(t), y, r * Math.sin(t)]; });
export function thin(pts) {
  if (pts.length <= FEW + 6) return pts; const on = new Set(); for (const [x, y, z] of WAYS) { let m = -1e9, k = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], d = p.x * x + p.y * y + p.z * z; if (d > m) { m = d; k = i; } } on.add(k); } const L = [...on].map((i) => pts[i]); if (L.length <= FEW) return L;
  const D = L.map(() => 1e9), o = []; let at = 0, far = 1; while (o.length < FEW && far > 0) { const p = L[at]; o.push(p); far = 0; for (let i = 0; i < L.length; i++) { D[i] = Math.min(D[i], L[i].distanceToSquared(p)); if (D[i] > far) { far = D[i]; at = i; } } } return o;
}
export function room(pts) {
  const v = new Array(pts.length * 3); for (let i = 0; i < pts.length; i++) { const p = pts[i]; v[i * 3] = p.x; v[i * 3 + 1] = p.y; v[i * 3 + 2] = p.z; } const t = hull(v), delta = V3(); let V = 0;
  for (let i = 0; i < t.length; i += 3) V += delta.copy(pts[t[i]]).sub(pts[0]).dot(_v.subVectors(pts[t[i + 1]], pts[0]).cross(_w.subVectors(pts[t[i + 2]], pts[0]))) / 6; return Math.abs(V);
}
// Stone and earth in several solids is one solid if that is hardly bigger.
export function plain(L, massive, size) {
  if (L.length < 2 || (!massive && size > 1.6)) return L; const parts = L.map((s) => thin(s.pts)), all = thin(parts.flat()); if (all.length < 4) return L;
  const V = room(all), sum = L.reduce((q, s, i) => q + (s.pts.length > 3 ? room(parts[i]) : 0), 0); if (size > 1.6 && V > sum * 1.35) return L; const m = L.reduce((q, s) => q + s.density, 0) / L.length; return [{ pts: all, density: V > 1e-6 ? m * Math.min(1, sum / V) : m }];
}

// The triangles round a handful of points, one point added after another: what
// faces it goes, and the rim that is left is joined to it.
export function hull(v) {
  const n = v.length / 3, X = (i) => v[i * 3], Y = (i) => v[i * 3 + 1], Z = (i) => v[i * 3 + 2], T = [], face = (a, b, c) => { const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = Z(b) - Z(a), wx = X(c) - X(a), wy = Y(c) - Y(a), wz = Z(c) - Z(a); let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; return { a, b, c, x, y, z, d: x * X(a) + y * Y(a) + z * Z(a) }; }, over = (f, i) => f.x * X(i) + f.y * Y(i) + f.z * Z(i) - f.d;
  // four points that span the most room
  let a = 0, b = 0, c = 0, d = 0, m = -1; for (let i = 0; i < n; i++) if (X(i) < X(a)) a = i; for (let i = 0; i < n; i++) { const e = (X(i) - X(a)) ** 2 + (Y(i) - Y(a)) ** 2 + (Z(i) - Z(a)) ** 2; if (e > m) { m = e; b = i; } } m = -1; for (let i = 0; i < n; i++) { const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = Z(b) - Z(a), wx = X(i) - X(a), wy = Y(i) - Y(a), wz = Z(i) - Z(a), e = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx); if (e > m) { m = e; c = i; } } const f0 = face(a, b, c); m = -1; for (let i = 0; i < n; i++) { const e = Math.abs(over(f0, i)); if (e > m) { m = e; d = i; } } if (m < 1e-3) return [];
  if (over(f0, d) > 0) [b, c] = [c, b]; const L = [face(a, b, c), face(a, d, b), face(b, d, c), face(c, d, a)], rim = new Set(), edge = (p, q) => { if (!rim.delete(q * n + p)) rim.add(p * n + q); };
  for (let i = 0; i < n; i++) { if (i === a || i === b || i === c || i === d) continue; let kept = 0; for (let j = 0; j < L.length; j++) { const f = L[j]; if (over(f, i) > 1e-4) { edge(f.a, f.b); edge(f.b, f.c); edge(f.c, f.a); } else L[kept++] = f; } if (kept === L.length) continue; L.length = kept; for (const key of rim) { const p = Math.floor(key / n); L.push(face(p, key - p * n, i)); } rim.clear(); }
  for (const f of L) T.push(f.a, f.b, f.c); return T;
}
