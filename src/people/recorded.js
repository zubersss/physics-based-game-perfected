// Whole movements, played from first to last just as they were recorded: how the
// dead walk, strike, fall and rise, and how the magus is held and thrown down.
// They come from The Overlook (tools/maps/motion.mjs) and lie over a body's own
// walk, so the feet, the cloth and the hands go on as they always did.
import { Q } from './turns.js';

const B = 22, FPS = 30, UP = new Float64Array([0, 0, 0, 1]), q = new Float64Array(20), ease = (dt, k) => 1 - Math.exp(-dt * k);

export async function loadRecorded(base = 'people/') {
  const [head, raw] = await Promise.all([fetch(`${base}dead.json`).then((r) => r.json()), fetch(`${base}dead.bin`).then((r) => r.arrayBuffer())]), b = new Uint8Array(raw), blob = b[0] === 0x1f && b[1] === 0x8b ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw, n = head.frames;
  return { clips: Object.fromEntries(Object.entries(head.clips).map(([k, c]) => [k, { ...c, name: k }])), turns: new Int16Array(blob, 0, n * B * 3), hips: new Int16Array(blob, n * B * 6, n * 5), feet: new Uint8Array(blob, n * B * 6 + n * 10, n) };
}

// One body's player. `k` is how far the movement has taken the body over: always
// wholly for the dead, for the magus only while something is done to him.
export class Recorded {
  constructor(lib, k = 1) {
    this.lib = lib; this.k = k; this.L = new Float64Array(B * 4); this.hip = new Float64Array(3); this.held = [1, 1]; this.clip = null; this.t = 0; this.rate = 1; this.melt = 0; this.over = 0.3; this.done = false; this.side = this.ahead = 0; this.off = new Float64Array(B * 3); this.offH = new Float64Array(3);
    this.plant = 1; this.tilt = new Float64Array(UP); this.lie = new Float64Array(UP); this.lean = 0; this.wide = 0; this.twitch = 0; this.seed = Math.random(); this.reach = [0, 1].map(() => ({ k: 0, want: 0, x: 0, y: 0, z: 0 }));
  }
  get part() { return this.t / Math.max(1, this.clip.n - 1); }
  // Where in the movement he is, in seconds.
  get at() { return this.t / FPS; }
  read(f, o, h) { const { turns, hips } = this.lib; for (let j = 0, i = f * B * 3, k = 0; j < B; j++, i += 3, k += 4) { const x = turns[i] / 32767, y = turns[i + 1] / 32767, z = turns[i + 2] / 32767; o[k] = x; o[k + 1] = y; o[k + 2] = z; o[k + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); } for (let i = 0; i < 3; i++) h[i] = hips[f * 5 + i] / 16000; }
  sample() {
    const c = this.clip, i = Math.min(c.n - 1, Math.floor(this.t)), j = c.loop ? (i + 1) % c.n : Math.min(c.n - 1, i + 1), f = this.t - i; this.read(c.at + i, this.L, this.hip); this.read(c.at + j, two, high); for (let b = 0; b < B * 4; b += 4) Q.mix(this.L, b, two, b, f); for (let k = 0; k < 3; k++) this.hip[k] += (high[k] - this.hip[k]) * f;
    const on = this.lib.feet[c.at + i]; this.held[0] = on & 1; this.held[1] = on >> 1 & 1;
  }
  // over: how long the old pose takes to melt into the new one; at: where to begin, 0 to 1.
  play(name, { at = 0, rate = 1, over = 0.3, again = false } = {}) {
    const c = this.lib.clips[name]; if (!c || (this.clip === c && !again && !this.done)) { this.rate = rate; return this; } const had = this.clip, was = had && Float64Array.from(this.L), low = had && Float64Array.from(this.hip); this.clip = c; this.t = at * (c.n - 1); this.rate = rate; this.done = false; this.sample();
    if (had) { for (let b = 0; b < B; b++) { const i = b * 4, { L } = this; q[4] = -L[i]; q[5] = -L[i + 1]; q[6] = -L[i + 2]; q[7] = L[i + 3]; Q.mul(q, 0, was, i, q, 4); const s = q[3] < 0 ? -1 : 1, l = Math.hypot(q[0], q[1], q[2]), a = l < 1e-6 ? 2 : 2 * Math.atan2(l, q[3] * s) / l; for (let k = 0; k < 3; k++) this.off[b * 3 + k] = q[k] * s * a; } for (let k = 0; k < 3; k++) this.offH[k] = low[k] - this.hip[k]; this.over = over; this.melt = 1; this.L.set(was); this.hip.set(low); }
    return this;
  }
  // One step in time. `side` and `ahead` then hold how far the feet carried him,
  // in his own direction, as parts of a leg's length.
  step(dt) {
    const c = this.clip, d = dt * FPS * this.rate, h = this.lib.hips, f = (c.at + Math.min(c.n - 1, Math.floor(this.t))) * 5; this.side = h[f + 3] / 8000 * d; this.ahead = h[f + 4] / 8000 * d; this.t += d;
    if (c.loop) this.t = ((this.t % c.n) + c.n) % c.n; else if (this.t >= c.n - 1) { this.t = c.n - 1; this.done = true; this.side = this.ahead = 0; } else if (this.t < 0) this.t = 0; this.sample();
    if (this.melt > 0) {
      this.melt = Math.max(0, this.melt - dt / this.over); const w = this.melt * this.melt * (3 - 2 * this.melt), { L, off, offH } = this; for (let b = 0; b < B; b++) { const j = b * 3, l = Math.hypot(off[j], off[j + 1], off[j + 2]) * w; if (l < 1e-5) continue; const m = Math.sin(l / 2) / l * w; q[0] = off[j] * m; q[1] = off[j + 1] * m; q[2] = off[j + 2] * m; q[3] = Math.cos(l / 2); Q.mul(q, 4, q, 0, L, b * 4); for (let k = 0; k < 4; k++) L[b * 4 + k] = q[4 + k]; }
      for (let k = 0; k < 3; k++) this.hip[k] += offH[k] * w;
    }
  }
  // Lays the movement over the pose the body would have had.
  lay(P) {
    const { local: L, hip, held, B: { at } } = P, { k } = this; if (k >= 1) { L.set(this.L); hip.set(this.hip); held[0] = this.held[0]; held[1] = this.held[1]; } else { for (let b = 0; b < B * 4; b += 4) Q.mix(L, b, this.L, b, k); for (let i = 0; i < 3; i++) hip[i] += (this.hip[i] - hip[i]) * k; if (k > 0.5) { held[0] = this.held[0]; held[1] = this.held[1]; } }
    const bend = (b, x, y, z, a) => { Q.axis(q, 0, x, y, z, a * k); Q.mul(q, 4, q, 0, L, b * 4); for (let i = 0; i < 4; i++) L[b * 4 + i] = q[4 + i]; };
    if (this.lean) { bend(at.spine, 1, 0, 0, this.lean * 0.5); bend(at.chest, 1, 0, 0, this.lean * 0.5); }
    if (this.twitch > 0) { const s = P.time * 23 + this.seed * 40, l = Math.hypot(Math.sin(s), Math.cos(s * 1.3)) || 1; bend(at.neck, Math.sin(s) / l, 0, Math.cos(s * 1.3) / l, this.twitch * 0.5 * Math.sin(s * 0.7)); bend(at.chest, 0, 1, 0, this.twitch * 0.25 * Math.sin(s * 1.7)); }
    if (this.wide) { bend(at.armL, 0, 0, 1, this.wide); bend(at.armR, 0, 0, 1, -this.wide); bend(at.foreL, 0, 1, 0, -this.wide * 0.5); bend(at.foreR, 0, 1, 0, this.wide * 0.5); }
  }
  // On a slope whoever lies on it lies along it.
  settle(ground, x, z, lies, dt) {
    const e = 0.5, gx = ground(x - e, z) - ground(x + e, z), gz = ground(x, z - e) - ground(x, z + e); if (lies) Q.between(this.lie, 0, 0, 1, 0, gx, 1, gz); Q.mix(this.tilt, 0, lies ? this.lie : UP, 0, ease(dt, 6));
  }
  // Leads a hand to a place; the elbow keeps to the side it was on.
  grasp(P) {
    const { g, p, B: { at } } = P; for (let i = 0; i < 2; i++) {
      const r = this.reach[i]; if (r.k <= 0.01) continue; const S = 'LR'[i], A = at[`arm${S}`], F = at[`fore${S}`], H = at[`hand${S}`], a = A * 3, f = F * 3, h = H * 3, l1 = Math.hypot(p[f] - p[a], p[f + 1] - p[a + 1], p[f + 2] - p[a + 2]), l2 = Math.hypot(p[h] - p[f], p[h + 1] - p[f + 1], p[h + 2] - p[f + 2]), k = this.free ? r.k : r.k * this.k;
      const x = p[h] + (r.x - p[h]) * k, y = p[h + 1] + (r.y - p[h + 1]) * k, z = p[h + 2] + (r.z - p[h + 2]) * k; let dx = x - p[a], dy = y - p[a + 1], dz = z - p[a + 2]; const l = Math.hypot(dx, dy, dz) || 1, m = Math.max(Math.abs(l1 - l2) + 0.02, Math.min(l, (l1 + l2) * 0.998)); dx /= l; dy /= l; dz /= l;
      const kx = p[f] - p[a], ky = p[f + 1] - p[a + 1], kz = p[f + 2] - p[a + 2], ex = p[h] - p[f], ey = p[h + 1] - p[f + 1], ez = p[h + 2] - p[f + 2], s = Math.sin(P.yaw), c = Math.cos(P.yaw), o = (i ? -1 : 1) * 0.10; let sx = kx + c * o - s * 0.02, sy = ky - 0.10, sz = kz - s * o - c * 0.02, d = sx * dx + sy * dy + sz * dz; sx -= dx * d; sy -= dy * d; sz -= dz * d; d = Math.hypot(sx, sy, sz) || 1;
      const u = (l1 * l1 + m * m - l2 * l2) / (2 * m), w = Math.sqrt(Math.max(0, l1 * l1 - u * u)) / d, Kx = dx * u + sx * w, Ky = dy * u + sy * w, Kz = dz * u + sz * w; Q.between(q, 0, kx, ky, kz, Kx, Ky, Kz); Q.mul(q, 4, q, 0, g, A * 4); for (let j = 0; j < 4; j++) g[A * 4 + j] = q[4 + j];
      Q.between(q, 0, ex, ey, ez, dx * m - Kx, dy * m - Ky, dz * m - Kz); for (const b of [F, H]) { Q.mul(q, 4, q, 0, g, b * 4); for (let j = 0; j < 4; j++) g[b * 4 + j] = q[4 + j]; } p[f] = p[a] + Kx; p[f + 1] = p[a + 1] + Ky; p[f + 2] = p[a + 2] + Kz; p[h] = p[a] + dx * m; p[h + 1] = p[a + 1] + dy * m; p[h + 2] = p[a + 2] + dz * m;
    }
  }
}
const two = new Float64Array(B * 4), high = new Float64Array(3);
