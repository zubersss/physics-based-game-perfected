// Somebody. They have a trade, a door of their own, often someone they love,
// and a day of small jobs. They find their way round the houses to the next
// one, stop to talk, look up when you pass, and run when the magus frightens them.
import { KIND } from '../sim/bits.js';
import { Recorded } from './recorded.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, k) => 1 - Math.exp(-dt * k), hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }, any = (l) => l[Math.floor(Math.random() * l.length)], within = ([a, b]) => a + Math.random() * (b - a);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// How often each kind of person turns to each job, and how fast they walk.
const LIKES = {
  smith: { hammer: 3, saw: 2.5, chop: 3, draw: 1, chat: 2, eat: 0.8, home: 0.6, stroll: 1, shop: 0.6, drum: 0.7, pace: 1.35 }, miller: { chop: 1.5, dig: 2.5, rake: 2, knead: 1.5, water: 1.5, draw: 1.5, chat: 2, eat: 0.8, fiddle: 1.4, home: 0.6, stroll: 1, shop: 0.6, pace: 1.25 },
  elder: { sit: 3.5, chat: 3, strew: 2, rake: 1, fiddle: 1.8, eat: 0.8, stroll: 2, rest: 1, home: 0.8, pace: 0.85 }, maid: { sweep: 2.4, draw: 2, water: 2, scrub: 1.6, sew: 1.5, knead: 1.6, weed: 1.6, strew: 1.5, pick: 1.5, shop: 2, chat: 2, home: 0.7, pace: 1.3 },
  granny: { sit: 1.5, sew: 3.5, strew: 2, stir: 1.4, chat: 3, sweep: 1, eat: 0.8, home: 0.9, pace: 0.78 }, child: { play: 9, home: 0.4, strew: 0.6, chat: 0.4, pace: 1.2 },
};
// What the hour does to that. Night leaves almost everything for the morning.
const HOUR = {
  morning: { draw: 2, water: 2, sweep: 2, strew: 3, fiddle: 0, drum: 0, home: 0.6, court: 0.5 }, noon: { eat: 7, sit: 2, chat: 1.6, hammer: 0.4, saw: 0.4, chop: 0.4, dig: 0.3, home: 1.5, fiddle: 0.7, drum: 0.4 }, day: { fiddle: 0.6, drum: 0.5 },
  dusk: { hammer: 0.3, saw: 0.2, chop: 0.5, dig: 0.1, weed: 0.1, scrub: 0.1, sweep: 0.5, keep: 0.3, shop: 0.3, sit: 1.5, chat: 2.5, fiddle: 9, drum: 6, court: 2.5, home: 1.4 }, night: { rest_: 0.02, home: 25, chat: 1.5, sit: 0.8, court: 0.8, fiddle: 0.3 },
};
export const part = (h) => (h < 5.4 || h > 21.4 ? 'night' : h < 10.4 ? 'morning' : h < 13.4 ? 'noon' : h < 17.4 ? 'day' : 'dusk');
// Where a job is done, how, with what in the hands, and for how long.
const JOBS = {
  chop: { at: 'stump', clip: 'chop', tool: ['axe'] }, hammer: { at: 'bench', clip: 'hammer', tool: ['hammer'] }, saw: { at: 'bench', clip: 'saw', tool: ['saw'] }, knead: { at: 'bench', clip: ['knead', 'slice'] }, stir: { at: ['bench', 'door'], clip: 'stir', tool: ['bowl'] }, dig: { at: 'garden', clip: 'dig', tool: ['spade'] }, weed: { at: 'garden', clip: 'weed' }, rake: { at: 'rake', clip: 'rake', tool: ['broom'] }, sweep: { at: 'sweep', clip: 'sweep', tool: ['broom'] }, scrub: { at: 'wall', clip: 'scrub' }, strew: { at: 'yard', clip: 'strew' },
  sew: { at: 'sit', clip: 'sit', over: 'sew' }, eat: { at: ['sit', 'door'], clip: 'sit', over: 'eat', tool: ['bowl'], long: [14, 24], say: 'supper' }, sit: { at: 'sit', clip: 'sit' }, rest: { at: 'rest', clip: 'rest' }, pick: { at: 'pick', clip: 'reach', carry: 'basket' }, draw: { at: 'well', clip: 'reel', carry: 'bucket', back: true, long: [6, 9] }, water: { at: 'brook', clip: 'reach', carry: 'bucket', back: true, long: [2.5, 4] }, shop: { at: 'shop', clip: 'deal', carry: 'basket', back: true, long: [9, 16], say: 'buy' }, keep: { at: 'stall', clip: 'idle', long: [70, 160] },
  chat: { at: 'chat', clip: 'listen' }, watch: { at: 'round', clip: 'idle' }, stroll: { long: [2, 6] }, play: { long: [0.2, 1.4] }, home: { at: 'door', long: [14, 50] }, fiddle: { at: 'music', clip: 'fiddle', tool: ['fiddle', 'rod'], long: [45, 90] }, drum: { at: 'music', clip: 'drum', long: [40, 80] }, weep: { at: 'door', clip: 'weep', long: [12, 22] },
};
const BY_HAND = new Set(['hammer', 'saw', 'bowl', 'bucket', 'basket', 'fiddle', 'rod']);
// Cloth dyed with what grows here: madder, walnut, weld, woad, lichen.
const DYES = [[0.42, 0.10, 0.06], [0.30, 0.17, 0.08], [0.46, 0.27, 0.07], [0.10, 0.15, 0.22], [0.19, 0.21, 0.10], [0.24, 0.12, 0.13], [0.36, 0.30, 0.20]], HAIR = [[0.17, 0.10, 0.06], [0.07, 0.05, 0.04], [0.34, 0.17, 0.07], [0.40, 0.28, 0.14]];

