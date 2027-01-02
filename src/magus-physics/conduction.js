// A pulse crosses a metre of water at a time. Rebuild the reachable region
// at 20 Hz so a newly frozen channel cuts the current even behind its front.
// Only one pulse can be live. Reuse its square and queue across casts.
const MAX = 25, SIDE = 2 * MAX + 1, COUNT = SIDE * SIDE, CENTRE = MAX * SIDE + MAX;
const EDGES = [1, -1, SIDE, -SIDE], PERIOD = 0.05, FRAMES = 9;
const UNSEEN = -1, BLOCKED = -2, WET = -3;
const glow = [5, 8, 14];

export class Conduction {
  // sample is the conducting surface height in local coordinates, or null.
  constructor(powers, sample) {
    this.powers = powers;
    this.sample = sample;
    this.depth = new Int8Array(COUNT);
    this.level = new Float32Array(COUNT);
    this.parent = new Int16Array(COUNT);
    this.queue = new Int16Array(COUNT);
    this.hit = new Set();
    this.reset();
  }

  reset() {
    this.hit.clear();
    this.active = false;
    this.cooldown = 0;
  }

  strike(x, z, power = 1) {
    if (this.cooldown > 0 || !Number.isFinite(x) || !Number.isFinite(z) ||
        !(power > 0) || !Number.isFinite(power) || !Number.isFinite(this.sample(x, z))) return false;
    this.x = x;
    this.z = z;
    this.power = Math.min(2, power);
    this.range = Math.floor(9 + 8 * this.power);
    this.cooldown = 0.5;
    this.frame = 0;
    this.active = true;
    this.hit.clear();
    this.powers.stage.sound?.crackle('fire', 1.1, { x, z });
    return true;
  }

  shift(dx, dz) {
    if (!this.active) return;
    this.x -= dx;
    this.z -= dz;
  }

  update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt) || this.cooldown === 0) return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown < 1e-8) this.cooldown = 0;
    if (!this.active) return;
    // Even after a frame hitch, walk the grid just once.
    const tick = Math.min(FRAMES, Math.floor((0.5 - this.cooldown + 1e-8) / PERIOD));
    if (tick <= this.frame) return;
    this.frame = tick;
    const radius = Math.floor(this.range * tick / FRAMES);
    if (!this.flood(radius) || tick === FRAMES) {
      this.active = false;
      this.hit.clear();
    }
  }

  flood(radius) {
    const { depth, level, queue, parent, x, z, sample, powers } = this;
    const origin = sample(x, z);
    if (!Number.isFinite(origin)) return false;
    depth.fill(UNSEEN);
    depth[CENTRE] = 0;
    level[CENTRE] = origin;
    queue[0] = CENTRE;
    let count = 1, front = 0;
    for (let read = 0; read < count; read++) {
      const i = queue[read], d = depth[i];
      // The Manhattan radius bounds both row and column, including at MAX.
      if (d === radius) break;
      const px = x + (i % SIDE - MAX), pz = z + (Math.floor(i / SIDE) - MAX);
      for (let k = 0; k < 4; k++) {
        const j = i + EDGES[k];
        if (depth[j] >= 0 || depth[j] === BLOCKED) continue;
        const dx = k === 0 ? 1 : k === 1 ? -1 : 0;
        const dz = k === 2 ? 1 : k === 3 ? -1 : 0;
        if (depth[j] === UNSEEN) {
          const y = sample(px + dx, pz + dz);
          if (!Number.isFinite(y)) { depth[j] = BLOCKED; continue; }
          depth[j] = WET;
          level[j] = y;
        }
        // Sample the edge too. Reject air gaps, ice dams and disconnected
        // pools on opposite sides of a cliff. A different edge can still work.
        const mid = sample(px + dx * 0.5, pz + dz * 0.5);
        if (!Number.isFinite(mid) || Math.abs(mid - level[i]) > 1 || Math.abs(mid - level[j]) > 1) continue;
        if (d + 1 > depth[queue[front]]) front = count;
        parent[j] = i;
        depth[j] = d + 1;
        queue[count++] = j;
      }
    }

    // Two short surface arcs at the leading edge, never a chord across a bend.
    const n = count - front;
    if (count > 1) {
      for (let k = 0; k < Math.min(n, 2); k++) {
        const i = queue[front + (this.frame * 13 + Math.floor(k * n / 2)) % n];
        const a = this.point(parent[i]), b = this.point(i);
        powers.show.bolt(a, b, { wide: 0.022 * this.power, forks: 3, jag: 0.1, life: 0.10 });
        if (k === 0) {
          powers.show.shine(1, b.x, b.y + 0.35, b.z, 6, glow, 0.09, false);
          powers.map.stream.drop(b.x, b.z, 0.55, 1.2 * this.power, 0.45);
        }
      }
    }
    this.sparks = 2;
    powers.living(x, z, radius + 0.001, (p, _, shove) => this.touch(p, radius, shove));
    for (const t of powers.bodies.things) this.touch(t, radius, null);
    return true;
  }

  point(i) {
    return { x: this.x + (i % SIDE - MAX), y: this.level[i] + 0.07,
      z: this.z + (Math.floor(i / SIDE) - MAX) };
  }

  touch(target, radius, shove) {
    if (this.hit.has(target)) return;
    const { x, y, z } = target, dx = x - this.x, dz = z - this.z;
    const dist2 = dx * dx + dz * dz;
    if (!(dist2 <= radius * radius)) return;
    const ix = Math.round(dx), iz = Math.round(dz), i = CENTRE + ix + iz * SIDE;
    if (this.depth[i] < 0) return;
    // A foot or a piece of debris can be dry even in a reached grid square.
    const h = this.sample(x, z);
    if (!Number.isFinite(h) || Math.abs(h - this.level[i]) > 1 ||
        y > h + (shove ? 0.3 : (target.size ?? 0) + 0.2)) return;
    // The last partial cell must connect along at least one orthogonal route.
    if (ix !== dx && iz !== dz && !Number.isFinite(this.sample(this.x + ix, z)) &&
        !Number.isFinite(this.sample(x, this.z + iz))) return;
    this.hit.add(target);
    const push = (shove ? 1.5 : 0.75) / Math.max(1, Math.sqrt(dist2));
    if (shove) {
      shove(dx * push, 4.2, dz * push);
      if (this.sparks-- > 0) this.powers.show.bolt({ x, y: h, z }, { x, y: y + 1.3, z },
        { wide: 0.02, forks: 4, jag: 0.2, life: 0.15 });
    } else {
      this.powers.bodies.kick(target, dx * push, 3.6, dz * push);
    }
  }
}
