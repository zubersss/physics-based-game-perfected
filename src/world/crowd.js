// Many trees in few draw calls. Every tree of one kind shares a shape; each
// tree is one row in a list saying where it stands and how it looks. The eye,
// the mirror and the shadows all draw from the same shapes with their own lists.
import * as THREE from 'three/webgpu';
import { attribute, vec2, vec3, vec4, dot, normalize, positionGeometry, smoothstep, sin, length, select, step, fract } from 'three/tsl';

export const KINDS = ['maple', 'spread', 'shrub', 'shrub2'];
export const SHARE = [0.68, 0.42, 0.27, 0.18], GROW = [0.9, 1.1, 1.36, 1.65];   // fewer, larger leaf cards with distance
const ROW = 36;

// One tree's row: its placing (three rows of a matrix), then leaf colours,
// tint, foot height, size, and the live state the wind and the powers change.
export const row = {
  r0: attribute('row0', 'vec4'), r1: attribute('row1', 'vec4'), r2: attribute('row2', 'vec4'),
  leafy: attribute('leafy', 'vec4'),       // leaf colour a, colour b, share of b, extra trunk width
  hue: attribute('hue', 'vec4'),           // tint, foot height
  live: attribute('live', 'vec4'),         // size, card growth, share of leaves gone, sway phase
  push: attribute('push', 'vec4'),         // how far the top leans now (x, z), and a moment ago (x, z)
  cut: attribute('cut', 'vec4'),           // what is left of a broken tree, see `broken`
  stir: attribute('stir', 'vec4'),         // how hard the leaves are stirred now and a moment ago, wetness, fire
};
export const place = (p) => { const q = vec4(p, 1); return vec3(dot(row.r0, q), dot(row.r1, q), dot(row.r2, q)); };
// A tree leans from the foot, more and more toward the top, and lies back by
// as much as its own length allows. Boughs swing a little by themselves.
const curve = (p, lean, stir, t) => {
  const h = p.y.sub(row.hue.w).max(0), k = h.mul(h).div(h.add(6)).mul(0.16), far = p.xz.sub(vec2(row.r0.w, row.r2.w)), out = length(far).mul(h.min(3)).mul(0.012), beat = sin(t.mul(1.9).add(row.live.w).add(far.x.mul(0.55)).add(far.y.mul(0.37))), s = lean.mul(k).add(vec2(beat, sin(t.mul(1.43).add(row.live.w.mul(2)).add(far.y.mul(0.5)))).mul(out).mul(stir.mul(0.5).add(0.12)));
  return p.add(vec3(s.x, dot(s, s).div(h.max(1)).mul(-0.5).add(beat.mul(out).mul(stir).mul(0.35)), s.y));
};
export const swayed = (p, now = true) => (now ? curve(p, row.push.xy, row.stir.x, air.time) : curve(p, row.push.zw, row.stir.y, air.was));
export const air = {};                      // the wind's clock, set by trees.js
export const turned = (v) => normalize(vec3(dot(row.r0.xyz, v), dot(row.r1.xyz, v), dot(row.r2.xyz, v)));
// A broken tree is drawn from the same shape as a whole one. Snapped: only what
// lies between two heights is left (x, y), the rest folds away into the middle
// of the break (z, w). Split down its length (x below -50): only one side is
// left of an upright plane, `y` metres out along (z, w).
const parted = () => { const c = row.cut, side = select(c.x.lessThan(-65), -1, 1); return { c, side, split: c.x.lessThan(-50), out: (p) => dot(p.xz, c.zw).sub(c.y).mul(side) }; };
export const broken = (p) => { const { c, side, split, out } = parted(), d = out(p), flat = p.xz.sub(c.zw.mul(side).mul(d)), high = p.y.greaterThan(1.75); return select(split, select(d.lessThan(0), select(high, vec3(c.z.mul(c.y), 1.75, c.w.mul(c.y)), vec3(flat.x, p.y, flat.y)), p), select(p.y.lessThan(c.x), vec3(c.z, c.x, c.w), select(p.y.greaterThan(c.y), vec3(c.z, c.y, c.w), p))); };
// Whether a place of a tree is on what is left of it.
export const standing = (p) => { const { c, split, out } = parted(); return select(split, step(0, out(p)), step(c.x, p.y).mul(step(p.y, c.y))); };
// How much of a leaf card is there: none on the lost part, fewer as leaves fall or burn.
export const leafLeft = (at, chance) => { const { c, split, out } = parted(), there = select(split, step(0, out(at)), step(c.x, at.y).mul(step(at.y, c.y))); return there.mul(step(row.live.z.add(smoothstep(0.75, 1.1, row.stir.w)), chance.mul(0.98).add(0.01))); };
export const woodShape = () => broken(positionGeometry.add(attribute('norm', 'vec4').xyz.mul(row.leafy.w.mul(smoothstep(3.4, 0.6, positionGeometry.y)))));
export const chanceOf = (a, b) => fract(a.mul(13.7).add(b.mul(5.13)).add(0.31));
export const WHOLE = [-40, 1e4, 0, 0];

