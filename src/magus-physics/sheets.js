// Local cast water and moving debris share the existing Rapier world.
// Allocate solid ice just under nearby props, never one collider per map cell.
export const WET = 0.008, SHEET = 0.006;
const LIMIT = 128;
const clamp = t => Math.max(0, Math.min(1, t));

export class Sheets {
  constructor(engine) {
    this.engine = engine;
    this.bodies = engine.p.bodies;
    this.live = new Map();
    this.wanted = new Set();
  }

  remove(cell) {
    this.live.delete(cell.i);
    this.bodies.impacts.targets.delete(cell.collider);
    this.bodies.world?.removeCollider(cell.collider, true);
  }

  reset() {
    for (const cell of this.live.values()) this.remove(cell);
    this.wanted.clear();
  }

  // Centre plus a margin along the direction of travel, so a moving prop
  // can contact the neighbouring square before its next game update.
  prepare(dt) {
    const { field: f } = this.engine, { things } = this.bodies;
    if (!f.ready || !things.length) {
      if (this.live.size) this.reset();
      return;
    }
    if (this.left !== f.left || this.top !== f.top) {
      this.reset();
      this.left = f.left;
      this.top = f.top;
    }
    const { wanted, live } = this;
    wanted.clear();
    for (const t of things) {
      if (!t.body || t.gone) continue;
      const r = Math.min(2, Math.ceil(t.size));
      const dx = Math.min(2, Math.max(-2, Math.round(t.vx * dt)));
      const dz = Math.min(2, Math.max(-2, Math.round(t.vz * dt)));
      for (let v = Math.min(dz, 0) - r; v <= Math.max(dz, 0) + r; v++) {
        for (let u = Math.min(dx, 0) - r; u <= Math.max(dx, 0) + r; u++) {
          const i = f.index(t.x + u, t.z + v);
          if (i < 0 || f.ice[i] < SHEET || f.water[i] + f.ice[i] < WET) continue;
          if (wanted.size < LIMIT) wanted.add(i);
        }
      }
      if (wanted.size === LIMIT) break;
    }
    for (const cell of live.values()) {
      const i = cell.i;
      if (!wanted.has(i) || Math.abs(f.ground[i] + f.ice[i] + f.water[i] - cell.y) > 0.01) {
        this.remove(cell);
      }
    }
    for (const i of wanted) {
      if (live.has(i)) continue;
      const x = f.left + i % f.width, z = f.top + Math.floor(i / f.width);
      const y = f.ground[i] + f.ice[i] + f.water[i];
      const collider = this.bodies.iceTile(x, y, z);
      const cell = { x, y, z, i, collider };
      live.set(i, cell);
      this.bodies.impacts.targets.set(collider, { target: cell, sheet: this });
    }
  }

  // Resolved after the step. A load at rest is filtered out by Impacts.
  // A hard strike opens a hole. The outer ring stays intact until struck.
  fracture(cell, hit) {
    const { field: f, p } = this.engine, { i, x, y, z } = cell;
    if (this.live.get(i) !== cell || f.ice[i] < SHEET) return;
    const strength = 55 + 8200 * f.ice[i] ** 2;
    if (hit.energy <= strength) return;
    this.remove(cell);
    f.melt(i, f.ice[i]);
    f.warm[i] = Math.max(f.warm[i], 2);
    this.engine.active = 12;
    // Rapier has already stopped normal travel. Give back only the share
    // of incident energy left over after breaking through the sheet.
    if (hit.ny < -0.5) {
      const t = hit.source;
      const speed = Math.min(12, Math.sqrt((hit.energy - strength) / t.mass));
      t.body.applyImpulse({ x: 0, y: -t.mass * speed, z: 0 }, true);
    }
    p.map.wind.paint(x, z, 0.75, { frost: -1, wet: 1 });
    p.stage.sound?.play(['glass1', 'glass2'], { at: { x, y, z }, gain: 0.6 });
  }

  // Keep the host's current and buoyancy on native streams. In a local
  // pool, submerged wood rises and dense rock loses speed but still sinks.
  immerse(t, dt) {
    const { field: f, p } = this.engine;
    if (!f.ready || !t.body || !(dt > 0)) return false;
    const i = f.index(t.x, t.z);
    if (i < 0 || f.water[i] < WET || f.ice[i] >= SHEET) return false;
    const height = f.ground[i] + f.water[i];
    const r = Math.max(0.05, t.size);
    if (t.y - r >= height) return false;
    const deep = clamp((height - t.y + r) / (2 * r));
    const l = t.body.linvel(), k = t.pace;
    if (!t.wet && l.y < -1.5 * k) {
      p.map.splash?.(t.x, height, t.z, Math.min(4, r * 3));
      this.displace(i, Math.min(0.08, r * r * Math.abs(l.y) * 0.05));
    }
    t.wet = true;
    const up = t.floats ? 18 : 4.6;
    const drag = Math.exp(-3 * deep * dt * k);
    l.x *= drag;
    l.z *= drag;
    l.y = l.y * drag * drag + up * deep * dt * k * k;
    t.body.setLinvel(l, t.floats || !t.body.isSleeping());
    return true;
  }

  displace(i, depth) {
    const { field: f } = this.engine, n = f.width;
    const share = Math.min(depth, f.water[i] * 0.5) / 4;
    for (const j of [i - 1, i + 1, i - n, i + n]) {
      if (j < 0 || j >= f.water.length || Math.abs(j % n - i % n) > 1 ||
          f.sealed[j] || f.ice[j] > 0 || f.ground[j] > f.ground[i] + f.water[i]) continue;
      f.water[i] -= share;
      f.water[j] += share;
    }
    this.engine.active = 12;
  }
}
