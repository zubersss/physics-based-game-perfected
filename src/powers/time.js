// Time. He stops it, and walks about in a world that stands still. He winds it
// back, and people walk their own ways backwards while walls and trees mend.
// He lets it race. Or he lets the years run over one thing alone.
import { KIND } from '../sim/bits.js';
import { rnd, smooth, HUE } from './ways.js';

export const TIME = {
  lock: 40, rest: 'back', tap: { id: 'tap', say: 'Slow', do: 'timeSlow', clip: 'halt', hand: 'B' },
  buttons: [
    { id: 'stop', say: 'Stop', how: 'Everything stands still but you. Again, and it goes on.', do: 'timeStop', clip: 'still', hand: 'B', rate: 2.4, lead: 0.4, lit: (P) => P.stopped },
    { id: 'back', grow: 5, say: 'Back', how: 'Hold: people walk back the way they came, and what is broken mends.', do: 'timeBack', clip: 'bow', keep: 1.5, hand: 'B', rate: 1.4, lead: 0.25, least: 0.5 },
    { id: 'fast', say: 'Fast', how: 'Hold: the hours race.', do: 'timeFast', clip: 'clock', hand: 'B', rate: 1.6, least: 0.5 },
    { id: 'age', grow: 1.6, say: 'Age', how: 'Hold on a tree or a house and the years run over it. A person or an animal grows young.', do: 'timeAge', clip: 'flutter', hand: 'B', rate: 1.4, least: 0.6 },
  ],
};
const PAST = 14, EVERY = 0.12, REEL = 2.6;

