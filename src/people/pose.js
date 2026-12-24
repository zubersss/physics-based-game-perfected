// One moving body: captured motion on a skeleton, feet set on the ground, and
// loose cloth, hair and beard swinging from it. Plain numbers throughout, so
// a dozen people cost well under a millisecond.

// Turns are stored as [x, y, z, w] inside long arrays.
export const Q = {
  mul(o, i, a, p, b, q) { const x = a[p], y = a[p + 1], z = a[p + 2], w = a[p + 3], X = b[q], Y = b[q + 1], Z = b[q + 2], W = b[q + 3]; o[i] = w * X + x * W + y * Z - z * Y; o[i + 1] = w * Y - x * Z + y * W + z * X; o[i + 2] = w * Z + x * Y - y * X + z * W; o[i + 3] = w * W - x * X - y * Y - z * Z; },
  // Turns the point (x, y, z) by the turn at a[p] and adds it to o[i].
  add(o, i, a, p, x, y, z) { const X = a[p], Y = a[p + 1], Z = a[p + 2], W = a[p + 3], tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x); o[i] += x + W * tx + Y * tz - Z * ty; o[i + 1] += y + W * ty + Z * tx - X * tz; o[i + 2] += z + W * tz + X * ty - Y * tx; },
  // The smallest turn from one direction to another, written to o[i].
  between(o, i, ax, ay, az, bx, by, bz) { const la = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = la + ax * bx + ay * by + az * bz; if (w < 1e-6 * la) { x = 1; y = z = 0; w = 0; } const l = Math.hypot(x, y, z, w) || 1; o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; o[i + 3] = w / l; },
  axis(o, i, x, y, z, a) { const s = Math.sin(a / 2); o[i] = x * s; o[i + 1] = y * s; o[i + 2] = z * s; o[i + 3] = Math.cos(a / 2); },
  // Blends b into a by t, the short way round.
  mix(o, i, b, q, t) { const s = o[i] * b[q] + o[i + 1] * b[q + 1] + o[i + 2] * b[q + 2] + o[i + 3] * b[q + 3] < 0 ? -t : t, k = 1 - t; const x = o[i] * k + b[q] * s, y = o[i + 1] * k + b[q + 1] * s, z = o[i + 2] * k + b[q + 2] * s, w = o[i + 3] * k + b[q + 3] * s, l = 1 / Math.hypot(x, y, z, w); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l; },
};
const tmp = new Float64Array(16), wrap = (v) => v - Math.floor(v), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// What never changes about one kind of person: lengths, and how the shape they
// were built in differs from the neutral one the clips were made for.
export class Build {
  constructor(info) {
    const { bones, parent, joint, tips } = info; this.info = info; this.n = bones.length; this.parent = parent; this.joint = joint; this.at = Object.fromEntries(bones.map((b, i) => [b, i])); const at = this.at, A = this.align = new Float64Array(this.n * 4); for (let i = 0; i < this.n; i++) A[i * 4 + 3] = 1;
    const line = (b, to, x, y, z) => { const p = joint[at[b]], q = typeof to === 'string' ? joint[at[to]] : to; Q.between(A, at[b] * 4, q[0] - p[0], q[1] - p[1], q[2] - p[2], x, y, z); }, copy = (b, from) => { for (let k = 0; k < 4; k++) A[at[b] * 4 + k] = A[at[from] * 4 + k]; };
    for (const [s, x] of [['L', 1], ['R', -1]]) {
      line(`arm${s}`, `fore${s}`, x, 0, 0); line(`fore${s}`, `hand${s}`, x, 0, 0); line(`hand${s}`, tips[`hand${s}`], x, 0, 0); copy(`twist${s}`, `fore${s}`); for (const f of ['thumbA', 'thumbB', 'pointA', 'pointB', 'restA', 'restB']) copy(f + s, `hand${s}`);
      line(`thigh${s}`, `shin${s}`, 0, -1, 0); line(`shin${s}`, `foot${s}`, 0, -1, 0); const p = joint[at[`foot${s}`]], q = joint[at[`toe${s}`]]; Q.axis(A, at[`foot${s}`] * 4, 0, 1, 0, -Math.atan2(q[0] - p[0], q[2] - p[2])); copy(`toe${s}`, `foot${s}`);
    }
    // Where each joint hangs from the one above, in the neutral pose.
    this.off = new Float64Array(this.n * 3); for (let i = 0; i < this.n; i++) if (parent[i] >= 0) { const a = joint[i], b = joint[parent[i]]; Q.add(this.off, i * 3, A, parent[i] * 4, a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
    const far = (a, b) => Math.hypot(...joint[at[a]].map((v, k) => v - joint[at[b]][k])); this.thigh = far('thighL', 'shinL'); this.shin = far('shinL', 'footL'); this.leg = this.thigh + this.shin; this.ankle = joint[at.footL][1]; this.hips = joint[0];
    this.loose = new Set(info.chains.flatMap((c) => c.bones)); this.body = Array.from({ length: this.n }, (_, i) => i).filter((i) => !this.loose.has(i));
  }
}

const HANDS = { rest: [0.38, 0.55, 0.12, 0.25], open: [0.02, 0.06, -0.2, 0], fist: [1.25, 1.5, 0.5, 0.8], point: [1.2, 1.4, 0.4, 0.7], claw: [0.5, 0.9, -0.1, 0.4] };
export const UPPER = new Set(['spine', 'mid', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR']);

export class Pose {
  constructor(build, moves, seed = 0) {
    this.B = build; this.M = moves; const n = build.n; this.local = new Float64Array(22 * 4); this.hip = new Float64Array(3); this.g = new Float64Array(n * 4); this.p = new Float64Array(n * 3); this.mat = new Float32Array(n * 12);
    this.phase = seed; this.time = seed * 7; this.x = this.y = this.z = 0; this.yaw = 0; this.speed = 0; this.lean = 0; this.pitch = 0; this.act = null; this.fingers = { L: [...HANDS.rest], R: [...HANDS.rest] }; this.grip = { L: 'rest', R: 'rest' }; this.look = [0, 0]; this.feet = [0, 1].map(() => ({ lift: 0, hold: 0, x: 0, z: 0 })); this.sink = 0; this.held = [0, 0]; this.stand = this.stood = this.stands = 'idle'; this.settle = 1; this.carry = null; this.load = 0; this.fell = 0;       // which foot has just come down
    this.cloth = build.info.chains.length ? new Loose(build, this) : null; this.fresh = true;
  }
  // Starts a gesture on top of whatever the legs are doing.
  play(name, { rate = 1, from = 0, hold = null, legs = false, fade = 0.12, out = 0.3 } = {}) { this.act = { name, t: from, rate, hold, legs, fade, out, w: this.act ? this.act.w * 0.5 : 0, done: false }; }
  release() { if (this.act) this.act.hold = null; }

  // Adds one clip at a moment (0 to 1) to the running blend.
  sample(name, at, w, mask = null) {
    const c = this.M.clips[name], f = at * (c.loop ? c.n : c.n - 1), a = Math.min(c.n - 1, Math.floor(f)), b = c.loop ? (a + 1) % c.n : Math.min(c.n - 1, a + 1), t = f - a, { q, h } = c, L = this.local, one = this.sum <= 0;
    this.sum += w; const k = w / this.sum;
    for (let j = 0; j < 22; j++) {
      const o = j * 4, m = mask ? mask[j] : 1; if (!m) continue; const p = (a * 22 + j) * 4, r = (b * 22 + j) * 4; for (let i = 0; i < 4; i++) tmp[i] = q[p + i]; Q.mix(tmp, 0, q, r, t);
      if (one) for (let i = 0; i < 4; i++) L[o + i] = tmp[i]; else Q.mix(L, o, tmp, 0, k * m);
    }
    if (!mask) { for (let i = 0; i < 3; i++) { const v = h[a * 5 + i] * (1 - t) + h[b * 5 + i] * t; this.hip[i] = one ? v : this.hip[i] * (1 - k) + v * k; } for (let i = 0; i < 2; i++) { const v = h[a * 5 + 3 + i]; this.held[i] = one ? v : this.held[i] * (1 - k) + v * k; } }
  }

  update(dt, ground, wind) {
    const { B, M, local: L, g, p } = this, leg = B.leg, at = B.at; this.time += dt; this.sum = 0;
    // --- legs: the two gaits on either side of the present speed, in step ---
    const v = this.speed / leg, gaits = M.gaits; if (this.stand !== this.stands) { this.stood = this.stands; this.stands = this.stand; this.settle = 0; } this.settle = Math.min(1, this.settle + dt * 1.7);
    if (v < 0.12) { const k = this.settle * this.settle * (3 - 2 * this.settle), beat = (n) => wrap(this.time / (M.clips[n].n / 30)); if (k < 1) this.sample(this.stood, beat(this.stood), 1 - k + 1e-6); if (k > 0) this.sample(this.stand, beat(this.stand), k); this.phase = 0.1; } else {
      let i = 0; while (i < gaits.length - 2 && v > gaits[i + 1].speed) i++; const a = gaits[i], b = gaits[i + 1], t = clamp((v - a.speed) / (b.speed - a.speed)), own = a.speed + (b.speed - a.speed) * t, beat = a.n + (b.n - a.n) * t; this.phase = wrap(this.phase + dt * 30 / beat * clamp(v / own, 0.6, 1.45));
      this.sample(a.name, this.phase, 1 - t + 1e-6); if (t > 0.001) this.sample(b.name, this.phase, t); const still = clamp(1 - (v - 0.12) / 0.5); if (still > 0) this.sample('idle', wrap(this.time / (M.clips.idle.n / 30)), still * this.sum / Math.max(1 - still, 0.02));
    }
    // --- a gesture on top -------------------------------------------------
    const act = this.act; if (act) {
      const c = M.clips[act.name], end = c.n / 30; act.t += dt * act.rate; if (act.hold !== null && act.t > act.hold) act.t = act.hold + Math.sin(this.time * 2.2) * 0.05; const left = (end - act.t) / act.rate; act.w += (left < act.out ? -dt / act.out : dt / act.fade); act.w = clamp(act.w); if (act.t >= end || (left < act.out && act.w <= 0)) this.act = null;
      else { const legs = act.legs && this.speed < 0.3, was = this.sum; this.sum = 1; const w = act.w * act.w * (3 - 2 * act.w); this.sample(act.name, clamp(act.t / end), w / Math.max(1 - w, 1e-4), legs ? null : M.upper); this.sum = was; }
    }
    // --- something carried: an arm hangs with a bucket, or both hold a basket --
    this.load += ((this.carry ? 1 : 0) - this.load) * Math.min(1, dt * 6); if (this.carry) this.carried = this.carry; if (this.load > 0.02) for (const S of this.carried === 'basket' ? ['L', 'R'] : ['R']) {
      const x = S === 'L' ? 1 : -1, both = this.carried === 'basket', k = this.load * (both ? 0.94 : 0.75); Q.axis(tmp, 0, 1, 0, 0, both ? -0.25 : 0.05); Q.axis(tmp, 4, 0, 0, 1, -x * (both ? 1.32 : 1.36)); Q.mul(tmp, 8, tmp, 0, tmp, 4); Q.mix(L, at[`arm${S}`] * 4, tmp, 8, k); Q.axis(tmp, 0, 0, 1, 0, -x * (both ? 1.28 : 0.12)); Q.mix(L, at[`fore${S}`] * 4, tmp, 0, k); if (both) { Q.axis(tmp, 0, 1, 0, 0, x * 1.2); Q.mix(L, at[`hand${S}`] * 4, tmp, 0, k); }
    }
    // --- head and chest turn toward what is being looked at ----------------
    const turn = (j, x, y) => { Q.axis(tmp, 0, 0, 1, 0, x); Q.axis(tmp, 4, 1, 0, 0, y); Q.mul(tmp, 8, tmp, 0, tmp, 4); Q.mul(tmp, 12, tmp, 8, L, j * 4); for (let i = 0; i < 4; i++) L[j * 4 + i] = tmp[12 + i]; };
    const [lx, ly] = this.look; if (lx || ly) { turn(at.chest, lx * 0.28, ly * 0.25); turn(at.mid, lx * 0.18, ly * 0.15); turn(at.neck, lx * 0.22, ly * 0.2); turn(at.head, lx * 0.3, ly * 0.35); }
    if (this.lean) { Q.axis(tmp, 0, 0, 0, 1, this.lean); Q.mul(tmp, 8, tmp, 0, L, 0); for (let i = 0; i < 4; i++) L[i] = tmp[8 + i]; }
    // --- the skeleton itself ----------------------------------------------
    Q.axis(tmp, 0, 0, 1, 0, this.yaw); Q.mul(g, 0, tmp, 0, L, 0); const s = Math.sin(this.yaw), c = Math.cos(this.yaw), hx = this.hip[0] * leg, hz = this.hip[2] * leg;
    p[0] = this.x + c * hx + s * hz; p[1] = this.y + B.hips[1] + this.hip[1] * leg - this.sink; p[2] = this.z - s * hx + c * hz; this.chain(1);
    for (const S of ['L', 'R']) this.hand(S, dt);
    this.step(dt, ground); this.cloth?.update(dt, ground, wind); this.fresh = false; this.write();
  }
  // Works out every body joint from the one above it, starting at bone b.
  chain(b) { const { B, local: L, g, p } = this; for (let i = b; i < 22; i++) { const u = B.parent[i]; Q.mul(g, i * 4, g, u * 4, L, i * 4); this.hang(i); } }
  hang(i) { const { B, g, p } = this, u = B.parent[i], o = i * 3; p[o] = p[u * 3]; p[o + 1] = p[u * 3 + 1]; p[o + 2] = p[u * 3 + 2]; Q.add(p, o, g, u * 4, B.off[o], B.off[o + 1], B.off[o + 2]); }
  hand(S, dt) {
    const { B, g } = this, at = B.at, h = at[`hand${S}`], f = at[`fore${S}`], x = S === 'L' ? 1 : -1, F = this.fingers[S], want = HANDS[this.grip[S]], k = 1 - Math.exp(-dt * 16); for (let i = 0; i < 4; i++) F[i] += (want[i] - F[i]) * k;
    // half of the wrist's roll happens along the forearm
    const L = this.local, o = h * 4, roll = Math.atan2(L[o], L[o + 3]); Q.axis(tmp, 0, 1, 0, 0, roll); Q.mul(g, at[`twist${S}`] * 4, g, f * 4, tmp, 0); this.hang(at[`twist${S}`]);
    const bend = (b, up, ax, ay, az, a) => { Q.axis(tmp, 0, ax, ay, az, a); Q.mul(g, at[b] * 4, g, at[up] * 4, tmp, 0); this.hang(at[b]); }, point = this.grip[S] === 'point' ? 0.05 : 1;
    bend(`restA${S}`, `hand${S}`, 0, 0, -x, F[0]); bend(`restB${S}`, `restA${S}`, 0, 0, -x, F[1]); bend(`pointA${S}`, `hand${S}`, 0, 0, -x, F[0] * point * 0.85); bend(`pointB${S}`, `pointA${S}`, 0, 0, -x, F[1] * point * 0.85); bend(`thumbA${S}`, `hand${S}`, 0, x, 0, F[2] * 0.8); bend(`thumbB${S}`, `thumbA${S}`, 0, x, 0, F[3]);
  }
  // Feet: each comes down on the ground that is really there, and stays put
  // while it bears weight.
  step(dt, ground) {
    const { B, g, p } = this, at = B.at, k = 1 - Math.exp(-dt * 14); let low = 0; const base = this.y;
    for (let i = 0; i < 2; i++) { const S = 'LR'[i], f = at[`foot${S}`] * 3, F = this.feet[i], h = ground(p[f], p[f + 2]) - base; F.lift = this.fresh ? h : F.lift + (clamp(h, -0.5, 0.5) - F.lift) * k; low = Math.min(low, F.lift); }
    this.sink = this.fresh ? -low : this.sink + (-low - this.sink) * k;
    for (let i = 0; i < 2; i++) {
      const S = 'LR'[i], t = at[`thigh${S}`], n = at[`shin${S}`], f = at[`foot${S}`], F = this.feet[i], down = this.held[i] > 0.5; let tx = p[f * 3], ty = p[f * 3 + 1] + this.sink + F.lift, tz = p[f * 3 + 2];
      if (down && !this.fresh) { if (F.hold <= 0) { F.x = tx; F.z = tz; if (this.speed > 0.4) this.fell = i + 1; } F.hold = Math.min(1, F.hold + dt * 12); } else F.hold = Math.max(0, F.hold - dt * 7);
      if (F.hold > 0) { const dx = F.x - tx, dz = F.z - tz, d = Math.hypot(dx, dz), w = F.hold * clamp(1.6 - d / 0.14); if (w <= 0) F.hold = 0; tx += dx * w; tz += dz * w; }
      // Bend the knee so that the ankle gets there.
      const T = t * 3, N = n * 3, O = f * 3, l1 = B.thigh, l2 = B.shin; let dx = tx - p[T], dy = ty - p[T + 1], dz = tz - p[T + 2], d = Math.hypot(dx, dy, dz); const max = (l1 + l2) * 0.998; if (d > max) { dx *= max / d; dy *= max / d; dz *= max / d; d = max; } const ux = dx / d, uy = dy / d, uz = dz / d;
      let kx = p[N] - p[T], ky = p[N + 1] - p[T + 1], kz = p[N + 2] - p[T + 2]; const ox = kx, oy = ky, oz = kz, fx = Math.sin(this.yaw) * 0.05, fz = Math.cos(this.yaw) * 0.05, dot = (kx + fx) * ux + ky * uy + (kz + fz) * uz; kx += fx - ux * dot; ky -= uy * dot; kz += fz - uz * dot; const kl = Math.hypot(kx, ky, kz) || 1, a = clamp((l1 * l1 + d * d - l2 * l2) / (2 * d), -l1, l1), b = Math.sqrt(Math.max(0, l1 * l1 - a * a)), nx = ux * a + kx / kl * b, ny = uy * a + ky / kl * b, nz = uz * a + kz / kl * b;
      const sx = p[O] - p[N], sy = p[O + 1] - p[N + 1], sz = p[O + 2] - p[N + 2]; Q.between(tmp, 0, ox, oy, oz, nx, ny, nz); Q.mul(tmp, 4, tmp, 0, g, t * 4); for (let j = 0; j < 4; j++) g[t * 4 + j] = tmp[4 + j]; Q.between(tmp, 0, sx, sy, sz, dx - nx, dy - ny, dz - nz); Q.mul(tmp, 4, tmp, 0, g, n * 4); for (let j = 0; j < 4; j++) g[n * 4 + j] = tmp[4 + j];
      p[N] = p[T] + nx; p[N + 1] = p[T + 1] + ny; p[N + 2] = p[T + 2] + nz; p[O] = p[T] + dx; p[O + 1] = p[T + 1] + dy; p[O + 2] = p[T + 2] + dz;
      // Tip the foot to the slope while it stands.
      if (F.hold > 0.05) { const e = 0.12, gx = (ground(p[O] + e, p[O + 2]) - ground(p[O] - e, p[O + 2])) / (2 * e), gz = (ground(p[O], p[O + 2] + e) - ground(p[O], p[O + 2] - e)) / (2 * e), w = F.hold * 0.85; Q.between(tmp, 0, 0, 1, 0, -clamp(gx, -0.7, 0.7) * w, 1, -clamp(gz, -0.7, 0.7) * w); Q.mul(tmp, 4, tmp, 0, g, f * 4); for (let j = 0; j < 4; j++) g[f * 4 + j] = tmp[4 + j]; }
      const o = at[`toe${S}`]; Q.mul(g, o * 4, g, f * 4, this.local, o * 4); this.hang(o);
    }
  }
  // One 3x4 table a bone, taking the built shape to where it is now, measured from the feet.
  write() {
    const { B, g, p, mat } = this; for (let i = 0; i < B.n; i++) this.table(i, B.align);
    void g; void p; void mat;
  }
  table(i, A) {
    const { B, g, p, mat } = this; Q.mul(tmp, 0, g, i * 4, A, i * 4); const x = tmp[0], y = tmp[1], z = tmp[2], w = tmp[3], o = i * 12, J = B.joint[i], a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w), h = 2 * (x * z - y * w), k = 2 * (y * z + x * w), l = 1 - 2 * (x * x + y * y);
    mat[o] = a; mat[o + 1] = b; mat[o + 2] = c; mat[o + 3] = p[i * 3] - this.x - (a * J[0] + b * J[1] + c * J[2]); mat[o + 4] = d; mat[o + 5] = e; mat[o + 6] = f; mat[o + 7] = p[i * 3 + 1] - this.y - (d * J[0] + e * J[1] + f * J[2]); mat[o + 8] = h; mat[o + 9] = k; mat[o + 10] = l; mat[o + 11] = p[i * 3 + 2] - this.z - (h * J[0] + k * J[1] + l * J[2]);
  }
  shift(dx, dz) { this.x -= dx; this.z -= dz; for (let i = 0; i < this.B.n; i++) { this.p[i * 3] -= dx; this.p[i * 3 + 2] -= dz; } for (const f of this.feet) { f.x -= dx; f.z -= dz; } this.cloth?.shift(dx, dz); }
}

// --- cloth, hair and beard ----------------------------------------------------
const FEEL = { skirt: { keep: 0.035, air: 1.5, damp: 0.985 }, cloak: { keep: 0.012, air: 2.6, damp: 0.988 }, sleeve: { keep: 0.05, air: 1.8, damp: 0.975 }, beard: { keep: 0.10, air: 0.7, damp: 0.96 }, hair: { keep: 0.03, air: 0.8, damp: 0.955 } };
class Loose {
  constructor(B, pose) {
    this.B = B; this.pose = pose; this.nodes = []; this.links = []; const group = {}, { chains } = B.info;
    this.lines = chains.map((c) => {
      const pts = [...c.bones.map((b) => B.joint[b]), c.end], first = this.nodes.length; pts.forEach((r, i) => this.nodes.push({ r, hold: i === 0, up: B.parent[c.bones[0]], feel: FEEL[c.kind], kind: c.kind, x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, tx: 0, ty: 0, tz: 0, row: i }));
      for (let i = 0; i + 1 < pts.length; i++) this.link(first + i, first + i + 1, 1, 1.0); (group[c.kind] ??= []).push({ first, n: pts.length, loop: c.loop !== undefined }); return { c, first };
    });
    for (const k of ['skirt', 'cloak']) (group[k] ?? []).forEach((a, i, all) => { const b = all[i + 1] ?? (a.loop ? all[0] : null); if (b) for (let r = 1; r < a.n; r++) this.link(a.first + r, b.first + r, 0.62, 1.04); });
    this.fresh = true;
  }
  link(a, b, min, max) { const p = this.nodes[a].r, q = this.nodes[b].r, l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.links.push({ a, b, min: l * min, max: l * max }); }
  shift(dx, dz) { for (const n of this.nodes) { n.x -= dx; n.ox -= dx; n.z -= dz; n.oz -= dz; } }
  update(dt, ground, wind) {
    const { B, pose, nodes, links } = this, { g, p } = pose, at = B.at, h = clamp(dt, 0.001, 0.05), steps = h > 0.02 ? 2 : 1, d = h / steps, r = [0, 0, 0];
    // where each point would hang if the cloth were stiff
    for (const n of nodes) { const u = n.up, J = B.joint[u], o = u * 3; Q.mul(tmp, 0, g, u * 4, B.align, u * 4); r[0] = p[o]; r[1] = p[o + 1]; r[2] = p[o + 2]; Q.add(r, 0, tmp, 0, n.r[0] - J[0], n.r[1] - J[1], n.r[2] - J[2]); n.tx = r[0]; n.ty = r[1]; n.tz = r[2]; if (this.fresh) { n.x = n.ox = r[0]; n.y = n.oy = r[1]; n.z = n.oz = r[2]; } }
    this.fresh = false; const leg = (a, b, q, w) => [a, b, q, w].map((v, i) => (i < 2 ? at[v] * 3 : v)), bars = this.bars ??= [leg('thighL', 'shinL', 0.115, 0.085), leg('shinL', 'footL', 0.085, 0.075), leg('thighR', 'shinR', 0.115, 0.085), leg('shinR', 'footR', 0.085, 0.075)], trunk = this.trunk ??= [leg('hips', 'chest', 0.185, 0.17), leg('chest', 'neck', 0.18, 0.12)];
    for (let s = 0; s < steps; s++) {
      for (const n of nodes) {
        if (n.hold) { const t = (s + 1) / steps; n.ox = n.x; n.oy = n.y; n.oz = n.z; n.x += (n.tx - n.x) * t; n.y += (n.ty - n.y) * t; n.z += (n.tz - n.z) * t; continue; }
        const f = n.feel, vx = (n.x - n.ox) * f.damp, vy = (n.y - n.oy) * f.damp, vz = (n.z - n.oz) * f.damp, air = f.air * d * d, ax = wind[0] - vx / d, ay = wind[1] - vy / d, az = wind[2] - vz / d; n.ox = n.x; n.oy = n.y; n.oz = n.z; const flap = 1 + 0.35 * Math.sin(pose.time * 7 + n.r[0] * 9 + n.row * 1.3) * Math.min(1, Math.hypot(ax, az) / 4);
        n.x += vx + ax * air * flap + (n.tx - n.x) * f.keep; n.y += vy + ay * air - 9.8 * d * d + (n.ty - n.y) * f.keep; n.z += vz + az * air * flap + (n.tz - n.z) * f.keep;
      }
      for (let k = 0; k < 3; k++) {
        for (const l of links) {
          const a = nodes[l.a], b = nodes[l.b], x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, L = Math.hypot(x, y, z) || 1e-6, want = L > l.max ? l.max : L < l.min ? l.min : 0; if (!want) continue; const e = (L - want) / L, wa = a.hold ? 0 : b.hold ? 1 : 0.5, wb = b.hold ? 0 : a.hold ? 1 : 0.5; a.x += x * e * wa; a.y += y * e * wa; a.z += z * e * wa; b.x -= x * e * wb; b.y -= y * e * wb; b.z -= z * e * wb;
        }
        for (const n of nodes) { if (n.hold) continue; if (n.kind === 'skirt' || n.kind === 'cloak') { for (const b of bars) this.push(n, p, b, n.kind === 'cloak' ? 0.10 : 0.015); if (n.kind === 'cloak') for (const b of trunk) this.push(n, p, b, 0.02); } else if (n.kind !== 'sleeve') this.push(n, p, trunk[1], -0.045); }
      }
      for (const n of nodes) if (!n.hold) { const y = ground(n.x, n.z) + 0.03; if (n.y < y) { n.y = y; n.ox += (n.x - n.ox) * 0.4; n.oz += (n.z - n.oz) * 0.4; } }
    }
    // turn each link of a chain to follow its two ends
    for (const { c, first } of this.lines) {
      const u = B.parent[c.bones[0]]; Q.mul(tmp, 12 - 4, g, u * 4, B.align, u * 4);
      c.bones.forEach((b, i) => { const m = nodes[first + i], n = nodes[first + i + 1]; r[0] = r[1] = r[2] = 0; Q.add(r, 0, tmp, 8, n.r[0] - m.r[0], n.r[1] - m.r[1], n.r[2] - m.r[2]); Q.between(tmp, 0, r[0], r[1], r[2], n.x - m.x, n.y - m.y, n.z - m.z); Q.mul(g, b * 4, tmp, 0, tmp, 8); p[b * 3] = m.x; p[b * 3 + 1] = m.y; p[b * 3 + 2] = m.z; });
    }
  }
  // Keeps a point outside a limb.
  push(n, p, [a, b, ra, rb], pad) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], t = clamp(((n.x - p[a]) * x + (n.y - p[a + 1]) * y + (n.z - p[a + 2]) * z) / (x * x + y * y + z * z)), dx = n.x - p[a] - x * t, dy = n.y - p[a + 1] - y * t, dz = n.z - p[a + 2] - z * t, l = Math.hypot(dx, dy, dz) || 1e-6, r = ra + (rb - ra) * t + pad; if (l < r) { const e = (r - l) / l; n.x += dx * e; n.y += dy * e; n.z += dz * e; } }
}
