// Everybody who lives on the map. Only those near you are awake: a hamlet, or
// the quarters of a town about you, come to life as you come near.
import { bend } from '../world/bend.js';
import { HALF } from './paths.js';
import { Quarter } from './town.js';
import { Words } from './words.js';
import { Road } from './road.js';

const RINGS = { town: [[0, 0, 36], ...[0, 1, 2, 3].map((i) => [Math.sin(i * 1.571 + 0.6) * 46, Math.cos(i * 1.571 + 0.6) * 46, 13])], city: [[0, 0, 56], ...[0, 1, 2, 3, 4, 5].map((i) => [Math.sin(i * 1.0472) * 66, Math.cos(i * 1.0472) * 66, 15])] };

export class Folk {
  constructor(stage, map, people, tools) {
    this.stage = stage; this.map = map; this.people = people; this.towns = new Map(); this.tick = 0; this.words = new Words(stage, map); this.me = { x: 0, y: 0, z: 0 }; Object.assign(this, tools);
    this.plans = map.V.layout.hamlets.flatMap((h, i) => { const parts = h.parts ? h.parts.map(([x, z, count], k) => ({ n: 1000 + i * 200 + k, home: h, x, z, count })) : (RINGS[h.kind] ?? [[0, 0, 16]]).map(([x, z, count], k) => ({ n: i * 10 + k, home: h, x: h.x + x, z: h.z + z, count })); return parts.map((p) => ({ ...p, others: parts.filter((o) => o.n !== p.n && !(h.parts && Math.hypot(o.x - p.x, o.z - p.z) > 170)) })); });
  }
  // On a map where the dead walk: they, and everybody who flees from them.
  haunt(horde) { this.horde = horde; this.road = new Road(this); }
  ground = (x, z) => this.map.land.height(x, z);
  pace() { return 1; }                                                          // how fast time runs here, and how heavy things are
  weight() { return 1; }
  get all() { const out = []; for (const t of this.towns.values()) for (const p of t.folk) if (!p.inside) out.push(p); if (this.road) out.push(...this.road.folk); if (this.horde) for (const b of this.horde.all) if (b.state !== 'broken' && b.state !== 'buried') out.push(b); return out; }
  update(dt, me) {
    this.tick++; this.me = me; const { ground } = this.map, first = this.tick === 1; if (this.tick % 20 === 1) for (const h of this.plans) { const x = h.x - ground.ox, z = h.z - ground.oz, d = Math.hypot(x - me.x, z - me.z), t = this.towns.get(h.n), big = !!h.home.kind; if (!t && d < (big ? 120 : 190) && ground.has(x - HALF, z - HALF) && ground.has(x + HALF, z + HALF)) this.towns.set(h.n, new Quarter(this, h)); else if (t && d > (big ? 160 : 230)) { t.close(); this.towns.delete(h.n); } }
    let next = null, near = 1e9; for (const t of this.towns.values()) if (t.stage < 3) { if (first) while (!t.step(99)); else { const d = Math.hypot(t.lx - me.x, t.lz - me.z); if (d < near) { near = d; next = t; } } } if (next) next.step(14);
    const { camera } = this.stage, C = camera.position; for (const t of this.towns.values()) {
      if (t.stage < 3) continue; t.update(dt); for (const p of t.folk) { if (p.limbo) continue; const d = bend.away(C, p.x, p.y + 1, p.z), seen = this.map.frustum.intersectsSphere(p.it.ball), idle = !seen && d > 26 && !p.off && !p.duet; p.pose.light = d > 20 || !seen; if (idle) { p.nap = (p.nap ?? 0) + dt; if ((this.tick + Math.floor(p.seed)) % 3) continue; const n = p.nap; p.nap = 0; p.update(n, me, 2); } else { const n = dt + (p.nap ?? 0); p.nap = 0; p.update(n, me, d > 90 ? 4 : d > 55 ? 3 : d > 32 ? 2 : 0); } }
    }
    this.road?.update(dt, me); this.horde?.update(dt, me); this.words.update(dt, this.map.frustum);
  }
  // Frightens everyone within reach of a place, and gives those beyond it something to stare at.
  alarm(x, z, reach, power = 1) { this.horde?.hear(x, z, reach, power); this.road?.alarm(x, z, reach, power); for (const t of this.towns.values()) for (const p of t.folk) { if (p.limbo || p.inside) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < reach) p.scare(x, z, power * (1.2 - d / reach)); else if (d < reach * 2 + 14) p.marvel(x, z); } }
  shift(dx, dz) { for (const t of this.towns.values()) t.shift(dx, dz); this.road?.shift(dx, dz); this.horde?.shift(dx, dz); }
  close() { this.road?.close(); this.horde?.close(); for (const t of this.towns.values()) t.close(); this.towns.clear(); this.words.close(); }
}
