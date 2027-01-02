// All of the dead that are awake, or near enough to be woken. How many there are
// follows the country: thickest round the kiln at Cinderwood, where it began, fewer
// along the roads of the Pall, a handful in the snow, hardly any in the green valleys,
// and none inside the walls of Rookhold. By night there are more of them everywhere.
// Where the sun is out they are drowsy; at high noon, in the open, it burns them.
import { Solids } from '../world/solids.js';
import { Dead, R, clamp, smooth, range } from './dead.js';
import { Voices } from './voices.js';

const len = Math.hypot, MOST = 26, FAR = 130, KILN = [2094.5, -893.9], KEEP = [-114.3, 85.9], WALLS = 640, NONE = { over: true, hurt() {}, hold: () => false, fell: () => false, snatch: () => false, free() {}, howl() {}, busy: true, down: false, away: 0, sway: 0, chest: [0, 0, 0] };

// How loud he is. Everything he does adds to it, wind and running water cover it, and
// it fades: a walk is heard at ten steps, a run at twenty-five, a blast across the valley.
class Noise {
  constructor() { this.level = 0; this.last = null; this.cover = 0; }
  add(amount, x, z) { const k = amount * (1 - this.cover * 0.6); this.level = Math.min(3, this.level + k); this.last = { x, z, reach: 40 * k, t: 0 }; }
  update(dt, speed, wind, water) { this.cover = Math.min(1, 0.03 * wind + 0.5 * Math.max(0, 1 - water / 12)); this.level = Math.max(this.level * Math.exp(-dt * 0.45), speed > 2.6 ? 0.30 : speed > 0.4 ? 0.10 : 0); if (this.last) this.last.t += dt; }
}

export class Horde {
  constructor(folk, lib) {
    this.folk = folk; this.map = folk.map; this.lib = lib; this.all = []; this.noise = new Noise(); this.voices = new Voices(folk.stage.sound); this.fate = null; this.on = true; this.most = MOST; this.alarm = 0; this.t = 0; this.tally = 0; this.quiet = 20; this.think = 0; this.wait = 6; this.pace = 0; this.night = 0; this.sun = 0; this.pall = 0; this.tick = 0; this.want = null;
    // Trees and walls farther off than the magus himself can reach are gathered only now and then.
    this.wide = new Solids(this.map); this.gathered = -9; this.me = { x: 0, y: 0, z: 0, vx: 0, vz: 0, loud: 0 }; this.ghost = { x: 0, y: 0, z: 0, vx: 0, vz: 0, loud: 0 };
  }

