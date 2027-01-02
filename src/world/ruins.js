// What is left of the villages in the Pall. A ruin is one of the houses there are, with pieces
// taken out of it: a hole in a roof, a burnt-out frame, or walls to the knee and a chimney.
// What has come down lies on the floor or leans on what still stands. Whatever is left really
// holds itself up, by the same rule by which houses fall (powers/ruin.js), so a ruin can be
// knocked down further, lifted, and put back to what it was: a ruin.
// The kiln and the sawpit at Cinderwood are put together here as well, brick by brick.
import * as THREE from 'three/webgpu';
import { Shape } from './cart.js';
import { lie } from '../powers/ruin.js';

export const KILN = 20, SAWPIT = 21, FIRST = 22;                         // plans after those of the kit
export const isRuin = (plan) => plan >= KILN;
const LOG = 0, PLASTER = 1, THATCH = 2, SHINGLE = 3, STONE = 4, PLANK = 5, DOOR = 6, POLE = 8, PANE = 9, TILE = 11, BRICK = 13, COAL = 14, IRON = 15;
const WOOD = 0, STRAW = 2, ROCK = 3, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const dice = (seed) => { let s = Math.floor(Math.abs(seed) * 7919 + 11) % 2147483646 + 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };

// Which pieces go, and where those come to lie that have only fallen. `how`: 0 a hole in the roof, 1 burnt out, 2 walls to the knee.
function fell(V, I, k, how, seed) {
  const r = dice(seed), mid = V.array(`house${k}.mid`), half = V.array(`house${k}.half`), stuff = V.array(`house${k}.stuff`), P = V.array(`house${k}_1.p`), W = V.array(`house${k}_1.w`), n = stuff.length, sheet = new Int8Array(n).fill(-1), own = Array.from({ length: n }, () => []); for (let i = 0; i < P.length / 3; i++) { const p = Math.round(W[i * 2]); own[p]?.push(i); sheet[p] = Math.round(W[i * 2 + 1]); }
  const roof = (p) => sheet[p] === THATCH || sheet[p] === SHINGLE || sheet[p] === TILE || (sheet[p] === -1 && stuff[p] === STRAW), [w, d] = I.size; let eaves = 1e9, top = 0; for (let p = 0; p < n; p++) { if (roof(p)) eaves = Math.min(eaves, mid[p * 3 + 1]); top = Math.max(top, mid[p * 3 + 1]); } if (eaves > 99) eaves = 2.4;
  const hx = (r() - 0.5) * w * 0.7, hz = (r() < 0.5 ? -1 : 1) * d * 0.28, wide = 1.3 + r() * 0.9, lean = r() * 6.283, wave = [r() * 6, r() * 6, r() * 6], blot = (x, y, z) => 0.5 + 0.5 * Math.sin(x * 1.3 + wave[0] + 1.3 * Math.sin(y * 1.1 + wave[1])) * Math.sin(z * 1.2 + wave[2] + 1.1 * Math.sin(x * 0.8 + y)), gone = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const x = mid[p * 3], y = mid[p * 3 + 1], z = mid[p * 3 + 2], s = sheet[p], a = r(), near = Math.hypot(x - hx, z - hz) / wide + (blot(x, y, z) - 0.5) * 0.7, up = y > eaves - 0.15, high = smooth(1.2, top, y), cut = 1.1 + 1.5 * blot(x, 0, z) + 0.9 * Math.max(0, Math.cos(Math.atan2(z, x) - lean));
    let out = false; if (s === PANE) out = true; else if (s === STONE && stuff[p] === ROCK && y > 1) out = how > 0 && y > top - 0.5 - how * 0.9; else if (how === 0) out = roof(p) ? near < 1.0 || a < 0.03 : up ? near < 0.85 && a < 0.45 : s === PLASTER ? a < 0.04 + 0.5 * smooth(0.75, 1, blot(x * 1.4, y, z)) : s === DOOR && a < 0.4;
    else if (how === 1) out = roof(p) ? a > 0.07 + 0.5 * smooth(0.55, 0.9, blot(z, y, x)) * (x * hx < 0 ? 1 : 0) : s === PLASTER ? a < 0.10 + high * 0.6 + 0.75 * smooth(0.50, 0.85, blot(x * 1.2, y * 1.2, z * 1.2)) : s === DOOR ? a < 0.6 : up ? a < 0.30 + 0.35 * smooth(0.45, 0.9, blot(x, y, z)) : a < 0.05;
    else out = roof(p) || s === DOOR || (y > 0.35 && y + half[p * 3 + 1] * 0.3 > cut + (s === LOG || s === POLE ? a * 1.1 : 0));
    gone[p] = out ? 1 : 0;
  }
  // What no longer hangs together with the ground goes too.
  const near = Array.from({ length: n }, () => []), order = [...Array(n).keys()].sort((i, j) => mid[i * 3] - half[i * 3] - mid[j * 3] + half[j * 3]);
  for (let s = 0; s < n; s++) { const i = order[s], end = mid[i * 3] + half[i * 3] + 0.05; for (let t = s + 1; t < n; t++) { const j = order[t]; if (mid[j * 3] - half[j * 3] > end) break; if (!gone[i] && !gone[j] && Math.abs(mid[i * 3 + 1] - mid[j * 3 + 1]) < half[i * 3 + 1] + half[j * 3 + 1] + 0.05 && Math.abs(mid[i * 3 + 2] - mid[j * 3 + 2]) < half[i * 3 + 2] + half[j * 3 + 2] + 0.05) { near[i].push(j); near[j].push(i); } } }
  const far = new Float32Array(n).fill(1e9), list = []; for (let p = 0; p < n; p++) if (!gone[p] && mid[p * 3 + 1] - half[p * 3 + 1] < 0.35 && stuff[p] !== STRAW) { far[p] = 0; list.push(p); } for (let s = 0; s < list.length && s < n * 12; s++) for (const j of near[list[s]]) { const i = list[s], e = far[i] + Math.hypot(mid[i * 3] - mid[j * 3], mid[i * 3 + 2] - mid[j * 3 + 2]) + Math.max(0, mid[i * 3 + 1] - mid[j * 3 + 1]) * 0.7; if (e < far[j] - 0.05) { far[j] = e; list.push(j); } }
  for (let p = 0; p < n; p++) if (!gone[p] && far[p] > (how === 2 ? 2.2 : 4.6)) gone[p] = 1;
  // What has fallen: flat on the ground, or a beam with one end still up on a wall.
  const turn = new Map(), e = new THREE.Vector3(), M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(); let pile = 0;
  for (let p = 0; p < n; p++) {
    if (!gone[p] || own[p].length < 4) continue; const s = sheet[p], beam = s === LOG || s === POLE, a = r(); if (a > (beam ? 0.34 : roof(p) ? (s === TILE ? 0.5 : 0.30) : s === PLASTER ? 0.20 : s === STONE ? 0.9 : 0.25) || s === PANE) continue;
    const o = lie(P, own[p], [mid[p * 3], mid[p * 3 + 1], mid[p * 3 + 2]]), by = [0, 1, 2].sort((i, j) => o.half[j] - o.half[i]), long = o.half[by[0]], thin = o.half[by[2]], yaw = r() * 6.283, tip = beam && long > 0.7 && r() < 0.34 ? 0.5 + r() * 0.55 : (r() - 0.5) * 0.22, spread = 0.35 + r() * 0.85, x = mid[p * 3] * spread + (r() - 0.5) * 0.9, z = mid[p * 3 + 2] * spread + (r() - 0.5) * 0.9 + (Math.abs(mid[p * 3 + 2]) > d / 2 - 0.3 ? Math.sign(mid[p * 3 + 2]) * r() * 1.1 : 0);
    X.set(Math.cos(yaw) * Math.cos(tip), Math.sin(tip), Math.sin(yaw) * Math.cos(tip)); Z.set(-Math.sin(yaw), 0, Math.cos(yaw)); Y.crossVectors(Z, X); const basis = [null, null, null]; basis[by[0]] = X.clone(); basis[by[1]] = Z.clone(); basis[by[2]] = Y.clone(); M.makeBasis(...basis); if (M.determinant() < 0) { basis[by[2]].negate(); M.makeBasis(...basis); }
    const q = new THREE.Quaternion().setFromRotationMatrix(M).multiply(o.q.clone().invert()), c = e.set(...o.at).applyQuaternion(q); pile = Math.min(0.22, pile * 0.9 + thin * 0.2); const y = Math.abs(Math.sin(tip)) * long + thin * 0.9 + (beam ? pile : pile * 0.4) + 0.02; turn.set(p, { q, x: x - c.x, y: y - c.y, z: z - c.z }); gone[p] = 2;
  }
  return { n, gone, turn, mid, half, stuff, own, P, sheet, box: [], flue: flue(mid, half, stuff, sheet, gone, n) };
}

