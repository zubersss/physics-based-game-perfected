// The people of the hamlets. Each has a trade and a day of small jobs, finds a
// way round the houses to the next one, stops to talk, looks up when you pass,
// and runs for cover when the magus frightens them.
import { KIND } from '../sim/bits.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, k) => 1 - Math.exp(-dt * k), NEAR = 190, FAR = 230, HALF = 42, SIDE = HALF * 2;
const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
// What each kind of person does, and how often they choose it.
const TRADE = {
  miller: { chop: 3, carry: 3, rest: 1, chat: 2, rake: 2, pace: 1.25 }, smith: { hammer: 4, chop: 2, chat: 2, carry: 1, sit: 1, pace: 1.35 }, elder: { sit: 4, chat: 4, stroll: 2, rest: 1, pace: 0.8 },
  maid: { sweep: 4, carry: 3, pick: 3, chat: 2, pace: 1.3 }, granny: { sit: 4, chat: 3, sweep: 1, pick: 2, pace: 0.72 }, child: { play: 6, rest: 1, chat: 1, pace: 1.15 },
};
const CAST = ['maid', 'smith', 'elder', 'miller', 'child', 'granny', 'child', 'maid', 'miller'], CLIP = { chop: 'chop', hammer: 'hammer', sweep: 'sweep', rake: 'rake', sit: 'sit', rest: 'rest', pick: 'reach' }, TOOL = { chop: 'axe', sweep: 'broom', rake: 'broom', carry: 'bucket', pick: 'basket' };
// Cloth dyed with what grows here: madder, walnut, weld, woad, lichen.
const DYES = [[0.42, 0.10, 0.06], [0.30, 0.17, 0.08], [0.46, 0.27, 0.07], [0.10, 0.15, 0.22], [0.19, 0.21, 0.10], [0.24, 0.12, 0.13], [0.36, 0.30, 0.20]], HAIR = [[0.17, 0.10, 0.06], [0.07, 0.05, 0.04], [0.34, 0.17, 0.07], [0.40, 0.28, 0.14]];

