// Where one can walk among houses, and the shortest way through.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const HALF = 42;
const SIDE = HALF * 2;
// The A* estimate only depends on two integer offsets. Keep full precision
// so equal priorities still choose the same cell when a crowd runs away.
const estimates = new Float64Array(SIDE * SIDE);
for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) estimates[j * SIDE + i] = Math.hypot(i, j);


export class Paths {
  constructor(map, x, z) { this.shut = new Uint8Array(SIDE * SIDE); this.cost = new Float32Array(SIDE * SIDE); this.from = new Int32Array(SIDE * SIDE); this.heap = []; this.priority = []; this.work = this.look(map, x, z); this.ready = false; }
  // A few rows at a time: looking over the whole place at once would hold up a frame.
  step(n = 14) { for (let i = 0; i < n && !this.ready; i++) this.ready = this.work.next().done; return this.ready; }
  *look(map, x, z) {
    this.x = x - HALF; this.z = z - HALF; const { ground, places, land, trees } = map, G = this.shut;
    const block = (cx, cz, c, s, hx, hz) => { const R = Math.hypot(hx, hz), i0 = Math.max(0, Math.floor(cx - R - this.x)), i1 = Math.min(SIDE - 1, Math.ceil(cx + R - this.x)), j0 = Math.max(0, Math.floor(cz - R - this.z)), j1 = Math.min(SIDE - 1, Math.ceil(cz + R - this.z)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = this.x + i + 0.5 - cx, dz = this.z + j + 0.5 - cz, u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) < hx && Math.abs(v) < hz) G[j * SIDE + i] = 1; } };
    for (const h of places.homes) if (h.plan !== 5 && !h.down) for (const [u, v, a, b] of h.I.solid) block(h.lx + u * h.cos + v * h.sin, h.lz - u * h.sin + v * h.cos, h.cos, h.sin, a + 0.7, b + 0.7);
    for (const s of places.stands) for (const o of s.list) { const r = Math.max(o.half[0], o.half[2]); if (r > 0.17) block(o.x - ground.ox, o.z - ground.oz, 1, 0, r + 0.42, r + 0.42); }
    for (const p of trees.plants) if (Math.abs(p.x - x) < HALF && Math.abs(p.z - z) < HALF) block(p.x, p.z, 1, 0, 0.75, 0.75);
    for (let j = 0; j < SIDE; j++) { for (let i = 0; i < SIDE; i++) { const X = this.x + i + 0.5, Z = this.z + j + 0.5, y = land.height(X, Z); if (land.level(X, Z) > y - 0.02 || Math.abs(land.height(X + 1, Z) - y) + Math.abs(land.height(X, Z + 1) - y) > 0.95) G[j * SIDE + i] = 1; } yield; }
  }
  cell(x, z) { return clamp(Math.floor(z - this.z), 0, SIDE - 1) * SIDE + clamp(Math.floor(x - this.x), 0, SIDE - 1); }
  open(c) {
    if (!this.shut[c]) return c;
    const i = c % SIDE, j = (c - i) / SIDE;
    // Search the four edges in order, without building offset pairs.
    for (let r = 1; r < 9; r++) for (let q = -r; q <= r; q++) {
      const x = i + q, z = j + q;
      if (x >= 0 && x < SIDE) {
        if (j >= r && !this.shut[(j - r) * SIDE + x]) return (j - r) * SIDE + x;
        if (j + r < SIDE && !this.shut[(j + r) * SIDE + x]) return (j + r) * SIDE + x;
      }
      if (z >= 0 && z < SIDE) {
        if (i >= r && !this.shut[z * SIDE + i - r]) return z * SIDE + i - r;
        if (i + r < SIDE && !this.shut[z * SIDE + i + r]) return z * SIDE + i + r;
      }
    }
    return -1;
  }
  clear(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d * 2.5); for (let i = 1; i < n; i++) if (this.shut[this.cell(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)]) return false; return true; }
  // A* over the squares, then pulled tight.
  find(x0, z0, x1, z1) {
    if (this.clear(x0, z0, x1, z1)) return [[x1, z1]]; const a = this.open(this.cell(x0, z0)), b = this.open(this.cell(x1, z1)); if (a < 0 || b < 0) return null; const { cost, from, heap, priority, shut } = this, bi = b % SIDE, bj = (b - bi) / SIDE;
    cost.fill(1e9); cost[a] = 0; from[a] = -1;
    const guess = (c) => {
      const i = c % SIDE;
      return estimates[Math.abs((c - i) / SIDE - bj) * SIDE + Math.abs(i - bi)];
    };
    // Reuse the two numeric arrays across searches. Moving a node in the
    // heap now copies two numbers instead of allocating a new pair.
    let length = 0;
    const add = (f, c) => {
      let i = length++;
      while (i) {
        const p = (i - 1) >> 1;
        if (priority[p] <= f) break;
        priority[i] = priority[p]; heap[i] = heap[p]; i = p;
      }
      priority[i] = f; heap[i] = c;
    };
    add(guess(a), a);
    while (length) {
      const f = priority[0], c = heap[0];
      const last = --length, end = priority[last], node = heap[last];
      let slot = 0;
      for (;;) {
        let k = slot * 2 + 1;
        if (k >= length) break;
        if (k + 1 < length && priority[k + 1] < priority[k]) k++;
        if (priority[k] >= end) break;
        priority[slot] = priority[k]; heap[slot] = heap[k]; slot = k;
      }
      priority[slot] = end; heap[slot] = node;
      if (c === b) break; if (f > cost[c] + guess(c) + 1e-3) continue; const i = c % SIDE, j = (c - i) / SIDE; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const I = i + di, J = j + dj; if (I < 0 || J < 0 || I >= SIDE || J >= SIDE) continue; const n = J * SIDE + I; if (shut[n] || (di && dj && (shut[j * SIDE + I] || shut[J * SIDE + i]))) continue; const w = cost[c] + (di && dj ? 1.414 : 1); if (w < cost[n]) { cost[n] = w; from[n] = c; add(w + guess(n), n); } } }
    if (cost[b] > 1e8) return null; const line = []; for (let c = b; c >= 0; c = from[c]) line.push([this.x + (c % SIDE) + 0.5, this.z + Math.floor(c / SIDE) + 0.5]); line.reverse(); const last = line[line.length - 1]; if (b === this.cell(x1, z1)) line[line.length - 1] = [x1, z1];
    const out = []; let at = [x0, z0], i = 0; while (i < line.length) { let k = i; while (k + 1 < line.length && this.clear(at[0], at[1], line[k + 1][0], line[k + 1][1])) k++; out.push(at = line[k]); i = k + 1; } if (b !== this.cell(x1, z1) && Math.hypot(last[0] - x1, last[1] - z1) < 2.6) out.push([x1, z1]); return out;       // and the last step, in behind a counter or up to a wall
  }
  // The nearest open place to a point.
  near(x, z) { const c = this.open(this.cell(x, z)); return c < 0 ? null : c === this.cell(x, z) ? [x, z] : [this.x + c % SIDE + 0.5, this.z + Math.floor(c / SIDE) + 0.5]; }
  within(x, z, m = 1) { return x > this.x + m && z > this.z + m && x < this.x + SIDE - m && z < this.z + SIDE - m; }
  isOpen(x, z) { return this.within(x, z) && !this.shut[this.cell(x, z)]; }
  shift(dx, dz) { this.x -= dx; this.z -= dz; }
}