// Where the chimney ends, if it still stands higher than a man.
const flue = (mid, half, stuff, sheet, gone, n) => { let b = null; for (let p = 0; p < n; p++) if (!gone[p] && sheet[p] === STONE && mid[p * 3 + 1] > (b?.[1] ?? 2.2)) b = [mid[p * 3], mid[p * 3 + 1] + half[p * 3 + 1], mid[p * 3 + 2]]; return b; };

// A ruin's shape at one distance, with the pieces numbered afresh.
function remade(V, k, L, f, id) {
  const g = (a) => V.array(`house${k}_${L}.${a}`), p = g('p'), n = g('n'), u = g('u'), w = g('w'), x = g('i'), map = new Int32Array(p.length / 3).fill(-1), P = [], N = [], U = [], W = [], I = [], v = new THREE.Vector3();
  const put = (i) => { if (map[i] >= 0) return map[i]; const o = Math.round(w[i * 2]), t = f.turn.get(o); v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); if (t) { v.x -= f.mid[o * 3]; v.y -= f.mid[o * 3 + 1]; v.z -= f.mid[o * 3 + 2]; v.applyQuaternion(t.q); v.x += t.x; v.y += t.y; v.z += t.z; } P.push(v.x, v.y, v.z); v.set(n[i * 4], n[i * 4 + 1], n[i * 4 + 2]); if (t) v.applyQuaternion(t.q); N.push(v.x, v.y, v.z, n[i * 4 + 3]); U.push(u[i * 2], u[i * 2 + 1]); W.push(id[o], w[i * 2 + 1]); return (map[i] = P.length / 3 - 1); };
  for (let t = 0; t < x.length; t += 3) { const o = Math.round(w[x[t] * 2]); if (f.gone[o] === 1) continue; I.push(put(x[t]), put(x[t + 1]), put(x[t + 2])); }
  return { p: new Float32Array(P), n: new Int8Array(N), u: new Float32Array(U), w: new Float32Array(W), i: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I) };
}

