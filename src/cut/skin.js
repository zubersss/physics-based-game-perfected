// What a piece cut out of the land looks like: on top the ground it took along,
// below and at its sides the soil and the rock it was cut from. Each of its points
// remembers where it was in the land and how deep it lay there, so the layers of
// the rock run on across a cut, and a mountain top that has come down still
// carries the pattern of the mountain it stood on.
import * as THREE from 'three/webgpu';
import { attribute, varying, vec3, vec4, float, texture, normalize, normalGeometry, positionWorld, modelWorldMatrix, smoothstep, mix, max } from 'three/tsl';
import { surface, airLight, lens, inReach, onMap } from '../world/light.js';
import { groundSkin } from '../world/land.js';
import { SHADOW_LAYER } from '../world/shadows.js';

// One material for all of them. How much soil there is before the rock begins: about two metres.
export function skinOf(V, ground) {
  const home = varying(attribute('aO', 'vec4')), seen = varying(attribute('aS', 'vec4')), P = vec3(home.x.sub(lens.origin.x), home.y, home.z.sub(lens.origin.y)), deep = home.w, N = normalize(varying(normalGeometry));
  const soil = smoothstep(0.03, 0.14, deep), cold = V.country ? texture(ground.maps.lie, onMap(P)).b : float(0), stone = smoothstep(mix(float(1.7), float(0.25), cold), mix(float(2.6), float(0.6), cold), deep), given = { near: inReach(positionWorld), normal: N, slope: vec4(0.5, 0.5, 1, max(seen.a, soil.mul(0.74))), ground: vec4(seen.rgb, mix(soil.mul(0.98), 1, stone)), at: positionWorld, natural: soil.oneMinus() };
  const { colour, normal, base, wet, rough, sunny, open } = groundSkin(V, ground, P, given), turn = (v) => normalize(modelWorldMatrix.mul(vec4(v, 0)).xyz);
  return surface({ colour, normal: turn(normal), smooth: turn(base), air: airLight(positionWorld), farShade: true, gloss: wet.mul(0.9), rough, sky: V.tex.sky, ...(sunny ? { sunny, open } : {}) });
}

const _a = new THREE.Matrix4(), _b = new THREE.Matrix4(), _n = new THREE.Matrix3();
// The picture of one piece. Its shape is drawn the way it lay in the land, and only
// its matrix turns it to how it lies now: so the rock knows which of its sides was up.
export class Picture {
  constructor(slab, material) {
    const home = _a.extractRotation(slab.home ?? slab.m), e = home.elements, turned = Math.abs(e[0] - 1) + Math.abs(e[5] - 1) + Math.abs(e[10] - 1) > 1e-7; let g = slab.geom; this.own = turned; this.back = turned ? home.clone().invert() : null;
    if (turned) { const q = g; g = new THREE.BufferGeometry(); g.setAttribute('position', q.attributes.position.clone().applyMatrix4(home)); g.setAttribute('normal', q.attributes.normal.clone().applyNormalMatrix(_n.setFromMatrix4(home))); for (const k of ['aO', 'aS']) g.setAttribute(k, q.attributes[k]); g.computeBoundingSphere(); }
    const m = this.mesh = new THREE.Mesh(g, material); m.name = 'cut piece'; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.layers.enable(SHADOW_LAYER); m.layers.enable(2); m.renderOrder = 3;
  }
  // Puts it where the piece is; the scene's own zero point lies at (ox, oz) on the map.
  place(slab, ox, oz) { const { mesh: m } = this; m.matrix.copy(slab.m); if (this.back) m.matrix.multiply(this.back); m.matrix.elements[12] -= ox; m.matrix.elements[14] -= oz; m.matrixWorldNeedsUpdate = true; }
  close() { if (this.own) this.mesh.geometry.dispose(); }
}
// A scrap of the same kind, to make the material ready with before anything is cut.
export function scrap(material) { const g = new THREE.BufferGeometry(); for (const [k, n, v] of [['position', 3, [0, 0, 0, 0, 0, 1, 1, 0, 0]], ['normal', 3, [0, 1, 0, 0, 1, 0, 0, 1, 0]], ['aO', 4, Array(12).fill(0)], ['aS', 4, Array(12).fill(0.5)]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; m.layers.enable(SHADOW_LAYER); m.frustumCulled = false; return m; }
