// One moving body: captured motion on a skeleton, feet set on the ground, and
// loose cloth, hair and beard swinging from it. Plain numbers throughout, so
// a dozen people cost well under a millisecond.
import { Loose } from './cloth.js';
import { Q, tmp, wrap, clamp, spring } from './turns.js';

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
    this.ball = joint[at.toeL][1]; this.pace = null; this.loose = new Set(info.chains.flatMap((c) => c.bones)); this.body = Array.from({ length: this.n }, (_, i) => i).filter((i) => !this.loose.has(i));
  }
}

const HANDS = { rest: [0.38, 0.55, 0.12, 0.25], open: [0.02, 0.06, -0.2, 0], fist: [1.25, 1.5, 0.5, 0.8], point: [1.2, 1.4, 0.4, 0.7], claw: [0.5, 0.9, -0.1, 0.4] };
// How much of each bone a gesture takes over while the legs go on walking.
export const UPPER = new Map([['spine', 0.2], ['mid', 0.45], ['chest', 0.75], ['neck', 0.6], ['head', 0.6], ...['L', 'R'].flatMap((s) => ['clav', 'arm', 'fore', 'hand'].map((b) => [b + s, 1]))]);
const HEEL = 0.05, turned = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The same clip as it looks in a mirror.
const flipped = (c, other) => { const q = new Float32Array(c.q.length), h = Float32Array.from(c.h); for (let i = 0; i < c.n; i++) { for (let j = 0; j < 22; j++) { const a = (i * 22 + j) * 4, b = (i * 22 + other[j]) * 4; q[a] = c.q[b]; q[a + 1] = -c.q[b + 1]; q[a + 2] = -c.q[b + 2]; q[a + 3] = c.q[b + 3]; } h[i * 5] = -c.h[i * 5]; h[i * 5 + 3] = c.h[i * 5 + 4]; h[i * 5 + 4] = c.h[i * 5 + 3]; } return { ...c, name: `${c.name}*`, q, h }; };

export class Pose {
  constructor(build, moves, seed = 0) {
    this.B = build; this.M = moves; const n = build.n; this.local = new Float64Array(22 * 4); this.hip = new Float64Array(3); this.g = new Float64Array(n * 4); this.p = new Float64Array(n * 3); this.mat = new Float32Array(n * 12);
    this.phase = seed; this.time = seed * 7; this.x = this.y = this.z = 0; this.yaw = 0; this.speed = 0; this.back = false; this.twist = 0; this.lean = 0; this.pitch = 0; this.act = null; this.fingers = { L: [...HANDS.rest], R: [...HANDS.rest] }; this.grip = { L: 'rest', R: 'rest' }; this.look = [0, 0]; this.sink = this.sinkV = 0; this.go = this.goV = this.gait = this.gaitV = 0; this.held = [1, 1]; this.stand = this.stood = this.stands = 'idle'; this.settle = 1; this.since = this.since0 = 0; this.from = null; this.carry = null; this.load = 0; this.fell = 0;
    // For each foot: whether it is planted and where, and how far it is from
    // where the clip has it (across, along, round), easing back to nothing.
    this.feet = [0, 1].map(() => ({ on: true, x: 0, z: 0, a: 0, y: 0, yV: 0, ox: 0, oxV: 0, oz: 0, ozV: 0, oa: 0, oaV: 0, step: 0, bear: 1, ax: 0, ay: 0, az: 0, aa: 0, q: new Float64Array(4) }));
    this.last = new Float64Array(22 * 4); this.err = new Float64Array(22 * 3); this.errV = new Float64Array(22 * 3); this.swap = 0; this.cloth = build.info.chains.length ? new Loose(build, this) : null; this.fresh = true; if (!build.pace) build.pace = this.measure();
  }
  // How fast this body really covers ground in each gait, from how fast the
  // planted foot goes back under it: then no foot has to slip.
  measure() {
    const { B, M, g, p } = this, { at } = B; return M.gaits.map((c) => {
      const z = (f) => { const a = Math.floor(f) % c.n, b = (a + 1) % c.n, t = f - Math.floor(f); return [a, b].reduce((v, k, i) => { for (let j = 0; j < 22 * 4; j++) this.local[j] = c.q[k * 88 + j]; for (let j = 0; j < 4; j++) g[j] = this.local[j]; p[0] = p[1] = 0; p[2] = c.h[k * 5 + 2] * B.leg; this.chain(1); return v + p[at.toeL * 3 + 2] * (i ? t : 1 - t); }, 0); };
      const a = c.duty * 0.15 * c.n, b = c.duty * 0.8 * c.n; return (z(a) - z(b)) / ((b - a) / c.n * c.beat);
    });
  }
  // Starts a gesture on top of whatever the legs are doing.
  // A star after its name turns it left for right. One that goes round and
  // round (a loop) does so until it is released.
  play(name, { rate = 1, from = 0, hold = null, legs = false, fade = 0.12, out = 0.3 } = {}) { if (name.endsWith('*')) this.M.clips[name] ??= flipped(this.M.clips[name.slice(0, -1)], this.M.other); if (this.act && this.act.w > 0.05) this.swap = 1; this.act = { name, t: from, rate, hold, legs, fade, out, w: this.swap ? this.act.w : 0, leg: this.act?.leg ?? 0 }; }
  release() { if (this.act) this.act.hold = null; }