// The same from far off: every piece that is large enough to be seen, as a plain block.
function boxed(V, f, id, least) {
  const W = new Work(3), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let p = 0; p < f.n; p++) { if (f.gone[p] === 1 || f.own[p].length < 4) continue; const t = f.turn.get(p), o = (f.box[p] ??= lie(f.P, f.own[p], [f.mid[p * 3], f.mid[p * 3 + 1], f.mid[p * 3 + 2]])), h = o.half, big = h[0] * h[1] * h[2] * 8, area = Math.max(h[0] * h[1], h[0] * h[2], h[1] * h[2]) * 4; if (area < least) continue; v.set(...o.at); q.copy(o.q); if (t) { v.applyQuaternion(t.q).add(t); q.premultiply(t.q); } else v.add({ x: f.mid[p * 3], y: f.mid[p * 3 + 1], z: f.mid[p * 3 + 2] }); e.setFromQuaternion(q); const from = W.w.length; W.block(h.map((k) => k * 2), [v.x, v.y, v.z], [e.x, e.y, e.z], f.sheet[p] < 0 ? LOG : f.sheet[p], big > 0 ? ROCK : WOOD, 0.02); for (let i = from; i < W.w.length; i += 2) W.w[i] = id[p]; }
  return { ...W.s.done(), w: new Float32Array(W.w) };
}

// What a walker runs into: the walls that still stand at his knees, as a few long boxes. A gap wide enough to step through stays one.
function walls(mid, half, count, [w, d]) {
  const out = [], C = 0.45; for (const [along, at, L] of [[0, d / 2, w], [0, -d / 2, w], [1, w / 2, d], [1, -w / 2, d]]) {
    const m = Math.ceil(L / C), full = new Uint8Array(m); for (let p = 0; p < count; p++) { const y = mid[p * 3 + 1], hy = half[p * 3 + 1], a = mid[p * 3 + (along ? 2 : 0)], b = mid[p * 3 + (along ? 0 : 2)], ha = half[p * 3 + (along ? 2 : 0)]; if (y - hy > 0.9 || y + hy < 0.5 || Math.abs(b - at) > 0.5) continue; for (let i = Math.max(0, Math.floor((a - ha + L / 2) / C)); i <= Math.min(m - 1, (a + ha + L / 2) / C); i++) full[i] = 1; }
    for (let i = 0; i < m; i++) { if (!full[i]) continue; let j = i; while (j + 1 < m && full[j + 1]) j++; const c = ((i + j + 1) / 2 / m - 0.5) * L, h = (j - i + 1) / 2 / m * L; out.push(along ? [at, c, 0.18, h] : [c, at, h, 0.18]); i = j; }
  }
  return out;
}

