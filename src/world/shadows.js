// Tree shadows, drawn in a dozen calls. The shadow map does not need every
// tree as its own object: all trees of one kind share a shape, and each only
// says where it stands. Nothing here is ever seen directly.
import * as THREE from 'three/webgpu';
import { attribute, texture, positionGeometry, vec2, vec3, vec4, float, mix, step, smoothstep, varying, cross, dot, abs, normalize, cameraPosition, userData } from 'three/tsl';

export const SHADOW_LAYER = 3;
const ROOM = 200;                                // most trees of one kind and detail in the box
const STEPS = [16, 30], SHARE = [0.42, 0.18], GROW = [1.1, 1.65];   // wood in three steps, leaves in two

export function buildTreeShadows(stage, V, plants) {
  const row = (i) => attribute(`row${i}`, 'vec4'), R = [row(0), row(1), row(2)], leaf = attribute('leafy', 'vec4');
  const place = (p) => { const q = vec4(p, 1); return vec3(dot(R[0], q), dot(R[1], q), dot(R[2], q)); };
  const turned = (v) => normalize(vec3(dot(R[0].xyz, v), dot(R[1].xyz, v), dot(R[2].xyz, v)));

  const n = attribute('norm', 'vec4'), wood = new THREE.NodeMaterial();
  wood.positionNode = place(positionGeometry.add(n.xyz.mul(leaf.w.mul(smoothstep(3.4, 0.6, positionGeometry.y)))));

  const card = attribute('card', 'vec4'), grow = attribute('grow', 'vec4'), face = attribute('face', 'vec4'), round = attribute('round', 'vec4'), q = positionGeometry.xy;
  const facing = abs(dot(turned(face.xyz), normalize(cameraPosition.sub(place(card.xyz))))), size = card.w.mul(userData('grow', 'float')).mul(smoothstep(0.05, 0.42, facing));
  const col = mix(leaf.x, leaf.y, step(round.w, leaf.z)), uv = varying(vec2(col.add(0.5).add(q.x).div(4), step(0.5, face.w).add(1).sub(q.y).div(2)));
  const leaves = new THREE.NodeMaterial(); leaves.side = THREE.DoubleSide; leaves.alphaTest = 0.5;
  leaves.colorNode = vec4(vec3(0), texture(V.tex.leaves_c, uv).a);
  leaves.positionNode = place(card.xyz.add(cross(grow.xyz, face.xyz).mul(q.x.mul(size))).add(grow.xyz.mul(q.y.mul(size))));

  // The leaf cards of one tree as a plain shape: four corners a card.
  const crown = (kind, L) => {
    const cards = Math.round(V.layout.info[kind].cards * SHARE[L]), pos = new Float32Array(cards * 12), idx = new Uint16Array(cards * 6), g = {};
    for (let i = 0; i < cards; i++) { pos.set([-0.36, 0, 0, 0.36, 0, 0, 0.36, 1, 0, -0.36, 1, 0], i * 12); idx.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6); }
    g.position = new THREE.BufferAttribute(pos, 3);
    for (const a of ['card', 'grow', 'face', 'round']) {
      const from = V.array(`${kind}.${a}`), to = new from.constructor(cards * 16);
      for (let i = 0; i < cards; i++) for (let k = 0; k < 4; k++) to.set(from.subarray(i * 4, i * 4 + 4), (i * 4 + k) * 4);
      g[a] = new THREE.BufferAttribute(to, 4, a !== 'card');
    }
    return { attributes: g, index: new THREE.BufferAttribute(idx, 1) };
  };
  const batch = ({ attributes, index }, mat, bigger = 1) => {
    const g = new THREE.InstancedBufferGeometry(), data = new Float32Array(ROOM * 16), buffer = new THREE.InstancedInterleavedBuffer(data, 16); buffer.setUsage(THREE.DynamicDrawUsage);
    for (const a in attributes) g.setAttribute(a, attributes[a]);
    ['row0', 'row1', 'row2', 'leafy'].forEach((a, i) => g.setAttribute(a, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'tree shadows'; mesh.userData.grow = bigger; mesh.frustumCulled = false; mesh.castShadow = true; mesh.layers.set(SHADOW_LAYER); stage.scene.add(mesh);
    let count = 0;
    return {
      start() { count = 0; },
      add({ t, matrix: { elements: e } }) { if (count < ROOM) data.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], t.a, t.b, t.mix, (t.wide - 1) * 0.11], count++ * 16); },
      done() { g.instanceCount = count; mesh.visible = count > 0; buffer.clearUpdateRanges(); buffer.addUpdateRange(0, count * 16); buffer.needsUpdate = true; },
    };
  };
  const kinds = {};
  for (const k of ['maple', 'spread', 'shrub', 'shrub2']) {
    const bare = (L) => { const { attributes: { position, norm }, index } = V.shape(`${k}${L}`); return batch({ attributes: { position, norm }, index }, wood); };
    kinds[k] = { wood: [bare(1), bare(2), bare(3)], leaves: [0, 1].map((L) => batch(crown(k, L), leaves, GROW[L])) };
  }
  const all = Object.values(kinds).flatMap((k) => [...k.wood, ...k.leaves]);

  // Gathers the trees whose shadow can fall inside the lit box.
  return (camera, centre, toSun, reach) => {
    const r = new THREE.Vector3(0, 1, 0).cross(toSun).normalize(), u = new THREE.Vector3().crossVectors(toSun, r), d = new THREE.Vector3();
    for (const b of all) b.start();
    for (const p of plants) {
      const { t } = p, I = V.layout.info[t.kind], w = Math.hypot(I.reach, I.height * 0.5) * 1.05 * t.scale;
      d.set(t.x, t.y + I.height * 0.55 * t.scale, t.z).sub(centre);
      if (Math.abs(d.dot(r)) > reach + w || Math.abs(d.dot(u)) > reach + w) continue;
      const k = kinds[t.kind], far = Math.hypot(t.x - camera.position.x, t.z - camera.position.z), L = far < STEPS[0] ? 0 : far < STEPS[1] ? 1 : 2;
      k.wood[L].add(p); k.leaves[L >> 1].add(p);
    }
    for (const b of all) b.done();
  };
}