  // Adds one clip at a moment (0 to 1) to the running blend.
  sample(name, at, w) {
    const c = this.M.clips[name], f = at * (c.loop ? c.n : c.n - 1), a = Math.min(c.n - 1, Math.floor(f)), b = c.loop ? (a + 1) % c.n : Math.min(c.n - 1, a + 1), t = f - a, { q, h } = c, L = this.local, one = this.sum <= 0; this.sum += w; const k = w / this.sum;
    for (let j = 0; j < 22; j++) { const o = j * 4, p = (a * 22 + j) * 4, r = (b * 22 + j) * 4; for (let i = 0; i < 4; i++) tmp[i] = q[p + i]; Q.mix(tmp, 0, q, r, t); if (one) for (let i = 0; i < 4; i++) L[o + i] = tmp[i]; else Q.mix(L, o, tmp, 0, k); }
    for (let i = 0; i < 3; i++) { const v = h[a * 5 + i] * (1 - t) + h[b * 5 + i] * t; this.hip[i] = one ? v : this.hip[i] * (1 - k) + v * k; } for (let i = 0; i < 2; i++) { const v = h[a * 5 + 3 + i]; this.held[i] = one ? v : this.held[i] * (1 - k) + v * k; }
  }
  // Lays a gesture over the blend: w of it on the arms, less down the back, and leg of it on the rest.
  over(name, at, w, leg) {
    const c = this.M.clips[name], f = at * (c.loop ? c.n : c.n - 1), a = Math.min(c.n - 1, Math.floor(f)), b = c.loop ? (a + 1) % c.n : Math.min(c.n - 1, a + 1), t = f - a, { q, h } = c, up = this.M.upper; for (let j = 0; j < 22; j++) { const m = up[j] + (1 - up[j]) * leg; if (!m) continue; const p = (a * 22 + j) * 4, r = (b * 22 + j) * 4; for (let i = 0; i < 4; i++) tmp[i] = q[p + i]; Q.mix(tmp, 0, q, r, t); Q.mix(this.local, j * 4, tmp, 0, w * m); }
    const k = w * leg; for (let i = 0; i < 3; i++) this.hip[i] += (h[a * 5 + i] * (1 - t) + h[b * 5 + i] * t - this.hip[i]) * k; for (let i = 0; i < 2; i++) this.held[i] += (h[a * 5 + 3 + i] - this.held[i]) * k;
  }

