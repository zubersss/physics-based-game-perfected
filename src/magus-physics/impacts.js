import { Vector3 } from 'three/webgpu';

// Structural contacts only. Rapier already resolves motion. The energy lost
// along the contact normal can also tear a beam out or bend a standing tree.
// Indices match Ruin's wood, clay, straw, rock. These are gameplay thresholds
// in joules for a reference piece, not engineering properties.
const FRACTURE = [1300, 790, 170, 4200];
const TRANSFER = [0.78, 0.65, 0.12, 0.95];
const DENSITY = [620, 1500, 140, 2300];
const MAX_PROBES = 240, MAX_PAIRS = 96, MAX_HITS = 4;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

// Resolve the struck part on a house still represented by rough boxes.
// As soon as it opens, Rapier colliders identify the exact surviving pieces.
function struckPart(h, hit, live) {
  if (live?.walls) {
    for (const [p, collider] of live.walls) if (hit.collider === collider) return p;
    return -1;
  }
  const { mid, half, stuff } = h.I;
  const x = hit.at.x - h.lx, z = hit.at.z - h.lz;
  const u = x * h.cos - z * h.sin, v = x * h.sin + z * h.cos, y = hit.at.y - h.y;
  let nearest = -1, best = 0.85 ** 2;
  for (let p = 0; p < stuff.length; p++) {
    if (live?.gone[p]) continue;
    const i = p * 3;
    const dx = Math.max(0, Math.abs(u - mid[i]) - half[i]);
    const dy = Math.max(0, Math.abs(y - mid[i + 1]) - half[i + 1]);
    const dz = Math.max(0, Math.abs(v - mid[i + 2]) - half[i + 2]);
    const dd = dx * dx + dy * dy + dz * dz;
    if (dd < best) { best = dd; nearest = p; }
  }
  return nearest;
}

// Effective inverse mass at the contact. A glancing contact at the far
// end of a rotating trunk has a different lever arm from a head-on blow.
function inverseMass(t, n, at) {
  const c = t.body.worldCom(), I = t.body.effectiveWorldInvInertia();
  const x = at.x - c.x, y = at.y - c.y, z = at.z - c.z;
  const a = y * n.z - z * n.y, b = z * n.x - x * n.z, d = x * n.y - y * n.x;
  return 1 / t.mass + a * a * I.m11 + b * b * I.m22 + d * d * I.m33 +
    2 * (a * b * I.m12 + a * d * I.m13 + b * d * I.m23);
}

export class Impacts {
  constructor(powers) {
    this.p = powers;
    this.axes = [new Vector3(), new Vector3()];
    this.targets = new WeakMap();
    this.pending = new Map();
    this.pair = this.pair.bind(this);
    this.contact = this.contact.bind(this);
    this.reset();
  }

  // No strong references to unloaded buildings or replaced Rapier colliders.
  wall(collider, h) {
    if (h.plan !== 5) this.targets.set(collider, { house: h, target: h });
  }
  post(collider, tree) { this.targets.set(collider, { target: tree }); }

  reset() {
    this.clock = 0;
    this.cursor = 0;
    this.pending.clear();
    this.recent = new WeakMap();
    this.wear = new WeakMap();
  }