export class Person {
  constructor(folk, town, who, n, door) {
    const { map, people } = folk, s = town.seed + n * 17.3, head = people.head.people[who], dye = head.tint.map((c) => [...c]); this.folk = folk; this.town = town; this.who = who; this.seed = s; this.likes = LIKES[who]; this.door = door; this.mate = null; this.sweet = false;
    const pick = (k) => DYES[Math.floor(hash(s + k) * DYES.length)], b = 0.85 + hash(s) * 0.3; dye[2] = pick(1).map((v) => v * b); dye[3] = pick(2).map((v) => v * b); if (hash(s + 3) > 0.4) dye[9] = pick(4).map((v) => v * 1.2); if (who !== 'elder' && who !== 'granny') { dye[6] = HAIR[Math.floor(hash(s + 5) * HAIR.length)]; dye[7] = dye[6]; } const t = 0.92 + hash(s + 6) * 0.14; dye[0] = dye[0].map((v) => v * t);
    this.it = people.add(who, { dye, seed: hash(s + 7) }); if (!this.it) return; this.pose = this.it.pose; this.pose.phase = hash(s + 9); this.x = town.lx + (hash(s + 1) - 0.5) * 40; this.z = town.lz + (hash(s + 2) - 0.5) * 40; const o = town.paths.near(this.x, this.z); if (o) [this.x, this.z] = o;
    this.yaw = hash(s + 4) * 6.28; this.speed = 0; this.path = []; this.job = null; this.wait = hash(s + 8) * 2; this.vx = this.vz = this.vy = 0; this.up = 0; this.fear = 0; this.awe = -99; this.wind = [0, 0, 0]; this.hand = [0, 0]; this.shy = 10 + hash(s + 12) * 30; this.met = 0; this.beat = 0; this.y = map.land.height(this.x, this.z);
  }
  // The world finds them already at it.
  begin() { this.choose(); if (this.path.length && this.job?.spot && hash(this.seed + 11) > 0.35) { const e = this.path[this.path.length - 1]; this.x = e[0]; this.z = e[1]; this.y = this.folk.ground(this.x, this.z); this.path = []; if (this.job.spot.yaw != null) this.yaw = this.job.spot.yaw; } }
  get busy() { return this.off || this.inside || this.limbo || this.aside || this.duet || this.link || this.job?.kind === 'flee' || this.job?.kind === 'quench' || this.job?.kind === 'weep' || this.job?.kind === 'keep' || this.job?.kind === 'fiddle'; }
  get hidden() { return this.inside; }
  choose() {
    const { town, likes } = this, H = HOUR[town.hour], W = {}; for (const k in likes) if (k !== 'pace' && k !== this.job?.kind) W[k] = likes[k] * (H[k] ?? H.rest_ ?? 1); if (W.shop && town.spots.shop) W.shop *= 3; if (this.stall && town.hour !== 'night') W.keep = town.hour === 'dusk' ? 2 : 60; if (this.mate) W.court = (this.sweet ? 2.6 : 0.8) * (H.court ?? 1); if (town.music && this.who !== 'child') W.watch = 5; if (town.music && this.mate) W.dance = 9; if (town.music && this.who === 'child') W.watch = 3;
    for (let tries = 0; tries < 5; tries++) { let r = Math.random() * Object.values(W).reduce((a, v) => a + v, 0), kind = 'stroll'; for (const k in W) { r -= W[k]; if (r <= 0) { kind = k; break; } } if (this.take(kind)) return; delete W[kind]; } this.take('stroll');
  }
  // Takes up a job, if there is a place for it.
  take(kind) {
    const { town } = this; if (kind === 'court') return town.court(this); if (kind === 'dance') return town.dance(this); if (kind === 'play') return town.play(this); const J = JOBS[kind], spot = kind === 'home' || kind === 'weep' ? { ...this.door, taken: undefined } : kind === 'keep' ? this.stall : kind === 'stroll' ? town.roam(this) : town.spot(J.at, this); if (!spot) return false;
    this.start({ kind, J, spot, left: within(J.long ?? [16, 42]) }); return true;
  }
  start(job) {
    this.leave(); const { spot } = job, J = job.J ?? {}; this.job = job; if (spot.taken !== undefined) spot.taken = this; this.path = this.town.paths.find(this.x, this.z, spot.x, spot.z) ?? []; const { pose } = this; pose.stand = 'idle'; pose.release(); const tool = J.carry ? [J.carry] : J.tool ?? []; this.folk.people.give(this.it, ...tool); pose.carry = J.carry ?? null; pose.grip.R = tool.length ? 'fist' : 'rest'; pose.grip.L = tool.length && !BY_HAND.has(tool[0]) ? 'fist' : 'rest'; if (job.kind === 'drum') pose.grip.R = pose.grip.L = 'open'; this.there = false; this.beat = 0; if (!this.path.length) this.arrive();
  }
  leave() { if (this.job?.spot?.taken === this) this.job.spot.taken = null; if (this.town.music?.by === this) this.town.music = null; this.job = null; this.there = false; }
  drop() { this.folk.people.give(this.it); this.pose.carry = null; this.pose.release(); this.pose.stand = 'idle'; }
  arrive() {
    const { job, pose, town } = this, J = job.J ?? {}; this.there = true; if (job.kind === 'home') return this.enter(); const clip = Array.isArray(J.clip) ? any(J.clip) : J.clip, seated = clip === 'sit' && job.spot.stool; if (clip) pose.stand = clip === 'sit' && !seated ? 'idle' : clip; if (J.over) pose.play(J.over, { hold: 1, fade: 0.5, out: 0.5, legs: false }); if (J.over === 'eat') pose.grip.L = 'open';
    if (job.kind === 'pick') { this.folk.people.give(this.it); pose.carry = null; } if (J.back && !job.back) { pose.carry = null; if (job.kind !== 'shop') this.folk.people.give(this.it); } if (job.kind === 'fiddle' || (job.kind === 'drum' && !town.music)) town.music = { by: this, x: this.x, z: this.z }; if (J.say) this.say(J.say); if (job.back) job.left = 1.2;
  }
  // In at their own door, and out again later.
  enter() { this.inside = this.it.hidden = true; this.speed = 0; this.drop(); this.job.left = this.town.hour === 'night' ? 60 + Math.random() * 90 : this.job.left; }
  emerge() { const d = this.door; this.inside = this.it.hidden = false; this.it.first = true; this.pose.fresh = true; this.x = d.x; this.z = d.z; this.y = this.folk.ground(d.x, d.z); this.yaw = d.yaw + Math.PI; this.wait = 0.6; if (this.town.hour === 'morning' && Math.random() < 0.6) { this.pose.play('yawn', { legs: true, fade: 0.4, out: 0.5 }); this.wait = 6; } this.choose(); }
  say(topic) { return this.folk.words.say(this, topic); }
  // A nod to somebody: each in their own way.
  greet() { const { pose, who } = this, still = this.speed < 0.1; if (pose.act) return; pose.play(who === 'maid' || who === 'granny' ? (still ? 'curtsey' : 'wave') : who === 'elder' ? 'bow_' : 'wave', { legs: still, fade: 0.25, out: 0.4 }); }