  // --- what each of them asks ------------------------------------------------------------
  solid(b) { return b.near < 20 ? this.map.solids : this.wide; }
  drowsy(b) { return (1 - this.night) * (1 - this.map.land.pall(b.x, b.z)) * 0.999; }
  say(b, what) { this.voices.dead(b, what, b.near, this.seen(b), this.night > 0.4 || this.pall > 0.5); }
  seen(b) { return this.map.frustum.intersectsSphere(b.it.ball); }
  iced(b) { return !this.map.powers.physics?.thawed(b.x, b.z) && this.map.powers.frozen.some((f) => f.live && len(f.x - b.x, f.z - b.z) < f.r * 0.92); }
  // Nothing between two places that one could not see past.
  clear(x0, y0, z0, x1, y1, z1, solids = this.map.solids) { const d = len(x1 - x0, z1 - z0), n = Math.ceil(d / 0.5), { land } = this.map; for (let i = 1; i < n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, z = z0 + (z1 - z0) * k; if (land.height(x, z) > y || solids.hit(x, y, z, 0.02)) return false; } return true; }
  sees(b, T) { const d = b.d; if (d > 12 - 3 * this.night) return false; const a = Math.abs(Math.atan2(Math.sin(Math.atan2(T.x - b.x, T.z - b.z) - b.yaw), Math.cos(Math.atan2(T.x - b.x, T.z - b.z) - b.yaw))); if (a > 0.95 && d > 2) return false; if (b.looked > this.t) return b.saw; b.looked = this.t + 0.25; return b.saw = this.clear(b.x, b.y + 1.5, b.z, T.x, T.y + 1.3, T.z, this.solid(b)); }
  // How much of the sun falls on a place.
  sunlit(x, z) { const { land } = this.map; return this.sun * (1 - land.pall(x, z)) * (1 - land.winter(x, z)) * clamp(1 - land.canopy(x, z) * 1.6); }
  shade(x, z) { let best = [x, z], q = this.sunlit(x, z); for (let l = 1.5; l < 20 && q > 0.08; l += 1.8) for (let i = 0; i < 9; i++) { const a = i * 0.698 + l, X = x + Math.sin(a) * l, Z = z + Math.cos(a) * l, v = this.sunlit(X, Z); if (v < q - 0.05 && this.open(X, Z)) { q = v; best = [X, Z]; } } return best; }
  // Room for a body to stand.
  open(x, z) { const { land } = this.map, y = land.height(x, z), p = { x, y, z }; if (land.level(x, z) > y - 0.02) return false; this.wide.push(p, 0.4); return p.x === x && p.z === z; }
  // How many are at somebody already, and the room they keep from each other.
  busy(T) { let n = 0; for (const b of this.all) if (b.blow || b.state === 'hold' || b.state === 'maul' || b.state === 'leap') if (len(b.x - T.x, b.z - T.z) < 4) n++; return n; }
  apart(b) { for (const o of this.all) { if (o === b || o.off || o.gone > 0.4) continue; const x = b.x - o.x, z = b.z - o.z; if (Math.abs(x) > 0.95 || Math.abs(z) > 0.95) continue; const l = len(x, z); if (l > 0.01 && l < 0.95) { const k = (0.95 - l) * 0.10 / l; b.x += x * k; b.z += z * k; } } }
  // Among houses it goes round them by the lanes; in the open straight on.
  round(b, x, z, dt) {
    if ((b.plan = (b.plan ?? R()) - dt) < 0) { b.plan = 1.1; b.path.length = 0; for (const t of this.folk.towns.values()) if (t.stage === 3 && t.paths.within(b.x, b.z, 2)) { if (!t.paths.within(x, z, 2) || t.paths.clear(b.x, b.z, x, z)) break; b.path = (t.paths.find(b.x, b.z, x, z) ?? []).map((p) => [...p]); break; } } while (b.path.length && len(b.path[0][0] - b.x, b.path[0][1] - b.z) < 0.9) b.path.shift(); return b.path[0] ?? [x, z];
  }
  // Her scream: whoever is within sixty metres comes.
  call(b, T) { this.alarm = Math.min(1, this.alarm + 0.22); for (const o of this.all) if (o !== b && len(o.x - b.x, o.z - b.z) < 60) { o.goalX = T.x; o.goalZ = T.z; o.heat = 1; if (o.state === 'still' || o.state === 'roam') o.set('notice'); } }
  // Something loud: it draws them to where it was.
  hear(x, z, reach, power = 1) {
    this.noise.add(clamp(reach / 90 * power, 0.05, 1), x, z); const q = reach * 1.6; for (const b of this.all) { if (b.state === 'broken' || b.prey) continue; const d = len(b.x - x, b.z - z); if (d > q) continue; b.goalX = x + range(-2, 2); b.goalZ = z + range(-2, 2); b.heat = Math.min(1, b.heat + 0.45 * (1.2 - d / q)); if (b.state === 'still' || b.state === 'roam') b.set('notice'); else if (b.state === 'sleep') { if (d < q * (this.drowsy(b) > 0.5 ? 0.45 : 0.8)) b.wake(); } else if (b.state === 'buried' && d < 9 && R() < 0.5) b.emerge(); }
  }

