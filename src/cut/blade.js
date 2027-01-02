// The cut. A line is drawn across the view; the plane through the eye and that line
// goes through everything it meets, and each thing comes apart exactly there: the top
// of a mountain, a fallen piece of it, a tree, a boulder, the side of a hill.
// Nothing is broken by it. What was above the cut is one solid piece, and either lies
// where it is, because the cut is level, or slides off along it.
//
// Carried over from Verdigris (src/world/blade.js there): which land a stroke reaches,
// how long it waits, how deep it goes and how a hillside comes away are its sums. What
// belongs to this world goes through the cutter, see cutter.js.
import { V3, clamp, lerp, rand } from './util.js';
import { CELL } from './earth.js';
import { DEEP_ROCK, Soup, capacityFor, part, split } from './slice.js';
import { Peaks } from './peaks.js';

const _v = V3();
// Sine of the lean below which a cut counts as level.
const LEVEL = 0.17;

export class Blade {
  constructor(S) { this.S = S; this.cuts = []; this.blocks = []; this.line = []; this.going = []; this.used = 0; this.peaks = new Peaks(this); }

  // --- pieces -----------------------------------------------------------------------------
  // Turns a heap of triangles and a list of solids into one rigid thing.
  raise(G, solids, more = {}) { const b = Object.assign(Peaks.body(G, solids, Math.max(G.hi.x - G.lo.x, G.hi.y - G.lo.y, G.hi.z - G.lo.z)), more); b.L = Math.max(G.hi.x - G.lo.x, G.hi.y - G.lo.y, G.hi.z - G.lo.z); this.blocks.push(b); this.S.draw(b); return b; }
  drop(b) { if (!b || b.gone) return; b.gone = true; const i = this.blocks.indexOf(b); if (i >= 0) this.blocks.splice(i, 1); this.S.undraw(b); }
  // On which side of the plane the box round a piece lies: 1 above, -1 below, 0 across.
  side(b, n, d) { const e = b.m.elements, B = b.box, c = B.getCenter(_v), x = (B.max.x - B.min.x) / 2, y = (B.max.y - B.min.y) / 2, z = (B.max.z - B.min.z) / 2, r = Math.abs(e[0] * n.x + e[1] * n.y + e[2] * n.z) * x + Math.abs(e[4] * n.x + e[5] * n.y + e[6] * n.z) * y + Math.abs(e[8] * n.x + e[9] * n.y + e[10] * n.z) * z, s = c.applyMatrix4(b.m).dot(n) - d; return s > r - 1e-3 ? 1 : s < -r + 1e-3 ? -1 : 0; }
  // Cuts one piece in two. What is below stays as it was; what is above may slide.
  divide(b, n, d, wait) {
    if (b.gone || !b.enabled) return 0; if (n.y < 0) { n = n.clone().negate(); d = -d; } if (this.side(b, n, d)) return 0; const cap = capacityFor(b.geom), up = new Soup('clod', cap), low = new Soup('clod', cap), rim = [], sU = [], sL = [], back = b.home.clone().multiply(b.m.clone().invert());
    // A fresh face remembers where it was in the hill, so that the same rock shows in it.
    const face = (a, o, p, s, q, from) => { _v.set(p[0], p[1], p[2]).applyMatrix4(back); a[o] = _v.x; a[o + 1] = _v.y; a[o + 2] = _v.z; a[o + 3] = b.stone ? DEEP_ROCK : 1.4; for (let k = 4; k < from.length; k++) a[o + k] = from[k]; };
    if (!part({ geom: b.geom, m: b.m, face }, n, d, up, low, rim) || !up.n || !low.n) return 0; for (const { pts, density } of b.solids) { const [a, z] = split(pts.map((p) => p.clone().applyMatrix4(b.m)), n, d); if (a.length > 3) sU.push({ pts: a, density }); if (z.length > 3) sL.push({ pts: z, density }); } if (!sU.length || !sL.length) return 0;
    const made = [this.raise(low, sL, { name: b.name, stone: b.stone }), this.raise(up, sU, { name: b.name, stone: b.stone })]; for (const m of made) m.home = m.m.clone().premultiply(back); const heavy = this.peaks.halve(b, made, n, d), cut = this.keep({ made, took: [b], back: heavy, p: made[1].p.clone(), root: b.cutBy?.root, rec: [] }); for (const m of made) m.cutBy = cut; this.seam(rim, 1.7); this.peaks.go(made[1], n, d, wait); return 1;
  }
  // Puts a cut on record, takes what was cut out of the world, and knows how to put it back.
  keep(c) { const S = this.S; c.t = S.clock.t; c.root ||= c; c.was = c.took.map((b) => b.fixed); for (const b of c.took) { b.enabled = false; this.S.hide(b); } this.cuts.push(c); return c; }
  // What a moving piece digs belongs to the cut that set it going.
  dug(b, rec) { b.cutBy?.rec.push(rec); }
  undo(c) { if (c.undone) return; c.undone = true; const S = this.S; for (const m of c.made) this.drop(m); for (const r of [...c.rec].reverse()) S.earth.back(r); c.took.forEach((b, i) => { if (b.gone) return; b.enabled = true; b.fixed = c.was[i]; S.show(b); }); c.back?.(); const i = this.cuts.indexOf(c); if (i >= 0) this.cuts.splice(i, 1); S.restored(c); }
  // Puts back a thing and everything that has been cut from it since, the last cut first.
  heal(root) { for (const c of [...this.cuts].reverse()) if (c.root === root) this.undo(c); }
  seam(rim, life) { this.S.threads?.rim(rim, 0, life); }