  // Something dreadful at (x, z): get away from it, then hide.
  scare(x, z, power) {
    if (this.inside) return; const d = Math.hypot(this.x - x, this.z - z), { town, pose } = this; this.fear = Math.min(1.5, this.fear + power * 0.7); this.awe = Math.min(this.awe, 0); if (this.up > 0.1 || (this.job?.kind === 'flee' && !this.there)) return; const { paths } = town; let best = null, top = -1e9; for (let i = 0; i < 9; i++) { const a = Math.atan2(this.x - x, this.z - z) + (Math.random() - 0.5) * 2.6, r = 9 + Math.random() * 13, o = paths.near(this.x + Math.sin(a) * r, this.z + Math.cos(a) * r); if (!o) continue; const [X, Z] = o, s = Math.hypot(X - x, Z - z) + (paths.clear(X, Z, x, z) ? 0 : 7) - Math.hypot(X - this.x, Z - this.z) * 0.25; if (s > top) { top = s; best = o; } }
    this.part(); this.leave(); this.drop(); pose.act = null; pose.grip.L = pose.grip.R = 'open'; this.job = { kind: 'flee', spot: { x: best?.[0] ?? this.x, z: best?.[1] ?? this.z, yaw: null }, left: 5 + Math.random() * 5, from: [x, z] }; this.wait = 0.05 + Math.random() * 0.22 + d * 0.006; this.there = false; this.path = best ? paths.find(this.x, this.z, best[0], best[1]) ?? [] : []; if (Math.random() < 0.4) this.say('fright'); town.shaken = 45;
  }
  // The dead are coming, from (x, z): in at their own door if that leads away from them, or else simply away.
  hide(x, z) {
    if (this.inside || this.off || this.loop || this.job?.safe) return; const D = this.door, { paths } = this.town, here = Math.hypot(this.x - x, this.z - z); if (D?.house && !D.house.down && !D.house.broken && Math.hypot(D.x - x, D.z - z) > Math.min(7, here) && Math.hypot(D.x - this.x, D.z - this.z) < 70 && paths.within(D.x, D.z)) { this.part(); this.drop(); this.pose.act = null; this.awe = Math.min(this.awe, 0); this.wait = 0; this.fear = 1; if (!this.take('home')) return; this.job.safe = true; this.job.fast = 3.8; this.job.left = 35 + Math.random() * 40; if (Math.random() < 0.3) this.say('fright'); } else if (this.job?.kind !== 'flee' || this.there || Math.random() < 0.15) this.scare(x, z, 1);
  }
  // Struck by one of the dead: knocked back, and after a few blows lying where they fell until somebody has driven the dead off.
  wound(k, dx, dz) {
    if (this.inside || this.fallen) return; this.hp = (this.hp ?? 1) - k * 1.6; this.folk.horde.voices.play('hit', 0.8, 1, { x: this.x, y: this.y + 1, z: this.z }); if (this.hp > 0) { this.vx += dx * 2.4; this.vz += dz * 2.4; this.hide(this.x - dx * 2, this.z - dz * 2); return; }
    this.part(); this.leave(); this.drop(); const { pose } = this, rec = pose.recorded = new Recorded(this.folk.horde.lib, 0), back = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) < 0; pose.act = null; this.path = []; this.fallen = { t: 0, left: 16 + Math.random() * 14, up: false }; rec.play(back ? 'my_fall_back' : 'my_fall_face', { rate: 1.1 }); this.loop = (dt, far) => this.lying(dt, far, back);
  }
  lying(dt, far, back) {
    const { fallen: F, pose, folk } = this, rec = pose.recorded; if (this.off) { pose.recorded = this.loop = this.fallen = null; this.hp = 0.5; return; } F.t += dt; rec.k = F.up && rec.done ? rec.k - dt * 3 : Math.min(1, rec.k + dt * 8); rec.step(dt); const s = Math.sin(this.yaw), c = Math.cos(this.yaw), L = pose.B.leg; this.x += (s * rec.ahead + c * rec.side) * L; this.z += (c * rec.ahead - s * rec.side) * L; const lies = !F.up || rec.part < 0.5; rec.plant += ((lies ? 0 : 1) - rec.plant) * ease(dt, 7); rec.settle(folk.ground, this.x, this.z, lies, dt);
    if (!F.up && F.t > F.left) { if (folk.horde.close_(this.x, this.z, 12)) F.left += 4; else { F.up = true; rec.play(back ? 'my_rise_back' : 'my_rise', { rate: 1, over: 0.4 }); } } if (F.up && rec.k <= 0) { pose.recorded = this.loop = this.fallen = null; this.hp = 0.6; this.job = null; this.wait = 0.5; } this.speed = 0; this.y = folk.ground(this.x, this.z); this.show(dt, far, this.y);
  }
  // A roof is burning, and somebody has to do something: with a bucket to the
  // flames, back to the well, and again until it is out.
  douse(f, powers) { const { paths } = this.town, a = Math.random() * 6.283; let best = null, near = 1e9; for (let i = 0; i < 10; i++) { const q = a + i * 0.628, o = paths.near(f.x + Math.sin(q) * 5.4, f.z + Math.cos(q) * 5.4); if (!o) continue; const d = Math.hypot(o[0] - f.x, o[1] - f.z), e = d * 1.5 + Math.hypot(o[0] - this.x, o[1] - this.z) * 0.6; if (d > 2.4 && e < near) { near = e; best = o; } } if (!best || Math.hypot(best[0] - f.x, best[1] - f.z) > 10) return; this.part(); this.pose.act = null; this.awe = Math.min(this.awe, 0); this.wait = 0; this.start({ kind: 'quench', J: { carry: 'bucket' }, spot: { x: best[0], z: best[1], yaw: Math.atan2(f.x - best[0], f.z - best[1]) }, left: 1.5, fast: 3.3, f, powers, by: best }); if (Math.random() < 0.6) this.say('fire'); }
  // Something wonderful at (x, z), but a good way off: stop and stare.
  marvel(x, z) { if (this.busy || this.awe > -9 || this.fear > 0.2) return; this.awe = 3 + Math.random() * 4; this.gaze = [x, z]; if (this.pose.stand !== 'sit' && Math.random() < 0.35 && !this.it.tools.length) this.pose.play('cheer', { legs: true, from: 0.2, fade: 0.4, out: 0.5 }); if (Math.random() < 0.5) this.say('awe'); }
  // Lets go of whoever they were with.
  part() { const { aside, duet, link } = this; if (aside) { this.aside = null; if (aside.with.aside?.with === this) aside.with.aside = null; } if (duet) this.town.undo(duet, true); if (link) { this.link = null; this.pose.carry = null; const o = link.with; if (o.link?.with === this) { o.link = null; o.pose.carry = null; if (o.job?.kind === 'court' || o.job?.kind === 'beside') { o.leave(); o.wait = 0.5; } } } if (this.job?.game) this.job.game.left = 0; }
  // Pushed off their feet by wind, water or gravity.
  shove(vx, vy, vz) { if (this.inside) return; this.vx += vx; this.vy += vy; this.vz += vz; if (this.vy > 1.2 || Math.hypot(this.vx, this.vz) > 4.5) { if (!this.off) this.part(); this.off = true; } }

  update(dt, me, far) {
    const { folk, pose, town } = this, { map } = folk, land = map.land, slow = folk.pace(this.x, this.z); dt *= slow; if (dt < 1e-4) return; if (this.inside) { if (!this.job || (this.job.left -= dt) < 0) { if (this.job && ((town.hour === 'night' && Math.random() < 0.9) || folk.horde?.close_(this.door.x, this.door.z, 22))) this.job.left = town.hour === 'night' ? 40 : 9; else this.emerge(); } else if (this.door.house.down) this.emerge(); return; } if (this.loop) return this.loop(dt, far); const h = land.height(this.x, this.z);
    // --- the wind leans on them; a hard gust carries them off -----------------
    map.wind.at(this.x, this.z, this.wind, 1.2); const blow = Math.hypot(this.wind[0], this.wind[2]); if (blow > 9 && !this.off) { const k = (blow - 9) * 0.55 * dt; this.vx += this.wind[0] / blow * k * 6; this.vz += this.wind[2] / blow * k * 6; this.fear = Math.max(this.fear, 0.5); if (blow > 17) this.shove(this.wind[0] * 0.10, 2.2, this.wind[2] * 0.10); }
    if (this.off) return this.tumble(dt, h); if (this.duet?.on) return this.turnTogether(dt, far, h); if (this.slide) return this.stepOut(dt, far, h); const drag = Math.exp(-dt * 5); this.vx *= drag; this.vz *= drag; this.x += this.vx * dt; this.z += this.vz * dt; if (!this.job) { if ((this.wait -= dt) <= 0) this.choose(); else { this.speed *= 0.8; this.y += (h - this.y) * ease(dt, 13); return this.show(dt, far, h); } if (!this.job) return this.show(dt, far, h); }
    // --- what they are doing --------------------------------------------------
    const { job } = this; let want = 0, face = null, look = null; this.fear = Math.max(0, this.fear - dt * 0.08); this.awe -= dt; this.shy -= dt; const run = job.kind === 'flee', dm = Math.hypot(me.x - this.x, me.z - this.z);
    if (this.aside) { const o = this.aside.with; face = Math.atan2(o.x - this.x, o.z - this.z); look = [o.x, o.z]; }
    else if (this.wait > 0) { this.wait -= dt; if (run) face = Math.atan2(job.from[0] - this.x, job.from[1] - this.z); }
    else if (this.awe > 0 && !run && pose.stand !== 'sit') { face = Math.atan2(this.gaze[0] - this.x, this.gaze[1] - this.z); look = this.gaze; }
    else if (job.kind === 'beside') { const go = this.beside(dt); if (!this.job) return; if (go) [want, face] = go; }
    else if (job.game) { [want, face] = this.tag(dt); }
    else if (this.path.length) {
      const [px, pz] = this.path[0], dx = px - this.x, dz = pz - this.z, d = Math.hypot(dx, dz); this.late = this.path.length === 1 && d < 0.9 ? (this.late ?? 0) + dt : 0; if (d < (this.path.length > 1 ? 0.55 : 0.16) + this.speed * 0.06 || this.late > 3) { this.late = 0; this.path.shift(); if (!this.path.length) this.arrive(); if (this.inside || !this.job) return; } else { face = Math.atan2(dx, dz); want = run ? 3.9 : (job.fast ?? this.likes.pace) * (pose.carry && !this.link ? 0.88 : 1); if (this.path.length === 1 && d < 1.4) want = Math.min(want, 0.35 + d * 1.2); }
      if (this.link && job.kind === 'court') { const o = this.link.with, gap = Math.hypot(o.x - this.x, o.z - this.z); want *= clamp(2.1 - gap, 0, 1) * 0.78; }
    } else if (!this.there) this.arrive(); else { [face, look] = this.work(dt, me); if (!this.job || this.inside) return; }
    this.move(dt, want, face, me, dm);
    // --- where they look: at you if you are near, or at whoever is talking ----
    if (!look && (run || (dm < 8 && job.kind !== 'chop' && job.kind !== 'hammer' && job.kind !== 'saw') || dm < 3)) look = run && !this.path.length ? job.from : [me.x, me.z]; this.watch(dt, look, dm); if (dm < 7 && this.shy < 0 && this.fear < 0.1 && !run && !this.duet && Math.hypot(me.vx ?? 0, me.vz ?? 0) < 4.5) { this.shy = 70 + Math.random() * 60; if (job.J?.clip === undefined || job.kind === 'sit' || this.path.length) { this.greet(); } this.say('magus'); if (this.who === 'child' && Math.random() < 0.5 && !this.busy) this.start({ kind: 'tail', spot: { x: this.x, z: this.z, yaw: null }, left: 16 + Math.random() * 14 }); }
    this.y += (h - this.y) * ease(dt, 13); this.show(dt, far, h); if (this.there && !this.aside && pose.stand !== 'idle') this.labour(dt, dm);
  }
  // At the job itself: which way they face, and what they do from moment to moment.
  work(dt) {
    const { job, town, pose } = this, s = job.spot, J = job.J ?? {}; job.left -= dt; this.beat -= dt; let face = s.yaw ?? null, look = null;
    switch (job.kind) {
      case 'flee': face = Math.atan2(job.from[0] - this.x, job.from[1] - this.z); pose.stand = this.fear > 0.35 ? 'cower' : 'idle'; if (job.left <= 0) { const lost = this.door.house.down || this.door.house.broken; pose.stand = 'idle'; if (lost && !this.wept) { this.wept = true; this.take('weep'); this.say('loss'); return [face, null]; } } break;
      case 'chat': { const G = s.group, talks = G.now === this; if (G.n < 2) pose.stand = 'idle'; else if (!pose.act) pose.stand = talks ? 'talk' : 'listen'; look = talks || !G.now ? s.toward : [G.now.x, G.now.z]; if (G.alone > 9) job.left = 0; break; }
      case 'keep': { const c = s.stall.find((o) => o.taken?.there)?.taken; if (c) { look = [c.x, c.z]; if (this.beat < 0) { this.beat = 3 + Math.random() * 3; pose.stand = any(['deal', 'talk', 'listen']); } } else if (this.beat < 0) { this.beat = 5 + Math.random() * 7; pose.stand = any(['hawk', 'hawk', 'idle', 'slice', 'rest']); if (pose.stand === 'hawk') this.say('sell'); } break; }
      case 'shop': { const m = s.keeper?.taken; if (m?.there) { look = [m.x, m.z]; if (this.beat < 0) { this.beat = 3 + Math.random() * 3; pose.stand = any(['deal', 'talk', 'listen']); if (Math.random() < 0.4) this.say('buy'); } } else { pose.stand = 'idle'; job.left -= dt * 2; } break; }
      case 'watch': { const M = town.music; if (!M) { job.left = 0; break; } face = Math.atan2(M.x - this.x, M.z - this.z); look = [M.x, M.z]; if (this.beat < 0) { this.beat = 5 + Math.random() * 6; if (this.who === 'child') pose.stand = any(['caper', 'caper', 'idle', 'ape']); else { pose.stand = any(['idle', 'listen', 'idle']); if (Math.random() < 0.4) pose.play('cheer', { legs: true, fade: 0.4, out: 0.5 }); if (Math.random() < 0.3) this.say('music'); } } break; }
      case 'fiddle': case 'drum': if (job.kind === 'fiddle' && town.music?.by !== this) town.music = { by: this, x: this.x, z: this.z }; break;
      case 'court': return this.woo(dt);
      case 'duet': face = this.duet ? this.duet.yaw + this.duet.facing[this.duet.a === this ? 0 : 1] : null; if (!this.duet || job.left < 0) { if (this.duet) town.undo(this.duet); this.leave(); this.wait = 0.4; return [null, null]; } if (this.duet && Math.abs(turn((face ?? 0) - this.yaw)) < 0.35 && this.speed < 0.12) town.ready(this.duet, this); return [face, null];
      case 'quench': {
        const { f, powers } = job; look = [f.x, f.z]; if (job.empty) { if (job.left < 0) { if (f.out || !powers.blazes.includes(f)) { job.left = 0; break; } job.empty = false; this.folk.people.give(this.it, 'bucket'); this.pose.carry = 'bucket'; job.spot = { x: job.by[0], z: job.by[1], yaw: Math.atan2(f.x - job.by[0], f.z - job.by[1]) }; this.path = town.paths.find(this.x, this.z, ...job.by) ?? []; this.there = false; job.left = 1.5; } return [null, null]; }
        if (!job.thrown) { job.thrown = true; pose.carry = null; pose.play('strew', { rate: 1.7, fade: 0.1, out: 0.3 }); this.beat = 0.35; } else if (this.beat < 0 && !job.empty) {
          const { bits } = this.folk.map, dx = f.x - this.x, dy = f.y - this.y - 1.1, dz = f.z - this.z, l = Math.hypot(dx, dz) || 1, t = l / 7.5; for (let i = 0; i < 3; i++) bits.toss(KIND.spray, 60, { x: this.x + dx / l * 0.5, y: this.y + 1.2, z: this.z + dz / l * 0.5, spread: 0.16, vx: dx / l * (7 + i * 0.5), vy: Math.max(1.5, dy / t + 4.6 * t), vz: dz / l * (7 + i * 0.5), wild: 0.6, life: 1.4 }); f.soaked = (f.soaked ?? 0) + 1; if (f.soaked >= 4 && !f.out) { f.out = true; powers.hiss(f.x, f.y + 0.3, f.z, 1.4); this.pose.play('cheer', { legs: true, fade: 0.3, out: 0.5 }); this.say('saved'); this.fear = 0; } else powers.hiss(f.x, f.y + 0.2, f.z, 0.4);
          const far = (q) => Math.hypot(q.x - this.x, q.z - this.z), w = [...(town.spots.well ?? []), ...(town.spots.brook ?? []), this.door].reduce((a, b) => (far(b) < far(a) ? b : a)), o = town.paths.near(w.x, w.z) ?? [this.x, this.z]; job.empty = true; job.thrown = false; if (f.out) { this.drop(); this.leave(); this.wait = 1.6; return [face, look]; } this.path = town.paths.find(this.x, this.z, ...o) ?? []; this.there = false; job.left = 0.8; } return [s.yaw ?? null, look]; }
      case 'tail': { const me = town.folk_.me, d = Math.hypot(me.x - this.x, me.z - this.z); face = Math.atan2(me.x - this.x, me.z - this.z); if (d > 3.4 && this.beat < 0) { this.beat = 0.6; const o = town.paths.near(me.x - Math.sin(face) * 2.2, me.z - Math.cos(face) * 2.2); if (o && town.paths.within(me.x, me.z, 2)) { this.path = town.paths.find(this.x, this.z, ...o) ?? []; this.there = false; job.fast = clamp(d * 0.6, 1.4, 3.3); } } else if (this.beat < -2) { this.beat = 1.5; pose.stand = any(['idle', 'caper', 'wingless']) === 'caper' ? 'caper' : 'idle'; } break; }
      case 'solo': if (job.next?.length && job.left < 0) { const n = job.next.shift(); job.left = n[1]; if (n[0] === 'run') { const o = town.roam(this, 12); this.path = town.paths.find(this.x, this.z, o.x, o.z) ?? []; this.there = false; job.fast = 2.9; if (!pose.act) pose.play('wings', { hold: 1, fade: 0.3 }); if (Math.random() < 0.4) this.say('play'); } else { pose.release(); pose.stand = n[0]; } } else if (!job.next?.length && job.left < 0) pose.release(); break;
    }
    if (J.back && !job.back && job.left < 0) { this.leave(); job.back = true; job.spot = { ...this.door, taken: undefined }; this.job = job; this.folk.people.give(this.it, J.carry); pose.carry = J.carry; pose.grip.R = pose.grip.L = 'fist'; pose.stand = 'idle'; this.path = town.paths.find(this.x, this.z, this.door.x, this.door.z) ?? []; this.there = false; return [null, null]; }
    if (job.left <= 0 && !this.path.length && !job.next?.length) { if (job.back && Math.random() < 0.5) { this.take('home'); return [null, null]; } this.drop(); this.leave(); this.wait = 0.5 + Math.random(); } return [face, look];
  }
  // Walking out with somebody: a turn round the lanes, a pause, a kiss if nobody minds.
  woo() {
    const { job, town, link } = this; if (!link) { this.leave(); this.wait = 0.5; return [null, null]; } const o = link.with, gap = Math.hypot(o.x - this.x, o.z - this.z); if (gap > 1.2) return [Math.atan2(o.x - this.x, o.z - this.z), [o.x, o.z]];
    if (job.legs-- > 0) { const s = town.roam(this, 26); this.path = town.paths.find(this.x, this.z, s.x, s.z) ?? []; this.there = false; if (Math.random() < 0.5) this.say('love'); return [null, null]; } const b = town.free('pair'), [x, z] = [(this.x + o.x) / 2, (this.z + o.z) / 2]; this.link = o.link = null; this.pose.carry = o.pose.carry = null;
    if (b && Math.hypot(b.x - x, b.z - z) < 26 && Math.random() < 0.6) town.pair(this, o, ['bench'], b.x, b.z, b.yaw, [16, 30], b); else town.pair(this, o, ['hold', 'kiss', 'hold'], x, z, Math.random() * 6.28, [5, 8]); return [null, null];
  }
  // Hand in hand, a step to the side of the one who leads.
  beside(dt) {
    const { link, pose, town, job } = this, o = link?.with; if (!o || o.job?.kind !== 'court') { this.link = null; pose.carry = null; this.leave(); this.wait = 0.4; return; } const s = Math.sin(o.yaw), c = Math.cos(o.yaw), side = link.side; let tx = o.x + c * side * 0.64, tz = o.z - s * side * 0.64; if (!town.paths.isOpen(tx, tz)) { tx = o.x - s * 0.85; tz = o.z - c * 0.85; }
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz); if (d > 2.8) { this.beat -= dt; if (this.beat < 0 || !this.path.length) { this.beat = 0.9; this.path = town.paths.find(this.x, this.z, tx, tz) ?? []; } const p = this.path[0]; if (!p) { if ((job.lost = (job.lost ?? 0) + dt) > 6) this.part(); return [0, null]; } if (Math.hypot(p[0] - this.x, p[1] - this.z) < 0.6) this.path.shift(); return [Math.min(2.6, 1 + d * 0.3), Math.atan2(p[0] - this.x, p[1] - this.z)]; } this.path = []; const top = Math.min(2.3, o.speed + d * 2.2), step = Math.min(d, top * dt); if (d > 1e-3) { this.x += dx / d * step; this.z += dz / d * step; } const v = step / dt, far = d > 1.1; this.speed += (v - this.speed) * ease(dt, 8); if (this.speed < 0.12) this.speed = 0; this.yaw += turn((far ? Math.atan2(dx, dz) : o.speed > 0.1 ? o.yaw : Math.atan2(o.x - this.x, o.z - this.z)) - this.yaw) * ease(dt, 5); const near = Math.hypot(o.x - this.x, o.z - this.z) < 1.05 && o.speed > 0.15 && !far; pose.carry = near ? (side > 0 ? 'linkR' : 'linkL') : null; o.pose.carry = near ? (side > 0 ? 'linkL' : 'linkR') : null;
  }
  // Catch: one chases, the rest keep out of reach.
  tag(dt) {
    const { job, town, pose } = this, T = job.game, { paths } = town; this.beat -= dt; if (T.left <= 0) { this.leave(); this.path = []; this.wait = 0.4 + Math.random(); return [0, null]; } const it = T.it === this; let near = null, d = 1e9; for (const k of T.kids) if (k !== this && k.job?.game === T) { const q = Math.hypot(k.x - this.x, k.z - this.z); if ((it || k === T.it) && q < d) { d = q; near = k; } } if (!near) return [0, null];
    if (it) { if (d < 0.85 && T.safe < 0) { T.it = near; T.safe = 1.6; this.say('play'); near.path = []; this.path = []; pose.play('laugh', { from: 0.4, rate: 1.4 }); near.wait = 0.7; } else if (this.beat < 0 || !this.path.length) { this.beat = 0.45; this.path = paths.find(this.x, this.z, near.x, near.z) ?? []; } }
    else if ((d < 5 && this.beat < 0) || (!this.path.length && d < 7)) { this.beat = 0.8 + Math.random() * 0.5; let best = null, top = -1e9; for (let i = 0; i < 6; i++) { const a = Math.random() * 6.283, r = 4 + Math.random() * 7, X = this.x + Math.sin(a) * r, Z = this.z + Math.cos(a) * r; if (!paths.isOpen(X, Z) || !paths.clear(this.x, this.z, X, Z)) continue; const s = Math.hypot(X - near.x, Z - near.z) - Math.abs(turn(a - this.yaw)) * 1.2; if (s > top) { top = s; best = [X, Z]; } } if (best) this.path = [best]; }
    const p = this.path[0]; if (!p) return [0, Math.atan2(near.x - this.x, near.z - this.z)]; const dx = p[0] - this.x, dz = p[1] - this.z; if (Math.hypot(dx, dz) < 0.5) this.path.shift(); return [it ? (T.safe > 0 ? 0.4 : 3.25) : d < 6 ? 3.1 : 2.0, Math.atan2(dx, dz)];
  }
  move(dt, want, face, me, dm) {
    const by = face === null ? 0 : turn(face - this.yaw); this.spin = (this.spin ?? 0) + (clamp(by * 5, -4, 4) - (this.spin ?? 0)) * ease(dt, 12); this.yaw += this.spin * dt; want *= clamp(1.25 - Math.abs(by) * 0.9, 0.12, 1); if (want > 0 || this.job?.kind !== 'beside') { this.speed += (want - this.speed) * ease(dt, want > this.speed ? 3.5 : 7); this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt; }
    // Room for each other, and for you; but whoever is close to where they are going for long enough counts as there.
    if (this.speed > 0.2) for (const o of this.town.folk) if (o !== this && !o.inside && o !== this.link?.with && !(this.duet && o.duet === this.duet)) { const dx = this.x - o.x, dz = this.z - o.z; if (Math.abs(dx) > 0.75 || Math.abs(dz) > 0.75) continue; const d = Math.hypot(dx, dz); if (d < 0.75 && d > 1e-3) { const k = (0.75 - d) * 3 * dt; this.x += dx / d * k + dz / d * k * 0.6; this.z += dz / d * k - dx / d * k * 0.6; } } if (dm < 0.6 && dm > 1e-3) { this.x += (this.x - me.x) / dm * (0.6 - dm); this.z += (this.z - me.z) / dm * (0.6 - dm); }
  }
  watch(dt, look, dm) { const { pose } = this; let lx = 0; if (look) { lx = turn(Math.atan2(look[0] - this.x, look[1] - this.z) - this.yaw); if (Math.abs(lx) > 1.9) lx = 0; lx = clamp(lx, -1.15, 1.15); } pose.look[0] += (lx - pose.look[0]) * ease(dt, 4); pose.look[1] += ((look && dm < 8 ? -0.05 : 0) - pose.look[1]) * ease(dt, 4); }
  // The two of them in one captured movement, on one shared piece of floor.
  turnTogether(dt, far, h) {
    const D = this.duet, S = this.set, { pose } = this; if (D.a === this) this.town.lead(D, dt); if (!this.duet?.on) return this.show(dt, far, h); const k = smooth((D.t - S.t) * 1.7); this.x = S.x + (D.x - S.x) * k; this.z = S.z + (D.z - S.z) * k; this.yaw = S.yaw + turn(D.yaw - S.yaw) * k; this.speed = 0; pose.look[0] *= 0.9; pose.look[1] *= 0.9; this.y += (this.folk.ground(this.x, this.z) - this.y) * ease(dt, 13); this.show(dt, far, h);
  }
  // And each back on their own feet.
  stepOut(dt, far, h) { const S = this.slide; S.t += dt; const k = smooth(S.t * 1.7); this.x = S.x + (S.x1 - S.x) * k; this.z = S.z + (S.z1 - S.z) * k; this.yaw = S.yaw + turn(S.yaw1 - S.yaw) * k; this.speed = 0; this.y += (h - this.y) * ease(dt, 13); this.show(dt, far, h); if (k >= 1) this.slide = null; }
  // The blow at the bottom of a stroke makes chips, dust and a sound.
  labour(dt, dm) {
    const { pose, job, folk } = this; if (!job || dm > 60) return; const i = pose.B.at.handR * 3, y = pose.p[i + 1] - this.y, v = (y - this.hand[0]) / Math.max(dt, 1e-3), hit = this.hand[1] < -0.9 && v > -0.5; this.hand[0] = y; this.hand[1] = v; const { sound } = folk.stage, { bits } = folk.map, s = Math.sin(this.yaw), c = Math.cos(this.yaw), at = { x: pose.p[i] + s * 0.35, y: this.y + 0.45, z: pose.p[i + 2] + c * 0.35 };
    switch (job.kind) {
      case 'chop': if (hit) { bits.toss(KIND.splinter, 5, { ...at, spread: 0.08, vy: 1.8, wild: 1.4, life: 2 }, true); bits.toss(KIND.dust, 2, { ...at, spread: 0.1, vy: 0.3, wild: 0.3, life: 0.8 }); if (dm < 45) sound?.play(['hit1', 'hit2'], { at, gain: 0.35, rate: 0.9 + Math.random() * 0.2, reach: 14 }); if (Math.random() < 0.05) this.say('work'); } break;
      case 'hammer': if (hit && dm < 45) sound?.play('tap', { at, gain: 0.4, rate: 0.8 + Math.random() * 0.15, reach: 14 }); break;
      case 'saw': if (Math.random() < dt * 9) { at.y = this.y + 0.8; bits.toss(KIND.dust, 1, { ...at, spread: 0.06, vy: -0.2, wild: 0.15, life: 0.7 }); } if (hit && dm < 25) sound?.play(['swish1', 'swish2'], { at, gain: 0.12, rate: 0.7, reach: 9 }); break;
      case 'dig': if (hit) { bits.toss(KIND.chip, 6, { ...at, y: this.y + 0.15, spread: 0.15, vy: 1.6, wild: 0.8, life: 2 }, true); if (dm < 30) sound?.play(['hit3', 'hit4'], { at, gain: 0.12, rate: 1.2, reach: 9 }); } break;
      case 'strew': if (Math.random() < dt * 7) bits.toss(KIND.splinter, 2, { x: pose.p[i], y: pose.p[i + 1], z: pose.p[i + 2], spread: 0.05, vx: s * 1.4, vy: 0.6, vz: c * 1.4, wild: 0.5, life: 1.6 }, true); this.town.corn = { x: this.x + s * 1.6, z: this.z + c * 1.6, t: 6 }; break;
      case 'drum': if (hit && dm < 45) sound?.play(['wood1', 'hit5'], { at, gain: 0.3, rate: 0.6, reach: 16 }); break;
      case 'sweep': case 'rake': if (Math.random() < dt * 5) { at.y = this.y + 0.05; bits.toss(KIND.leaf, 1, { ...at, spread: 0.3, vx: s * 0.9, vy: 0.5, vz: c * 0.9, wild: 0.5, life: 2.2 }, true); if (Math.random() < 0.4 && dm < 30) sound?.play(['swish1', 'swish2'], { at, gain: 0.08, rate: 1.4, reach: 7 }); } break;
    }
  }
  tumble(dt, h) {
    const { pose, it, folk } = this, heavy = folk.weight(this.x, this.z, this.y); this.slide = null; this.vy -= 9.8 * heavy * dt; const air = Math.exp(-dt * (0.12 + (heavy < 0.3 ? 1.2 : 0))); this.vx *= air; this.vz *= air; this.vy *= heavy < 0.3 ? air : 1; const spin = Math.hypot(this.vx, this.vz) * 0.35 + 0.4; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; it.tilt ??= folk.quat(); const down = this.y <= h + 0.02 && this.vy <= 0; if (it.tools.length) this.drop();
    if (down) { this.y = h; if (this.vy < -3) { folk.map.bits.toss(KIND.dust, 8, { x: this.x, y: h + 0.1, z: this.z, spread: 0.4, vy: 0.5, wild: 0.8, life: 1.2 }); folk.stage.sound?.play(['cloth'], { at: this, gain: 0.5, reach: 12 }); } this.vy = 0; const f = Math.exp(-dt * 4.5); this.vx *= f; this.vz *= f; this.lie = (this.lie ?? 0) + dt; } else this.lie = 0;
    // Head over heels in the air; flat on the ground; then up again.
    const t = folk.tilt; if (!down) { t.setFromAxisAngle(folk.axis.set(this.vz, 0, -this.vx).normalize(), spin * dt); if (this.vx || this.vz) it.tilt.premultiply(t); pose.stand = 'cower'; } else if (this.lie < 1.3) { t.setFromAxisAngle(folk.axis.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), -1.45); it.tilt.slerp(t, ease(dt, 9)); } else { t.identity(); it.tilt.slerp(t, ease(dt, 3.2)); if (this.lie > 2.6) { it.tilt = null; this.off = false; this.lie = 0; pose.stand = 'idle'; this.scare(this.x - this.vx - Math.sin(this.yaw), this.z - this.vz - Math.cos(this.yaw), 0.8); } }
    this.speed = 0; this.show(dt, 0, h, down ? -0.72 * (1 - Math.abs(it.tilt?.w ?? 1)) / 0.25 : 0);
  }
  show(dt, far, h, sink = 0) {
    const { pose, folk } = this; pose.x = this.x; pose.y = this.y + Math.max(-0.72, sink); pose.z = this.z; pose.yaw = this.yaw; pose.speed = this.speed; this.late = (this.late ?? 0) + dt; if (far && (folk.tick + Math.floor(this.seed)) % far) return; pose.update(Math.min(this.late, 0.25), this.off ? () => pose.y : folk.ground, this.wind); this.late = 0;
  }
  shift(dx, dz) { this.x -= dx; this.z -= dz; for (const p of this.path) { p[0] -= dx; p[1] -= dz; } const { job, slide, set } = this; if (job) { const s = job.spot; if (s && s.taken === undefined) { s.x -= dx; s.z -= dz; } if (job.from) { job.from[0] -= dx; job.from[1] -= dz; } } if (slide) { slide.x -= dx; slide.x1 -= dx; slide.z -= dz; slide.z1 -= dz; } if (set) { set.x -= dx; set.z -= dz; } if (this.duet?.a === this) { this.duet.x -= dx; this.duet.z -= dz; } if (this.gaze && this.awe > 0) this.gaze = [this.gaze[0] - dx, this.gaze[1] - dz]; }
}
