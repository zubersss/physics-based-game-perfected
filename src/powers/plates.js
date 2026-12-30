// Ground that a power has changed: slabs of it, cracked and heaved under too
// much weight; and the small round field that has no end. Both are cut from
// the same scanned ground that lies everywhere else, so they belong to it.
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, positionGeometry, positionWorld, vec2, vec3, vec4, float, int, dot, normalize, length, mix, smoothstep, floor, fract, max, min, abs, select, varying, sin, uint, hash } from 'three/tsl';
import { surface, placed, groundHeight, groundLight, lens } from '../world/light.js';
import { groundSkin } from '../world/land.js';

const SIDE = 128, LOOP = 3.4;
const lot = (n, k) => hash(uint(int(n.x).add(32768)).mul(1973).add(uint(int(n.y).add(32768)).mul(9277)).add(k * 26699));
// Broken ground: which slab a place belongs to, and how far it is from the
// nearest crack.
const slab = (p) => Fn(() => {
  const n = floor(p).toVar(), f = p.sub(n).toVar(), best = float(9).toVar(), way = vec2(0).toVar(), id = vec2(0).toVar(), gap = float(9).toVar();
  Loop({ start: 0, end: 9, type: 'int' }, ({ i }) => { const g = vec2(float(i.mod(3)).sub(1), float(i.div(3)).sub(1)), c = n.add(g), r = g.add(vec2(lot(c, 1), lot(c, 2))).sub(f).toVar(), d = dot(r, r).toVar(), nearer = d.lessThan(best).toVar(); way.assign(select(nearer, r, way)); id.assign(select(nearer, c, id)); best.assign(select(nearer, d, best)); });
  Loop({ start: 0, end: 9, type: 'int' }, ({ i }) => { const g = vec2(float(i.mod(3)).sub(1), float(i.div(3)).sub(1)), c = n.add(g), r = g.add(vec2(lot(c, 1), lot(c, 2))).sub(f).toVar(), to = r.sub(way).toVar(), l = dot(to, to).toVar(); gap.assign(min(gap, select(l.greaterThan(1e-4), dot(way.add(r).mul(0.5), to.div(l.max(1e-4).sqrt())), 9))); });
  return vec4(gap, lot(id, 3), lot(id, 4), lot(id, 5));
})();

export class Plates {
  constructor(stage, map) { this.stage = stage; this.map = map; this.broken = []; this.loops = []; this.group = new THREE.Group(); this.group.name = 'broken ground'; stage.scene.add(this.group); this.time = uniform(0); }
  sheet(mat) { this.square ??= (() => { const g = new THREE.PlaneGeometry(2, 2, SIDE, SIDE); g.rotateX(-Math.PI / 2); return g; })(); const o = new THREE.Mesh(this.square, mat); o.frustumCulled = false; o.matrixAutoUpdate = false; o.receiveShadow = true; o.visible = false; this.group.add(o); return o; }

  // --- broken -------------------------------------------------------------------
  build() {
    const { V, ground } = this.map, at = uniform(new THREE.Vector4()), force = uniform(0), grown = uniform(0), P = positionWorld, skin = groundSkin(V, ground, P);
    const where = (xz) => { const q = xz.add(lens.origin), w = vec2(sin(q.y.mul(1.7).add(sin(q.x.mul(2.9)))), sin(q.x.mul(1.9).add(sin(q.y.mul(3.1))))).mul(0.13); return slab(q.add(w).div(1.12)); };
    const out = (xz) => length(xz.sub(at.xy)).div(at.z), much = (r) => force.mul(smoothstep(1, 0.72, r)).mul(smoothstep(grown, grown.sub(0.12), r));
    const seen = varying(out(P.xz)), k = much(seen), cell = where(P.xz).toVar(), wide = k.mul(0.075).mul(cell.w.mul(0.8).add(0.5)).add(1e-4), deep = smoothstep(wide, wide.mul(0.35), cell.x).mul(smoothstep(0, 0.12, k)), lip = smoothstep(wide.mul(3.2), wide, cell.x).mul(deep.oneMinus()).mul(k);
    const tip = vec3(cell.y.sub(0.5), 0, cell.z.sub(0.5)).mul(k.mul(0.62)), soil = vec3(0.105, 0.070, 0.042), c = mix(mix(skin.colour.rgb, soil.mul(2.3), lip.mul(0.75)), soil.mul(0.10), deep);
    const mat = surface({ colour: vec4(c, 1), normal: normalize(skin.normal.add(tip)), smooth: normalize(skin.base.add(tip)), light: groundLight(P).mul(deep.mul(0.85).oneMinus()), farShade: true, gloss: skin.wet.mul(0.9).mul(deep.oneMinus()), rough: skin.rough, sky: V.tex.sky });
    // Whole slabs stand up and lean; the cracks between them stay down.
    mat.positionNode = placed(Fn(() => { const p = at.xy.add(positionGeometry.xz.mul(at.z)), r = length(positionGeometry.xz), m = much(r), s = where(p), lean = s.y.sub(0.5).mul(s.z.sub(0.5)).mul(0.5), h = s.w.mul(0.17).add(0.05).add(lean).max(0.03).mul(m).mul(smoothstep(0.02, 0.11, s.x)); return vec3(p.x, groundHeight(vec3(p.x, 0, p.y)).add(h).add(select(r.lessThan(1), 0.012, -0.3)), p.y); })());
    mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; const mesh = this.sheet(mat); mesh.name = 'cracks'; return { mesh, at, force, grown, x: 0, z: 0, r: 1, k: 0, want: 0, left: 0, ring: 0 };
  }
  // Breaks the ground round a place; the same ground is only broken further.
  crack(x, z, r, want, left = 30) {
    let o = this.broken.find((q) => q.mesh.visible && Math.hypot(q.x - x, q.z - z) < 1); if (!o) { o = this.broken.find((q) => !q.mesh.visible) ?? (this.broken.length < 2 ? (this.broken.push(this.build()), this.broken.at(-1)) : this.broken.reduce((a, b) => (a.left < b.left ? a : b))); Object.assign(o, { x, z, k: 0, want: 0, ring: 0 }); }
    o.r = r; o.want = Math.max(o.want, want); o.left = left; o.mesh.visible = true; return o;
  }
  mend(x, z, r) { for (const o of this.broken) if (o.mesh.visible && Math.hypot(o.x - x, o.z - z) < r) { o.left = 0; o.want = 0; } }

