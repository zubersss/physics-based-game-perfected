// Stones out of the valley floor. Until something lifts one it is part of its
// square of ground; lifted, it becomes a body of its own.
import * as THREE from 'three/webgpu';
import { MOVING_LAYER } from '../world/light.js';

const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), M = new THREE.Matrix4(), size = new THREE.Vector3();

export class Boulders {
  constructor(stage, map, bodies) { this.stage = stage; this.map = map; this.bodies = bodies; this.shapes = []; this.list = []; this.group = new THREE.Group(); this.group.name = 'lifted stones'; stage.scene.add(this.group); }
  shape(k, L) {
    const { V } = this.map, key = k * 4 + L; if (this.shapes[key]) return this.shapes[key]; const { p, n, u, i, c } = V.rocks[k][L], nor = new Int8Array(n), y = V.layout.info.rockLayer[k] ? 127 : 0; for (let j = 3; j < nor.length; j += 4) nor[j] = y;
    let lo = 1e9, hi = -1e9; for (let j = 1; j < p.length; j += 3) { lo = Math.min(lo, p[j]); hi = Math.max(hi, p[j]); } const g = new THREE.BufferGeometry(), mid = (lo + hi) / 2, at = new Float32Array(p); for (let j = 1; j < at.length; j += 3) at[j] -= mid; g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('norm', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); if (c) g.setAttribute('dye', new THREE.BufferAttribute(c, 4, true)); g.setIndex(new THREE.BufferAttribute(i, 1)); g.mid = mid; return this.shapes[key] = g;
  }
  // The nearest stone to a place that is worth lifting.
  find(x, z, r, least = 0.22) { const { stones, ground } = this.map; let best = null, near = r; for (const c of stones.cells.values()) if (Math.abs(c.cx - ground.ox - x) < 16 && Math.abs(c.cz - ground.oz - z) < 16) for (const s of c.stones) { const k = stones.size(s); if (k < least || k > 1.7) continue; const d = Math.max(0, Math.hypot(s.x - ground.ox - x, s.z - ground.oz - z) - k); if (d < near) { near = d; best = { s, cell: c }; } } return best; }
  lift({ s, cell }) {
    const { stones, ground } = this.map, L = 1, g = this.shape(s.kind, L), hull = new Float32Array(this.shape(s.kind, 3).attributes.position.array).map((v) => v * s.scale), turn = q.setFromAxisAngle(up, s.yaw).clone(), x = s.x - ground.ox, z = s.z - ground.oz, y = s.y + g.mid * s.scale, r = stones.size(s);
    const t = this.bodies.add({ x, y: y + 0.03, z, turn, shapes: [{ hull }], density: 2100, size: r, friction: 0.9, stuff: 3, stone: s, hit: (dv) => this.hit(t, dv) }); if (!t) return null;
    cell.stones.splice(cell.stones.indexOf(s), 1); cell.levels = []; stones.stale = true; if (!cell.stones.length) { cell.mesh.visible = cell.plain.visible = false; cell.shown = cell.shaded = false; } const own = stones.matOf(s.kind), mesh = new THREE.Mesh(g, own), shade = new THREE.Mesh(this.shape(s.kind, 2), own); shade.layers.set(MOVING_LAYER); shade.castShadow = true; mesh.receiveShadow = true; for (const m of [mesh, shade]) { m.matrixAutoUpdate = false; this.group.add(m); } Object.assign(t, { mesh, shade, scale: s.scale, cell, home: { x: s.x, y, z: s.z, q: turn }, keep: true }); this.list.push(t); this.pose(t);
    this.map.bits.toss(3, 26, { x, y: s.y + 0.1, z, spread: r * 0.8, vy: 2.2, wild: 1.8, life: 4 }, true); this.map.bits.toss(0, 12, { x, y: s.y + 0.1, z, spread: r, vy: 0.5, wild: 0.7, life: 1.6 }); this.map.wind.paint(x, z, r * 1.1, { swept: 1 }); return t;
  }
  pose(t) { M.compose(size.set(t.x, t.y, t.z).clone(), t.q, new THREE.Vector3().setScalar(t.scale * (t.gulped ? 1e-3 : 1))); for (const m of [t.mesh, t.shade]) { m.matrix.copy(M); m.matrixWorldNeedsUpdate = true; } }
  hit(t, dv) { const k = Math.min(1, (dv - 1) / 7) * Math.min(1, t.size + 0.3), { bits, ground } = this.map; if (k < 0.03) return; const y = Math.max(t.y - t.size * 0.7, ground.height(t.x, t.z)); bits.toss(3, Math.round(4 + 22 * k), { x: t.x, y, z: t.z, spread: t.size * 0.7, vy: 1.5 + 2 * k, wild: 1.8, life: 3 }, true); bits.toss(0, Math.round(4 + 24 * k), { x: t.x, y, z: t.z, spread: t.size, vy: 0.5, wild: 1.3, life: 2 }); this.stage.sound?.play(['hit3', 'hit4', 'slam1'], { at: t, gain: 0.2 + 0.7 * k, rate: 0.7, reach: 20 }); this.map.powers?.shock(t.x, t.y, t.z, 0.55 * k, 16); this.map.wind.paint(t.x, t.z, t.size * 1.2, { swept: 0.8 * k }); }
  // Home again, into the ground it came from.
  mend(x, z, r) { let did = 0; for (const t of this.list) if (!t.back && Math.hypot(t.x - x, t.z - z) < r) { t.back = { t: 0, x: t.x, y: t.y, z: t.z, q: t.q.clone() }; this.bodies.remove(t); did++; } return did; }
  update(dt) {
    const { ground, stones } = this.map; for (const t of [...this.list]) {
      if (t.back) { const b = t.back; b.t += dt / 1.1; const k = Math.min(1, b.t), e = k * k * (3 - 2 * k), h = t.home; t.x = b.x + (h.x - ground.ox - b.x) * e; t.y = b.y + (h.y - b.y) * e + Math.sin(e * Math.PI) * 0.8; t.z = b.z + (h.z - ground.oz - b.z) * e; t.q.copy(b.q).slerp(h.q, e); this.pose(t); if (k >= 1) { this.drop(t); if (!t.cell.gone) { t.cell.stones.push(t.stone); t.cell.levels = []; stones.stale = true; } } }
      else if (!t.body) this.drop(t); else if (t.moved || t.gulped) this.pose(t);
    }
  }
  drop(t) { this.list.splice(this.list.indexOf(t), 1); this.group.remove(t.mesh, t.shade); }
  shift(dx, dz) { for (const t of this.list) { if (t.back) { t.back.x -= dx; t.back.z -= dz; } this.pose(t); } }
}