  // --- where they come from ----------------------------------------------------------------
  // How many the country holds round a place.
  crowd(x, z) { const { land, ground } = this.map, X = x + ground.ox, Z = z + ground.oz, keep = len(X - KEEP[0], Z - KEEP[1]); if (keep < WALLS) return 0; const p = land.pall(x, z), w = land.winter(x, z), kiln = smooth(1500, 120, len(X - KILN[0], Z - KILN[1])); return p * (5 + 15 * kiln) + (1 - p) * (w * (2.6 + 3.2 * this.night) + (1 - w) * (1.2 + 2.3 * this.night)) * smooth(WALLS, WALLS + 250, keep); }
  hidden(x, z) { const c = this.folk.stage.camera.position, y = this.map.land.height(x, z), e = this.folk.stage.camera.matrixWorld.elements, l = len(e[8], e[10]) || 1, dx = x - c.x, dz = z - c.z, d = len(dx, dz); if ((dx * -e[8] + dz * -e[10]) / l / (d || 1) < 0.5) return true; return d > 95 || !this.clear(c.x, c.y, c.z, x, y + 1.2, z, this.wide); }
  // A trunk or the corner of a house to stand behind.
  behind(x, z) { let best = null, q = 6; for (const o of this.wide.posts) { const l = len(o.x - x, o.z - z); if (o.r > 0.1 && l < q) { q = l; best = [o.x, o.z, o.r + 0.5]; } } for (const b of this.wide.boxes) { const l = len(b.x - x, b.z - z); if (l < 14 && l < q * 2.4) { q = l / 2.4; best = [b.x, b.z, len(b.hx, b.hz) + 0.5]; } } return best; }
  make(kind, x, z, yaw, state) { if (this.all.length >= this.most || this.folk.people.free.length < 24) return null; const b = new Dead(this, kind, x, z, yaw, state); if (!b.it) return null; b.near = len(x - this.me.x, z - this.me.z); this.all.push(b); return b; }
  // Tries to bring one more. how: trunk, open, snow.
  bring(kind, how = 'trunk', near = false) {
    const { me } = this, { land } = this.map; let best = null, top = -1;
    for (let n = 0; n < 20; n++) {
      const on = len(me.vx, me.vz) > 0.4 ? Math.atan2(me.vx, me.vz) : this.folk.stage.camera.rotation.y + Math.PI, a = how === 'snow' ? on + range(-0.8, 0.8) : R() < 0.5 ? on + range(-1.3, 1.3) : R() * 6.283, d = how === 'snow' ? range(9, 19) : near ? range(17, 32) : range(24, 78); let x = me.x + Math.sin(a) * d, z = me.z + Math.cos(a) * d; if (how === 'snow' && land.winter(x, z) < 0.7) return null;
      if (how === 'trunk') { const t = this.behind(x, z); if (!t) continue; const l = len(t[0] - me.x, t[1] - me.z) || 1; x = t[0] + (t[0] - me.x) / l * t[2] + range(-0.3, 0.3); z = t[1] + (t[1] - me.z) / l * t[2] + range(-0.3, 0.3); } if (!this.map.ground.has(x, z) || !this.crowd(x, z) || this.all.some((o) => len(o.x - x, o.z - z) < 5) || !this.open(x, z)) continue;
      const e = 0.6, steep = len(land.height(x + e, z) - land.height(x - e, z), land.height(x, z + e) - land.height(x, z - e)) / (2 * e); if (steep > (how === 'snow' ? 0.4 : 0.7)) continue; if (how === 'snow') return this.make(R() < 0.7 ? 'husk' : 'walker', x, z, R() * 6.283, 'buried'); if (!this.hidden(x, z)) continue; const v = land.canopy(x, z) + land.pall(x, z) + R() * 0.3; if (v > top) { top = v; best = [x, z]; } if (n > 12 && best) break;
    }
    if (!best) return null; const [x, z] = best, asleep = R() < (this.night < 0.4 && land.pall(x, z) < 0.5 ? 0.45 : 0.2); return this.make(kind ?? (R() < 0.36 ? 'husk' : 'walker'), x, z, Math.atan2(me.x - x, me.z - z) + range(-1.4, 1.4), asleep && kind !== 'runner' && kind !== 'wraith' ? 'sleep' : 'still');
  }
  // Twice a second: who is let go of, and whether another comes.
  direct() {
    const { me, all, noise } = this, { land, ground } = this.map, dark = Math.max(this.night, this.pall), long = Math.min(1, this.t / 600); this.alarm = clamp(this.alarm + noise.level * 0.022 - 0.006); for (let i = all.length - 1; i >= 0; i--) { const b = all[i]; if (b.state === 'hold' || b.state === 'maul') continue; if (b.near > FAR || (b.near > 92 && !this.seen(b)) || (b.state === 'buried' && (b.near > 34 || b.t > 90))) this.drop(b); }
    const up = all.filter((b) => b.state !== 'buried' && b.state !== 'broken'), here = this.crowd(me.x, me.z), kiln = smooth(1500, 120, len(me.x + ground.ox - KILN[0], me.z + ground.oz - KILN[1])), want = this.want ?? (here ? here + dark * (1.4 * long + 3.4 * this.alarm) + 1.5 * (1 - dark) * this.alarm - (this.quiet > 0 ? 2 : 0) : 0), missing = want - up.length; this.hope = want; if (this.fate?.over || missing <= 0) return;
    this.wait -= 0.5 * (1 + 2.2 * this.alarm + dark * 0.5) * clamp(missing / 3, 1, 5); if (this.wait > 0) return; this.wait = range(4, 9); const r = R(), count = (k) => up.filter((b) => b.kind === k).length;
    if (dark > 0.5 && r < 0.22 && count('wraith') < 1 + 2 * kiln * this.pall + (long > 0.4 ? 1 : 0)) this.bring('wraith', 'trunk') ?? this.bring('wraith', 'open'); else if (r < 0.24 + 0.30 * Math.max(this.night, kiln, this.alarm) && (dark > 0.5 || this.alarm > 0.5) && this.t > 50 && count('runner') < 1 + 3 * kiln * this.pall) this.bring('runner', 'trunk') ?? this.bring('runner', 'open'); else this.bring(null, R() < 0.75 ? 'trunk' : 'open') ?? this.bring(null, 'open'); if (R() < 0.10 && all.length - up.length < 2 && land.winter(me.x, me.z) > 0.7) this.bring(null, 'snow');
  }
  drop(b) { const i = this.all.indexOf(b); if (i < 0) return; this.all.splice(i, 1); if (this.fate?.holder === b) this.fate.free(false); this.folk.people.remove(b.it); b.gone = 2; }

