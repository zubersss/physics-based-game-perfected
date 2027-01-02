// Feet on mountains. In the valley he is simply set down on the ground wherever he
// goes; where there are cliffs, and pieces of cliffs lying about, he needs the rest of
// it: a face that is too steep to climb, an edge to fall off, and the landing.
//
// The limits are those of Verdigris: he climbs 55 degrees, steps up half a metre, slides
// on what is steeper than 60, and falls at 15.5 metres a second each second.
import { KIND } from '../sim/bits.js';

const AHEAD = 0.35, CLIMB = 1.43, SLIDE = 1.74, STEP = 0.45, FALL = 15.5, MOST = 46, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Footing {
  constructor(me) { this.me = me; this.air = false; this.v = 0; this.was = null; this.slide = 0; }
  // How steep it is here, and which way is down: [slope, x, z].
  lean(x, z) { const g = this.me.ground, r = 0.3, dx = (g(x - r, z) - g(x + r, z)) / (2 * r), dz = (g(x, z - r) - g(x, z + r)) / (2 * r), l = Math.hypot(dx, dz); return [l, l ? dx / l : 0, l ? dz / l : 0]; }
  // He has gone from (x, z) to where he is now: takes back what led up a face too steep for him, and lets him go along it.
  climb(x, z) {
    const { me } = this, { pos } = me; me.map.powers?.cutter?.push(pos, 0.32); let dx = pos.x - x, dz = pos.z - z; const l = Math.hypot(dx, dz); if (l < 1e-5 || me.lift > 0.3) return; const g = me.ground, here = Math.max(g(x, z), this.air ? pos.y : -1e9), rises = (u, v) => g(x + u * (l + AHEAD), z + v * (l + AHEAD)) - here > (l + AHEAD) * CLIMB + (this.air ? STEP : 0);
    if (!rises(dx / l, dz / l)) return; const [, nx, nz] = this.lean(x + dx / l * AHEAD, z + dz / l * AHEAD), into = dx * nx + dz * nz; if (into < 0) { dx -= nx * into; dz -= nz * into; } const m = Math.hypot(dx, dz); if (m > 1e-4 && !rises(dx / m, dz / m)) { pos.x = x + dx; pos.z = z + dz; } else { pos.x = x; pos.z = z; }
  }
  // Whether he is off the ground now, `h` being how high it lies under him; and if so, where he is.
  fall(dt, h) {
    const { me } = this, { pos, vel } = me; if (me.lift > 0.02 || me.aloft) { this.air = false; this.v = 0; this.was = h; return false; } const was = this.was ?? h, go = Math.hypot(vel.x, vel.z) * dt; this.was = h;
    if (!this.air) { const [s] = this.lean(pos.x, pos.z); if (h > was - STEP - go * SLIDE && !(s > SLIDE && h <= was + 0.02)) return false; this.air = true; this.v = Math.min(0, -go * s / Math.max(dt, 1e-3)); this.from = pos.y; }
    this.v = Math.max(-MOST, this.v - FALL * this.weight() * dt); pos.y += this.v * dt; pos.yV = this.v; if (pos.y > h) return true;
    // On a face too steep to stand on he goes on down, the way it leans.
    const [s, nx, nz] = this.lean(pos.x, pos.z); pos.y = h; if (s > SLIDE) { const c = 1 / Math.hypot(1, s), pull = FALL * (s * c - 0.5 * c) * c * dt, along = vel.x * nx + vel.z * nz; vel.x += nx * pull; vel.z += nz * pull; this.v = Math.min(this.v * 0.6, -Math.max(0, along) * s); return true; }
    this.land(-this.v); return false;
  }
  weight() { const { pos, map } = this.me; return map.powers?.weight(pos.x, pos.z, pos.y) ?? 1; }
  land(v) {
    const { me } = this, { pos, map, stage } = me, { powers } = map; this.air = false; this.v = 0; pos.yV = 0; if (v < 3) return; me.jolt(clamp(v * 0.16, 0, 2.6), 0, -1, 0); const at = { x: pos.x, y: pos.y, z: pos.z }; if (v < 5) return; const cut = powers?.cutter; cut?.sound('thud', cut.focus, clamp(v / 22, 0, 1)); stage.sound?.shake(Math.round(clamp(v * 3, 10, 60))); if (v < 13) return;
    // From high up he comes down like a stone thrown by a giant, and everything near is knocked away.
    map.bits.toss(KIND.dust, 60, { ...at, y: at.y + 0.2, spread: 0.8, vy: 1.5, wild: 3, life: 1.8 }); me.tremble = Math.max(me.tremble, 0.5); powers?.blast(at.x, at.y + 0.5, at.z, 5, Math.min(2, v * 0.07), { out: 1.3 });
  }
  // Thrown: set down there, and flying at this speed.
  thrown(x, y, z, vx, vy, vz) { const { me } = this; me.pos.set(x, y, z); me.vel.set(vx, 0, vz); this.air = true; this.v = vy; this.was = null; }
  reset() { this.air = false; this.v = 0; this.was = null; }
}
