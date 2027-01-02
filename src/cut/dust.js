// The dust of falling rock. The valley's own dust (sim/bits.js) comes by the handful
// and is a step across; what a mountain top throws up is as wide as a house, and each
// puff goes its own way. So there are only some hundreds of these, and they are
// reckoned here, by the same law as in Verdigris: dragged along by the air, sinking slowly.
import * as THREE from 'three/webgpu';
import { Fn, attribute, positionGeometry, cameraPosition, vec2, vec3, vec4, float, sin, cross, dot, normalize, length, mix, smoothstep, clamp, varying, min, sqrt, select } from 'three/tsl';
import { placed, airLight, groundHeight, hazeNode, day } from '../world/light.js';
import { V3 } from './util.js';

const _p = V3(), _w = V3(), SPAN = 13;      // place 3, speed 3, the air there 3, age, life, half its width, kind: 0 thin, 1 thick, +2 over snow

export class Dust {
  constructor(scene, { most = 1000 } = {}) {
    this.most = most; this.P = new Float32Array(most * SPAN); this.next = 0; this.live = 0; this.turn = 0; this.A = new Float32Array(most * 4); this.B = new Float32Array(most * 4);
    const g = this.geometry = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.at = new THREE.InstancedBufferAttribute(this.A, 4); this.how = new THREE.InstancedBufferAttribute(this.B, 4); g.setAttribute('dA', this.at); g.setAttribute('dB', this.how); g.instanceCount = 0;
    const m = this.mesh = new THREE.Mesh(g, this.paint()); m.name = 'rock dust'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 8; m.visible = false; scene.add(m);
  }
  paint() {
    const A = attribute('dA', 'vec4'), B = attribute('dB', 'vec4'), q = positionGeometry.xy, n = B.x, thick = B.y.mod(2), snow = B.y.greaterThan(1.5), see = normalize(cameraPosition.sub(A.xyz)), right = normalize(cross(vec3(0, 1, 0), see)), up = cross(see, right);
    const half = A.w.mul(mix(n.mul(2).add(0.6), sqrt(n).mul(1.5).add(0.55), thick)), at = A.xyz.add(right.mul(q.x).add(up.mul(q.y)).mul(half.mul(2)));
    const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = false; m.lights = false; m.fog = false; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.colorNode = vec4(0, 0, 0, 1);
    // It comes up quickly and goes slowly, thins out toward the ground and right before the eye.
    const v = varying(q), lit = airLight(A.xyz), low = varying(mix(lit.down, lit.up, 0.75).mul(day.fill).mul(0.8)), sunny = varying(vec3(dot(right, day.toSun), dot(up, day.toSun), dot(see, day.toSun))), strength = varying(min(1, B.w.mul(6).add(0.1)).mul(n.oneMinus()).mul(mix(float(0.30), smoothstep(1, 0.35, n).mul(0.85), thick)).mul(smoothstep(-0.05, half.mul(0.45).add(0.05), at.y.sub(groundHeight(at)))).mul(smoothstep(0.4, half.mul(0.7).add(1.2), length(cameraPosition.sub(A.xyz))))), seed = varying(B.z.mul(40)), body = varying(select(snow, vec3(0.52, 0.56, 0.62), mix(vec3(0.30, 0.21, 0.135), vec3(0.34, 0.295, 0.235), thick)));
    m.outputNode = Fn(() => {
      const r = length(v).mul(2), wisp = sin(v.x.mul(9).add(seed).add(sin(v.y.mul(7).add(seed.mul(1.3))).mul(1.2))).mul(sin(v.y.mul(8).add(seed.mul(1.7)).add(sin(v.x.mul(11)).mul(0.9)))).mul(0.22).add(sin(v.x.mul(23).add(seed.mul(3)).add(v.y.mul(5))).mul(sin(v.y.mul(21).add(seed.mul(2.1)))).mul(0.10)).toVar(), a = smoothstep(1, 0.15, r.add(wisp)).mul(strength).toVar(), air = hazeNode();
      // Round, as a cloud is: bright toward the sun, deep on the far side.
      const bend = v.add(vec2(wisp, wisp.negate()).mul(0.5)), face = clamp(dot(vec3(bend.mul(2), float(1).sub(dot(bend, bend).mul(4)).max(0).sqrt()), sunny).mul(0.5).add(0.5)), c = body.mul(day.sun.mul(face.mul(face).mul(0.20)).add(low)); return vec4(mix(c, air.rgb, air.a).mul(a), a);
    })();
    m.positionNode = placed(at); return m;
  }
  // One puff: where it is on the map, how fast it goes, how many seconds it lasts, half its width.
  toss(p, v, life, size, thick = false, snow = false) { const o = this.next * SPAN, { P } = this; if (++this.next === this.most) this.next = 0; P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; P[o + 3] = v.x; P[o + 4] = v.y; P[o + 5] = v.z; P[o + 6] = P[o + 7] = P[o + 8] = 0; P[o + 9] = 0; P[o + 10] = life; P[o + 11] = size; P[o + 12] = (thick ? 1 : 0) + (snow ? 2 : 0); this.live = this.most; }
  // `fields` says how time, weight and wind are at a place; the scene's zero point lies at (ox, oz).
  update(dt, fields, ox, oz) {
    if (!this.live) return; const { P, A, B, most } = this; let n = 0; this.turn = (this.turn + 1) & 3;
    for (let i = 0, o = 0; i < most; i++, o += SPAN) {
      if (!(P[o + 9] < P[o + 10])) continue; _p.set(P[o], P[o + 1], P[o + 2]); const h = dt * fields.pace(_p); if ((i & 3) === this.turn || !P[o + 9]) { fields.wind(_p, _w); P[o + 6] = _w.x; P[o + 7] = _w.y; P[o + 8] = _w.z; }
      P[o + 4] -= 0.25 * h; const k = 1 - Math.exp(-1.62 * h), s = Math.exp(-0.216 * h); for (let c = 0; c < 3; c++) { const v = P[o + 3 + c]; P[o + 3 + c] = (v + (P[o + 6 + c] - v) * k) * s; P[o + c] += P[o + 3 + c] * h; } P[o + 9] += h; if (P[o + 9] >= P[o + 10]) continue;
      const q = n++ * 4; A[q] = P[o] - ox; A[q + 1] = P[o + 1]; A[q + 2] = P[o + 2] - oz; A[q + 3] = P[o + 11]; B[q] = P[o + 9] / P[o + 10]; B[q + 1] = P[o + 12]; B[q + 2] = (i * 0.618) % 1; B[q + 3] = P[o + 9];
    }
    this.live = n; this.geometry.instanceCount = n; this.mesh.visible = n > 0; for (const a of [this.at, this.how]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  clear() { this.P.fill(0); this.live = 0; this.geometry.instanceCount = 0; this.mesh.visible = false; }
}
