// Tree shadows, drawn in a dozen calls. The shadow map does not need every
// tree as its own object: all trees of one kind share a shape, and each only
// says where it stands. Nothing here is ever seen directly.
import * as THREE from 'three/webgpu';
import { attribute, texture, positionGeometry, vec2, vec3, vec4, mix, step, smoothstep, varying, cross, dot, abs, normalize, cameraPosition } from 'three/tsl';
import { KINDS, SHARE, GROW, row, place, turned, woodShape, Batch, leafLeft, chanceOf } from './crowd.js';

export const SHADOW_LAYER = 3;
const STEPS = [12, 25], ROOM = 200;              // detail falls off sooner than for the eye; most trees of one kind in the box

export function buildTreeShadows(stage, V, trees) {
  const { crown } = trees;
  const wood = new THREE.NodeMaterial(); wood.positionNode = place(woodShape());
  const card = attribute('card', 'vec4'), grow = attribute('grow', 'vec4'), face = attribute('face', 'vec4'), round = attribute('round', 'vec4'), q = positionGeometry.xy;
  const facing = abs(dot(turned(face.xyz), normalize(cameraPosition.sub(place(card.xyz))))), size = card.w.mul(row.live.y).mul(smoothstep(0.05, 0.42, facing)).mul(leafLeft(card.xyz, chanceOf(face.w, round.w)));
  const col = mix(row.leafy.x, row.leafy.y, step(round.w, row.leafy.z)), uv = varying(vec2(col.add(0.5).add(q.x).div(4), step(0.5, face.w).add(1).sub(q.y).div(2)));
  const leaves = new THREE.NodeMaterial(); leaves.side = THREE.DoubleSide; leaves.alphaTest = 0.5;
  leaves.colorNode = vec4(vec3(0), texture(V.tex.leaves_c, uv).a);
  leaves.positionNode = place(card.xyz.add(cross(grow.xyz, face.xyz).mul(q.x.mul(size))).add(grow.xyz.mul(q.y.mul(size))));

  const kinds = {}, common = { layer: SHADOW_LAYER, room: ROOM, casts: true, name: 'tree shadows' };
  for (const k of KINDS) {
    const bare = (L) => { const { attributes: { position, norm }, index } = V.shape(`${k}${L}`); return new Batch(stage.scene, { attributes: { position, norm }, index }, wood, common); };
    kinds[k] = { wood: [bare(1), bare(2), bare(3)], leaves: [1, 3].map((L) => new Batch(stage.scene, crown[k], leaves, { ...common, share: Math.round(crown[k].all * SHARE[L]), grow: GROW[L] })) };
  }
  if (trees.woodland) Object.assign(kinds, trees.woodland.shadows(Batch, common));
  const all = Object.values(kinds).flatMap((k) => [...k.wood, ...k.leaves]);

  // Gathers the trees whose shadow can fall inside the lit box.
  return (camera, centre, toSun, reach) => {
    const r = new THREE.Vector3(0, 1, 0).cross(toSun).normalize(), u = new THREE.Vector3().crossVectors(toSun, r), d = new THREE.Vector3();
    for (const b of all) b.start();
    for (const p of trees.all()) {
      const { t, ball } = p; d.copy(ball.center).sub(centre);
      if (Math.abs(d.dot(r)) > reach + ball.radius || Math.abs(d.dot(u)) > reach + ball.radius) continue;
      const k = kinds[t.kind], far = Math.hypot(p.x - camera.position.x, p.z - camera.position.z), L = far < STEPS[0] ? 0 : far < STEPS[1] ? 1 : 2;
      k.wood[L].add(p); if ((t.tone === undefined && !t.dead) || p.bare < 1) k.leaves[L >> 1].add(p);
    }
    for (const b of all) b.done();
  };
}