  // Surface rebuilds the barrier mask each tick. Sample the first collider
  // (the shaft of a tree, ignoring leafy crown spheres) along its long axis.
  // Up to 41 samples per body, 180 bodies. Never alter map rivers or mass.
  obstacles(field) {
    const { bodies, held } = this.p;
    for (const t of bodies.things) {
      if (!t.body || t.gone || t === held?.t || t.mass < 45 || t.still < 0.15) continue;
      const c = t.body.numColliders() ? t.body.collider(0) : null;
      if (!c) continue;
      const { halfHeight, halfExtents: box } = c.shape;
      const center = c.translation();
      let radius = c.shape.radius ?? t.size ?? 0.5, span = 0;
      const axis = this.axes[0].set(0, 1, 0);
      if (box) {
        const q = c.rotation();
        const k = box.x >= box.y && box.x >= box.z ? 0 : box.y >= box.z ? 1 : 2;
        span = Math.max(box.x, box.y, box.z);
        axis.set(0, 0, 0).setComponent(k, 1).applyQuaternion(q);
        // Vertical projection of the cross-section orthogonal to the beam.
        radius = 0;
        for (let a = 0; a < 3; a++) {
          if (a === k) continue;
          const cross = this.axes[1].set(0, 0, 0).setComponent(a, 1).applyQuaternion(q);
          radius += Math.abs(cross.y) * (a === 0 ? box.x : a === 1 ? box.y : box.z);
        }
      } else if (halfHeight > 0) {
        span = halfHeight;
        axis.applyQuaternion(c.rotation());
      }
      const steps = Math.min(40, Math.ceil(4 * span));
      for (let j = 0; j <= steps; j++) {
        const d = steps ? span * (2 * j / steps - 1) : 0;
        const i = field.index(center.x + axis.x * d, center.z + axis.z * d);
        if (i < 0) continue;
        const clearance = center.y + axis.y * d - field.ground[i];
        if (Math.abs(clearance) <= radius + 0.18) field.sealed[i] = 1;
      }
    }
  }

  // Called after EACH fixed step. A strike in substep one can be gone by
  // substep two. Never create/remove bodies inside Rapier contact callbacks.
  collect(h) {
    const { bodies: { world, things }, held, stopped, reeling } = this.p;
    if (stopped || reeling || !things.length) return;
    this.pairs = MAX_PAIRS;
    let left = MAX_PROBES;
    this.cursor %= things.length;
    for (let i = 0; i < things.length && this.pairs > 0 && left > 0; i++) {
      const t = things[this.cursor];
      this.cursor = (this.cursor + 1) % things.length;
      const body = t.body;
      if (t === held?.t || t.gone || !body || !body.isDynamic() || body.isSleeping() || !(t.mass > 0)) continue;
      this.source = t;
      this.support = 9.81 * h * Math.abs(t.heavy);
      const count = body.numColliders();
      for (let j = 0; j < count && this.pairs > 0 && left > 0; j++, left--) {
        this.moving = body.collider(j);
        world.contactPairsWith(this.moving, this.pair);
      }
    }
    this.source = this.moving = this.fixed = this.owner = null;
  }

  pair(collider) {
    const owner = this.targets.get(collider);
    if (!owner || this.pairs <= 0) return;
    const t = this.source, target = owner.target;
    if (target.gone || target.due || target.mending || target.down || target.hidden ||
        t.tree?.of === target || (t.of === target && t.age < 0.25)) return;
    if (this.recent.get(t)?.get(target) > this.clock) return;
    this.pairs--;
    this.owner = owner;
    this.fixed = collider;
    this.p.bodies.world.contactPair(this.moving, collider, this.contact);
  }