  // --- whom they go for ----------------------------------------------------------------------
  // Him, or whoever of the country's people is nearer. Children they never catch.
  choose(b) {
    if (b.state === 'hold' || b.state === 'maul' || b.state === 'snatch' || b.blow) return; let best = null, near = b.near * (this.fate?.over ? 1e9 : 1) * 0.8; if (near > 1.5) for (const p of this.people) { if (p.who === 'child' || p.inside || p.fallen || p.limbo || p.off) continue; const d = len(p.x - b.x, p.z - b.z); if (d < near && d < (p.guard ? 22 : 14)) { near = d; best = p; } }
    if (best !== b.prey) { b.prey = best; if (best && (b.state === 'still' || b.state === 'roam')) b.set('notice'); }
  }
  // What can be done to somebody who is not the magus.
  prey = { me: false, over: false, busy: true, down: false, away: 0, sway: 0, chest: [0, 0, 0], who: null, hurt(k, dx, dz, how) { this.who?.wound(k, dx, dz, how); }, hold: () => false, fell: () => false, snatch: () => false, free() {}, howl() {} };
  // And everybody who sees them coming gets away.
  warn() { for (const b of this.all) { if (b.state === 'sleep' || b.state === 'buried' || b.state === 'broken' || b.state === 'down') continue; for (const p of this.people) if (!p.inside && !p.guard && Math.abs(p.x - b.x) < 17 && Math.abs(p.z - b.z) < 17 && len(p.x - b.x, p.z - b.z) < 17) p.hide(b.x, b.z); } }
  close_(x, z, r) { return this.all.some((b) => b.state !== 'sleep' && b.state !== 'buried' && b.state !== 'broken' && len(b.x - x, b.z - z) < r); }