// --- put together by hand ------------------------------------------------------------------
class Work {
  constructor(seed, dx = 0) { this.dx = dx; this.s = new Shape(); this.w = []; this.mid = []; this.half = []; this.stuff = []; this.r = dice(seed); }
  // One piece: a block of a size, at a place, turned; its corners a little knocked about.
  block(size, at, turn, sheet, stuff, rough = 0.06, of = -1) {
    const { s, r } = this, from = s.p.length / 3, id = of < 0 ? this.stuff.length : of; s.plank(...size, at[0] + this.dx, at[1], at[2], turn, r()); const n = s.p.length / 3, knock = new Map(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], least = Math.min(...size) * rough;
    for (let i = from; i < n; i++) { const key = [0, 1, 2].map((c) => s.p[i * 3 + c].toFixed(3)).join(); let k = knock.get(key); if (!k) knock.set(key, k = [(r() - 0.5) * least * 2, (r() - 0.5) * least * 2, (r() - 0.5) * least * 2]); for (let c = 0; c < 3; c++) { const v = (s.p[i * 3 + c] += k[c]); lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); } this.w.push(id, sheet); }
    if (of >= 0) return id; for (let c = 0; c < 3; c++) { this.mid.push((lo[c] + hi[c]) / 2); this.half.push((hi[c] - lo[c]) / 2); } this.stuff.push(stuff); return id;
  }
  // How much sky the last corners made can see.
  shade(n, k) { const { n: N } = this.s; for (let i = 0; i < n; i++) N[N.length - 1 - i * 4] = Math.round(k * 127); }
  // A saw blade: a toothed wheel standing across x.
  blade(R, at) { const { s } = this, id = this.stuff.length, n = 30, [x, y, z] = [at[0] + this.dx, at[1], at[2]], from = s.p.length / 3; for (const d of [1, -1]) { const c = s.p.length / 3; s.p.push(x + d * 0.012, y, z); s.n.push(d * 127, 0, 0, 120); s.u.push(0.3, 0.3); for (let i = 0; i <= n * 2; i++) { const a = i / n * Math.PI, q = i % 2 ? R : R * 0.91; s.p.push(x + d * 0.012, y + Math.cos(a) * q, z + Math.sin(a) * q); s.n.push(d * 127, 0, 0, 120); s.u.push(0.3 + Math.cos(a) * 0.25, 0.3 + Math.sin(a) * 0.25); if (i) s.i.push(c, d > 0 ? c + i : c + i + 1, d > 0 ? c + i + 1 : c + i); } } for (let i = from; i < s.p.length / 3; i++) this.w.push(id, IRON); this.mid.push(x, y, z); this.half.push(0.03, R, R); this.stuff.push(ROCK); }
  done(name) { const g = this.s.done(), made = { mid: new Float32Array(this.mid), half: new Float32Array(this.half), stuff: new Uint8Array(this.stuff) }, w = new Float32Array(this.w), out = {}; for (const k in made) out[`${name}.${k}`] = made[k]; for (let L = 0; L < 5; L++) { for (const a in g) out[`${name}_${L}.${a}`] = g[a]; out[`${name}_${L}.w`] = w; } return out; }
}
// A beehive of brick, a third of it fallen in, black inside. Its mouth looks along +z; whoever stands before it has the break on his left.
function kiln() {
  const W = new Work(5.3), { r } = W, R = 4.7, H = 5.4, ROWS = 20, rise = H / ROWS * 0.985, mouth = [1.15, 2.35], swell = (t) => R * Math.pow(Math.max(0, 1 - Math.pow(t, 2.15)), 0.62) * (t < 0.12 ? 1.0 : 1) + 0.28;
  for (let k = 0; k < ROWS; k++) {
    const t = k / ROWS, rad = swell(t), n = Math.max(7, Math.round(rad * Math.PI * 2 / 0.72)), lean = Math.atan2(swell(t) - swell(Math.min(1, t + 0.05)), H * 0.05);
    for (let i = 0; i < n; i++) {
      const a = (i + (k % 2) * 0.5 + 0.2) / n * Math.PI * 2, x = Math.sin(a) * rad, z = Math.cos(a) * rad, y = (k + 0.5) * rise, off = Math.atan2(Math.sin(a + 1.2), Math.cos(a + 1.2)), broken = 0.25 + 5.6 * smooth(0.36, 1.22, Math.abs(off)) + 0.55 * Math.sin(a * 9) + 0.35 * Math.sin(a * 17 + 1); if (y > broken && Math.abs(off) < 1.4) continue;
      if (z > 0 && y < mouth[1] && Math.abs(x) < mouth[0] * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, y - 1.1) / (mouth[1] - 1.1), 2))) + 0.12) continue;
      const long = rad * Math.PI * 2 / n, out = 1 + (r() - 0.5) * 0.10 / Math.max(rad, 1), id = W.block([long - 0.045, k ? rise - 0.03 : rise + 0.47, 0.34], [x * out, (k ? y : y - 0.25) + (r() - 0.5) * 0.012, z * out], [(r() - 0.5) * 0.05, a + (r() - 0.5) * 0.05, (r() - 0.5) * 0.035], BRICK, ROCK, 0.10); for (let i = W.w.length - 7; i < W.w.length; i += 2) W.w[i] = COAL; W.shade(4, 0.10);      // its inner face is black
      W.block([long * 1.03, rise * 1.04, 0.10], [x * (1 - 0.13 / rad), y, z * (1 - 0.13 / rad)], [0, a, 0], COAL, ROCK, 0.02, id); W.shade(24, 0.10);      // and so is what shows between it and the next
    }
  }
  for (let i = 0; i < 15; i++) { const a = (i + 0.5) / 15 * Math.PI, q = 1.42, y = 1.1 + Math.sin(a) * q * 0.92, x = -Math.cos(a) * q; W.block([0.26, 0.48, 0.46], [x, y, Math.sqrt(Math.max(1, swell(y / H) ** 2 - x * x)) + 0.10], [0, 0, Math.PI / 2 - a], BRICK, ROCK, 0.07); } for (const s of [-1, 1]) for (let k = 0; k < 3; k++) W.block([0.46, 0.35, 0.46], [s * 1.42, 0.18 + k * 0.355, 4.72], [0, s * 0.28, 0], BRICK, ROCK, 0.07);
  // What fell in and out: bricks and burnt wood in one slope, and a black heap inside the mouth.
  for (let i = 0; i < 150; i++) { const a = -1.15 + (r() + r() - 1) * 0.95, q = 2.2 + r() ** 0.8 * 5.0, slope = Math.max(0, 1.9 * (1 - (q - 2.2) / 4.6)) * (1 - 0.4 * Math.abs(a + 1.15)), s = 0.7 + r() * 0.7, coal = r() < 0.5; W.block(coal ? [0.30 * s, 0.22 * s, 0.34 * s] : [0.52 * s, 0.26, 0.34], [Math.sin(a) * q, slope * (0.55 + r() * 0.45) + 0.10, Math.cos(a) * q], [(r() - 0.5) * 1.1, r() * 6.28, (r() - 0.5) * 1.1], coal ? COAL : BRICK, ROCK, 0.24); }
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 3.2, s = 0.7 + r() * 0.8; W.block([0.36 * s, 0.26 * s, 0.34 * s], [Math.sin(a) * q, 0.10 + 0.75 * (1 - q / 3.4) * r(), Math.cos(a) * q + 0.5], [r() * 3, r() * 6, r() * 3], COAL, ROCK, 0.28); }
  for (let i = 0; i < 9; i++) { const a = -1.15 + (r() - 0.5) * 1.7, q = 3.6 + r() * 3.4, l = 1.2 + r() * 1.6; W.block([0.15, 0.15, l], [Math.sin(a) * q, 0.34 + r() * 0.7, Math.cos(a) * q], [(r() - 0.5) * 0.7, r() * 6.28, 0], r() < 0.6 ? COAL : LOG, WOOD, 0.2); }
  return W.done(`house${KILN}`);
}
// Two rows of posts over a pit, a log across them half sawn, the blade still in it.
function sawpit() {
  const W = new Work(9.1, -1.7), { r } = W, post = (x, z, h, lean = 0, t = 0.26) => W.block([t, h, t], [x + Math.sin(lean) * h / 2, h / 2 - 0.12, z], [0, r() * 0.3, -lean], LOG, WOOD, 0.10);
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) post(s * 0.95, -2.7 + i * 1.8, 1.05 + r() * 0.2, 0); W.block([0.24, 0.26, 6.2], [s * 0.95, 1.03, 0], [0.01 * s, 0, 0], LOG, WOOD, 0.08); } W.block([1.5, 0.10, 5.3], [0, 0.0, 0], [0, 0, 0], COAL, ROCK, 0.1); for (const z of [-2.2, 1.9]) W.block([2.5, 0.22, 0.24], [0, 1.27, z], [0, 0.04, 0], LOG, WOOD, 0.08);
  W.block([0.52, 0.50, 4.6], [0.05, 1.64, -0.3], [0, 0.05, 0.02], LOG, WOOD, 0.12); W.blade(0.78, [0.05, 1.62, 1.35]); W.block([0.10, 0.10, 0.5], [0.05, 1.62, 1.35], [0, Math.PI / 2, 0], IRON, ROCK, 0.05);
  // The frame that held it, broken: two tall posts, a beam fallen from one of them, and rails about the pit that lean every way.
  post(2.5, 2.4, 3.3, 0.06, 0.32); post(2.5, -2.5, 2.7, -0.10, 0.32); W.block([0.30, 0.32, 5.6], [2.55, 2.15, 0.55], [0.34, 0.02, 0], LOG, WOOD, 0.10); W.block([0.2, 0.2, 2.5], [2.5, 1.25, 1.4], [0.85, 0, 0], LOG, WOOD, 0.1);
  for (const [x, z, h, l] of [[-2.6, 3.4, 1.35, 0.16], [-2.8, 1.2, 1.15, -0.22], [-2.7, -1.2, 1.4, 0.10], [-2.5, -3.5, 1.0, 0.32], [-0.6, 3.9, 1.2, -0.12], [1.5, 4.0, 1.3, 0.20], [0.2, -4.0, 1.1, 0.25]]) post(x, z, h, l, 0.20); for (const [x, y, z, l, t] of [[-2.7, 0.78, 2.3, 2.5, 0.07], [-2.75, 0.45, 0.0, 2.6, -0.13], [-2.62, 0.62, -2.4, 2.5, 0.20]]) W.block([0.10, 0.15, l], [x, y, z], [t, 0.04, 0], LOG, WOOD, 0.14); W.block([2.3, 0.15, 0.10], [-1.6, 0.66, 3.65], [0, 0.20, 0.10], LOG, WOOD, 0.14); W.block([2.2, 0.15, 0.10], [0.45, 0.42, 3.95], [0, 0.04, -0.20], LOG, WOOD, 0.14);
  // Timber nobody came for.
  for (let i = 0; i < 9; i++) { const row = i < 4 ? 0 : i < 7 ? 1 : 2, j = i - [0, 4, 7][row]; W.block([0.40, 0.40, 3.5 + r() * 0.5], [4.6 + (j + row * 0.5) * 0.43, 0.20 + row * 0.35, -1.2 + (r() - 0.5) * 0.3], [0, (r() - 0.5) * 0.06, r() * 1.5], LOG, WOOD, 0.14); }
  return W.done(`house${SAWPIT}`);
}