// Where one can walk in a hamlet, and the shortest way through it.
class Paths {
  constructor(map, x, z) {
    this.x = x - HALF; this.z = z - HALF; const { ground, places, land, trees } = map, G = this.shut = new Uint8Array(SIDE * SIDE); this.cost = new Float32Array(SIDE * SIDE); this.from = new Int32Array(SIDE * SIDE); this.heap = [];
    const block = (cx, cz, c, s, hx, hz) => { const R = Math.hypot(hx, hz), i0 = Math.max(0, Math.floor(cx - R - this.x)), i1 = Math.min(SIDE - 1, Math.ceil(cx + R - this.x)), j0 = Math.max(0, Math.floor(cz - R - this.z)), j1 = Math.min(SIDE - 1, Math.ceil(cz + R - this.z)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = this.x + i + 0.5 - cx, dz = this.z + j + 0.5 - cz, u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) < hx && Math.abs(v) < hz) G[j * SIDE + i] = 1; } };
    for (const h of places.homes) if (h.plan !== 5 && !h.down) for (const [u, v, a, b] of h.I.solid) block(h.lx + u * h.cos + v * h.sin, h.lz - u * h.sin + v * h.cos, h.cos, h.sin, a + 0.7, b + 0.7);
    for (const s of places.stands) for (const o of s.list) { const r = Math.max(o.half[0], o.half[2]); if (r > 0.17) block(o.x - ground.ox, o.z - ground.oz, 1, 0, r + 0.42, r + 0.42); }
    for (const p of trees.plants) if (Math.abs(p.x - x) < HALF && Math.abs(p.z - z) < HALF) block(p.x, p.z, 1, 0, 0.75, 0.75);
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const X = this.x + i + 0.5, Z = this.z + j + 0.5, y = land.height(X, Z); if (land.level(X, Z) > y - 0.02 || Math.abs(land.height(X + 1, Z) - y) + Math.abs(land.height(X, Z + 1) - y) > 0.95) G[j * SIDE + i] = 1; }
  }
  cell(x, z) { return clamp(Math.floor(z - this.z), 0, SIDE - 1) * SIDE + clamp(Math.floor(x - this.x), 0, SIDE - 1); }
  open(c) { if (!this.shut[c]) return c; const i = c % SIDE, j = (c - i) / SIDE; for (let r = 1; r < 9; r++) for (let q = -r; q <= r; q++) for (const [a, b] of [[q, -r], [q, r], [-r, q], [r, q]]) { const I = i + a, J = j + b; if (I >= 0 && J >= 0 && I < SIDE && J < SIDE && !this.shut[J * SIDE + I]) return J * SIDE + I; } return -1; }
  clear(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d * 2.5); for (let i = 1; i < n; i++) if (this.shut[this.cell(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)]) return false; return true; }
  // A* over the squares, then pulled tight.
  find(x0, z0, x1, z1) {
    if (this.clear(x0, z0, x1, z1)) return [[x1, z1]]; const a = this.open(this.cell(x0, z0)), b = this.open(this.cell(x1, z1)); if (a < 0 || b < 0) return null; const { cost, from, heap, shut } = this, bi = b % SIDE, bj = (b - bi) / SIDE; cost.fill(1e9); heap.length = 0; cost[a] = 0; from[a] = -1; const guess = (c) => { const i = c % SIDE; return Math.hypot(i - bi, (c - i) / SIDE - bj); };
    const add = (f, c) => { let i = heap.length; heap.push([f, c]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; heap[i] = [f, c]; } }, take = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= e[0]) break; heap[i] = heap[k]; i = k; } heap[i] = e; } return top; };
    add(guess(a), a); while (heap.length) { const [f, c] = take(); if (c === b) break; if (f > cost[c] + guess(c) + 1e-3) continue; const i = c % SIDE, j = (c - i) / SIDE; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const I = i + di, J = j + dj; if (I < 0 || J < 0 || I >= SIDE || J >= SIDE) continue; const n = J * SIDE + I; if (shut[n] || (di && dj && (shut[j * SIDE + I] || shut[J * SIDE + i]))) continue; const w = cost[c] + (di && dj ? 1.414 : 1); if (w < cost[n]) { cost[n] = w; from[n] = c; add(w + guess(n), n); } } }
    if (cost[b] > 1e8) return null; const line = []; for (let c = b; c >= 0; c = from[c]) line.push([this.x + (c % SIDE) + 0.5, this.z + Math.floor(c / SIDE) + 0.5]); line.reverse(); if (b === this.cell(x1, z1)) line[line.length - 1] = [x1, z1];
    const out = []; let at = [x0, z0], i = 0; while (i < line.length) { let k = i; while (k + 1 < line.length && this.clear(at[0], at[1], line[k + 1][0], line[k + 1][1])) k++; out.push(at = line[k]); i = k + 1; } return out;
  }
  shift(dx, dz) { this.x -= dx; this.z -= dz; }
}