  // --- the stroke ----------------------------------------------------------------------------
  // One stroke: o is the eye, a and b the directions to the two ends of the line.
  strike(o, a, b, k = 1, near = 0) {
    const S = this.S, E = S.earth, n = V3().crossVectors(a, b).normalize(); if (!(n.lengthSq() > 0.5)) return null; if (n.y < 0) { n.negate(); const t = a; a = b; b = t; } const d = n.dot(o), ea = V3().crossVectors(n, a).normalize(), eb = V3().crossVectors(b, n).normalize(), mid = V3().addVectors(a, b).normalize(), K = 40, rays = []; if (!this.line.length) E.centre(S.focus.x, S.focus.z);
    for (let i = 0; i <= K; i++) { const r = a.clone().lerp(b, i / K).normalize(), g = E.raycast(o, r, 340), hit = g > 0 && g < 340; rays.push({ i, r, t: hit ? g : 0, p: hit && g > near + 0.8 ? o.clone().addScaledVector(r, g) : null }); }
    const land = rays.filter((r) => r.p), sky = rays.filter((r) => !r.t && r.r.y > 0.03), reach = clamp(Math.max(0, ...land.map((r) => r.t)) * 1.15 + 6, sky.length ? 260 : 40, 300), inside = (p, r) => { _v.subVectors(p, o); const t = _v.dot(mid); return t + r * 0.6 > near && t < reach + r && _v.dot(ea) > -r && _v.dot(eb) > -r ? Math.max(0.1, t) : 0; };
    // what it meets, nearest first
    const L = []; for (const q of this.blocks) { if (!q.enabled || q.gone || q.held) continue; const g = q.geom.boundingSphere, c = V3().copy(g.center).applyMatrix4(q.m), r = g.radius; if (Math.abs(c.dot(n) - d) > r) continue; const t = inside(c, r * 0.8); if (t && !this.side(q, n, d)) L.push({ k: 'slab', x: q, t }); } S.meets(L, { o, n, d, mid, near, reach, inside });
    L.sort((p, q) => p.t - q.t); let trees = S.mobile ? 30 : 60, rocks = S.mobile ? 14 : 30, others = S.mobile ? 26 : 60; const todo = L.filter((e) => (e.k === 'house' ? true : e.k === 'tree' ? trees-- > 0 : e.k === 'stone' ? rocks-- > 0 : others-- > 0)), T0 = 0.34; let t = 0, hits = 0, i = 0, felt = false; const many = todo.length;
    const { N } = E, tops = [], far2 = [1, -1, N, -N, 2 * N, -2 * N, 2, -2]; let hill = null, e = 0;
    // The land, a step at a time. The piece waits a third of a second before it goes, as if it had not noticed; that is when it is made.
    const ground = function* () {
      // pillars, knolls and mountain tops: whatever stands above the plane comes off whole
      tops.push(...yield* this.peaks.find(o, n, d, mid, ea, eb, reach, near)); if (tops.length) for (const r of rays) if (r.p) { const k = Math.round((r.p.z + E.edge) / CELL) * N + Math.round((r.p.x + E.edge) / CELL); if (tops.some((q) => q.on.has(k) || far2.some((i) => q.on.has(k + i)))) r.p = null; } yield;
      // the ground: a line where the plane goes into it, and where a hillside stands above the plane, the whole of what stands there
      const runs = []; let run = null; for (const r of rays) { if (!r.p) { run = null; continue; } const l = run?.[run.length - 1]; if (l && Math.abs(r.t - l.t) < Math.max(4, Math.min(r.t, l.t) * 0.75)) run.push(r); else runs.push(run = [r]); } const longest = runs.reduce((q, r) => (!q || r.length > q.length ? r : q), null), soil = runs.filter((r) => r.length > 1);
      if (longest?.length > 5) { hill = yield* this.hill(longest, n, d, o, Math.max(0.1, T0 - e)); yield; } for (const r of soil) if (!(r === longest && hill)) { this.carve(r, k); yield; } yield;
      for (const q of tops) { const job = this.peaks.cut(q, o); let s; while (!(s = job.next()).done) yield; const b = s.value; if (b) { if (q.steep) this.divide(b, n, d, 0.3); else this.peaks.go(b, n, d, Math.max(0.12, T0 - e), q); } yield; }
    }.call(this), out = { n, d, many, land, sky, tops, reach, hill: () => hill, done: false };
    S.flash(o, a, b, reach); const over = () => { this.line = this.line.filter((q) => q !== ground); out.done = true; return false; }; this.line.push(ground);      // one stroke's land at a time: the next begins on what this one has left
    S.tasks.push((h) => { e += h; if (this.line[0] !== ground) return true; while (this.room()) { const t0 = performance.now(); let s = null; try { s = ground.next(); } finally { this.used += performance.now() - t0; if (!s || s.done) over(); } if (s.done) return false; } return true; });
    S.tasks.push((h) => {
      t += h; let left = S.mobile ? 6 : 12; while (i < todo.length && left > 0 && todo[i].t < 30 + t * 900 && this.room()) { const t0 = performance.now(), e = todo[i++], wait = Math.max(0.12, T0 - t + e.t * 0.0012), q = e.k === 'slab' ? this.divide(e.x, n, d, wait) : S.one(e, n, d, wait); this.used += performance.now() - t0; if (q) hits++; left -= e.k === 'tree' ? 2 : 1; }
      if (!felt) { felt = true; S.felt(n, d, o, inside); } out.hits = hits; return i < todo.length && t < 8;
    }); return out;
  }
  // All the cuts there are share so much of each picture's time, however fast they come.
  room() { if (this.at !== this.S.frame) { this.at = this.S.frame; this.used = 0; } return this.used < (this.S.mobile ? 5 : 9); }
  // A line in the earth, straight and narrow, along the way the plane goes into it.
  carve(run, k) {
    const S = this.S, E = S.earth, pts = run.map((r) => r.p), t = run[run.length >> 1].t, w = 0.85 + Math.min(1.6, t * 0.008), wet = (p) => E.depth(p.x, p.z) > 0.12, dry = pts.filter((p) => !wet(p)); for (let i = 0; i < pts.length; i += 3) if (wet(pts[i])) S.splash(pts[i].clone().setY(E.level(pts[i].x, pts[i].z)), 1.6); if (dry.length < 2) return; const rec = E.carve(pts, w, clamp(1.7 + k * 1.3, 1.5, 5)); this.keep({ made: [], took: [], p: pts[pts.length >> 1].clone(), rec: [rec], line: true }); S.trenched(pts, w, rec);
    const thread = []; for (let i = 0; i + 1 < pts.length; i++) { const p = pts[i], q = pts[i + 1], m = Math.max(1, Math.min(14, Math.ceil(p.distanceTo(q) / 1.5))); let l = null; for (let j = 0; j <= m; j++) { const x = lerp(p.x, q.x, j / m), z = lerp(p.z, q.z, j / m), e = [x, E.height(x, z) + 0.06, z]; if (l) thread.push(l, e); l = e; } } S.threads?.rim(thread, 0, 2.4, 0.002);
    const e = pts[0], f = pts[pts.length - 1], L = Math.hypot(f.x - e.x, f.z - e.z); for (let i = 0; i < Math.min(24, L); i++) { const p = pts[Math.floor(rand() * pts.length)]; S.dust(V3(p.x + rand() - 0.5, p.y + 0.2, p.z + rand() - 0.5), V3((rand() - 0.5) * 0.6, 0.9 + rand(), (rand() - 0.5) * 0.6), 1.6, 0.4 + w * 0.2); } S.sound('dig', pts[pts.length >> 1], 0.6);
  }