// Gives every house of the Pall its ruin. The nearer the kiln, the less is left.
export function lendRuins(V, region) {
  const { layout } = V, { info } = layout, real = V.array, made = {}, plans = new Map(), kit = info.houses.length, lent = { ...kiln(), ...sawpit() }; if (kit !== KILN) throw new Error('the kit has other plans now'); V.array = (n) => lent[n] ?? made[n]?.() ?? real(n);
  info.houses.push({ name: 'kiln', size: [9.4, 9.4, 5.4], solid: [[0, 0, 4.4, 2.0], [-0.6, -0.4, 2.0, 4.4], [-0.3, -0.3, 3.4, 3.4]], far: true }, { name: 'sawpit', size: [11.0, 8.4, 3.2], solid: [[-1.7, 0, 1.1, 3.1], [3.6, -1.2, 1.0, 1.8], [0.8, 2.4, 0.2, 0.2], [0.8, -2.5, 0.2, 0.2]], far: true });
  const heart = layout.hamlets.find((g) => g.name === 'Cinderwood'), last = new Map();
  for (const h of layout.houses) {
    if (h.plan >= kit || h.plan === 5 || h.plan === 12 || h.plan === 13 || region(h.x, h.z) < 0.5) continue; const luck = Math.abs(Math.sin(h.x * 12.9898 + h.z * 78.233) * 43758.5453) % 1, d = heart ? Math.hypot(h.x - heart.x, h.z - heart.z) : 999, how = luck < smooth(260, 60, d) * 0.42 ? 2 : luck < 0.45 + 0.6 * smooth(400, 120, d) ? 1 : 0, key = `${h.plan} ${how} ${(last.set(h.plan, (last.get(h.plan) ?? 0) + 1), last.get(h.plan)) % 2}`; let id = plans.get(key);
    if (id === undefined) {
      id = info.houses.length; plans.set(key, id); const k = h.plan, I = info.houses[k], f = fell(V, I, k, how, h.x * 0.37 + h.z * 0.71), to = new Int32Array(f.n).fill(-1); let n = 0; for (let p = 0; p < f.n; p++) if (f.gone[p] !== 1) to[p] = n++;
      const mid = new Float32Array(n * 3), half = new Float32Array(n * 3), stuff = new Uint8Array(n), v = new THREE.Vector3(); for (let p = 0; p < f.n; p++) { const o = to[p]; if (o < 0) continue; stuff[o] = f.stuff[p]; const t = f.turn.get(p); if (!t) { for (let c = 0; c < 3; c++) { mid[o * 3 + c] = f.mid[p * 3 + c]; half[o * 3 + c] = f.half[p * 3 + c]; } continue; } const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of f.own[p]) { v.set(f.P[i * 3] - f.mid[p * 3], f.P[i * 3 + 1] - f.mid[p * 3 + 1], f.P[i * 3 + 2] - f.mid[p * 3 + 2]).applyQuaternion(t.q); [v.x + t.x, v.y + t.y, v.z + t.z].forEach((q, c) => { lo[c] = Math.min(lo[c], q); hi[c] = Math.max(hi[c], q); }); } for (let c = 0; c < 3; c++) { mid[o * 3 + c] = (lo[c] + hi[c]) / 2; half[o * 3 + c] = (hi[c] - lo[c]) / 2; } }
      lent[`house${id}.mid`] = mid; lent[`house${id}.half`] = half; lent[`house${id}.stuff`] = stuff; for (let L = 0; L < 5; L++) { let g = null; for (const a of ['p', 'n', 'u', 'w', 'i']) made[`house${id}_${L}.${a}`] = () => (g ??= L < 3 ? remade(V, k, Math.min(L, 1), f, to) : boxed(V, f, to, [0, 0, 0.030, 0.16, 0.45][L]))[a]; layout.index[`house${id}_${L}.w`] = true; }
      let top = 0; for (let p = 0; p < n; p++) top = Math.max(top, mid[p * 3 + 1] + half[p * 3 + 1]); info.houses.push({ name: 'ruin', size: [I.size[0], I.size[1], top], solid: walls(mid, half, n, I.size), far: true, how, flue: f.flue });
    }
    h.was = h.plan; h.plan = id; h.soot = 0.45 + 0.55 * smooth(420, 40, d);
  }
  // Hearths that still smoke, and the kiln's own thread, which comes first.
  const K = layout.houses.find((h) => h.plan === KILN), up = (h, [x, y, z]) => [h.x + x * Math.cos(h.yaw) + z * Math.sin(h.yaw), h.y + y, h.z - x * Math.sin(h.yaw) + z * Math.cos(h.yaw)]; for (const h of layout.houses) if (h.plan === KILN) h.soot = 0.75; else if (h.plan === SAWPIT) h.soot = 0.9;
  if (K) layout.smokes = [[...up(K, [0.3, 5.1, -0.2]), 1], ...layout.houses.filter((h) => h.was !== undefined && info.houses[h.plan].flue).map((h) => [Math.hypot(h.x - K.x, h.z - K.z), h]).filter(([d]) => d > 22 && d < 300).sort((a, b) => a[0] - b[0]).filter((_, i) => i % 2 === 0).slice(0, 5).map(([, h]) => [...up(h, info.houses[h.plan].flue), 0])];
  for (const k of [KILN, SAWPIT]) for (let L = 0; L < 5; L++) layout.index[`house${k}_${L}.w`] = true;
}