class Person {
  constructor(folk, town, who, n) {
    const { map, people } = folk, s = town.seed + n * 17.3, head = people.head.people[who], dye = head.tint.map((c) => [...c]); this.folk = folk; this.town = town; this.who = who; this.seed = s; this.trade = TRADE[who];
    if (n > 0) { const pick = (k) => DYES[Math.floor(hash(s + k) * DYES.length)], b = 0.85 + hash(s) * 0.3; dye[2] = pick(1).map((v) => v * b); dye[3] = pick(2).map((v) => v * b); if (hash(s + 3) > 0.4) dye[9] = pick(4).map((v) => v * 1.2); if (who !== 'elder' && who !== 'granny') { dye[6] = HAIR[Math.floor(hash(s + 5) * HAIR.length)]; dye[7] = dye[6]; } const t = 0.92 + hash(s + 6) * 0.14; dye[0] = dye[0].map((v) => v * t); }
    this.it = people.add(who, { dye, seed: hash(s + 7) }); if (!this.it) return; this.pose = this.it.pose; this.pose.phase = hash(s + 9); this.x = town.lx + (hash(s + 1) - 0.5) * 30; this.z = town.lz + (hash(s + 2) - 0.5) * 30; const c = town.paths.open(town.paths.cell(this.x, this.z)); if (c >= 0) { this.x = town.paths.x + c % SIDE + 0.5; this.z = town.paths.z + Math.floor(c / SIDE) + 0.5; }
    this.yaw = hash(s + 4) * 6.28; this.speed = 0; this.path = []; this.job = null; this.wait = hash(s + 8) * 2; this.vx = this.vz = this.vy = 0; this.up = 0; this.fear = 0; this.wind = [0, 0, 0]; this.step = 0; this.hand = [0, 0]; this.y = map.land.height(this.x, this.z); this.choose(true); if (this.job && this.path.length && hash(s + 11) > 0.35) { const e = this.path[this.path.length - 1]; this.x = e[0]; this.z = e[1]; this.path = []; }
  }
  // Picks the next thing to do, and walks there.
  choose(first = false) {
    const { town, trade } = this, names = Object.keys(trade).filter((k) => k !== 'pace' && (k !== this.job?.kind || first)); let r = Math.random() * names.reduce((a, k) => a + trade[k], 0), kind = names[0]; for (const k of names) { r -= trade[k]; if (r <= 0) { kind = k; break; } }
    let spot = town.spot(kind, this); if (!spot) spot = town.spot(kind = 'stroll', this); this.leave(); this.job = { kind, spot, left: kind === 'stroll' ? 2 + Math.random() * 4 : kind === 'play' ? 0.3 + Math.random() : kind === 'carry' ? 2.5 : 14 + Math.random() * 26 }; if (spot.taken !== undefined) spot.taken = this;
    this.path = town.paths.find(this.x, this.z, spot.x, spot.z) ?? []; this.pose.stand = 'idle'; const tool = TOOL[kind] ?? null; this.folk.people.give(this.it, tool === 'broom' || tool === 'axe' ? null : tool); this.pose.carry = tool === 'bucket' || tool === 'basket' ? tool : null; this.pose.grip.R = this.pose.grip.L = tool ? 'fist' : 'rest'; this.there = false; if (!this.path.length) this.arrive();
  }
  leave() { if (this.job?.spot.taken === this) this.job.spot.taken = null; }
  arrive() { const { job, pose } = this; this.there = true; const clip = CLIP[job.kind]; if (clip) pose.stand = clip; const tool = TOOL[job.kind]; if (tool === 'axe' || tool === 'broom') this.folk.people.give(this.it, tool); if (job.kind === 'pick') { this.folk.people.give(this.it, null); pose.carry = null; } if (job.kind === 'chat') pose.stand = this.job.spot.talks ? 'talk' : 'listen'; }
  // Something dreadful at (x, z): get away from it, then hide.
  scare(x, z, power) {
    const d = Math.hypot(this.x - x, this.z - z); this.fear = Math.min(1.5, this.fear + power * 0.7); if (this.up > 0.1 || (this.job?.kind === 'flee' && !this.there)) return; const { paths } = this.town; let best = null, top = -1e9; for (let i = 0; i < 9; i++) { const a = Math.atan2(this.x - x, this.z - z) + (Math.random() - 0.5) * 2.6, r = 9 + Math.random() * 13, c = paths.open(paths.cell(this.x + Math.sin(a) * r, this.z + Math.cos(a) * r)); if (c < 0) continue; const X = paths.x + c % SIDE + 0.5, Z = paths.z + Math.floor(c / SIDE) + 0.5, s = Math.hypot(X - x, Z - z) + (paths.clear(X, Z, x, z) ? 0 : 7) - Math.hypot(X - this.x, Z - this.z) * 0.25; if (s > top) { top = s; best = [X, Z]; } }
    this.leave(); this.folk.people.give(this.it, null); this.pose.carry = null; this.pose.grip.L = this.pose.grip.R = 'open'; this.pose.stand = 'idle'; this.job = { kind: 'flee', spot: { x: best?.[0] ?? this.x, z: best?.[1] ?? this.z, yaw: null }, left: 5 + Math.random() * 5, from: [x, z] }; this.wait = 0.05 + Math.random() * 0.22 + d * 0.006; this.there = false; this.path = best ? paths.find(this.x, this.z, best[0], best[1]) ?? [] : [];
  }
  // Pushed off their feet by wind, water or gravity.
  shove(vx, vy, vz) { this.vx += vx; this.vy += vy; this.vz += vz; if (this.vy > 1.2 || Math.hypot(this.vx, this.vz) > 4.5) this.off = true; }
  update(dt, me, far) {
    const { folk, pose, job, town } = this, { map } = folk, land = map.land, slow = folk.pace(this.x, this.z); dt *= slow; if (dt < 1e-4) return; const h = land.height(this.x, this.z);
    // --- the wind leans on them; a hard gust carries them off -----------------
    map.wind.at(this.x, this.z, this.wind, 1.2); const blow = Math.hypot(this.wind[0], this.wind[2]); if (blow > 9 && !this.off) { const k = (blow - 9) * 0.55 * dt; this.vx += this.wind[0] / blow * k * 6; this.vz += this.wind[2] / blow * k * 6; this.fear = Math.max(this.fear, 0.5); if (blow > 17) this.shove(this.wind[0] * 0.10, 2.2, this.wind[2] * 0.10); }
    if (this.off) return this.tumble(dt, h); const drag = Math.exp(-dt * 5); this.vx *= drag; this.vz *= drag; this.x += this.vx * dt; this.z += this.vz * dt;
    // --- what they are doing --------------------------------------------------
    let want = 0, face = null; this.fear = Math.max(0, this.fear - dt * 0.08); const run = job.kind === 'flee', dm = Math.hypot(me.x - this.x, me.z - this.z);
    if (this.wait > 0) { this.wait -= dt; if (run) face = Math.atan2(job.from[0] - this.x, job.from[1] - this.z); } else if (this.path.length) {
      const [px, pz] = this.path[0], dx = px - this.x, dz = pz - this.z, d = Math.hypot(dx, dz); if (d < (this.path.length > 1 ? 0.55 : 0.22) + this.speed * 0.06) { this.path.shift(); if (!this.path.length) this.arrive(); } else { face = Math.atan2(dx, dz); want = run ? 3.9 : job.kind === 'play' ? 2.7 : this.trade.pace * (pose.carry ? 0.88 : 1); if (this.path.length === 1 && d < 1.4) want = Math.min(want, 0.35 + d * 1.2); }
    } else if (!this.there) this.arrive(); else {
      job.left -= dt; const s = job.spot; face = run ? Math.atan2(job.from[0] - this.x, job.from[1] - this.z) : s.yaw ?? null; if (run) pose.stand = this.fear > 0.35 ? 'cower' : 'idle';
      if (job.kind === 'carry' && !s.back && job.left < 0) { const t = town.spot('door', this); if (t) { this.leave(); job.spot = { ...t, taken: undefined, back: true }; job.left = 3; this.path = town.paths.find(this.x, this.z, t.x, t.z) ?? []; this.there = false; } } if (job.left <= 0 && this.path.length === 0) { pose.stand = 'idle'; this.wait = 0.7 + Math.random(); this.choose(); }
    }
    const by = face === null ? 0 : turn(face - this.yaw); this.spin = (this.spin ?? 0) + (clamp(by * 5, -4, 4) - (this.spin ?? 0)) * ease(dt, 12); this.yaw += this.spin * dt; want *= clamp(1.25 - Math.abs(by) * 0.9, 0.12, 1); this.speed += (want - this.speed) * ease(dt, want > this.speed ? 3.5 : 7); this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt;
    // Room for each other, and for you.
    if (this.speed > 0.2) for (const o of town.folk) if (o !== this) { const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 1e-3) { const k = (0.75 - d) * 3 * dt; this.x += dx / d * k + dz / d * k * 0.6; this.z += dz / d * k - dx / d * k * 0.6; } } if (dm < 0.6 && dm > 1e-3) { this.x += (this.x - me.x) / dm * (0.6 - dm); this.z += (this.z - me.z) / dm * (0.6 - dm); }
    // --- where they look: at you if you are near, or at whoever is talking ----
    let look = null; if (run || (dm < 8 && job.kind !== 'chop' && job.kind !== 'hammer') || dm < 3) look = run && !this.path.length ? job.from : [me.x, me.z]; else if (job.kind === 'chat' && this.there) look = job.spot.toward; let lx = 0; if (look) { lx = turn(Math.atan2(look[0] - this.x, look[1] - this.z) - this.yaw); if (Math.abs(lx) > 1.9) lx = 0; lx = clamp(lx, -1.15, 1.15); } pose.look[0] += (lx - pose.look[0]) * ease(dt, 4); pose.look[1] += ((look && dm < 8 ? -0.05 : 0) - pose.look[1]) * ease(dt, 4);
    this.y += (h - this.y) * ease(dt, 13); this.show(dt, far, h);
    if (this.there && pose.stand !== 'idle') this.labour(dt, dm);
  }
  // The blow at the bottom of a stroke makes chips, dust and a sound.
  labour(dt, dm) {
    const { pose, job, folk } = this, i = pose.B.at.handR * 3, y = pose.p[i + 1] - this.y, v = (y - this.hand[0]) / Math.max(dt, 1e-3), hit = this.hand[1] < -0.9 && v > -0.5; this.hand[0] = y; this.hand[1] = v; const { sound } = folk.stage, { bits } = folk.map, at = { x: pose.p[i] + Math.sin(this.yaw) * 0.35, y: this.y + 0.45, z: pose.p[i + 2] + Math.cos(this.yaw) * 0.35 };
    if (job.kind === 'chop' && hit) { bits.toss(KIND.splinter, 5, { ...at, spread: 0.08, vy: 1.8, wild: 1.4, life: 2 }, true); bits.toss(KIND.dust, 2, { ...at, spread: 0.1, vy: 0.3, wild: 0.3, life: 0.8 }); if (dm < 45) sound?.play(['hit1', 'hit2'], { at, gain: 0.35, rate: 0.9 + Math.random() * 0.2, reach: 14 }); }
    else if (job.kind === 'hammer' && hit && dm < 45) sound?.play('tap', { at, gain: 0.4, rate: 0.8 + Math.random() * 0.15, reach: 14 });
    else if ((job.kind === 'sweep' || job.kind === 'rake') && Math.random() < dt * 5) { at.y = this.y + 0.05; bits.toss(KIND.leaf, 1, { ...at, spread: 0.3, vx: Math.sin(this.yaw) * 0.9, vy: 0.5, vz: Math.cos(this.yaw) * 0.9, wild: 0.5, life: 2.2 }, true); if (Math.random() < 0.4 && dm < 30) sound?.play(['swish1', 'swish2'], { at, gain: 0.08, rate: 1.4, reach: 7 }); }
  }
  tumble(dt, h) {
    const { pose, it, folk } = this, heavy = folk.weight(this.x, this.z, this.y); this.vy -= 9.8 * heavy * dt; const air = Math.exp(-dt * (0.12 + (heavy < 0.3 ? 1.2 : 0))); this.vx *= air; this.vz *= air; this.vy *= heavy < 0.3 ? air : 1; const spin = Math.hypot(this.vx, this.vz) * 0.35 + 0.4; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; it.tilt ??= folk.quat(); const down = this.y <= h + 0.02 && this.vy <= 0;
    if (down) { this.y = h; if (this.vy < -3) { folk.map.bits.toss(KIND.dust, 8, { x: this.x, y: h + 0.1, z: this.z, spread: 0.4, vy: 0.5, wild: 0.8, life: 1.2 }); folk.stage.sound?.play(['cloth'], { at: this, gain: 0.5, reach: 12 }); } this.vy = 0; const f = Math.exp(-dt * 4.5); this.vx *= f; this.vz *= f; this.lie = (this.lie ?? 0) + dt; } else this.lie = 0;
    // Head over heels in the air; flat on the ground; then up again.
    const t = folk.tilt; if (!down) { t.setFromAxisAngle(folk.axis.set(this.vz, 0, -this.vx).normalize(), spin * dt); if (this.vx || this.vz) it.tilt.premultiply(t); pose.stand = 'cower'; } else if (this.lie < 1.3) { t.setFromAxisAngle(folk.axis.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), -1.45); it.tilt.slerp(t, ease(dt, 9)); } else { t.identity(); it.tilt.slerp(t, ease(dt, 3.2)); if (this.lie > 2.6) { it.tilt = null; this.off = false; this.lie = 0; pose.stand = 'idle'; this.scare(this.x - this.vx - Math.sin(this.yaw), this.z - this.vz - Math.cos(this.yaw), 0.8); } }
    this.speed = 0; this.show(dt, false, h, down ? -0.72 * (1 - Math.abs(it.tilt?.w ?? 1)) / 0.25 : 0);
  }
  show(dt, far, h, sink = 0) {
    const { pose, folk } = this; pose.x = this.x; pose.y = this.y + Math.max(-0.72, sink); pose.z = this.z; pose.yaw = this.yaw; pose.speed = this.speed; this.late = (this.late ?? 0) + dt; if (far && (folk.tick + Math.floor(this.seed)) % far) { return; } pose.update(Math.min(this.late, 0.25), this.off ? () => pose.y : folk.ground, this.wind); this.late = 0;
  }
  shift(dx, dz) { this.x -= dx; this.z -= dz; for (const p of this.path) { p[0] -= dx; p[1] -= dz; } if (this.job) { const s = this.job.spot; if (s.taken === undefined && !s.shared) { s.x -= dx; s.z -= dz; } if (this.job.from) { this.job.from[0] -= dx; this.job.from[1] -= dz; } } }
}