export const time = {
  // --- a slow place -------------------------------------------------------------------
  timeSlow(o, a) { const s = this.slow; if (s && Math.hypot(a.x - s.x, a.z - s.z) < s.r && !a.sky) { s.left = 0; return; } this.slowAt(a, 7.5, 0.055, 12); },
  // --- all of it stands still ---------------------------------------------------------------
  timeStop() {
    const { stage, show, map } = this, { x, y, z } = this.me.pos; this.stopped = !this.stopped; this.stillFor = 0; stage.sound?.play('clock', { gain: 1, rate: this.stopped ? 0.7 : 1.3 }); stage.sound?.play(this.stopped ? 'fall' : 'rise', { gain: 0.8, rate: this.stopped ? 0.6 : 1.2 }); stage.sound?.play('deep1', { gain: 0.9, rate: this.stopped ? 0.6 : 1.1 }); stage.sound?.shake(this.stopped ? [12, 60, 24, 60, 50] : [40, 20, 20]); this.me.jolt(0.8, 0, -0.4, 0); show.shine(0, x, y + 2, z, 12, [5, 3.6, 1.6], 0.5);
    // A wave of it runs out over the land.
    const veil = show.veil('time'), at = { x, z }; this.during(0.75, (age) => { const r = 1 + 62 * smooth(age / 0.75); veil?.set(at.x, map.land.height(at.x, at.z), at.z, this.stopped ? r : 64 - r); }, () => veil?.end(), (dx, dz) => { at.x -= dx; at.z -= dz; }); for (let i = 0; i < 12; i++) show.streak({ x, y: y + 0.2 + i * 0.2, z, by: 0.01, r0: this.stopped ? 0.5 : 14, r1: this.stopped ? 14 : 0.5, turns: 0.4 + Math.random() * 0.4, wide: 0.05, hue: HUE.time, glow: 1, life: 0.5 + Math.random() * 0.3 }); map.bits.toss(KIND.glint, 90, { x, y: y + 1.6, z, spread: 7, vy: 0.1, wild: 0.4, life: 4 });
  },
  // --- and runs backwards ---------------------------------------------------------------------
  // Where everybody was, a few times a second, for as long as he can wind back.
  remember(dt) {
    if (this.t - (this.noted ?? -9) < EVERY / Math.max(this.flow, 0.2) || this.reeling || this.stopped) return; this.noted = this.t; const { x, z } = this.me.pos, past = this.past ??= []; const at = new Map(); this.living(x, z, 70, (p) => { if (!p.inside && !p.loop) at.set(p, [p.x, p.y, p.z, p.it ? p.yaw : p.yaw, p.speed ?? 0, p.it ? p.pose.stand : p.clip]); }); past.push(at); if (past.length > PAST / EVERY) past.shift(); void dt;
  },
  timeBack(o, a0) {
    const { stage, map } = this, a = this.within(a0, 24), r = o.r = { t: 0, x: a.x, z: a.z, y: map.land.height(a.x, a.z), r: 1, most: 26 }; if (this.stopped) this.timeStop(); r.noise = stage.sound?.play('rise', { gain: 0.7, rate: 0.7 }); stage.sound?.play('clock', { gain: 0.7, rate: 1.4 }); stage.sound?.shake([12, 40, 12, 40]); r.veil = this.show.veil('time'); this.reeling = { k: (this.past?.length ?? 1) - 1, on: new Set() }; this.rolled = r;
    o.step = (dt) => { r.t += dt; this.rewind(r, null, dt); this.reel(dt, r); const h = map.hours, by = dt * Math.min(1.1, 0.2 + o.t * 0.35); h.set((h.time - by + 24) % 24); this.turned?.(h.time); for (const c of [...this.loops]) if (Math.hypot(c.x - r.x, c.z - r.z) < r.r) this.freeLoop(c); this.plates.mend(r.x, r.z, r.r); if ((o.tock = (o.tock ?? 0) - dt) <= 0) { o.tock = 0.24; stage.sound?.play('tap', { gain: 0.35, rate: 0.7 }); stage.sound?.shake(7); } };
    o.done = () => { this.rewindEnd(r); this.rolled = null; this.unreel(); };
  },
  // Everyone walks back along the way they came.
  reel(dt) {
    const R = this.reeling, past = this.past ?? []; R.k = Math.max(0, R.k - dt / EVERY * REEL); const i = Math.floor(R.k), u = R.k - i, A = past[i], B = past[i + 1] ?? A; if (!A) return;
    for (const [p, a] of A) { if (p.gone || p.limbo) continue; const b = B.get(p) ?? a, was = p.reeled, y = a[1] + (b[1] - a[1]) * u, s = [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u, a[3] + Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3])) * u, a[4], a[5]]; void was; p.reeled = s; if (!R.on.has(p)) { R.on.add(p); if (p.it) { p.off = false; p.it.tilt = null; p.pose.act = null; p.vx = p.vy = p.vz = 0; p.fear = 0; } else { p.vx = p.vy = p.vz = 0; } const seat = p.it ? [p.x, p.y, p.z] : null; void seat; p.loop = p.it ? (t) => { const [x, y, z, yaw, v, stand] = p.reeled, { pose } = p, f = 1 - Math.exp(-t * 16); p.x += (x - p.x) * f; p.y += (y - p.y) * f; p.z += (z - p.z) * f; p.yaw = yaw; pose.x = p.x; pose.y = p.y; pose.z = p.z; pose.yaw = yaw; pose.back = true; pose.speed = v * 1.6; pose.stand = v > 0.2 ? 'idle' : stand; pose.update(Math.min(t, 0.05), () => p.y, p.wind); } : (t) => { const [x, y, z, yaw, , clip] = p.reeled, f = 1 - Math.exp(-t * 16); p.x += (x - p.x) * f; p.y += (y - p.y) * f; p.z += (z - p.z) * f; p.yaw = yaw; this.map.animals.set(p, clip, 1); p.t = Math.max(0, p.t - 2.4 * t * p.rate); p.q?.setFromAxisAngle(this.axis, yaw); }; } }
  },
  // And from there they go on again.
  unreel() { const R = this.reeling; if (!R) return; this.reeling = null; for (const p of R.on) { p.loop = null; p.reeled = null; if (p.gone) continue; if (p.it) { p.pose.back = false; p.path = []; p.part?.(); p.leave?.(); p.job = null; p.wait = 0.4 + Math.random(); p.fear = 0; p.speed = 0; } else { p.mode = p.y > this.map.land.height(p.x, p.z) + 1 ? p.mode : 'calm'; p.plan = []; p.goal = null; p.left = 1 + Math.random() * 3; } } this.past = this.past?.slice(0, Math.floor(R.k) + 1); },
  // --- or races -----------------------------------------------------------------------------------
  timeFast(o) {
    const { stage, map, show } = this; if (this.stopped) this.timeStop(); o.noise = stage.sound?.play('rise', { gain: 0.6, rate: 1.2 }); stage.sound?.play('clock', { gain: 0.8, rate: 2 }); stage.sound?.shake([10, 20, 10, 20, 10, 20]); this.hurry = 1;
    o.step = (dt) => { this.hurry = Math.min(3, 1 + o.t * 3.2); const h = map.hours; h.set(h.time + dt * Math.min(2.6, 0.5 + o.t)); this.turned?.(h.time); map.wind.speed.value = Math.max(map.wind.speed.value, 4.5); const { x, y, z } = this.me.pos; if (Math.random() < dt * 18) show.streak({ x, y: y + 0.3 + Math.random() * 5, z, by: 0.4, r0: 5 + Math.random() * 10, r1: 5 + Math.random() * 10, turns: 1 + Math.random() * 0.6, wide: 0.04, hue: HUE.time, glow: 1, life: 0.5 }); this.trees(x, z, 40, (p) => { if (p.picture && p.bare < 0.9 && Math.random() < dt * 1.6) { this.timber.shed(p, 16); p.bare += 0.02; } }); map.wind.paint(x, z, 28, { wet: -dt * 0.6, frost: -dt }); for (const f of this.frozen) f.left -= dt * 3; if ((o.tock = (o.tock ?? 0) - dt) <= 0) { o.tock = 0.11; stage.sound?.play('tap', { gain: 0.3, rate: 1.7 }); stage.sound?.shake(5); } };
    o.done = () => { this.hurry = 0; o.noise?.stop(0.3); };
  },
  // --- the years over one thing ------------------------------------------------------------------------
  // A tree sheds, withers and falls; a house goes to ruin; whoever is alive grows young.
  timeAge(o, a0) {
    const { stage, show, map } = this, a = this.onGround(a0, 14), w = a.what, who = this.living1(a), tree = w?.kind === 'tree' ? w.of : null, house = w?.kind === 'house' ? w.of : null, c = { x: house?.lx ?? a.x, z: house?.lz ?? a.z }; c.y = map.land.height(c.x, c.z); const R = house ? house.reach : tree ? Math.min(5, 1.2 * tree.t.scale) : who ? 1.1 : 3.4, tall = house ? house.tall : tree ? 3 * tree.t.scale : 2; o.c = c; o.noise = stage.sound?.play('rise', { at: c, gain: 0.6, rate: 0.8 }); stage.sound?.play('clock', { at: c, gain: 0.9, rate: 1.8 }); stage.sound?.shake([12, 20, 12, 20, 12]); show.shine(0, c.x, c.y + 1.6, c.z, 6, [5, 3.6, 1.6], 0.4); if (who?.it) who.size0 ??= 1;
    const veil = show.veil('time'), young = who && !(who.young > 0.5), from = who ? (who.it ? who.it.small ?? 1 : who.small ?? 1) : 1; o.bite = 0; o.step = (dt) => {
      if (who) { c.x = who.x; c.z = who.z; c.y = who.y; } veil?.set(c.x, c.y, c.z, R + 0.4); if (Math.random() < dt * 34) show.streak({ x: c.x, y: c.y + Math.random() * tall, z: c.z, by: 0.5, r0: R * (0.7 + Math.random() * 0.5), r1: R * (0.6 + Math.random() * 0.5), turns: 0.9 + Math.random() * 0.6, wide: 0.035, hue: HUE.time, glow: 1, life: 0.45 }); if (Math.random() < dt * 20) map.bits.toss(KIND.glint, 5, { x: c.x, y: c.y + Math.random() * tall, z: c.z, spread: R * 0.7, vy: 0.4, wild: 0.4, life: 1.3 });
      if (tree) { tree.stir = 1; if (tree.bare < 0.97) { tree.bare = Math.min(0.97, tree.bare + dt * 0.95); if (Math.random() < dt * 26) this.timber.shed(tree, 46); } else if (!tree.gone && o.t > 1.5 && (o.bite += dt) > 0.5) this.hurt(tree, rnd(1), rnd(1), 9); }
      else if (house) { if ((o.bite -= dt) <= 0) { o.bite = 0.16; this.ruin.strike(house.lx + rnd(R * 0.5), house.y + house.tall * (1 - Math.min(0.6, o.t * 0.22)), house.lz + rnd(R * 0.5), 2 + o.t * 0.9, 0.7 + o.t * 0.7, { vy: -1.2, out: 0.1, straw: 1.6, most: 16 }); map.bits.toss(KIND.dust, 10, { x: c.x, y: c.y + tall * 0.6, z: c.z, spread: R * 0.7, vy: -0.4, wild: 0.6, life: 2.6 }); } }
      else if (who) { const k = smooth(o.t / 0.9), to = young ? (who.it ? 0.62 : 0.55) : 1, s = from + (to - from) * k; if (who.it) who.it.small = s; else who.small = s; who.young = young ? k : 1 - k; who.wait = Math.max(who.wait ?? 0, 0.5); }
      else { map.wind.paint(c.x, c.z, R, { swept: dt * 1.2, wet: -dt }); if (Math.random() < dt * 20) map.bits.toss(KIND.straw, 8, { x: c.x, y: c.y + 0.3, z: c.z, spread: R * 0.7, vy: 0.8, wild: 0.6, life: 5 }, true); }
      if ((o.tock = (o.tock ?? 0) - dt) <= 0) { o.tock = 0.13; stage.sound?.play('tap', { at: c, gain: 0.4, rate: 1.6 }); stage.sound?.shake(6); }
    }; o.done = () => { veil?.end(); o.noise?.stop(0.3); stage.sound?.play(['shimmer1', 'shimmer2'], { at: c, gain: 0.6 }); if (who?.it) this.soon(0.2, () => who.say?.('awe')); };
  },
  // How fast the world goes now, and how much of its colour it has.
  running(dt) {
    if (this.stopped && (this.stillFor += dt) > 45) this.timeStop(); const want = this.stopped ? 0.02 : this.reeling ? 0.6 : this.hurry > 0 ? this.hurry : 1; this.flow += (want - this.flow) * Math.min(1, dt * (this.stopped ? 9 : 6)); if (Math.abs(want - this.flow) < 0.004) this.flow = want; this.map.flow = this.flow; const { tone, wash } = this.stage, drain = this.stopped ? 0.22 : this.reeling ? 0.62 : 1; tone.value += (drain - tone.value) * Math.min(1, dt * 5); if (drain === 1 && tone.value > 0.998) tone.value = 1; const warm = this.reeling ? 1 : 0; wash.value.set(1 + 0.12 * warm, 1, 1 + (this.stopped ? 0.14 : 0) - 0.22 * warm); this.remember(dt);
  },
};