// Every leaf card of a kind as one plain shape, four corners a card. The cards
// are stored in a shuffled order, so the first few of them are a thinner crown.
export function crowns(V) {
  const out = {};
  for (const kind of KINDS) {
    const cards = V.layout.info[kind].cards, pos = new Float32Array(cards * 12), idx = new Uint32Array(cards * 6), attributes = {};
    for (let i = 0; i < cards; i++) { pos.set([-0.36, 0, 0, 0.36, 0, 0, 0.36, 1, 0, -0.36, 1, 0], i * 12); idx.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6); }
    attributes.position = new THREE.BufferAttribute(pos, 3);
    for (const a of ['card', 'grow', 'face', 'round']) {
      const from = V.array(`${kind}.${a}`), to = new from.constructor(cards * 16);
      for (let i = 0; i < cards; i++) for (let k = 0; k < 4; k++) to.set(from.subarray(i * 4, i * 4 + 4), (i * 4 + k) * 4);
      attributes[a] = new THREE.BufferAttribute(to, 4, a !== 'card');
    }
    out[kind] = { attributes, index: new THREE.BufferAttribute(idx, 1), all: V.layout.info[kind].cards };
  }
  return out;
}

export class Batch {
  constructor(scene, { attributes, index }, material, { layer = 0, room = 64, share = null, grow = 1, name = 'trees', casts = false, order = 0, small = false }) {
    this.room = room; this.grow = grow; this.count = 0;
    this.data = new Float32Array(room * ROW);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, ROW);
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    for (const a in attributes) g.setAttribute(a, attributes[a]);
    ['row0', 'row1', 'row2', 'leafy', 'hue', 'live', 'push', 'stir', 'cut'].forEach((a, i) => g.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.setIndex(index); g.instanceCount = 0;
    if (share !== null) g.setDrawRange(0, share * 6);
    const m = this.mesh = new THREE.Mesh(g, material);
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = !casts && !small; m.renderOrder = order; m.castShadow = casts; m.layers.set(layer); m.visible = false;
    scene.add(m);
  }
  get triangles() { const g = this.geometry; return Math.min(g.index.count, g.drawRange.count) / 3; }
  start() { this.count = 0; }
  add(p) {
    if (this.count >= this.room) return;
    const e = p.matrix.elements, { t, tint: c } = p, d = this.data, k = p.cut ?? WHOLE; let o = this.count++ * ROW;
    d[o++] = e[0]; d[o++] = e[4]; d[o++] = e[8]; d[o++] = e[12]; d[o++] = e[1]; d[o++] = e[5]; d[o++] = e[9]; d[o++] = e[13]; d[o++] = e[2]; d[o++] = e[6]; d[o++] = e[10]; d[o++] = e[14];
    d[o++] = t.a; d[o++] = t.b; d[o++] = t.dead ? t.mix - 2 : t.mix; d[o++] = (t.wide - 1) * 0.11;
    d[o++] = c.x; d[o++] = c.y; d[o++] = c.z; d[o++] = p.foot ?? t.y;
    d[o++] = t.scale; d[o++] = this.grow; d[o++] = p.bare; d[o++] = p.phase;
    d[o++] = p.lx; d[o++] = p.lz; d[o++] = p.ox; d[o++] = p.oz; d[o++] = p.stir; d[o++] = p.stirred; d[o++] = p.wet; d[o++] = p.fire;
    d[o++] = k[0]; d[o++] = k[1]; d[o++] = k[2]; d[o] = k[3];
  }
  done() {
    this.geometry.instanceCount = this.count; this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.count * ROW); this.buffer.needsUpdate = true;
  }
}