  // --- without end ----------------------------------------------------------------
  // A circle a few steps wide. Toward its rim everything is smaller, for ever,
  // so whoever runs in it never comes to the edge.
  endless() {
    const { V, ground } = this.map, at = uniform(new THREE.Vector4()), power = uniform(0), P = positionWorld, d = P.xz.sub(at.xy), r = length(d).div(at.z).min(0.985).toVar(), wide = d.div(r.oneMinus()), Q = vec3(at.x.add(wide.x), P.y, at.y.add(wide.y)), skin = groundSkin(V, ground, Q), hard = r.oneMinus();
    const line = (v, w) => { const f = abs(fract(v.div(2).add(0.5)).sub(0.5)).mul(2); return smoothstep(w, 0, f); }, thin = float(0.018).div(hard), web = max(line(wide.x, thin), line(wide.y, thin)).mul(smoothstep(0.03, 0.2, hard)), beat = smoothstep(0.75, 1, sin(length(wide).mul(0.8).sub(this.time.mul(3)))), rim = smoothstep(0.90, 0.985, r.add(sin(wide.x.mul(1.3).add(this.time.mul(0.8))).mul(sin(wide.y.mul(1.7).sub(this.time.mul(0.6)))).mul(0.02)));
    const violet = vec3(0.62, 0.32, 1.5), glow = violet.mul(web.mul(0.18).add(web.mul(beat).mul(0.5)).add(rim.mul(rim).mul(0.42)).mul(power));
    const mat = surface({ colour: vec4(mix(skin.colour.rgb, skin.colour.rgb.mul(vec3(0.86, 0.82, 1.12)), 0.6), 1), normal: skin.normal, smooth: skin.base, light: groundLight(P), farShade: true, gloss: float(0), rough: skin.rough, sky: V.tex.sky, glow, dry: true });
    mat.positionNode = placed(Fn(() => { const g = positionGeometry.xz, l = length(g).max(1e-4), sq = max(abs(g.x), abs(g.y)), p = at.xy.add(g.mul(sq.div(l)).mul(at.z).mul(power)); return vec3(p.x, groundHeight(vec3(p.x, 0, p.y)).add(0.035), p.y); })());
    mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; const mesh = this.sheet(mat); mesh.name = 'endless'; return { mesh, at, power, x: 0, z: 0, k: 0, want: 0 };
  }
  open(x, z, r = LOOP) { let i = this.loops.findIndex((q) => !q.want && !q.mesh.visible); if (i < 0) { if (this.loops.length > 1) return null; i = this.loops.push(this.endless()) - 1; } const o = this.loops[i]; Object.assign(o, { x, z, r, want: 1, k: 0, hole: lens.loops[i].value }); o.mesh.visible = true; return o; }

  update(dt) {
    this.time.value = (this.time.value + dt) % 628;
    for (const o of this.broken) { if (!o.mesh.visible) continue; if ((o.left -= dt) < 0) o.want = 0; o.k += (o.want - o.k) * Math.min(1, dt * (o.want > o.k ? 9 : 0.8)); o.ring = Math.min(1.15, o.ring + dt * 3.4); o.at.value.set(o.x, o.z, o.r, 0); o.force.value = o.k; o.grown.value = o.ring; if (!o.want && o.k < 0.02) o.mesh.visible = false; }
    for (const o of this.loops) { if (!o.mesh.visible) continue; o.k += (o.want - o.k) * Math.min(1, dt * (o.want ? 11 : 8)); o.at.value.set(o.x, o.z, o.r, 0); o.power.value = o.k; o.hole.set(o.x, o.z, o.r * o.k, 1); if (!o.want && o.k < 0.02) { o.mesh.visible = false; o.hole.set(0, 0, 0, 0); } }
  }
  shift(dx, dz) { for (const o of [...this.broken, ...this.loops]) { o.x -= dx; o.z -= dz; } }
  clear() { for (const o of this.broken) { o.mesh.visible = false; o.want = o.k = 0; } for (const o of this.loops) { o.mesh.visible = false; o.want = o.k = 0; o.hole?.set(0, 0, 0, 0); } }
}