  // --- the hillside -----------------------------------------------------------------------------
  // What of a slope stands above the plane, behind the line, taken out in one piece, a step
  // at a time. Returns it, or null when there is nothing there that could come away.
  *hill(run, n, d, eye, wait) {
    const S = this.S, E = S.earth, T = { height: (x, z) => E.height(x, z), depth: (x, z) => E.depth(x, z), normal: (x, z, o) => E.normal(x, z, o) }; let a = run[0].p, b = run[run.length - 1].p, W = Math.hypot(b.x - a.x, b.z - a.z); if (W < 4 || n.y < 0.42) return null; if (W > 56) {      // the part of a long line where the hill stands highest over it
      const ux = (b.z - a.z) / W, uz = -(b.x - a.x) / W, g = ux * (a.x - eye.x) + uz * (a.z - eye.z) < 0 ? -1 : 1, over = run.map((r) => T.height(r.p.x + ux * g * 5, r.p.z + uz * g * 5) - (d - n.x * (r.p.x + ux * g * 5) - n.z * (r.p.z + uz * g * 5)) / n.y); let m = 0, hi = -1e9; for (let i = 0; i < run.length; i++) { const v = (over[i] + (over[i - 1] ?? 0) + (over[i + 1] ?? 0)); if (v > hi) { hi = v; m = i; } }
      const E0 = run.length - 1; let l = m, r = m; while (r - l < run.length - 1) { const L = l > 0 ? run[l - 1].p : null, R = r < run.length - 1 ? run[r + 1].p : null, left = L && (!R || over[l - 1] > over[r + 1]), q = left ? L : R, e = left ? run[r].p : run[l].p; if (Math.hypot(q.x - e.x, q.z - e.z) > 56) break; if (left) l--; else r++; } run = run.slice(l, r + 1).map((q, i, A) => (i && i < A.length - 1 ? q : { ...q, cut: i ? r < E0 : l > 0 })); if (run.length < 3) return null; a = run[0].p; b = run[run.length - 1].p; W = Math.hypot(b.x - a.x, b.z - a.z); if (W < 4) return null;
    }
    const all = run, cx = (b.x - a.x) / W, cz = (b.z - a.z) / W; let kx = cz, kz = -cx; if (kx * (a.x - eye.x) + kz * (a.z - eye.z) < 0) { kx = -kx; kz = -kz; } const lean = Math.hypot(n.x, n.z), out = lean > 1e-4 ? -(n.x * kx + n.z * kz) / lean : 1, rests = lean < LEVEL || out < 0.12;      // leaning into the hill, it has nowhere to go: cut all the same, and it stays
    const B = clamp(W * 0.5, 5, 38), py = (x, z) => (d - n.x * x - n.z * z) / n.y, nv = clamp(Math.round(B / 1.5), 5, 26), at = (u, s) => [a.x + cx * u + kx * s, a.z + cz * u + kz * s]; let vol = 0, most = 0, nu = 6; const P = run.map((r) => ({ u: (r.p.x - a.x) * cx + (r.p.z - a.z) * cz, s: (r.p.x - a.x) * kx + (r.p.z - a.z) * kz })).sort((p, q) => p.u - q.u);
    // where the hill's own edge hid the rest of it, the plane goes on round the corner
    for (const end of [0, 1]) { const last = end ? all[all.length - 1] : all[0]; if (last.i < 1 || last.i > 39 || last.cut) continue; let p = end ? P[P.length - 1] : P[0]; for (let g = 0; g < 9; g++) { const u = p.u + (end ? 1.6 : -1.6); let s = null; for (let q = p.s - 2; q < p.s + 7; q += 0.4) { const [x, z] = at(u, q); if (T.height(x, z) - py(x, z) > 0.05) { s = q; break; } } if (s === null || s === p.s - 2 || !E.within(...at(u, s), 6)) break; p = { u, s }; if (end) P.push(p); else P.unshift(p); } }
    if (P[0].u < 0) { const m = P[0].u; for (const p of P) p.u -= m; a = V3(a.x + cx * m, a.y, a.z + cz * m); W -= m; } W = Math.max(W, P[P.length - 1].u); nu = clamp(Math.round(W / 1.5), 6, 72); const s0 = new Float32Array(nu + 1), s1 = new Float32Array(nu + 1);
    for (let i = 0; i <= nu; i++) { const u = W * i / nu; let j = 0; while (j < P.length - 2 && P[j + 1].u < u) j++; const p = P[j], q = P[j + 1], f = clamp((u - p.u) / Math.max(1e-3, q.u - p.u)), s = s0[i] = lerp(p.s, q.s, f); let e = s; for (let r = 0; r < B; r += 0.75) { const [x, z] = at(u, s + r), th = T.height(x, z) - py(x, z); if (th > 15.5 || !E.within(x, z, 6) || T.depth(x, z) > 0.3) break; if (th < 0.03) { if (r > 1.5) { e = s + r; break; } } e = s + r; } s1[i] = e; }
    // what is built on the hill keeps the ground it stands on
    for (const [x, z, r] of S.built((a.x + b.x) / 2, (a.z + b.z) / 2, W + B + 20)) { const dx = x - a.x, dz = z - a.z, u = dx * cx + dz * cz, s = dx * kx + dz * kz, R = r + 0.9; if (u < -R || u > W + R || s < -R - 60 || s > 60) continue; for (let i = 0; i <= nu; i++) { const w = Math.abs(W * i / nu - u); if (w < R + W / nu) { const e = s - Math.sqrt(Math.max(0, R * R - w * w)); if (e < s1[i] && s + R > s0[i]) s1[i] = Math.max(s0[i], e); } } }
    for (let i = 0; i <= nu; i++) for (let r = s0[i]; r < s1[i]; r += 0.75) { const [x, z] = at(W * i / nu, r), th = T.height(x, z) - py(x, z); vol += Math.max(0, th) * 0.75 * W / nu; most = Math.max(most, th); }
    if (most < 1.2 || vol < 10 || vol / (W * B) < 0.45) return null;      // meadows that only happen to rise a little are left with the line
    const inn = (x, z, m = 0) => { const dx = x - a.x, dz = z - a.z, u = dx * cx + dz * cz; if (u < m || u > W - m) return false; const g = Math.min(nu - 1, u / W * nu | 0), f = u / W * nu - g, s = dx * kx + dz * kz; return s > lerp(s0[g], s0[g + 1], f) + m * 0.2 && s < lerp(s1[g], s1[g + 1], f) - m; };
    // the piece: the turf on top as it lies, the cut below, and clean walls where the line ended
    const G = new Soup('clod'), nor = V3(), grid = [], skin = S.skin(E, null); for (let i = 0; i <= nu; i++) { const row = []; for (let j = 0; j <= nv; j++) { const [x, z] = at(W * i / nu, lerp(s0[i], s1[i], j / nv)), y = T.height(x, z), p = py(x, z); row.push({ x, z, y: Math.max(y, p + 0.004), p, dug: E.bareAt(x, z) * 0.15, s: [0, 0, 0, 0] }); } grid.push(row); } for (const r of grid) for (const g of r) { T.normal(g.x, g.z, nor); g.nx = nor.x; g.ny = nor.y; g.nz = nor.z; skin(g.s, 0, g.x, g.z, nor.y); }
    const v = (g, y, nx, ny, nz, dep) => { const o = G.add(g.x, y, g.z), A = G.a; A[o + 3] = nx; A[o + 4] = ny; A[o + 5] = nz; A[o + 6] = g.x; A[o + 7] = y; A[o + 8] = g.z; A[o + 9] = dep; for (let k = 0; k < 4; k++) A[o + 10 + k] = g.s[k]; }, wall = (g, h, nx, nz) => { if (g.y - g.p < 0.01 && h.y - h.p < 0.01) return; v(g, g.y, nx, 0, nz, 0.15); v(h, h.y, nx, 0, nz, 0.15); v(h, h.p, nx, 0, nz, h.y - h.p + 0.15); v(g, g.y, nx, 0, nz, 0.15); v(h, h.p, nx, 0, nz, h.y - h.p + 0.15); v(g, g.p, nx, 0, nz, g.y - g.p + 0.15); }, flip = cx * kz - cz * kx < 0;
    const quad = (p, q, r, s, fn) => { fn(p); fn(flip ? r : q); fn(flip ? q : r); fn(p); fn(flip ? s : r); fn(flip ? r : s); }, top = (g) => v(g, g.y, g.nx, g.ny, g.nz, g.dug), bottom = (g) => v(g, g.p, -n.x, -n.y, -n.z, g.y - g.p + 0.2);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = grid[i][j], q = grid[i + 1][j], r = grid[i + 1][j + 1], s = grid[i][j + 1]; if (Math.max(p.y - p.p, q.y - q.p, r.y - r.p, s.y - s.p) < 0.01) continue; quad(p, s, r, q, top); quad(p, q, r, s, bottom); }
    for (let i = 0; i < nu; i++) { if (flip) wall(grid[i][nv], grid[i + 1][nv], kx, kz); else wall(grid[i + 1][nv], grid[i][nv], kx, kz); } for (let j = 0; j < nv; j++) { if (flip) { wall(grid[0][j], grid[0][j + 1], -cx, -cz); wall(grid[nu][j + 1], grid[nu][j], cx, cz); } else { wall(grid[0][j + 1], grid[0][j], -cx, -cz); wall(grid[nu][j], grid[nu][j + 1], cx, cz); } }
    const solids = [], mu = Math.max(1, Math.round(W / 6)), mv = Math.max(1, Math.round(B / 8)); for (let i = 0; i < mu; i++) for (let j = 0; j < mv; j++) { const pts = []; let thick = 0; for (let g = 0; g < 3; g++) for (let h = 0; h < 3; h++) { const e = Math.min(1.5, W * 0.2), u = clamp(W * (i + g / 2) / mu, e, W - e), I = clamp(u / W * nu, 0, nu - 1e-3), i0 = I | 0, A = lerp(s0[i0], s0[i0 + 1], I - i0), Z = lerp(s1[i0], s1[i0 + 1], I - i0), s = clamp(lerp(A, Z, (j + h / 2) / mv), A + 0.05, Math.max(A + 0.1, Z - 1.6)), [x, z] = at(u, s), y = T.height(x, z), p = py(x, z) + 0.03; thick = Math.max(thick, y - p); pts.push(V3(x, p, z), V3(x, Math.max(p + 0.05, y - 0.03), z)); } if (thick > 0.25) solids.push({ pts, density: 1500 }); } if (!solids.length) return null; yield;
    const slab = this.raise(G, solids, { name: 'hillside', vol, stone: false }); slab.home = slab.m.clone(); slab.enabled = false; this.peaks.adopt(slab); this.peaks.rest(slab); slab.giant.mounted = true; yield; if (slab.gone) return null; slab.enabled = true; slab.giant.riders = S.riders(slab, slab.giant, inn);
    // the ground beneath it now lies in the plane of the cut
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of grid) for (const g of q) { x0 = Math.min(x0, g.x); x1 = Math.max(x1, g.x); z0 = Math.min(z0, g.z); z1 = Math.max(z1, g.z); } const rec = E.flatten((x, z) => (inn(x, z) ? py(x, z) : null), x0, z0, x1, z1), cut = this.keep({ made: [slab], took: [], p: slab.p.clone(), rec: [rec], hill: true, back: () => { for (const r of slab.giant.riders) r.back?.(); } }); slab.cutBy = cut; S.lowered({ inn, x0, x1, z0, z1 }, rec); const firm = { x0: x0 - 2, x1: x1 + 2, z0: z0 - 2, z1: z1 + 2, in: inn }; E.firm.push(firm);
    const lay = slab.p.clone(); S.tasks.push(() => { if (!slab.gone && slab.enabled && !cut.undone && slab.p.distanceTo(lay) < 1.6) return true; E.loosen(firm); return false; });      // no earth runs in under it while it lies there
    let held = 0; S.tasks.push((h) => { if (slab.gone || cut.undone) return false; held += h; if (held < wait + 0.12) return true; slab.p.addScaledVector(n, 0.007); slab.draw(); if (!rests) { const foot = []; for (let i = 0; i <= nu; i += Math.max(1, nu / 9 | 0)) for (let j = 0; j <= nv; j += Math.max(1, nv / 6 | 0)) { const g = grid[i][j]; if (g.y - g.p > 0.4) foot.push([g.x, g.p, g.z, g.y - g.p]); } this.sledge(slab, n, lean, foot, V3(-kx, (n.x * kx + n.z * kz) / n.y, -kz)); } return false; });
    const thread = []; let l = null; for (let i = 0; i <= nu; i++) { const g = grid[i][0], e = [g.x, g.p + 0.05, g.z]; if (l) thread.push(l, e); l = e; } S.threads?.rim(thread, 0, 2.6); S.sound('dig', slab.p, 1); return slab;
  }
  // A piece of hill goes down the plane it was cut along, exactly along it, faster and faster. Where
  // ground stands in its way it stops there; where it hangs out over the edge it is left to fall.
  sledge(b, n, lean, foot, front) {
    const S = this.S, E = S.earth, g = b.giant, from = b.p.clone(), dir = V3(n.x * n.y, n.y * n.y - 1, n.z * n.y).normalize(), all = foot.reduce((q, f) => q + f[3], 0) || 1; let s = 0, v = 0.2, was = 0; b.sled = true; S.woken?.(b); S.sound('slip', b.p, 1, 2.6);
    const free = (go, w) => { b.sled = false; if (b.gone) return; if (!go) { b.p.set(from.x + dir.x * s, from.y + dir.y * s, from.z + dir.z * s); this.peaks.rest(b); b.draw(); return; } this.peaks.wake(b); g.v.copy(dir).multiplyScalar(v); g.w.set(-dir.z * w, 0, dir.x * w); };
    S.tasks.push((h) => {
      if (b.gone || !b.enabled) return false; if (b.held || !h) return true; h *= S.fields.pace(b.p); v = Math.min(16, v + 9.81 * lean * 0.8 * h); const to = s + v * h; let out = 0, up = 0; for (const f of foot) { const q = E.height(f[0] + dir.x * to, f[2] + dir.z * to) - f[1] - dir.y * to; if (q > 1.1) up += f[3]; else if (q < -0.35) out += f[3]; }
      if (up / all > 0.1 && s < 0.6 && front) { const y = front.y / front.length(); if (y < -0.09 && dir.dot(front) / front.length() < 0.995) { from.copy(b.p); dir.copy(front).normalize(); lean = -y; s = 0; front = null; return true; } }      // the hill holds it at one end: then straight out
      if (up / all > 0.1 && to > 0.3) { S.shake(Math.min(0.5, v * 0.07), b.p); S.sound('dig', b.p, clamp(v * 0.2)); free(false); return false; }
      s = to; b.p.set(from.x + dir.x * s, from.y + dir.y * s, from.z + dir.z * s); b.v.copy(dir).multiplyScalar(v); b.draw(); this.peaks.trail(b, g, h); S.clear(b, g); if ((was += h) > 0.05) { was = 0; const f = foot[Math.floor(rand() * foot.length)], x = f[0] + dir.x * s, z = f[2] + dir.z * s; S.dust(V3(x, E.height(x, z) + 0.3, z), V3(dir.x * v * 0.4, 0.6, dir.z * v * 0.4), 2, 0.6 + rand() * 0.8); }
      if (out / all > 0.46 || s > 90) { free(true, 0.12 + v * 0.02); return false; } return true;
    });
  }

  // --- going back ----------------------------------------------------------------------------------
  // Time runs back over a place: what was cut there flies home the way it came, the last
  // cut first, and the land closes over it. Returns how many have set out.
  mend(x, z, r) {
    let n = 0; for (const c of [...this.cuts].reverse()) { if (c.undone || c.homing || !(Math.hypot(c.p.x - x, c.p.z - z) < r + (c.made[0]?.L ?? 0) * 0.5 || c.made.some((b) => b.enabled && Math.hypot(b.p.x - x, b.p.z - z) < r + b.L * 0.4))) continue; if (this.cuts.some((q) => q !== c && !q.undone && q.took.some((b) => c.made.includes(b)))) continue; c.homing = true; n++; this.home(c); } return n;
  }
  home(c) {
    const S = this.S, b = c.made.filter((m) => m.giant?.path.length > 1); let t = 0; if (!b.length) { this.undo(c); return; } for (const m of b) { m.fixed = true; m.sled = true; m.giant.live = false; m.giant.path.push([m.p.clone(), m.q.clone()]); S.woken?.(m); } const life = clamp(Math.max(...b.map((m) => m.giant.path.length)) * 0.045, 0.7, 4), slow = (u) => u * u * (3 - 2 * u); S.sound('slip', c.p, 0.9, 0.7);
    S.tasks.push((h) => { if (c.undone) return false; t += h; const u = 1 - slow(Math.min(1, t / life)); for (const m of b) { const P = m.giant.path, f = u * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), k = f - i; m.p.lerpVectors(P[i][0], P[i + 1][0], k); m.q.slerpQuaternions(P[i][1], P[i + 1][1], k); m.draw(); S.clear(m, m.giant); } if (t < life) return true; this.undo(c); return false; });
  }
}
