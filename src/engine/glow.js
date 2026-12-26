// The glow round what is brighter than the picture can show. Worked out from
// the picture before, on a few small sheets, each half as large as the last,
// and gathered up again. Everything runs in one go beside the drawing, where
// the usual way opens a dozen more pictures, which is what costs a phone most.
import * as THREE from 'three/webgpu';
import { Fn, texture, textureStore, instanceIndex, ivec2, uvec2, vec2, vec3, vec4, float, int, luminance, smoothstep, min } from 'three/tsl';
import { unfold } from './steady.js';

const SHARE = [0.48, 0.54, 0.60, 0.66, 0.40, 0.36], SIZE = SHARE.map((_, i) => [512 >> i, Math.max(8, 240 >> i)]);
const sheet = ([w, h], name) => { const t = new THREE.StorageTexture(w, h); t.name = name; t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; return t; };

export class Glow {
  constructor() { this.down = SIZE.map((s, i) => sheet(s, `glow ${i}`)); this.up = SIZE.slice(0, -1).map((s, i) => sheet(s, `glow up ${i}`)); }
  // `latest` gives the last finished picture, on its folded scale.
  steps(latest) {
    const from = texture(latest()); Object.defineProperty(from, 'value', { get: latest, set() {} });
    const each = ([w, h], out, f) => Fn(() => { const p = ivec2(int(instanceIndex).mod(w), int(instanceIndex).div(w)).toVar(); textureStore(out, uvec2(p), vec4(f(vec2(p).add(0.5).div(vec2(w, h)).toVar()), 1)).toWriteOnly(); })().compute(w * h);
    const bright = (uv) => { const c = unfold(from.sample(uv).level(0).rgb).toVar(); return min(c, 24).mul(smoothstep(1, 1.2, luminance(c))); };
    const list = [each(SIZE[0], this.down[0], (uv) => { const s = vec3(0).toVar(); for (const x of [-0.375, -0.125, 0.125, 0.375]) for (const y of [-0.25, 0.25]) s.addAssign(bright(uv.add(vec2(x / SIZE[0][0], y / SIZE[0][1])))); return s.div(8); })];
    const four = (t, uv, [w, h], r) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].reduce((s, [x, y]) => s.add(texture(t, uv.add(vec2(x * r / w, y * r / h))).level(0).rgb), vec3(0)).mul(0.25);
    for (let i = 1; i < SIZE.length; i++) list.push(each(SIZE[i], this.down[i], (uv) => four(this.down[i - 1], uv, SIZE[i - 1], 1).mul(0.6).add(four(this.down[i - 1], uv, SIZE[i - 1], 2.4).mul(0.4))));
    for (let i = SIZE.length - 2; i >= 0; i--) { const top = i === SIZE.length - 2, over = top ? this.down[i + 1] : this.up[i + 1]; list.push(each(SIZE[i], this.up[i], (uv) => texture(this.down[i], uv).level(0).rgb.mul(SHARE[i]).add(four(over, uv, SIZE[i + 1], 0.5).mul(0.5).add(four(over, uv, SIZE[i + 1], 1.2).mul(0.5)).mul(top ? SHARE[i + 1] : 1)))); }
    return list;
  }
  at(uv) { return texture(this.up[0], uv).level(0).rgb; }
  dispose() { for (const t of [...this.down, ...this.up]) t.dispose(); }
}
