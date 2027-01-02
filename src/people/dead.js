// One of the dead. They were people of this country once, and wear its clothes, and
// they are bodies still: slow, cold and heavy. They listen far better than they see.
// How they stand, hunt, strike, seize, leap and rise again comes from The Overlook
// (src/dead/horde.js there), with its own numbers. To the magus's powers each of
// them is somebody like any other: what throws a miller throws them too.
import { Recorded } from './recorded.js';
import { KIND } from '../sim/bits.js';

export const R = Math.random, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, k) => 1 - Math.exp(-dt * k), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, range = (a, b) => a + R() * (b - a), any = (l) => l[Math.floor(R() * l.length)], len = Math.hypot;

// Which of the country's people they were, how they go about, and what they can bear.
export const KINDS = {
  walker: { hp: 1, were: ['smith', 'miller', 'maid', 'elder', 'granny'], gaits: ['shamble', 'shamble', 'drag', 'reach'], wide: [0.24, 0.46], rags: [0.50, 0.44, 0.38] },
  husk: { hp: 0.8, were: ['elder', 'granny', 'maid'], gaits: ['shamble', 'creep', 'creep', 'drag'], wide: [0.24, 0.46], rags: [0.30, 0.27, 0.25] },
  wraith: { hp: 0.7, were: ['maid', 'granny'], gaits: ['shamble', 'creep', 'shamble'], wide: [0.12, 0.26], rags: null },
  runner: { hp: 0.9, were: ['miller', 'maid'], gaits: ['creep'], wide: [0.06, 0.06], rags: [0.24, 0.22, 0.22] },
};
const BLOWS = { claw_r: { rate: 1.3, hit: 0.76, reach: 1.75, hurt: 0.15, over: 0.22 }, claw_l: { rate: 1.3, hit: 0.70, reach: 1.75, hurt: 0.15, over: 0.22 }, slam: { rate: 1.1, hit: 0.76, reach: 1.7, hurt: 0.25, over: 0.25 } };
const LIES = new Set(['rise', 'rise2', 'rise_back', 'fall_face', 'fall_back', 'crawl', 'dive']), CLOSE = new Set(['hold', 'maul', 'leap', 'snatch', 'buried', 'thrown', 'broken']), GONE = new Set(['broken', 'buried']), LOW = new Set(['thrown', 'down', 'rise']);      // no feet to plant; where nothing pushes them off him; not to be touched; off their feet

export class Dead {
  constructor(horde, kind, x, z, yaw, state) {
    const { folk } = horde, { people } = folk, K = KINDS[kind], seed = R(), who = any(K.were), tint = people.head.people[who].tint; this.horde = horde; this.folk = folk; this.dead = true; this.kind = kind; this.who = who; this.seed = seed;
    // Grey skin; clothes that have lost their dye to mud and weather, hers bleached pale.
    const grey = (c, k) => { const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return c.map((v) => v + (l - v) * k); }, dye = tint.map((c, i) => { if (i === 0) return grey(c, 0.75).map((v, n) => v * [0.40, 0.41, 0.42][n]); if (i === 6 || i === 7) return grey(c, 0.7).map((v) => v * 0.55); if (!K.rags) return grey(c, 0.9).map((v, n) => 0.35 + v * [0.16, 0.155, 0.14][n]); return grey(c, 0.55).map((v, n) => v * K.rags[n] * (0.85 + 0.3 * seed)); });
    this.it = people.add(who, { dye, seed, dead: 1 }); if (!this.it) return; this.it.small = range(0.94, 1.06); this.pose = this.it.pose; const rec = this.rec = this.pose.recorded = new Recorded(horde.lib, 1); rec.seed = seed; rec.wide = range(...K.wide); this.pose.grip.L = this.pose.grip.R = 'claw';
    Object.assign(this, { x, z, y: folk.ground(x, z), yaw, vx: 0, vy: 0, vz: 0, sink: 0, t: 0, near: 99, d: 99, hp: K.hp, wet: 0, heat: 0, blow: null, rest: 0, goalX: x, goalZ: z, spin: 0, stuck: 0, side: R() < 0.5 ? 1 : -1, dodge: 0, hush: range(1, 6), lost: 0, lair: [x, z], gone: 0, char: 0, lit: false, burn: 0, bite: 1, plant: 1, wind: [0, 0, 0], path: [], job: null, inside: false, limbo: false, loop: null, fear: 0, awe: -99, wait: 0, late: 0, nap: 0, prey: null, look: 0, nod: 0 }); this.gait = any(K.gaits); this.set(state);
  }

