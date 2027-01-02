// One quarter of a town, or a whole hamlet, while it is lived in: who lives
// there, where things can be done, and what people do together.
import { DWELLING } from '../world/hearths.js';
import { Paths, HALF } from './paths.js';
import { Person, part, any, hash, within, clamp, turn } from './person.js';
import { detail } from '../engine/detail.js';

const STALL = 12, WELL = 13, WORKS = new Set(['sweep', 'rake', 'weed', 'scrub', 'sit', 'sew', 'strew', 'hammer', 'dig']);

export class Quarter {
  constructor(folk, plan) {
    const { ground } = folk.map; this.folk_ = folk; this.plan = plan; this.seed = plan.n * 91.7 + 3; this.lx = plan.x - ground.ox; this.lz = plan.z - ground.oz; this.paths = new Paths(folk.map, this.lx, this.lz); this.spots = {}; this.groups = []; this.games = []; this.folk = []; this.pairs = new Set(); this.music = null; this.corn = null; this.shaken = 0; this.tick = 0; this.stage = 0; this.hour = 'day'; this.roll = [];
  }
  // Comes to life a little at a time, so that no frame waits for it.
  step(rows) {
    if (this.stage === 0) { if (this.paths.step(rows)) this.stage = 1; return false; } this.hour = part(this.folk_.map.hours?.time ?? 15); if (this.stage === 1) { this.furnish(); this.cast(); this.stage = 2; return false; }
    if (this.stage === 2) { const n = this.folk.length + (this.lost ?? 0), who = this.roll[n]; if (!who || this.folk_.people.free.length < 16) { this.settle(); this.stage = 3; return true; } const p = new Person(this.folk_, this, who.who, n, who.door); if (p.it) { this.folk.push(p); who.p = p; } else this.lost = (this.lost ?? 0) + 1; return false; } return true;
  }
  furnish() {
    const { map } = this.folk_, { ground, places } = map, { plan } = this, near = (x, z) => { const d = Math.hypot(x - this.lx, z - this.lz); return d < 40 && !plan.others.some((o) => Math.hypot(x + ground.ox - o.x, z + ground.oz - o.z) < d); }, add = (k, x, z, yaw, more = {}) => { const s = { x, z, yaw, taken: null, ...more }; (this.spots[k] ??= []).push(s); return s; }, wild = !plan.home.kind || plan.home.kind === 'village'; this.houses = []; const things = places.stands.filter((q) => !q.loose).flatMap((q) => q.list).filter((o) => o.kind < 9 || o.kind > 11), C = plan.home.square ? [plan.home.square[0] - ground.ox, plan.home.square[1] - ground.oz] : [this.lx, this.lz];
    for (const h of places.homes) {
      if (!near(h.lx, h.lz)) continue; const s = h.I.size ?? [7.4, 5.4], out = (u, v) => [h.lx + u * Math.cos(h.yaw) + v * Math.sin(h.yaw), h.lz - u * Math.sin(h.yaw) + v * Math.cos(h.yaw)];
      if (h.plan === STALL) { const keeper = add('stall', ...out(0, -0.72), h.yaw); keeper.stall = [-0.55, 0.55].map((u) => add('shop', ...out(u, 1.45), h.yaw + Math.PI, { keeper })); continue; }
      if (h.plan === WELL) { for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.6; add('well', h.lx + Math.sin(a) * 1.35, h.lz + Math.cos(a) * 1.35, a + Math.PI); } continue; } if (!DWELLING.has(h.plan)) continue; this.houses.push(h);
      const d = s[1] / 2 + 1.25; add('door', ...out(0, d), h.yaw + Math.PI, { house: h }); add('sweep', ...out(0.9, d + 0.5), h.yaw + 1.2); const bare = [-0.29, 0.29, -0.2, 0.2, -0.38, 0.38].map((u) => out(u * s[0], s[1] / 2 + 0.55)).find(([x, z]) => !things.some((o) => Math.hypot(o.x - ground.ox - x, o.z - ground.oz - z) < 0.95)); if (bare) add('wall', ...bare, h.yaw + Math.PI); add('rest', ...out(s[0] * 0.36, s[1] / 2 + 0.9), h.yaw + 0.3); add('yard', ...out(-0.9, d + 0.2), h.yaw + 0.4);
      if (wild) { add('rake', ...out(-s[0] / 2 - 2, d + 1), h.yaw - 0.7); add('garden', ...out(-s[0] / 2 - 2.2, 0.6), h.yaw + 1.9); add('garden', ...out(-s[0] / 2 - 2.2, -1.4), h.yaw + 1.2); }
    }
    for (const st of places.stands) if (!st.loose) for (const o of st.list) {
      const x = o.x - ground.ox, z = o.z - ground.oz; if (!near(x, z)) continue; const to = Math.atan2(C[0] - x, C[1] - z), by = (yaw, d) => [x - Math.sin(yaw) * d, z - Math.cos(yaw) * d];
      if (o.kind === 8) add('sit', x, z, to, { stool: 0.44 * o.scale }); else if (o.kind === 17) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), S = add('pair', x, z, o.yaw); for (const u of [-0.3, 0.3]) add('sit', x + c * u, z - s * u, o.yaw, { stool: 0.44, bench: S }); }
      else if (o.kind === 10) { const yaw = to + Math.PI + 0.4; add('stump', ...by(yaw, 0.95), yaw); } else if (o.kind === 9) { const yaw = o.yaw + Math.PI, [X, Z] = by(yaw, 0.72), ends = [0.42, -0.2].map((u) => [X + Math.cos(yaw) * u, Z - Math.sin(yaw) * u]), clear = ([a, b]) => Math.min(9, ...st.list.filter((q) => q !== o && Math.hypot(q.x - o.x, q.z - o.z) < 1).map((q) => Math.hypot(q.x - ground.ox - a, q.z - ground.oz - b))), at = clear(ends[0]) > clear(ends[1]) ? ends[0] : ends[1]; add('bench', ...at, yaw); } else if (o.kind === 14) this.fire = [x, z];
    }
    this.square = !!plan.home.square && Math.hypot(C[0] - this.lx, C[1] - this.lz) < 30 ? C : null; if (!this.fire) this.fire = plan.home.fire && !this.square ? [plan.home.fire[0] - ground.ox, plan.home.fire[1] - ground.oz] : this.square ? [...this.square] : [this.lx, this.lz];
    // Where people stop and talk: about the fire, and in twos and threes wherever there is room.
    const ring = (at, r, n, turned = 0) => { const group = { at, now: null, n: 0, t: 0, alone: 0, list: [] }; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + turned, x = at[0] + Math.sin(a) * r, z = at[1] + Math.cos(a) * r; if (this.paths.isOpen(x, z)) group.list.push(add('chat', x, z, a + Math.PI, { toward: at, group })); } if (group.list.length > 1) this.groups.push(group); };
    if (!this.square) ring(this.fire, 1.75, 6, this.seed); for (let i = 0, made = 0; i < 40 && made < (this.square ? 4 : 1); i++) { const a = hash(this.seed + i) * 6.283, r = this.square ? 5.5 + hash(this.seed + i * 3) * 7 : 8 + hash(this.seed + i * 3) * 16, x = this.fire[0] + Math.sin(a) * r, z = this.fire[1] + Math.cos(a) * r; if (this.room(x, z, 1.3) && !this.groups.some((g) => Math.hypot(g.at[0] - x, g.at[1] - z) < 5)) { ring([x, z], 0.74, 3, a); made++; } }
    for (let i = 0; i < 30 && !this.spots.music; i++) { const a = hash(this.seed + 50 + i) * 6.283, r = this.square ? 5 + i * 0.2 : 3.4 + i * 0.15, x = this.fire[0] + Math.sin(a) * r, z = this.fire[1] + Math.cos(a) * r; if (this.room(x, z, 1.4)) { const y = a + (this.square ? 0 : Math.PI); add('music', x, z, y); } }
    for (const p of map.trees.plants) { if (!near(p.x, p.z)) continue; const a = hash(p.x + ground.ox) * 6.28; if (p.picture) add('pick', p.x + Math.sin(a) * 1.15, p.z + Math.cos(a) * 1.15, a + Math.PI); if (!wild && hash(p.z + ground.oz) > 0.5) add('rake', p.x + Math.sin(a) * 2.1, p.z + Math.cos(a) * 2.1, a + 2.4); }
    // The way to the water, for the buckets.
    let best = null; if (!this.spots.well) for (let r = 6; r < HALF - 1 && !best; r += 2) for (let i = 0; i < 24 && !best; i++) { const a = i / 24 * 6.283, x = this.lx + Math.sin(a) * r, z = this.lz + Math.cos(a) * r; if (map.land.level(x, z) > map.land.height(x, z)) best = [x - Math.sin(a) * 1.6, z - Math.cos(a) * 1.6, a]; } if (best) for (let i = 0; i < 3; i++) add('brook', best[0] + Math.cos(best[2]) * (i - 1) * 1.6, best[1] - Math.sin(best[2]) * (i - 1) * 1.6, best[2]);
  }
  // Who lives behind which door.
  cast() {
    const doors = (this.spots.door ?? []).slice().sort((a, b) => hash(a.x * 3.1) - hash(b.x * 3.1)), R = this.roll, h = (k) => hash(this.seed + k * 7.7), count = Math.round(this.plan.count * detail.now.crowd); if (!doors.length) return; let f = 0; const door = () => doors[f++ % doors.length];
    if (count >= 7) { const a = { who: h(1) > 0.5 ? 'smith' : 'miller', door: door(), sweet: true }, b = { who: 'maid', door: door(), sweet: true, mate: a }; R.push(a, b); }
    for (let i = 2; R.length < count; i++) { const d = door(), man = { who: h(i) > 0.5 ? 'smith' : 'miller', door: d }; R.push(man, { who: 'maid', door: d, mate: man }); if (h(i + 40) > 0.3) R.push({ who: 'child', door: d }); if (h(i + 80) > 0.45) R.push({ who: h(i + 120) > 0.5 ? 'granny' : 'elder', door: d }); if (h(i + 160) > 0.7) R.push({ who: 'child', door: d }); }
    R.length = count; if (!R.some((r) => r.who === 'child' && R.indexOf(r) < count) && count > 5) R[count - 1] = { who: 'child', door: R[count - 1].door };
  }
  // Everyone is here: pairs find each other, traders their stalls, and the day begins.
  settle() { for (const r of this.roll) if (r.p && r.mate?.p) { r.p.mate = r.mate.p; r.mate.p.mate = r.p; r.p.sweet = r.mate.p.sweet = !!r.sweet; } const grown = this.folk.filter((p) => p.who !== 'child' && !p.sweet), stalls = this.spots.stall ?? []; stalls.slice(0, Math.ceil(grown.length * 0.45)).forEach((s, i) => { const p = grown[(i * 2 + 1) % grown.length]; if (!p.stall) p.stall = s; }); for (const p of this.folk) if (!p.job) p.begin(); }

  room(x, z, r) { const { paths } = this; if (!paths.isOpen(x, z)) return false; for (let i = 0; i < 8; i++) if (!paths.isOpen(x + Math.sin(i * 0.785) * r, z + Math.cos(i * 0.785) * r)) return false; return true; }
  // An open place to go to, for no reason at all.
  roam(who, r = 22) { for (let i = 0; i < 10; i++) { const a = Math.random() * 6.283, d = 5 + Math.random() * r, x = who.x + Math.sin(a) * d, z = who.z + Math.cos(a) * d; if (this.paths.isOpen(x, z) && Math.hypot(x - this.lx, z - this.lz) < 38) return { x, z, yaw: null }; } const o = this.paths.near(this.lx, this.lz) ?? [who.x, who.z]; return { x: o[0], z: o[1], yaw: null }; }
  free(kind) { return (this.spots[kind] ?? []).find((s) => !s.taken && !(s.bench?.taken)) ?? null; }
  spot(at, who) {
    if (Array.isArray(at)) { for (const k of at) { const s = this.spot(k, who); if (s) return s; } return null; }
    if (at === 'round') { const M = this.music; if (!M) return null; for (let i = 0; i < 10; i++) { const a = Math.random() * 6.283, r = 2.6 + Math.random() * 2.2, x = M.x + Math.sin(a) * r, z = M.z + Math.cos(a) * r; if (this.paths.isOpen(x, z) && !this.folk.some((p) => p !== who && Math.hypot(p.x - x, p.z - z) < 0.8)) return { x, z, yaw: a + Math.PI }; } return null; }
    let list = (this.spots[at] ?? []).filter((s) => !s.taken && !s.bench?.taken && !(s.house?.down)); if (at === 'shop') list = list.filter((s) => s.keeper.taken); if (at === 'door') { const own = list.find((s) => s === who.door); if (own) return { ...own, taken: undefined, yaw: own.yaw + Math.PI }; } if (!list.length) return null; if (at === 'chat') { const on = list.filter((s) => s.group.n > 0); if (on.length) list = on; }
    list.sort((a, b) => Math.hypot(a.x - who.x, a.z - who.z) - Math.hypot(b.x - who.x, b.z - who.z)); return list[Math.floor(Math.random() ** 1.6 * list.length)];
  }

  // --- together ------------------------------------------------------------
  // Two people in one movement. Each goes to where their half of it begins.
  pair(a, b, names, x, z, yaw, long, spot = null) {
    const { clips } = this.folk_.people.M, A = clips[`${names[0]}A`], B = clips[`${names[0]}B`]; if (spot) yaw -= A.face; const D = { a, b, names: [...names], x, z, yaw, facing: [A.start[2], B.start[2]], long, left: within(long), t: 0, on: false, spot, set: new Set() }, c = Math.cos(yaw), s = Math.sin(yaw); if (spot) spot.taken = a; this.pairs.add(D);
    [[a, A], [b, B]].forEach(([p, q]) => { const [sx, sz, w] = q.start, l = p.pose.B.leg; p.duet = null; p.start({ kind: 'duet', spot: { x: x + (c * sx + s * sz) * l, z: z + (c * sz - s * sx) * l, yaw: yaw + w }, left: 24, fast: 1.5 }); p.duet = D; }); return true;
  }
  ready(D, p) { D.set.add(p); if (D.set.size < 2 || D.on) return; D.on = true; D.t = 0; [D.a, D.b].forEach((q, i) => { q.set = { x: q.x, z: q.z, yaw: q.yaw, t: 0 }; q.speed = 0; q.pose.act = null; q.pose.from = q.pose.time; q.pose.stand = D.names[0] + 'AB'[i]; }); if (D.names[0] === 'hold' || D.names[0] === 'bench') any([D.a, D.b]).say('love'); }
  lead(D, dt) {
    D.t += dt; D.left -= dt; if (D.names[0] === 'bench' && Math.random() < dt * 0.12) any([D.a, D.b]).say(D.a.mate === D.b ? 'love' : 'chat'); if (D.left > 0) return; D.names.shift(); const n = D.names[0]; if (!n) return this.undo(D); D.left = n === 'kiss' ? 3 + Math.random() * 2 : within(D.long); [D.a, D.b].forEach((q, i) => { q.pose.from = q.pose.time; q.pose.stand = n + 'AB'[i]; });
  }
  undo(D) {
    this.pairs.delete(D); if (D.spot) D.spot.taken = null; for (const p of [D.a, D.b]) {
      if (p.duet !== D) continue; p.duet = null; const { pose } = p; if (D.on) { const l = pose.B.leg, hx = pose.hip[0] * l, hz = pose.hip[2] * l, c = Math.cos(p.yaw), s = Math.sin(p.yaw), q = pose.local; pose.stand = 'idle'; p.slide = { t: 0, x: p.x, z: p.z, yaw: p.yaw, x1: p.x + c * hx + s * hz, z1: p.z - s * hx + c * hz, yaw1: p.yaw + Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])) }; } p.leave(); p.wait = 0.3 + Math.random() * 0.4;
    }
  }
  willing(p, r = 30) { const m = p.mate; return m && !m.busy && !m.off && Math.hypot(m.x - p.x, m.z - p.z) < r ? m : null; }
  // Hand in hand through the lanes.
  court(p) { const m = this.willing(p); if (!m || p.link) return false; const [a, b] = p.who === 'maid' ? [m, p] : [p, m], side = Math.random() < 0.5 ? 1 : -1, s = this.roam(b, 8); a.link = b.link = null; a.start({ kind: 'court', spot: s, legs: 2 + Math.floor(Math.random() * 3), left: 1e9 }); b.start({ kind: 'beside', spot: { x: a.x, z: a.z, yaw: null }, left: 1e9 }); a.link = { with: b, side }; b.link = { with: a, side }; return true; }
  dance(p) {
    const m = this.willing(p, 40), M = this.music; if (!m || !M) return false; for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, r = 2.8 + Math.random() * 4, x = M.x + Math.sin(a) * r, z = M.z + Math.cos(a) * r; if (!this.room(x, z, 1.5) || [...this.pairs].some((D) => Math.hypot(D.x - x, D.z - z) < 2.3)) continue; const [A, B] = p.who === 'maid' ? [m, p] : [p, m]; return this.pair(A, B, [Math.random() < 0.6 ? 'dance' : 'jig'], x, z, Math.random() * 6.28, [20, 36]); } return false;
  }
  // Children: catch, ring-a-ring, hawks, bears, or just jumping up and down.
  play(p) {
    const own = { x: p.x, z: p.z, yaw: null }, others = this.folk.filter((q) => q !== p && q.who === 'child' && !q.busy && !q.job?.game && Math.hypot(q.x - p.x, q.z - p.z) < 34).sort(() => Math.random() - 0.5), r = Math.random();
    if (others.length && r < 0.5) { const kids = [p, ...others.slice(0, 2)], T = { it: any(kids), kids, left: 26 + Math.random() * 24, safe: 1 }; for (const k of kids) k.start({ kind: 'tag', game: T, spot: { x: k.x, z: k.z, yaw: null }, left: 1e9 }); this.games.push(T); return true; }
    if (others.length && r < 0.72) { for (let i = 0; i < 8; i++) { const s = this.roam(p, 6); if (this.room(s.x, s.z, 1.3)) return this.pair(p, others[0], ['ring'], s.x, s.z, Math.random() * 6.28, [10, 18]); } }
    const next = any([[['run', 0], ['run', 0], ['run', 0], ['idle', 1.5]], [['caper', 7], ['idle', 1]], [['ape', 9], ['run', 0]], [['idle', 0.5], ['caper', 4], ['run', 0]]]); p.start({ kind: 'solo', spot: own, left: 0, next: next.map((n) => [...n]) }); if (Math.random() < 0.3) p.pose.play(any(['hop', 'peep']), { legs: true }); return true;
  }
  // Two who meet in the lane stop for a word, or at least nod in passing.
  meet() {
    const { folk } = this; for (let i = 0; i < folk.length; i++) {
      const p = folk[i]; p.met -= 0.6; if (p.busy || p.met > 0 || !p.path.length || p.awe > 0 || p.fear > 0.2 || p.job?.game || p.job?.kind === 'tail' || p.job?.kind === 'solo' || p.off) continue; for (let j = 0; j < folk.length; j++) {
        const q = folk[j]; if (q === p || q.busy || q.met > 0 || q.fear > 0.2 || q.job?.game) continue; const d = Math.hypot(p.x - q.x, p.z - q.z); if (d > 2.7 || d < 0.9 || Math.abs(turn(Math.atan2(q.x - p.x, q.z - p.z) - p.yaw)) > 1.5) continue;
        if (q.path.length && Math.random() < 0.6 && q.job?.kind !== 'solo') { const long = 7 + Math.random() * 12; p.aside = { with: q, t: 0, long, next: 1.8, lead: true }; q.aside = { with: p }; p.greet(); q.greet(); (Math.random() < 0.5 ? p : q).say('greet'); } else if (WORKS.has(q.job?.kind) || q.path.length) { p.greet(); if (Math.random() < 0.6) p.say('greet'); } p.met = q.met = 35 + Math.random() * 30; break;
      }
    }
  }
  talk(p, dt) {
    const A = p.aside, q = A.with; A.t += dt; if (q.aside?.with !== p) { p.aside = null; p.pose.stand = 'idle'; return; } if (A.t > A.long) { p.aside = q.aside = null; p.pose.stand = q.pose.stand = 'idle'; if (Math.random() < 0.5) p.greet(); return; } if (A.t < A.next) return; A.next = A.t + 2.2 + Math.random() * 3; A.turn = !A.turn; const [s, l] = A.turn ? [p, q] : [q, p]; s.pose.stand = 'talk'; l.pose.stand = 'listen'; if (Math.random() < 0.18) l.pose.play('laugh', { legs: true, from: 0.4, fade: 0.3, out: 0.5 }); s.say(this.shaken > 0 ? 'after' : p.mate === q ? 'love' : A.t < 4 ? 'chat' : Math.random() < 0.55 ? 'reply' : 'chat');
  }
  update(dt) {
    this.tick++; this.shaken -= dt; if (this.corn && (this.corn.t -= dt) < 0) this.corn = null; if (this.music && this.music.by.job?.kind !== 'fiddle' && this.music.by.job?.kind !== 'drum') this.music = null; for (const T of this.games) { T.left -= dt; T.safe -= dt; if (T.kids.filter((k) => k.job?.game === T).length < 2) T.left = 0; } if (this.games.length) this.games = this.games.filter((T) => T.left > -1);
    for (const p of this.folk) if (p.aside?.lead) this.talk(p, dt); if (this.tick % 18 === 0) { this.hour = part(this.folk_.map.hours?.time ?? 15); this.meet(); this.mended(); }
    for (const G of this.groups) { G.t -= dt; G.n = 0; let last = null; for (const s of G.list) if (s.taken?.there && !s.taken.aside) { G.n++; last = s.taken; } G.alone = G.n === 1 ? G.alone + dt : 0; if (G.now && !G.now.there) G.now = null; if (G.n > 1 && G.t < 0) { G.t = 2.4 + Math.random() * 3.6; const here = G.list.filter((s) => s.taken?.there && s.taken !== G.now).map((s) => s.taken); G.now = any(here) ?? last; if (Math.random() < 0.15) any(here)?.pose.play('laugh', { legs: true, from: 0.4, fade: 0.3, out: 0.5 }); G.now.say(this.shaken > 0 ? 'after' : this.hour === 'night' ? 'night' : Math.random() < 0.3 ? 'reply' : 'chat'); } }
  }
  // A house that stands again brings its people running.
  mended() { for (const h of this.houses) { const lost = !!(h.broken || h.down); if (h.lost && !lost) for (const p of this.folk) if (!p.busy && Math.hypot(p.x - h.lx, p.z - h.lz) < 30) { p.wept = false; p.awe = 4; p.gaze = [h.lx, h.lz]; p.pose.play('cheer', { legs: true, fade: 0.3, out: 0.5 }); p.say('mend'); } h.lost = lost; } }
  close() { for (const p of this.folk) { p.pose.act = null; this.folk_.people.remove(p.it); } this.folk = []; }
  shift(dx, dz) { this.lx -= dx; this.lz -= dz; this.paths.shift(dx, dz); const move = (a) => { a[0] -= dx; a[1] -= dz; }; if (this.fire) move(this.fire); if (this.square) move(this.square); for (const g of this.groups) if (g.at !== this.fire) move(g.at); for (const k in this.spots) for (const s of this.spots[k]) { s.x -= dx; s.z -= dz; } for (const o of [this.music, this.corn]) if (o) { o.x -= dx; o.z -= dz; } for (const p of this.folk) p.shift(dx, dz); }
}