  update(dt, ground, wind) {
    const { B, M, local: L, g, p } = this, { leg, at, pace } = B, { gaits } = M, R = this.recorded?.clip && this.recorded.k > 0 ? this.recorded : null, whole = !!R && R.k >= 1; this.time += dt; this.sum = 0; if (this.fresh) { this.go = this.speed > 0.15 ? 1 : 0; this.goV = 0; this.swap = 0; this.err.fill(0); this.errV.fill(0); }
    // --- standing and walking, one melting into the other ------------------
    if (this.stand !== this.stands) { this.stood = this.stands; this.since0 = this.since; this.since = this.from ?? 0; this.from = null; this.stands = this.stand; this.settle = 0; } this.settle = Math.min(1, this.settle + dt * 1.7); const off = this.speed > 0.1; if (off && !this.off && this.go < 0.3) { this.next = !this.next; this.phase = this.next ? 0.08 : 0.58; } this.off = off;                       // he sets off on one foot, then the next time on the other
    spring(this, 'go', 'goV', off ? 1 : 0, off ? 0.07 : 0.10, dt); const go = clamp(this.go), beat = (n, t0 = this.since) => wrap((this.time - t0) / (M.clips[n].n / 30)); let scale = 1, duty = 0.55; if (go < 0.02) { this.gait = this.speed; this.gaitV = 0; } else spring(this, 'gait', 'gaitV', this.speed, this.speed > this.gait ? 0.075 : 0.13, dt);          // his manner changes a little after his speed does
    if (go < 0.999 && !whole) { const k = this.settle * this.settle * (3 - 2 * this.settle); if (k < 1) this.sample(this.stood, beat(this.stood, this.since0), (1 - go) * (1 - k) + 1e-6); if (k > 0) this.sample(this.stand, beat(this.stand), (1 - go) * k); }
    if (go > 0.001 && !whole) {
      // The two gaits on either side of the present speed, in step. Slower than
      // the slowest he takes shorter steps; faster than the fastest, quicker ones.
      const v = this.gait; let i = 0; while (i < gaits.length - 2 && v > pace[i + 1]) i++; const a = gaits[i], b = gaits[i + 1], r = clamp((v - pace[i]) / (pace[i + 1] - pace[i])), t = r * r * (3 - 2 * r), own = pace[i] + (pace[i + 1] - pace[i]) * t, long = a.beat + (b.beat - a.beat) * t, part = this.speed / own, rate = part < 1 ? Math.max(0.62, Math.sqrt(part)) : Math.min(part, 1.55); scale = Math.min(1.06, part / rate); duty = a.duty + (b.duty - a.duty) * t;
      this.phase = wrap(this.phase + (this.back ? -1 : 1) * dt / long * rate); this.sample(a.name, this.phase, go * (1 - t) + 1e-6); if (t > 0.001) this.sample(b.name, this.phase, go * t);
    }
    // --- a gesture on top -------------------------------------------------
    const act = this.act; if (act) {
      const c = M.clips[act.name], end = c.n / 30, round = c.loop && act.hold !== null; act.t += dt * act.rate; if (c.loop) act.t %= end; else if (act.hold !== null && act.t > act.hold) act.t = act.hold + Math.sin(this.time * 2.2) * 0.05; const left = round ? 9 : c.loop ? 0 : (end - act.t) / act.rate; act.w = clamp(act.w + (left < act.out ? -dt / act.out : dt / act.fade)); act.leg += ((act.legs ? 1 - go : 0) - act.leg) * (1 - Math.exp(-dt * 14));
      if ((act.t >= end && !c.loop) || (left < act.out && act.w <= 0)) this.act = null; else this.over(act.name, clamp(act.t / end), act.w * act.w * (3 - 2 * act.w), act.leg);
    }
    this.mend(dt); R?.lay(this);
    // --- something carried: an arm hangs with a bucket, both hold a basket, or one is given to somebody at their side --
    this.load += ((this.carry ? 1 : 0) - this.load) * (1 - Math.exp(-dt * 6)); if (this.carry) this.carried = this.carry; if (this.load > 0.02) { const both = this.carried === 'basket', hand = this.carried === 'linkL' || this.carried === 'linkR'; for (const S of both ? ['L', 'R'] : [this.carried === 'linkL' ? 'L' : 'R']) {
      const x = S === 'L' ? 1 : -1, k = this.load * (both ? 0.94 : hand ? 0.85 : 0.75); Q.axis(tmp, 0, 1, 0, 0, both ? -0.25 : hand ? -0.05 : 0.05); Q.axis(tmp, 4, 0, 0, 1, -x * (both ? 1.32 : hand ? 1.12 : 1.36)); Q.mul(tmp, 8, tmp, 0, tmp, 4); Q.mix(L, at[`arm${S}`] * 4, tmp, 8, k); Q.axis(tmp, 0, 0, 1, 0, -x * (both ? 1.28 : hand ? 0.2 : 0.12)); Q.mix(L, at[`fore${S}`] * 4, tmp, 0, k); if (both) { Q.axis(tmp, 0, 1, 0, 0, x * 1.2); Q.mix(L, at[`hand${S}`] * 4, tmp, 0, k); }
    } }
    // --- the back turns toward what his hands are doing, the head toward what he looks at --
    const turn = (j, x, y, z = 0) => { Q.axis(tmp, 0, 0, 1, 0, x); Q.axis(tmp, 4, 1, 0, 0, y); Q.mul(tmp, 8, tmp, 0, tmp, 4); if (z) { Q.axis(tmp, 0, 0, 0, 1, z); Q.mul(tmp, 4, tmp, 0, tmp, 8); for (let i = 8; i < 12; i++) tmp[i] = tmp[i - 4]; } Q.mul(tmp, 12, tmp, 8, L, j * 4); for (let i = 0; i < 4; i++) L[j * 4 + i] = tmp[12 + i]; };
    const [lx, ly] = this.look, w = this.twist; if (lx || ly || w) { turn(at.spine, w * 0.3, 0); turn(at.mid, w * 0.34 + lx * 0.12, ly * 0.12); turn(at.chest, w * 0.36 + lx * 0.2, ly * 0.2); turn(at.neck, lx * 0.3, ly * 0.28); turn(at.head, lx * 0.38, ly * 0.4); }
    // --- where the clip has the feet -----------------------------------------
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), hx = this.hip[0] * leg, hz = this.hip[2] * leg; Q.axis(tmp, 0, 0, 1, 0, this.yaw); Q.mul(g, 0, tmp, 0, L, 0); p[0] = this.x + c * hx + s * hz; p[1] = this.y + B.hips[1] + this.hip[1] * leg; p[2] = this.z - s * hx + c * hz; if (R && R.tilt[3] < 0.99999) { const x = p[0] - this.x, y = p[1] - this.y, z = p[2] - this.z; Q.mul(tmp, 4, R.tilt, 0, g, 0); for (let i = 0; i < 4; i++) g[i] = tmp[4 + i]; p[0] = this.x; p[1] = this.y; p[2] = this.z; Q.add(p, 0, R.tilt, 0, x, y, z); } for (const S of ['L', 'R']) for (const b of ['thigh', 'shin', 'foot', 'toe']) this.bone(at[b + S]);
    const short = 1 + (scale - 1) * go; for (let i = 0; i < 2; i++) {
      const F = this.feet[i], f = at[i ? 'footR' : 'footL'], t = at[i ? 'toeR' : 'toeL'] * 3; for (let j = 0; j < 4; j++) F.q[j] = g[f * 4 + j]; const dx = p[t] - this.x, dz = p[t + 2] - this.z, along = dx * s + dz * c, side = dx * c - dz * s, y = p[t + 1] - this.y - B.ball, k = f * 4; F.ax = this.x + s * along * short + c * side; F.az = this.z + c * along * short - s * side; F.ay = y * (0.35 + 0.65 * short); F.aa = Math.atan2(2 * (g[k] * g[k + 2] + g[k + 3] * g[k + 1]), 1 - 2 * (g[k] * g[k] + g[k + 1] * g[k + 1]));
      // how far the ankle is from the ball of the foot, and how low the sole hangs
      F.dx = p[f * 3] - p[t]; F.dy = p[f * 3 + 1] - p[t + 1]; F.dz = p[f * 3 + 2] - p[t + 2]; tmp[0] = tmp[1] = tmp[2] = 0; Q.add(tmp, 0, g, k, 0, -B.ankle, -HEEL); F.low = Math.min(0, F.dy + B.ball + tmp[1]);
    }
    this.plant(dt, ground, go, duty);
    // --- he leans into his turns and his starts --------------------------------
    if (this.lean || this.pitch) { Q.axis(tmp, 0, 1, 0, 0, this.pitch); Q.axis(tmp, 4, 0, 0, 1, this.lean); Q.mul(tmp, 8, tmp, 0, tmp, 4); Q.mul(tmp, 0, tmp, 8, L, 0); Q.axis(tmp, 4, 0, 1, 0, this.yaw); Q.mul(g, 0, tmp, 4, tmp, 0); const out = -this.lean * 0.45, on = this.pitch * 0.35; p[0] += c * out + s * on; p[2] += c * on - s * out; }
    p[1] -= this.sink; this.chain(1); (this.recorded?.free ? this.recorded : R)?.grasp(this); for (const S of ['L', 'R']) this.hand(S, dt); this.legs(ground); if (this.light) this.still(); else { if (this.stiff && this.cloth) { this.cloth.fresh = true; this.stiff = false; } this.cloth?.update(dt, ground, wind); } this.fresh = false; this.write();
  }
  // Far off nobody sees a hem swing: loose cloth goes with the bone it hangs from.
  still() { if (!this.cloth) return; this.stiff = true; const { B, g } = this; for (let i = 22; i < B.n; i++) if (B.loose.has(i)) { const u = B.parent[i] * 4; for (let k = 0; k < 4; k++) g[i * 4 + k] = g[u + k]; this.hang(i); } }
  // One gesture taking over from another: the arms go on from where they were
  // and the difference melts away.
  mend(dt) {
    const { local: L, last, err, errV } = this, up = this.M.upper; if (this.swap) { this.swap = 0; this.torn = 1; for (let j = 0; j < 22; j++) { if (!up[j]) continue; const o = j * 4; tmp[0] = -L[o]; tmp[1] = -L[o + 1]; tmp[2] = -L[o + 2]; tmp[3] = L[o + 3]; Q.mul(tmp, 4, last, o, tmp, 0); const q = tmp[7] < 0 ? -1 : 1, l = Math.hypot(tmp[4], tmp[5], tmp[6]), a = 2 * Math.atan2(l, tmp[7] * q) * q / (l || 1); for (let i = 0; i < 3; i++) { err[j * 3 + i] = tmp[4 + i] * a; errV[j * 3 + i] = 0; } } }
    if (this.torn) { const y = 1.3863 / 0.06, e = Math.exp(-y * dt); let most = 0; for (let k = 0; k < 66; k++) { const b = errV[k] + err[k] * y; err[k] = e * (err[k] + b * dt); errV[k] = e * (errV[k] - b * y * dt); most = Math.max(most, Math.abs(err[k])); } if (most < 1e-3) this.torn = 0; else for (let j = 0; j < 22; j++) { const k = j * 3, a = Math.hypot(err[k], err[k + 1], err[k + 2]); if (a < 1e-5) continue; Q.axis(tmp, 0, err[k] / a, err[k + 1] / a, err[k + 2] / a, a); Q.mul(tmp, 4, tmp, 0, L, j * 4); for (let i = 0; i < 4; i++) L[j * 4 + i] = tmp[4 + i]; } }
    last.set(L);
  }
  // Works out every body joint from the one above it, starting at bone b.
  chain(b) { for (let i = b; i < 22; i++) this.bone(i); }
  bone(i) { Q.mul(this.g, i * 4, this.g, this.B.parent[i] * 4, this.local, i * 4); this.hang(i); }
  hang(i) { const { B, g, p } = this, u = B.parent[i], o = i * 3; p[o] = p[u * 3]; p[o + 1] = p[u * 3 + 1]; p[o + 2] = p[u * 3 + 2]; Q.add(p, o, g, u * 4, B.off[o], B.off[o + 1], B.off[o + 2]); }
  hand(S, dt) {
    const { B, g } = this, at = B.at, h = at[`hand${S}`], f = at[`fore${S}`], x = S === 'L' ? 1 : -1, F = this.fingers[S], want = HANDS[this.grip[S]], k = 1 - Math.exp(-dt * 16); for (let i = 0; i < 4; i++) F[i] += (want[i] - F[i]) * k;
    // half of the wrist's roll happens along the forearm
    const L = this.local, o = h * 4, roll = Math.atan2(L[o], L[o + 3]); Q.axis(tmp, 0, 1, 0, 0, roll); Q.mul(g, at[`twist${S}`] * 4, g, f * 4, tmp, 0); this.hang(at[`twist${S}`]);
    const bend = (b, up, ax, ay, az, a) => { Q.axis(tmp, 0, ax, ay, az, a); Q.mul(g, at[b] * 4, g, at[up] * 4, tmp, 0); this.hang(at[b]); }, point = this.grip[S] === 'point' ? 0.05 : 1;
    bend(`restA${S}`, `hand${S}`, 0, 0, -x, F[0]); bend(`restB${S}`, `restA${S}`, 0, 0, -x, F[1]); bend(`pointA${S}`, `hand${S}`, 0, 0, -x, F[0] * point * 0.85); bend(`pointB${S}`, `pointA${S}`, 0, 0, -x, F[1] * point * 0.85); bend(`thumbA${S}`, `hand${S}`, 0, x, 0, F[2] * 0.8); bend(`thumbB${S}`, `thumbA${S}`, 0, x, 0, F[3]);
  }
  // Decides which feet bear weight and where they stand. A planted foot does
  // not move at all; a free one swings from where it was to where the clip has it.
  plant(dt, ground, go, duty) {
    const { B, feet, fresh, recorded: R } = this, rec = R?.clip && R.k > 0.5 ? R : null, sure = rec ? rec.plant : 1, base = this.y, walks = go > 0.5, far = walks ? 0.32 * B.leg : 0.42 * B.leg, high = base - ground(this.x, this.z) > 0.3; let need = 0;
    for (let i = 0; i < 2; i++) {
      const F = feet[i], O = feet[1 - i], ph = wrap(this.phase - i * 0.5), was = F.on; if (fresh) { F.on = true; F.step = 0; F.ox = F.oz = F.oa = F.oxV = F.ozV = F.oaV = F.yV = 0; F.x = F.ax; F.z = F.az; F.a = F.aa; F.y = clamp(ground(F.ax, F.az), base - 0.45, base + 0.45); }
      if (F.step > 0) F.step = Math.max(0, F.step - dt / 0.30);
      if (rec) { F.step = 0; F.on = sure > 0.5 && this.held[i] > 0.5 && (!was || Math.hypot(F.ax - F.x, F.az - F.z) < 0.3 * B.leg); } else if (walks) { F.step = 0; F.on = ph < duty; } else if (was) {
        // Standing: a foot that has been left behind takes a step of its own.
        const d = Math.hypot(F.ax - F.x, F.az - F.z) / B.leg + Math.abs(turned(F.aa - F.a)) * 0.22, e = Math.hypot(O.ax - O.x, O.az - O.z) / B.leg + Math.abs(turned(O.aa - O.a)) * 0.22; F.on = this.held[i] > 0.5 || F.ay < 0.03; if (F.on && d > 0.11 && O.on && d >= e) { F.on = false; F.step = 1; }
      } else if (!F.step) { if (F.free) { F.step = 1; } else F.on = this.held[i] > 0.5 || F.ay < 0.02; }
      F.free = walks && !F.on; if (high) F.on = false;
      if (F.on) {
        if (!was && !fresh) { F.x = F.ax + F.ox; F.z = F.az + F.oz; F.a = F.aa + F.oa; if (walks && this.speed > 0.4) this.fell = i + 1; }
        let ox = F.x - F.ax, oz = F.z - F.az, oa = turned(F.a - F.aa); const d = Math.hypot(ox, oz); if (d > far) { ox *= far / d; oz *= far / d; F.x = F.ax + ox; F.z = F.az + oz; } if (Math.abs(oa) > 0.7) { oa = Math.sign(oa) * 0.7; F.a = F.aa + oa; }
        if (dt > 0 && was && !fresh) { F.oxV = clamp((ox - F.ox) / dt, -2.5, 2.5); F.ozV = clamp((oz - F.oz) / dt, -2.5, 2.5); F.oaV = clamp((oa - F.oa) / dt, -8, 8); } F.ox = ox; F.oz = oz; F.oa = oa;
      } else { const half = walks ? 0.045 + 0.05 * clamp(1 - this.speed / 4) : 0.065; spring(F, 'ox', 'oxV', 0, half, dt); spring(F, 'oz', 'ozV', 0, half, dt); spring(F, 'oa', 'oaV', 0, half, dt); }
      const X = F.ax + F.ox, Z = F.az + F.oz, h = high ? base : base + clamp(ground(X, Z) - base, -0.45, 0.45) * sure; spring(F, 'y', 'yV', h, F.on ? 0.018 : 0.05, dt); if (F.y < h && !F.on) F.y = h; F.bear += ((F.on ? 1 : 0) - F.bear) * (1 - Math.exp(-dt * (F.on ? 40 : 18))); F.tx = X; F.tz = Z; const low = rec && sure < 0.5 ? 0 : Math.min(F.ay + F.low, 0) + Math.max(F.ay + F.low, 0) * F.bear; F.ty = F.y + F.ay - low + (F.step ? Math.sin(Math.PI * F.step) * 0.055 * B.leg : 0);
      need = Math.max(need, (base - F.y) * F.bear);
      // a leg can only reach so far: the hips come down to let it
      if (F.bear > 0.5) { const T = B.at[i ? 'thighR' : 'thighL'] * 3, w = Math.hypot(X + F.dx - this.p[T], Z + F.dz - this.p[T + 2]), l = B.leg * 0.992, v = this.p[T + 1] - (F.ty + B.ball + F.dy); if (w < l) need = Math.max(need, Math.min(0.22 * B.leg, v - Math.sqrt(l * l - w * w))); }
    }
    if (fresh) { this.sink = need; this.sinkV = 0; } else spring(this, 'sink', 'sinkV', need, 0.1, dt);
  }
  // Bends each knee so that the foot gets there.
  legs(ground) {
    const { B, g, p } = this, { at } = B; for (let i = 0; i < 2; i++) {
      const S = 'LR'[i], t = at[`thigh${S}`], n = at[`shin${S}`], f = at[`foot${S}`], o = at[`toe${S}`], F = this.feet[i], T = t * 3, N = n * 3, O = f * 3;
      // The foot as the clip turns it, turned back to where it was planted, and tipped to the slope.
      const e = 0.10, X = F.tx, Z = F.tz, w = (0.25 + 0.65 * F.bear) * (this.recorded?.k > 0.5 ? this.recorded.plant : 1), gx = clamp((ground(X + e, Z) - ground(X - e, Z)) / (2 * e), -0.7, 0.7) * w, gz = clamp((ground(X, Z + e) - ground(X, Z - e)) / (2 * e), -0.7, 0.7) * w; Q.axis(tmp, 0, 0, 1, 0, F.oa); Q.between(tmp, 4, 0, 1, 0, -gx, 1, -gz); Q.mul(tmp, 8, tmp, 4, tmp, 0); Q.mul(tmp, 12, tmp, 8, F.q, 0);
      tmp[0] = tmp[1] = tmp[2] = 0; Q.add(tmp, 0, tmp, 12, B.off[o * 3], B.off[o * 3 + 1], B.off[o * 3 + 2]); const tx = X - tmp[0], ty = F.ty + B.ball - tmp[1], tz = Z - tmp[2]; for (let j = 0; j < 4; j++) g[f * 4 + j] = tmp[12 + j];
      const l1 = B.thigh, l2 = B.shin, full = l1 + l2, soft = full * 0.035; let dx = tx - p[T], dy = ty - p[T + 1], dz = tz - p[T + 2], d = Math.hypot(dx, dy, dz); const ease = full - soft, reach = Math.min(full * 0.999, d > ease ? full - soft * Math.exp(-(d - ease) / soft) : d); dx *= reach / d; dy *= reach / d; dz *= reach / d; d = reach; const ux = dx / d, uy = dy / d, uz = dz / d;
      const fy = this.yaw + F.oa * 0.5, bend = 0.26;                                       // knees bend forward, even from dead straight
       let kx = p[N] - p[T], ky = p[N + 1] - p[T + 1], kz = p[N + 2] - p[T + 2]; const ox = kx, oy = ky, oz = kz, fx = Math.sin(fy) * bend, fz = Math.cos(fy) * bend, dot = (kx + fx) * ux + ky * uy + (kz + fz) * uz; kx += fx - ux * dot; ky -= uy * dot; kz += fz - uz * dot; const kl = Math.hypot(kx, ky, kz) || 1, a = clamp((l1 * l1 + d * d - l2 * l2) / (2 * d), -l1, l1), b = Math.sqrt(Math.max(0, l1 * l1 - a * a)), nx = ux * a + kx / kl * b, ny = uy * a + ky / kl * b, nz = uz * a + kz / kl * b;
      const sx = p[O] - p[N], sy = p[O + 1] - p[N + 1], sz = p[O + 2] - p[N + 2]; Q.between(tmp, 0, ox, oy, oz, nx, ny, nz); Q.mul(tmp, 4, tmp, 0, g, t * 4); for (let j = 0; j < 4; j++) g[t * 4 + j] = tmp[4 + j]; Q.between(tmp, 0, sx, sy, sz, dx - nx, dy - ny, dz - nz); Q.mul(tmp, 4, tmp, 0, g, n * 4); for (let j = 0; j < 4; j++) g[n * 4 + j] = tmp[4 + j];
      p[N] = p[T] + nx; p[N + 1] = p[T + 1] + ny; p[N + 2] = p[T + 2] + nz; p[O] = p[T] + dx; p[O + 1] = p[T + 1] + dy; p[O + 2] = p[T + 2] + dz; this.bone(o);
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
  // All of him somewhere else, just as he stands.
  carryTo(dx, dy, dz) { this.shift(-dx, -dz); this.y += dy; for (let i = 0; i < this.B.n; i++) this.p[i * 3 + 1] += dy; for (const f of this.feet) f.y += dy; this.cloth?.raise(dy); }
  shift(dx, dz) { this.x -= dx; this.z -= dz; for (let i = 0; i < this.B.n; i++) { this.p[i * 3] -= dx; this.p[i * 3 + 2] -= dz; } for (const f of this.feet) { f.x -= dx; f.z -= dz; f.ax -= dx; f.az -= dz; } this.cloth?.shift(dx, dz); }
}
