// The thread of light that a cut leaves where it went through: white for an instant,
// violet for a second or two, then nothing. And the sparks that fly along it.
import * as THREE from 'three/webgpu';
import { attribute, positionGeometry, uniform, cameraPosition, varying, vec3, vec4, float, abs, clamp, cross, exp, length, max, mix, normalize, step } from 'three/tsl';
import { lens } from '../world/light.js';
import { glass } from '../powers/show.js';

const SPAN = 12;      // from 3, when it begins, to 3, how long it lasts, speed 3, how wide

export class Threads {
  constructor(scene, { most = 5000 } = {}) {
    this.most = most; this.next = 0; this.until = 0; this.now = uniform(0); this.D = new Float32Array(most * SPAN); const b = this.buffer = new THREE.InstancedInterleavedBuffer(this.D, SPAN), g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [name, o] of [['tA', 0], ['tB', 4], ['tV', 8]]) g.setAttribute(name, new THREE.InterleavedBufferAttribute(b, 4, o)); g.instanceCount = most;
    const A = attribute('tA', 'vec4'), B = attribute('tB', 'vec4'), V = attribute('tV', 'vec4'), q = positionGeometry, old = this.now.sub(A.w), k = step(0, old).mul(float(1).sub(old.div(max(B.w, 0.001))).max(0)).toVar(), home = vec3(lens.origin.x, 0, lens.origin.y), by = V.xyz.mul(old.max(0)).sub(home), a = A.xyz.add(by), z = B.xyz.add(by), way = normalize(z.sub(a).add(vec3(1e-5, 0, 0))), side = normalize(cross(way, cameraPosition.sub(a.add(z).mul(0.5))).add(vec3(0, 1e-6, 0)));
    const far = length(cameraPosition.sub(a)), wide = far.mul(0.0022).add(0.010).mul(V.w).mul(k).mul(exp(old.max(0).mul(-14)).mul(2.5).add(1)), at = mix(a, z, q.y).add(way.mul(q.y.sub(0.5).mul(0.6)).mul(step(0.3, V.w))).add(side.mul(q.x).mul(wide));
    const x = varying(q.x), s = varying(k.mul(exp(old.max(0).mul(-7)).mul(2.4).add(0.35))), m = this.mesh = new THREE.Mesh(g, glass(vec4(mix(vec3(0.55, 0.22, 1.5), vec3(1.7, 1.4, 2.3), clamp(s.sub(0.5))).mul(exp(x.mul(x).mul(-5))).mul(abs(x).oneMinus()).mul(s).mul(1.5), 0), at)); m.name = 'threads of light'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 9; m.visible = false; scene.add(m);
  }
  // A row of short pieces: [from, to, from, to, …], each a place on the map. `wait`
  // seconds from now, every next one `stagger` later than the one before.
  rim(pairs, wait, life, stagger = 0) { const n = pairs.length >> 1, by = Math.max(1, Math.ceil(n / 900)); for (let i = 0; i < n; i += by) { const a = pairs[i * 2], b = pairs[Math.min(n - 1, i + by - 1) * 2 + 1]; this.put(a, b, wait + i * stagger, life, 0, 0, 0, 1); } }
  // A spark: it flies from p at the speed v.
  spark(p, v, life, wide = 0.5) { const k = 0.05; this.put([p.x, p.y, p.z], [p.x + v.x * k, p.y + v.y * k, p.z + v.z * k], 0, life, v.x, v.y, v.z, wide); }
  put(a, b, wait, life, x, y, z, w) { const o = this.next * SPAN, { D, buffer } = this, t = this.now.value + wait; D[o] = a[0]; D[o + 1] = a[1]; D[o + 2] = a[2]; D[o + 3] = t; D[o + 4] = b[0]; D[o + 5] = b[1]; D[o + 6] = b[2]; D[o + 7] = life; D[o + 8] = x; D[o + 9] = y; D[o + 10] = z; D[o + 11] = w; if (++this.next === this.most) this.next = 0; buffer.addUpdateRange(o, SPAN); buffer.needsUpdate = true; this.until = Math.max(this.until, t + life); }
  update(now) { this.now.value = now; this.mesh.visible = now < this.until; }
  clear() { this.D.fill(0); this.until = 0; this.buffer.clearUpdateRanges(); this.buffer.needsUpdate = true; this.mesh.visible = false; }
}
