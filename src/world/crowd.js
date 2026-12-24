// Many trees in few draw calls. Every tree of one kind shares a shape; each
// tree is one row in a list saying where it stands and how it looks. The eye,
// the mirror and the shadows all draw from the same shapes with their own lists.
import * as THREE from 'three/webgpu';
import { attribute, vec3, vec4, dot, normalize, positionGeometry, smoothstep } from 'three/tsl';

export const KINDS = ['maple', 'spread', 'shrub', 'shrub2'];
export const SHARE = [0.68, 0.42, 0.27, 0.18], GROW = [0.9, 1.1, 1.36, 1.65];   // fewer, larger leaf cards with distance
const ROW = 28;

// One tree's row: its placing (three rows of a matrix), then leaf colours,
// tint, foot height, size, and the live state the wind and the powers change.
export const row = {
  r0: attribute('row0', 'vec4'), r1: attribute('row1', 'vec4'), r2: attribute('row2', 'vec4'),
  leafy: attribute('leafy', 'vec4'),       // leaf colour a, colour b, share of b, extra trunk width
  hue: attribute('hue', 'vec4'),           // tint, foot height
  live: attribute('live', 'vec4'),         // size, card growth, share of leaves gone, sway phase
  push: attribute('push', 'vec4'),         // a shove from a power: direction x, z, strength, wetness
};
export const place = (p) => { const q = vec4(p, 1); return vec3(dot(row.r0, q), dot(row.r1, q), dot(row.r2, q)); };
export const turned = (v) => normalize(vec3(dot(row.r0.xyz, v), dot(row.r1.xyz, v), dot(row.r2.xyz, v)));
export const woodShape = () => positionGeometry.add(attribute('norm', 'vec4').xyz.mul(row.leafy.w.mul(smoothstep(3.4, 0.6, positionGeometry.y))));

// Every leaf card of a kind as one plain shape, four corners a card. The cards
// are stored in a shuffled order, so the first few of them are a thinner crown.
export function crowns(V) {
  const out = {};
  for (const kind of KINDS) {
    const cards = Math.round(V.layout.info[kind].cards * SHARE[0]), pos = new Float32Array(cards * 12), idx = new Uint32Array(cards * 6), attributes = {};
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
  constructor(scene, { attributes, index }, material, { layer = 0, room = 64, share = null, grow = 1, name = 'trees', casts = false }) {
    this.room = room; this.grow = grow; this.count = 0;
    this.data = new Float32Array(room * ROW);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, ROW); this.buffer.setUsage(THREE.DynamicDrawUsage);
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    for (const a in attributes) g.setAttribute(a, attributes[a]);
    ['row0', 'row1', 'row2', 'leafy', 'hue', 'live', 'push'].forEach((a, i) => g.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.setIndex(index); g.instanceCount = 0;
    if (share !== null) g.setDrawRange(0, share * 6);
    const m = this.mesh = new THREE.Mesh(g, material);
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = !casts; m.castShadow = casts; m.layers.set(layer); m.visible = false;
    scene.add(m);
  }
  get triangles() { const g = this.geometry; return Math.min(g.index.count, g.drawRange.count) / 3; }
  start() { this.count = 0; }
  add(p) {
    if (this.count >= this.room) return;
    const e = p.matrix.elements, { t, tint: c } = p, d = this.data; let o = this.count++ * ROW;
    d[o++] = e[0]; d[o++] = e[4]; d[o++] = e[8]; d[o++] = e[12]; d[o++] = e[1]; d[o++] = e[5]; d[o++] = e[9]; d[o++] = e[13]; d[o++] = e[2]; d[o++] = e[6]; d[o++] = e[10]; d[o++] = e[14];
    d[o++] = t.a; d[o++] = t.b; d[o++] = t.mix; d[o++] = (t.wide - 1) * 0.11;
    d[o++] = c.x; d[o++] = c.y; d[o++] = c.z; d[o++] = t.y;
    d[o++] = t.scale; d[o++] = this.grow; d[o++] = p.bare; d[o++] = p.phase;
    d[o++] = p.push.x; d[o++] = p.push.y; d[o++] = p.push.z; d[o] = p.wet;
  }
  done() {
    this.geometry.instanceCount = this.count; this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.count * ROW); this.buffer.needsUpdate = true;
  }
}
