// The painter's eye. A painting shows a dark wood and the bright field beyond
// it both in full, because the painter looks at each part on its own. Here a
// coarse map of how bright each part of the last picture was (32 by 16 cells,
// softly blurred) opens up the dark parts of this one and holds back the
// glaring ones. It also follows him from the open into the woods.
import * as THREE from 'three/webgpu';
import { Fn, Loop, texture, textureStore, instancedArray, instanceIndex, ivec2, uvec2, vec2, vec4, float, int, uniform, luminance, exp2, log2, mix, max } from 'three/tsl';

const W = 32, H = 16, R = 3, SIGMA = 1.9;

export class Eye {
  constructor() {
    this.key = uniform(0.13);                    // how bright a part of the picture should be, in the middle
    this.open = uniform(0.6); this.hold = uniform(0.35);       // how much of the way dark and bright parts are brought there
    this.ease = uniform(1); this.fresh = 2; this.cells = instancedArray(W * H, 'float');
    const t = this.map = new THREE.StorageTexture(W, H); t.name = 'eye'; t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace;
  }
  // Works from the picture as drawn, before it is sharpened and coloured.
  look(from) {
    const at = () => ivec2(int(instanceIndex).mod(W), int(instanceIndex).div(W)), { cells } = this;
    return [
      Fn(() => {
        const ij = vec2(at()), sum = float(0).toVar();
        Loop(4, 3, ({ i, j }) => { sum.addAssign(log2(max(luminance(texture(from, ij.add(vec2(float(i).add(0.5).div(4), float(j).add(0.5).div(3))).div(vec2(W, H))).level(0).rgb), 1e-3)).min(1)); });
        const cell = cells.element(instanceIndex); cell.assign(mix(cell, sum.div(12), this.ease));
      })().compute(W * H),
      Fn(() => {
        const ij = at().toVar(), sum = float(0).toVar(), all = float(0).toVar();
        Loop({ start: -R, end: R, condition: '<=', name: 'dy' }, { start: -R, end: R, condition: '<=', name: 'dx' }, ({ dx, dy }) => {
          const p = ij.add(ivec2(dx, dy)).clamp(ivec2(0, 0), ivec2(W - 1, H - 1)), w = exp2(float(dx.mul(dx).add(dy.mul(dy))).mul(-0.7213 / (SIGMA * SIGMA)));
          sum.addAssign(cells.element(p.y.mul(W).add(p.x)).mul(w)); all.addAssign(w);
        });
        textureStore(this.map, uvec2(ij), vec4(sum.div(all), 0, 0, 1)).toWriteOnly();
      })().compute(W * H),
    ];
  }
  // How much to brighten the picture at this place.
  at(uv, exposure) { const off = log2(this.key.div(exposure)).sub(texture(this.map, uv).level(0).r).toVar(); return exp2(off.greaterThan(0).select(off.mul(this.open), off.mul(this.hold)).clamp(-0.6, 2)); }
  // `dt` seconds on. After a leap it starts anew, from the first picture drawn there.
  pass(dt) { this.ease.value = this.fresh > 0 ? 1 : 1 - Math.exp(-dt * 6); this.fresh--; }
}