  update(dt, me) {
    const { map, folk, all, noise } = this, { stage } = folk, { land } = map, speed = len(me.vx, me.vz), T = this.me; this.tick++; this.t += dt; this.quiet = Math.max(0, this.quiet - dt); this.pace = speed; this.night = clamp(stage.moonlit.value * 1.2); this.pall = land.pall(me.x, me.z); { const h = map.hours.time; this.sun = smooth(9.6, 10.6, h) * smooth(14.4, 13.6, h) * (1 - map.powers.storm); } this.voices.update(dt);
    map.wind.at(me.x, me.z, this.air ??= [0, 0, 0]); noise.update(dt, speed, len(this.air[0], this.air[2]), map.water.distance ?? 99); Object.assign(T, { x: me.x, y: me.y, z: me.z, vx: me.vx, vz: me.vz, loud: noise.level }); this.people = []; for (const t of folk.towns.values()) if (t.stage === 3) this.people.push(...t.folk); for (const p of folk.road?.folk ?? []) this.people.push(p);
    if (this.t - this.gathered > 1.6 || this.t < this.gathered) { this.gathered = this.t; this.wide.gather(me.x, me.z, 4); } if (this.on && (this.think -= dt) < 0) { this.think = 0.5; this.direct(); this.warn(); for (const b of all) this.choose(b); } const C = stage.camera.position, F = this.fate ?? NONE;
    for (const b of [...all]) {
      b.near = len(b.x - me.x, b.z - me.z); const d = len(b.x - C.x, b.z - C.z), seen = this.seen(b); b.pose.light = d > 20 || !seen; b.nap += dt; if ((!seen || d > 70) && d > 26 && b.state !== 'thrown' && (this.tick + Math.floor(b.seed * 99)) % 3) continue; const n = Math.min(b.nap, 0.12); b.nap = 0; let t = T, f = F; const p = b.prey; if (p) { if (p.inside || p.fallen || p.gone || p.off) b.prey = null; else { t = this.ghost; t.x = p.x; t.y = p.y; t.z = p.z; t.vx = Math.sin(p.yaw) * (p.speed ?? 0); t.vz = Math.cos(p.yaw) * (p.speed ?? 0); t.loud = (p.speed ?? 0) > 2 ? 0.2 : 0.08; f = this.prey; f.who = p; } }
      b.update(n, t, f, d > 90 ? 4 : d > 55 ? 3 : d > 32 ? 2 : 0); if (b.gone > 1) this.drop(b);
    }
  }
  // A set of them about a place, for looking at and for testing.
  ring(x, z, yaw, far, state = 'still', kinds = ['walker', 'husk', 'wraith', 'runner']) { this.want = 0; return far.map((d, i) => { const a = yaw + ((i * 0.618) % 1 - 0.5) * 1.5; return this.make(kinds[i % kinds.length], x + Math.sin(a) * d, z + Math.cos(a) * d, a + Math.PI, state); }); }
  // None near him, as at the beginning.
  clear_() { for (const b of [...this.all]) this.drop(b); this.alarm = 0; this.t = 0; this.tally = 0; this.quiet = 30; this.wait = 12; this.gathered = -9; this.noise = new Noise(); }
  shift(dx, dz) { for (const b of this.all) b.shift(dx, dz); this.wide.shift(dx, dz); const l = this.noise.last; if (l) { l.x -= dx; l.z -= dz; } }
  close() { for (const b of [...this.all]) this.drop(b); }
}