// One hamlet while it is lived in.
class Town {
  constructor(folk, home, n) {
    const { map } = folk, { ground, places } = map; this.folk_ = folk; this.home = home; this.seed = n * 91.7 + 3; this.lx = home.x - ground.ox; this.lz = home.z - ground.oz; this.paths = new Paths(map, this.lx, this.lz); this.spots = {}; const add = (k, x, z, yaw, more = {}) => (this.spots[k] ??= []).push({ x, z, yaw, taken: null, ...more });
    const houses = places.homes.filter((h) => h.plan !== 5 && Math.hypot(h.lx - this.lx, h.lz - this.lz) < 40); this.houses = houses;
    for (const h of houses) { const s = h.I.size ?? [7.4, 5.4], out = (u, v) => [h.lx + u * Math.cos(h.yaw) + v * Math.sin(h.yaw), h.lz - u * Math.sin(h.yaw) + v * Math.cos(h.yaw)], d = s[1] / 2 + 1.25; add('door', ...out(0, d), h.yaw + Math.PI); add('sweep', ...out(0.9, d + 0.5), h.yaw + 1.2); add('rake', ...out(-s[0] / 2 - 2, d + 1), h.yaw - 0.7); add('rest', ...out(s[0] / 2 + 1.9, -0.5), h.yaw + 1.2); }
    for (const st of places.stands) for (const o of st.list) {
      const x = o.x - ground.ox, z = o.z - ground.oz; if (Math.hypot(x - this.lx, z - this.lz) > 38) continue; const to = Math.atan2(this.lx - x, this.lz - z), by = (yaw, d) => [x - Math.sin(yaw) * d, z - Math.cos(yaw) * d];
      if (o.kind === 8) add('sit', x, z, to, { stool: 0.44 * o.scale }); if (o.kind === 10) { const yaw = to + Math.PI + 0.4; add('chop', ...by(yaw, 0.95), yaw); } if (o.kind === 9) { const yaw = o.yaw + Math.PI; add('hammer', ...by(yaw, 0.72), yaw); } if (o.kind === 14) this.fire = [x, z];
    }
    if (!this.fire) this.fire = home.fire ? [home.fire[0] - ground.ox, home.fire[1] - ground.oz] : [this.lx, this.lz]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + this.seed, x = this.fire[0] + Math.sin(a) * 1.75, z = this.fire[1] + Math.cos(a) * 1.75; add('chat', x, z, a + Math.PI, { toward: this.fire, talks: i % 3 === 0 }); }
    for (const p of map.trees.plants) if (p.picture && Math.hypot(p.x - this.lx, p.z - this.lz) < 30) { const a = hash(p.x) * 6.28; add('pick', p.x + Math.sin(a) * 1.15, p.z + Math.cos(a) * 1.15, a + Math.PI); }
    // The way to the water, for the buckets.
    let best = null; for (let r = 6; r < HALF - 1 && !best; r += 2) for (let i = 0; i < 24 && !best; i++) { const a = i / 24 * 6.283, x = this.lx + Math.sin(a) * r, z = this.lz + Math.cos(a) * r; if (map.land.level(x, z) > map.land.height(x, z)) best = [x - Math.sin(a) * 1.6, z - Math.cos(a) * 1.6, a]; } if (best) for (let i = 0; i < 3; i++) add('carry', best[0] + Math.cos(best[2]) * (i - 1) * 1.6, best[1] - Math.sin(best[2]) * (i - 1) * 1.6, best[2]);
    this.folk = []; const count = Math.min(CAST.length, Math.round(houses.length * 1.6) + 1); for (let i = 0; i < count; i++) { const p = new Person(folk, this, CAST[(i + (n ? n * 2 : 0)) % CAST.length], i); if (p.it) this.folk.push(p); }
  }
  spot(kind, who) {
    if (kind === 'stroll' || kind === 'play') { for (let i = 0; i < 6; i++) { const a = Math.random() * 6.283, r = kind === 'play' ? 3 + Math.random() * 9 : 4 + Math.random() * 20, x = (kind === 'play' ? who.x : this.lx) + Math.sin(a) * r, z = (kind === 'play' ? who.z : this.lz) + Math.cos(a) * r; if (!this.paths.shut[this.paths.cell(x, z)] && Math.hypot(x - this.lx, z - this.lz) < 32) return { x, z, yaw: null }; } return { x: who.x, z: who.z, yaw: null }; }
    const free = (this.spots[kind] ?? []).filter((s) => !s.taken || kind === 'door'); if (!free.length) return null; if (kind === 'chat') { const on = free.filter((s) => this.spots.chat.some((o) => o.taken)); return (on.length ? on : free)[Math.floor(Math.random() * free.length)]; } free.sort((a, b) => Math.hypot(a.x - who.x, a.z - who.z) - Math.hypot(b.x - who.x, b.z - who.z)); return free[Math.floor(Math.random() ** 1.6 * free.length)];
  }
  close() { for (const p of this.folk) this.folk_.people.remove(p.it); }
  shift(dx, dz) { this.lx -= dx; this.lz -= dz; this.paths.shift(dx, dz); this.fire = [this.fire[0] - dx, this.fire[1] - dz]; for (const k in this.spots) for (const s of this.spots[k]) { s.x -= dx; s.z -= dz; if (s.toward) s.toward = this.fire; } for (const p of this.folk) p.shift(dx, dz); }
}