  // --- what the powers ask of anybody they take hold of -----------------------------
  get off() { return this.state === 'thrown'; }
  set off(v) { if (v && this.state !== 'thrown' && !GONE.has(this.state)) this.fly(R() < 0.5); }
  part() {} drop() {} leave() {} marvel() {} greet() {} say() { return null; } douse() {} hide() {}
  scare(x, z) { if (GONE.has(this.state) || LOW.has(this.state)) return; this.goalX = x; this.goalZ = z; this.heat = 1; this.set('hunt'); }
  // Struck by air, water, stone or fire: a shove, or off the feet.
  shove(vx, vy, vz) {
    const { horde } = this, v = len(vx, vz), k = Math.max(0, (v - 1.2) / 4.2) + Math.max(0, vy) / 6 + Math.max(0, -vy) / 5; if (GONE.has(this.state)) { if (k > 1.6 && this.state === 'buried') this.emerge(); return; }
    if (k < 0.35) { this.vx += vx; this.vz += vz; if (this.state === 'thrown') this.vy += vy; return; } if (horde.iced(this)) return this.shatter(vx, vz);
    this.hp -= Math.min(1, k * (vy < -4 ? 0.3 : 0.2)) * 0.85; this.heat = 1; this.blow = null; this.lit &&= !(this.wet > 0.5); if (horde.fate?.holder === this) horde.fate.free(true); const ahead = (vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw)) / (v || 1);
    if (LOW.has(this.state)) { this.vx += vx; this.vz += vz; this.vy += vy; if (this.state !== 'thrown' && this.vy > 1.2) this.fly(ahead < 0.15); return; }
    if (k > 1.05 || this.hp <= 0) { this.vx = vx; this.vz = vz; this.vy = vy < 0 ? 0.4 : Math.max(vy, Math.min(6.5, 1.2 + k * 1.5)); this.fly(ahead < 0.15); } else { this.vx = vx * 0.5; this.vz = vz * 0.5; this.set('reel'); this.play(R() < 0.5 ? 'stagger' : 'topple', { rate: 1.2, over: 0.15, again: true }); } this.say_('hit');
  }
  fly(back) { const { horde } = this; if (horde.fate?.holder === this) horde.fate.free(true); this.blow = null; this.back = back; this.set('thrown'); this.play(back ? 'fall_back' : 'fall_face', { rate: 1.15, over: 0.16, again: true }); this.twirl = range(-1.4, 1.4); }
  // One in ice breaks to pieces.
  shatter(vx = 0, vz = 0) { const { map, stage } = this.folk, at = { x: this.x, y: this.y + 1, z: this.z }; this.hp = 0; this.set('broken'); this.gone = 0.62; map.bits.toss(KIND.snow, 46, { ...at, spread: 0.4, vx: vx * 0.4, vy: 2.2, vz: vz * 0.4, wild: 2.6, life: 1.8 }); map.bits.toss(KIND.glint, 20, { ...at, spread: 0.4, vx: vx * 0.3, vy: 2.5, vz: vz * 0.3, wild: 2.4, life: 1.4 }); stage.sound?.play(['glass1', 'glass2'], { at, gain: 0.9, rate: 0.9 }); this.horde.noise.add(0.5, this.x, this.z); }

  // --- what it is at -----------------------------------------------------------------
  say_(what) { this.horde.say(this, what); }
  play(clip, o) { this.rec.play(clip, o); this.clip = clip; }
  set(state) {
    const { kind, horde } = this, quick = kind === 'runner'; this.state = state; this.t = 0;
    switch (state) {
      case 'still': this.play(quick ? 'slump' : kind === 'wraith' ? any(['slump', 'sway', 'sway']) : any(['slump', 'slump', 'loom', 'prowl', 'sway']), { at: R(), rate: quick ? 0.25 : range(0.7, 1), over: 0.7 }); break;
      case 'sleep': this.lies = R() < 0.45 ? any(['rise', 'rise_back']) : null; this.play(this.lies ?? 'slump', { at: this.lies ? 0 : R(), rate: this.lies ? 0 : 0.18, over: 0.7 }); break;      // lies as it fell, or stands hunched with its head down
      case 'roam': case 'home': this.play(this.gait === 'reach' ? 'shamble' : this.gait, { at: R(), rate: range(0.85, 1.1), over: 0.6 }); break;
      case 'notice': this.say_('notice'); this.play('loom', { at: R(), rate: 1.3, over: 0.4 }); this.rec.twitch = 1; break;
      case 'hunt': this.pace(true); break;
      case 'flee': this.play(quick ? 'sprint' : 'stumble', { rate: 1.45, over: 0.25 }); this.say_('attack'); break;
      case 'howl': this.play('howl', { rate: 0.55, over: 0.35, again: true }); break;
      case 'buried': this.play('rise', { at: 0 }); this.sink = -0.62; break;
      case 'rise': { const as = this.lies ?? (this.back ? 'rise_back' : R() < 0.5 ? 'rise' : 'rise2'); this.lies = null; this.play(as, { rate: range(1.15, 1.5) * (quick ? 1.5 : 1), over: 0.25, again: true }); this.say_('rise'); break; }
      case 'down': this.rest = range(0.7, 2.6) * (quick ? 0.5 : 1); break;
      case 'broken': horde.tally++; this.say_('break'); this.lit = false; break;
    }
  }
  wake() { this.heat = Math.max(this.heat, 0.4); this.set(this.lies ? 'rise' : 'notice'); }
  emerge() { this.back = false; this.dug = 2.2; this.set('rise'); this.play('rise', { rate: range(1.2, 1.6), over: 0.1, again: true }); this.kick(22, 0.2); this.say_('dig'); }
  // Snow or earth thrown up where it is.
  kick(n, high = 0.1) { const { map } = this.folk, cold = map.land.winter(this.x, this.z) > 0.5; map.bits.toss(cold ? KIND.snow : KIND.dust, n, { x: this.x, y: this.y + high, z: this.z, spread: 0.45, vx: this.vx * 0.2, vy: 0.9, vz: this.vz * 0.2, wild: 1.1, life: 1.3 }); }
  // How it walks: on one that is far off it only comes; near, it reaches out; the quick ones run.
  pace(first) {
    const { kind, d, heat: hot, horde } = this; let clip = this.gait, rate = 1.25, over = 0.45; if (kind === 'runner') { clip = d < 2 ? (this.rest > 0 ? 'prowl' : 'reach') : hot > 0.25 || d < 16 ? 'sprint' : 'creep'; rate = clip === 'sprint' ? 1.16 : 1.3; over = 0.3; } else if (d < 3.4) { const chase = horde.pace > 0.7 && d > 1.3; clip = chase ? 'stumble' : 'reach'; rate = chase ? 1.15 + 0.35 * hot : 1.7; } else if (d < 11 && hot > 0.3 && this.gait !== 'reach') { clip = 'stumble'; rate = 1.12 + 0.22 * hot; }
    if (this.wet > 0.2) rate *= 1 - 0.3 * this.wet; rate *= 1 - 0.18 * horde.drowsy(this); if (this.deep > 0.3) { clip = clip === 'sprint' ? 'stumble' : clip; rate *= 0.75; } if (clip !== this.clip || first) this.play(clip, { at: R(), rate, over }); else this.rec.rate += (rate - this.rec.rate) * 0.1;
  }
  // One step; says how much of it was possible.
  step(dx, dz) { const { x, z, folk } = this, w = len(dx, dz); if (w < 1e-6) return 1; this.x += dx; this.z += dz; this.horde.solid(this)?.push(this, 0.26); if (this.state !== 'thrown' && folk.ground(this.x, this.z) - folk.ground(x, z) > w * 1.6 + 0.35) { this.x = x; this.z = z; return 0; } return len(this.x - x, this.z - z) / w; }
  // Turns the body, and lets its feet carry it towards a place.
  go(x, z, dt, quick = 1.6) {
    const { rec } = this; [x, z] = this.horde.round(this, x, z, dt); let a = Math.atan2(x - this.x, z - this.z); if (this.dodge > 0) { this.dodge -= dt; a += this.side * 1.15; } const by = turn(a - this.yaw); this.spin += (clamp(by * 1.8, -1, 1) * quick - this.spin) * Math.min(1, dt * 5); this.yaw = turn(this.yaw + this.spin * dt);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), L = this.pose.B.leg * this.it.small, k = this.step((s * rec.ahead + c * rec.side) * L, (c * rec.ahead - s * rec.side) * L); if (k < 0.45 && rec.ahead > 0.002) { this.stuck += dt; if (this.stuck > 0.35) { this.stuck = 0; this.dodge = range(0.7, 1.8); if (R() < 0.4) this.side *= -1; } } else this.stuck = Math.max(0, this.stuck - dt); return by;
  }

  // --- moment by moment ----------------------------------------------------------------
  // T is whoever it is after: where, how fast, and how high the ground is there. F is what can be done to them.
  update(dt, T, F, far) {
    const { folk, rec, horde } = this, { map } = folk, was = dt; dt *= folk.pace(this.x, this.z); if (dt < 1e-4) return; if (this.loop) return this.taken(dt, was); const h = folk.ground(this.x, this.z), dx = T.x - this.x, dz = T.z - this.z, d = this.d = len(dx, dz), to = Math.atan2(dx, dz), off = turn(to - this.yaw), { noise } = horde; this.t += dt; this.hush -= dt; rec.twitch = Math.max(0, rec.twitch - dt * 1.4); let look = 0, plant = LIES.has(this.clip) ? 0 : 1; for (const r of rec.reach) r.want = 0; rec.step(dt);
    // The wind leans on it, and a whirlwind takes it along; water slows it, fire eats it.
    if (!GONE.has(this.state)) { map.wind.at(this.x, this.z, this.wind, 1.2); const blow = len(this.wind[0], this.wind[2]); if (blow > 17 && this.state !== 'thrown') this.shove(this.wind[0] * 0.14, 2.4, this.wind[2] * 0.14); else if (blow > 9 && this.state !== 'thrown') this.step(this.wind[0] / blow * (blow - 9) * 0.12 * dt, this.wind[2] / blow * (blow - 9) * 0.12 * dt); this.deep = Math.max(0, map.land.level(this.x, this.z) - h); this.wet = this.deep > 0.35 ? 1 : Math.max(0, this.wet - dt / 14); this.burns(dt); if (horde.sun > 0.02) this.sunned(dt); }
    const sleeps = this.state === 'sleep', drowsy = horde.drowsy(this), knows = !F.over && (sleeps ? d < 1.5 + Math.min(1, noise.level) * (34 - 14 * drowsy) : d < 2.6 + Math.min(38, T.loud * 74) || horde.sees(this, T)); if (knows) { this.goalX = T.x; this.goalZ = T.z; this.lost = 0; this.heat = Math.min(1, this.heat + dt * 0.22); } else { this.lost += dt; this.heat = Math.max(0, this.heat - dt * 0.05); }
    switch (this.state) {
      case 'still': if (knows && this.t > 0.8) this.set('notice'); else if (this.t > (this.patience ??= range(5, 16))) { this.patience = null; if (d > 9) { const a = to + range(-0.9, 0.9) * (1 + drowsy), q = Math.min(Math.max(4, d - 4), range(8, 20)); this.goalX = this.x + Math.sin(a) * q; this.goalZ = this.z + Math.cos(a) * q; this.set('roam'); } } else if (d < 26) look = 1; break;
      case 'sleep': if (knows && this.t > 0.5) this.wake(); else if (drowsy < 0.5 && this.t > (this.patience ??= range(14, 60))) { this.patience = null; this.set(this.lies ? 'rise' : 'still'); } break;
      case 'home': if (this.march) { [this.goalX, this.goalZ] = this.lair; this.set('roam'); break; } this.go(...this.lair, dt, 1.4); if (len(this.lair[0] - this.x, this.lair[1] - this.z) < 1.1 || this.t > 14) this.set('sleep'); break;
      case 'flee': { const q = this.dark ?? this.lair; this.go(q[0], q[1], dt, 4); rec.twitch = 1; if (horde.sunlit(this.x, this.z) < 0.12 && this.t > 0.6) { this.lair = [this.x, this.z]; this.set('sleep'); } else if (len(q[0] - this.x, q[1] - this.z) < 0.8) this.dark = horde.shade(this.x, this.z); break; }
      case 'roam': this.go(this.goalX, this.goalZ, dt, 0.9); if (knows) this.set('notice'); else if (len(this.goalX - this.x, this.goalZ - this.z) < 1.6 || this.t > (this.march ? 90 : 26)) this.set('still'); break;
      case 'notice': look = 1; this.yaw = turn(this.yaw + off * Math.min(1, dt * 1.6)); if (this.t > (this.kind === 'runner' ? 0.55 : 0.9)) this.set('hunt'); break;
      case 'hunt': this.hunt(dt, T, F, d, off, to); look = 1; break;
      case 'blow': {
        const k = BLOWS[this.blow], at = rec.at; look = 1; if (at < k.hit) { this.yaw = turn(this.yaw + off * Math.min(1, dt * 5)); const reach = Math.min(Math.max(0, d - 1.05) * Math.min(1, dt * 3.4), dt * 2.1); this.step(Math.sin(to) * reach, Math.cos(to) * reach); const near = smooth(k.hit - 0.28, k.hit, at) * smooth(2.4, 1.2, d) * 0.7; for (const i of this.blow === 'slam' ? [0, 1] : [this.blow === 'claw_l' ? 0 : 1]) this.stretch(i, near, T.x, T.y + 1.25, T.z); this.struck_ = false; }
        else if (!this.struck_) { this.struck_ = true; if (d < k.reach && Math.abs(off) < 1.1) F.hurt(k.hurt * (this.kind === 'husk' ? 0.85 : 1), Math.sin(to), Math.cos(to), this.blow, this); else this.say_('miss'); } if (rec.done || at > k.hit + 0.75) { this.blow = null; this.rest = range(0.7, 2.1); this.set('hunt'); } break;
      }
      case 'grab': look = 1; this.yaw = turn(this.yaw + off * Math.min(1, dt * 6)); this.go(T.x, T.z, dt, 3); for (const i of [0, 1]) { const q = i ? -0.16 : 0.16; this.stretch(i, smooth(0.05, 0.4, this.t), T.x + Math.cos(to) * q, T.y + 1.36, T.z - Math.sin(to) * q); } if (d < 0.95 && this.t > 0.25) { if (F.hold(this)) { this.set('hold'); this.play('reach', { rate: 1.2, over: 0.3 }); } else { this.blow = null; this.set('hunt'); } } else if (this.t > 1.25) { this.blow = null; this.rest = 1; this.say_('miss'); this.set('hunt'); } break;
      case 'hold': {
        look = 1; rec.lean += (0.22 - rec.lean) * Math.min(1, dt * 5); const k = Math.min(1, dt * 9); this.x += (T.x - Math.sin(to) * 0.62 - this.x) * k; this.z += (T.z - Math.cos(to) * 0.62 - this.z) * k; this.yaw = turn(this.yaw + off * k); for (const i of [0, 1]) { const q = i ? -0.15 : 0.15; this.stretch(i, 1, T.x + Math.cos(to) * q, T.y + 1.40 - F.sway * 0.06, T.z - Math.sin(to) * q); }
        this.bite -= dt; this.nod = -0.5 * smooth(0.35, 0, this.bite); if (this.bite < 0) { this.bite = 1.05; rec.twitch = 0.8; this.say_('bite'); F.hurt(0.085, Math.sin(to), Math.cos(to), 'bite', this); } break;
      }
      case 'crouch': look = 1; this.yaw = turn(this.yaw + off * Math.min(1, dt * 7)); this.sink += (-0.16 - this.sink) * Math.min(1, dt * 8); if (this.t > 0.42) { this.set('leap'); this.play('dive', { rate: 0.95, over: 0.14, again: true }); this.say_('leap'); const ahead = 0.5 + d * 0.05, ax = dx + T.vx * ahead, az = dz + T.vz * ahead, l = len(ax, az) || 1, v = Math.min(7.2, 3.4 + l * 0.6); this.vx = ax / l * v; this.vz = az / l * v; this.yaw = Math.atan2(ax, az); this.vy = 1.7; this.y += 0.02; } break;
      case 'leap': this.sink *= Math.exp(-dt * 6); this.vy -= 9 * dt; this.y = Math.max(h, this.y + this.vy * dt); this.step(this.vx * dt, this.vz * dt); for (const i of [0, 1]) this.stretch(i, 0.8, T.x, T.y + 1, T.z); if (d < 1 && this.y - h < 1.2 && F.fell(this, Math.sin(to), Math.cos(to))) { this.set('maul'); this.play('crawl', { rate: 0.5, at: 0.55, over: 0.25 }); } else if (this.t > 0.74) { this.blow = null; this.back = false; this.vx *= 0.4; this.vz *= 0.4; this.set('thrown'); this.play('fall_face', { at: 0.35, over: 0.2, again: true }); this.twirl = 0; } break;
      case 'maul': {
        look = 1; const back = F.away + this.side * 1.35, k = Math.min(1, dt * 7); rec.lean += (-0.12 + 0.26 * smooth(0.35, 0, this.bite) - rec.lean) * Math.min(1, dt * 8); this.sink += (0.06 - this.sink) * Math.min(1, dt * 5); plant = 0; this.x += (F.chest[0] - Math.sin(back) * 0.74 - this.x) * k; this.z += (F.chest[2] - Math.cos(back) * 0.74 - this.z) * k; this.yaw = turn(this.yaw + turn(back - this.yaw) * k);
        for (const i of [0, 1]) { const q = i ? -0.12 : 0.12; this.stretch(i, 0.75, F.chest[0] + Math.cos(this.yaw) * q, F.chest[1] + 0.10 + Math.max(0, Math.sin(horde.t * 7 + i * 3)) * 0.42, F.chest[2] - Math.sin(this.yaw) * q); } this.bite -= dt; if (this.bite < 0) { this.bite = 0.85; rec.twitch = 0.6; this.say_('bite'); F.hurt(0.085, Math.sin(to), Math.cos(to), 'maul', this); } break;
      }
      case 'snatch': { plant = 0; this.stretch(0, 1, T.x, T.y + 0.16, T.z); this.sink += (-0.42 - this.sink) * Math.min(1, dt * 3); this.yaw = turn(this.yaw + off * Math.min(1, dt * 6)); const k = (d - 0.78) / Math.max(d, 0.01) * Math.min(1, dt * 5); this.x += dx * k; this.z += dz * k; this.bite -= dt; if (this.bite < 0) { this.bite = 1.3; this.say_('bite'); F.hurt(0.05, Math.sin(to), Math.cos(to), 'leg', this); this.kick(5); } if (d > 2) { F.free(false); this.set('rise'); } break; }
      case 'reel': this.step(this.vx * dt, this.vz * dt); this.vx *= Math.exp(-dt * 4); this.vz *= Math.exp(-dt * 4); if (rec.done) { this.rest = 0.3; this.set('hunt'); } break;
      case 'thrown': plant = 0; this.tumble(dt, h); break;
      case 'down': plant = 0; this.vx = this.vz = 0; if (this.hp <= 0) this.set('broken'); else if (this.t > this.rest) this.set('rise'); break;
      case 'rise': this.sink += (0 - this.sink) * Math.min(1, dt * (this.sink < -0.3 ? 1.5 : 3)); if (this.dug > 0) { this.dug -= dt; if (R() < dt * 16) this.kick(5); } if (rec.done) { this.sink = 0; this.rest = 0.2; this.set(d < 40 ? 'hunt' : 'still'); } break;
      case 'buried': plant = 0; if (!F.over && d < 1 && this.kind === 'husk' && !F.busy && len(T.vx, T.vz) > 0.2 && R() < 0.5) { this.sink = -0.55; this.play('crawl', { rate: 0.3 }); this.say_('rise'); this.kick(14); if (F.snatch(this)) this.set('snatch'); else this.emerge(); } else if (d < (this.trap ??= range(2.6, 6.5)) || (noise.level > 0.8 && d < 9 && R() < dt)) this.emerge(); break;
      case 'howl': look = 1; this.yaw = turn(this.yaw + off * Math.min(1, dt * 4)); rec.twitch = 0.5; if (!this.cried && this.t > 0.5) { this.cried = true; this.say_('howl'); F.howl(d); horde.call(this, T); } if (this.t > 2.4) { this.cried = false; this.voice = horde.t; this.set('hunt'); } break;
      case 'broken': plant = 0; this.y += (h - this.y) * ease(dt, 6); this.gone += dt * 0.42; this.sink -= dt * 0.05; folk.people.wear(this.it, { gone: this.gone, char: this.char }); if (this.gone >= 1) { this.gone = 2; return; } break;
    }
    if (this.hush < 0 && !GONE.has(this.state)) { this.hush = this.state === 'hunt' ? range(3, 7) : range(6, 15); if (this.near < 34) this.say_(this.kind === 'wraith' ? 'whisper' : this.state === 'hunt' ? 'rasp' : 'moan'); }
    // Its head turns to whoever it is after; its hands hang like claws, or reach.
    const up = Math.atan2(T.y + 1.5 - (this.y + this.sink + 1.45), Math.max(0.8, d)), P = this.pose; P.look[0] += (clamp(off, -1.2, 1.2) * look * smooth(2.4, 1.6, Math.abs(off)) - P.look[0]) * Math.min(1, dt * 4); if (this.state !== 'howl' && this.state !== 'hold') this.nod += (Math.max(-0.2, up + (d < 14 ? 0.3 : 0.1)) - this.nod) * Math.min(1, dt * 3); P.look[1] += (this.nod * look - P.look[1]) * Math.min(1, dt * 6);
    for (let i = 0; i < 2; i++) { const r = rec.reach[i]; r.k += (r.want - r.k) * Math.min(1, dt * 11); P.grip[i ? 'R' : 'L'] = this.state === 'hold' || this.state === 'snatch' ? 'fist' : r.want || (this.state === 'hunt' && d < 5) ? 'open' : 'claw'; } if (this.state !== 'hold' && this.state !== 'maul') rec.lean += ((this.kind === 'wraith' ? 0.12 : this.kind === 'walker' ? 0.15 + 0.12 * this.seed + (this.state === 'hunt' ? 0.06 : 0) : this.state === 'hunt' ? 0.10 : 0) - rec.lean) * Math.min(1, dt * 3);
    if (!CLOSE.has(this.state)) { horde.apart(this); if (d < 0.62 && d > 0.01) { const k = Math.min(1, dt * 9) * (0.62 - d) / d; this.step(-dx * k, -dz * k); } }
    if (this.state !== 'thrown' && this.state !== 'leap' && this.state !== 'broken') this.y += (folk.ground(this.x, this.z) - this.y) * ease(dt, 13); this.show(dt, plant, far);
  }
  stretch(i, want, x, y, z) { const r = this.rec.reach[i]; r.want = want; r.x = x; r.y = y; r.z = z; }
  // It knows where he is, and comes.
  hunt(dt, T, F, d, off, to) {
    const { horde, rec, kind } = this, quick = kind === 'runner', { t } = horde; this.rest = Math.max(0, this.rest - dt); if (F.over) { if (d < 1.2) { rec.lean += (0.3 - rec.lean) * Math.min(1, dt * 2); if (this.clip !== 'crawl') this.play('crawl', { rate: 0.4, over: 0.6 }); } else { this.pace(); this.go(T.x, T.z, dt, 1); } return; } if (this.lost > 9) return this.set(horde.drowsy(this) > 0.5 ? 'home' : 'roam');
    if (kind === 'wraith' && F.me && d > 5 && d < 16 && t - (this.voice ?? -99) > 22 && this.t > 2.5 && Math.abs(off) < 0.6) return this.set('howl');      // she stops, and screams the others to her
    if ((this.rest > 0 || horde.busy(T) >= (horde.alarm > 0.7 ? 3 : 2)) && d < 3.5) {      // waits its turn, circling, hands out
      if (this.clip !== 'reach' && this.clip !== 'prowl') this.play(d < 2.2 ? 'prowl' : 'reach', { rate: 1.1, over: 0.5 }); const a = to + this.side * (d < 2.1 ? 2.3 : 1.25), q = Math.max(0.25, rec.ahead / Math.max(dt, 1e-3)) * dt * 0.8; this.yaw = turn(this.yaw + off * Math.min(1, dt * 3)); if (this.step(Math.sin(a) * q, Math.cos(a) * q) < 0.4) this.side *= -1; return;
    }
    this.pace(); this.go(this.goalX, this.goalZ, dt, quick ? 3.2 : d < 6 ? 2.6 : 1.7); if (this.lost > 1.5 && len(this.goalX - this.x, this.goalZ - this.z) < 1.5) return this.set('still'); if (d > 6 || Math.abs(off) > 0.55 || F.down || Math.abs(T.y - this.y) > 1.1) return;
    if (F.me && d > 2.7 && d < 5.6 && (quick || this.heat > 0.8) && !F.busy && R() < dt * (quick ? 2.6 : 0.34)) { this.blow = 'leap'; this.set('crouch'); this.say_('attack'); return; }
    if (d < 1.75) { const r = R(); this.say_('attack'); if (r < 0.26 && !F.busy) { this.blow = 'grab'; this.set('grab'); } else { this.blow = r < 0.44 ? 'slam' : r < 0.72 ? 'claw_l' : 'claw_r'; const k = BLOWS[this.blow]; this.set('blow'); this.play(this.blow, { rate: k.rate, over: k.over, again: true }); } }
  }
  // Thrown, lifted or carried: what weight there is brings it down again.
  tumble(dt, h) {
    const { folk, rec } = this, heavy = folk.weight(this.x, this.z, this.y), light = heavy < 0.3; this.vy -= 10.5 * heavy * dt; if (light) { const air = Math.exp(-dt * 1.3); this.vx *= air; this.vy *= air; this.vz *= air; } this.y += this.vy * dt; const v = len(this.vx, this.vz), k = this.step(this.vx * dt, this.vz * dt); if (k < 0.4 && v > 3.2) { this.hp -= 0.16 * Math.min(3, v / 5); this.vx *= -0.2; this.vz *= -0.2; this.say_('thud'); }
    const down = this.y <= h && this.vy <= 0; if (!down) { this.yaw += this.twirl * dt * (light ? 0.5 : 1); if (rec.part > 0.7 && this.y > h + 0.5) rec.rate = 0; else rec.rate = 1.15; return; }
    rec.rate = 1.15; if (this.vy < -2) { this.say_('thud'); this.kick(Math.min(14, 4 - this.vy * 2)); this.hp -= Math.max(0, -this.vy - 5) * 0.07; if (this.deep > 0.3) this.folk.map.splash?.(this.x, h + this.deep, this.z, 1.5); } this.y = h; this.vy = 0; const f = Math.exp(-dt * 4.5); this.vx *= f; this.vz *= f; if (rec.done && v < 0.5) this.set(this.hp <= 0 ? 'broken' : 'down');
  }
  // It catches, runs on burning, and falls to coal. Water puts it out.
  burns(dt) {
    const { folk, horde, rec } = this, { map } = folk; if ((this.smell = (this.smell ?? R()) - dt) < 0) { this.smell = 0.25; const hot = !this.lit && this.wet < 0.5 && map.powers.burning(this.x, this.z, 1.3).some((f) => Math.abs(f.y - this.y - 0.9) < 2.2); this.warm = hot ? (this.warm ?? 0) + 0.25 : 0; if (this.warm > 0.5) this.lit = true; } if (!this.lit) return;
    if (this.wet > 0.55 || map.wind.rain.value > 0.6) { this.lit = false; map.powers.hiss(this.x, this.y + 1, this.z, 1.2); return; } this.char = Math.min(1, this.char + dt * 0.22); this.hp -= dt * 0.115; this.heat = 1; rec.twitch = 1; folk.people.wear(this.it, { char: this.char }); const low = LOW.has(this.state), high = low ? 0.2 : 0.5 + R() * 1.1; if (R() < dt * 26) map.bits.toss(KIND.flame, 2, { x: this.x, y: this.y + high, z: this.z, spread: 0.22, vy: 1.1, wild: 0.5, life: 0.5 }); if (R() < dt * 7) map.bits.toss(KIND.smoke, 1, { x: this.x, y: this.y + 1.7, z: this.z, spread: 0.2, vy: 1, wild: 0.3, life: 2.2 }); if (R() < dt * 0.5) this.say_('attack');
    if (this.hp <= 0 && this.state !== 'thrown') { this.vx = this.vy = this.vz = 0; this.fly(R() < 0.5); this.rec.rate = 0.9; } void horde;
  }
  // High sun does not kill what stands in the shade: the rest of them smoke, and run for the dark.
  sunned(dt) {
    const { horde, rec, folk: { map } } = this, v = horde.sunlit(this.x, this.z); if (v < 0.12) { if (this.state !== 'thrown') this.dark = [this.x, this.z]; this.burn = Math.max(0, this.burn - dt * 0.4); return; } this.burn = Math.min(1, this.burn + dt * 1.1 * v); this.hp -= dt * 0.30 * this.burn * Math.min(1, v * 1.6); rec.twitch = Math.max(rec.twitch, this.burn * 0.8); if (this.burn > 0.15 && R() < dt * 7 * this.burn) map.bits.toss(KIND.smoke, 1, { x: this.x, y: this.y + 1 + R() * 0.7, z: this.z, spread: 0.2, vy: 0.8, wild: 0.3, life: 1.6 });
    if (this.hp <= 0 && this.state !== 'thrown') { if (horde.fate?.holder === this) horde.fate.free(true); this.set('broken'); return; } if (this.burn > 0.3 && !LOW.has(this.state) && this.state !== 'flee' && this.state !== 'reel') { if (horde.fate?.holder === this) horde.fate.free(true); this.blow = null; this.dark = horde.shade(this.x, this.z); this.set('flee'); }
  }
  // In the hold of a power that moves it itself: pressed to the ground, shut in a loop of space, or going back the way it came.
  taken(dt) {
    const { rec, folk } = this; this.held_ = true; if (this.horde.fate?.holder === this) this.horde.fate.free(true); if (this.reeled) rec.step(-dt * 2); else { if (this.pose.stand === 'cower') { rec.plant *= Math.exp(-dt * 6); rec.play('crawl', { rate: 0.25, over: 0.5 }); this.clip = 'crawl'; this.hp -= dt * 0.06; } rec.step(dt); } this.loop(dt, 0); rec.settle(folk.ground, this.x, this.z, rec.plant < 0.5, dt);
  }
  show(dt, plant, far = 0) {
    const { pose, rec, folk } = this; if (this.held_) { this.held_ = false; if (!LOW.has(this.state) && !GONE.has(this.state)) this.set('hunt'); } rec.plant += (plant - rec.plant) * Math.min(1, dt * 6); rec.settle(folk.ground, this.x, this.z, !plant && this.y < folk.ground(this.x, this.z) + 0.3, dt); pose.x = this.x; pose.y = this.y + this.sink; pose.z = this.z; pose.yaw = this.yaw; pose.speed = 0; this.late += dt;
    this.it.hidden = this.state === 'buried' && this.near > 1.4; if (this.it.hidden || (far && (folk.tick + Math.floor(this.seed * 99)) % far)) return; const fell = pose.fell; pose.update(Math.min(this.late, 0.25), this.state === 'thrown' || this.state === 'leap' ? () => pose.y : folk.ground, this.wind); this.late = 0; if (pose.fell && pose.fell !== fell && this.near < 9) this.say_('step'); pose.fell = 0;
  }
  shift(dx, dz) { this.x -= dx; this.z -= dz; this.goalX -= dx; this.goalZ -= dz; this.lair = [this.lair[0] - dx, this.lair[1] - dz]; if (this.dark) this.dark = [this.dark[0] - dx, this.dark[1] - dz]; for (const p of this.path) { p[0] -= dx; p[1] -= dz; } for (const r of this.rec.reach) { r.x -= dx; r.z -= dz; } }
}