  contact(m, flipped) {
    if (!m.numSolverContacts()) return;
    let impulse = 0;
    for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i);
    const t = this.source;
    // Subtract neither gravity nor inertia twice. A supporting contact
    // alone can have a large angular lever, especially under heavy gravity.
    if (!(impulse > Math.max(0.25, 1.15 * this.support) * t.mass)) return;
    const at = m.solverContactPoint(0), n = m.normal();
    if (!at) return;
    const speed = impulse * inverseMass(t, n, at);
    if (!Number.isFinite(speed) || speed < Math.max(2.3, 2 * this.support)) return;
    // Use normal impulse only: sliding and weight alone mustn't fell trees.
    const energy = 0.5 * impulse * Math.min(45, speed) * (TRANSFER[t.stuff] ?? 0.7) * (t.wet ? 0.85 : 1);
    const { target, house, sheet } = this.owner;
    if (!Number.isFinite(energy) || energy < 24 || (this.pending.get(target)?.energy ?? 0) >= energy) return;
    const s = flipped ? -1 : 1;
    this.pending.set(target, { at, energy, source: t, house, sheet, collider: this.fixed, nx: n.x * s, ny: n.y * s, nz: n.z * s });
  }

  // Apply only the strongest contact per target across colliders and
  // substeps. Fresh debris doesn't participate until the next frame.
  update(dt) {
    if (this.p.stopped || this.p.reeling) { this.pending.clear(); return; }
    this.clock += dt;
    if (!this.pending.size) return;
    const events = Array.from(this.pending).sort((a, b) => b[1].energy - a[1].energy);
    this.pending.clear();
    let count = 0;
    for (const [target, hit] of events) {
      if (!hit.source.body || target.gone || target.due || target.down) continue;
      let contacts = this.recent.get(hit.source);
      if (!contacts) this.recent.set(hit.source, contacts = new WeakMap());
      contacts.set(target, this.clock + 0.18);
      if (this.p.pace(hit.at.x, hit.at.z) === 0) hit.energy *= 1.3; // brittle when frozen
      if (hit.sheet) hit.sheet.fracture(target, hit);
      else if (hit.house) this.damageWall(target, hit);
      else this.damageTree(target, hit);
      if (++count === MAX_HITS) break;
    }
  }

  damageTree(tree, { nx, nz, at, energy, source }) {
    const lever = clamp((at.y - tree.y) / (2 * tree.t.scale), 0.35, 1.6);
    const char = clamp(tree.fire ?? 0, 0, 1);
    const amount = Math.min(1.8, energy / 2200 * lever * (1 + 1.8 * char) * (tree.wet > 0 ? 0.85 : 1));
    if (amount < 0.035) return;
    if (Math.hypot(nx, nz) < 0.1) { nx = tree.x - source.x; nz = tree.z - source.z; }
    const length = Math.hypot(nx, nz) || 1;
    nx /= length; nz /= length;
    tree.vx += nx * amount * 6;
    tree.vz += nz * amount * 6;
    // Existing damage, fracture meshes, time reversal and one-tree-per-frame queue.
    this.p.hurt(tree, nx, nz, amount);
  }

  damageWall(h, hit) {
    const { ruin } = this.p;
    let live = ruin.live.get(h);
    if (live?.back || live?.home) return;
    const p = struckPart(h, hit, live);
    if (p < 0 || live?.gone[p]) return;
    const { stuff, half } = h.I, i = p * 3, material = stuff[p];
    const volume = 8 * half[i] * half[i + 1] * half[i + 2];
    const strength = FRACTURE[material] * clamp(Math.cbrt(volume / 0.12), 0.55, 2.2);
    // Local fatigue. Several distinct knocks on the same part can release it.
    let wear = this.wear.get(h);
    const prior = wear?.get(p);
    const damage = hit.energy / strength + (prior ? prior.damage * Math.exp(-(this.clock - prior.time) / 12) : 0);
    if (damage < 1) {
      if (!wear) this.wear.set(h, wear = new Map());
      if (wear.size >= 24 && !wear.has(p)) wear.delete(wear.keys().next().value);
      wear.set(p, { damage, time: this.clock });
      return;
    }
    live ??= ruin.open(h);
    if (!live) return;
    wear?.delete(p);
    // Release one actual structural member. Ruin.weigh handles the loss of
    // support rather than applying a second, indiscriminate area blast.
    const mass = Math.max(1, live.plan.size[p] * DENSITY[material]);
    const speed = Math.min(9, Math.sqrt(0.45 * hit.energy / mass));
    ruin.loosen(live, p, hit.nx * speed, hit.ny * speed, hit.nz * speed, Math.min(4, speed));
    if (live.check <= 0) live.check = 0.03;
    const { x, y, z } = hit.at;
    ruin.burst(x, y, z, h, Math.min(8, damage));
    this.p.shock(x, y, z, Math.min(0.65, speed * 0.08), 20);
    this.p.frighten(x, z, 18);
  }
}