export class Folk {
  constructor(stage, map, people, tools) { this.stage = stage; this.map = map; this.people = people; this.towns = new Map(); this.tick = 0; Object.assign(this, tools); }
  ground = (x, z) => this.map.land.height(x, z);
  pace() { return 1; }                                                          // how fast time runs here, and how heavy things are
  weight() { return 1; }
  get all() { return [...this.towns.values()].flatMap((t) => t.folk); }
  update(dt, me) {
    this.tick++; const { ground, V } = this.map;
    if (this.tick % 20 === 1) V.layout.hamlets.forEach((h, n) => { const d = Math.hypot(h.x - ground.ox - me.x, h.z - ground.oz - me.z), t = this.towns.get(n); if (!t && d < NEAR && ground.has(h.x - ground.ox - HALF, h.z - ground.oz - HALF) && ground.has(h.x - ground.ox + HALF, h.z - ground.oz + HALF)) this.towns.set(n, new Town(this, h, n)); else if (t && d > FAR) { t.close(); this.towns.delete(n); } });
    const { camera } = this.stage; for (const t of this.towns.values()) for (const p of t.folk) { if (p.limbo) continue; const d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z), seen = this.map.frustum.intersectsSphere(p.it.ball); p.update(dt, me, d > 90 || (!seen && d > 14) ? 3 : d > 40 ? 2 : 0); }
  }
  // Frightens everyone within reach of a place.
  alarm(x, z, reach, power = 1) { for (const t of this.towns.values()) for (const p of t.folk) { if (p.limbo) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < reach) p.scare(x, z, power * (1.2 - d / reach)); } }
  shift(dx, dz) { for (const t of this.towns.values()) t.shift(dx, dz); }
  close() { for (const t of this.towns.values()) t.close(); this.towns.clear(); }
}
