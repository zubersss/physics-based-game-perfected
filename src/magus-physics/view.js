// One transparent, depth-tested mesh for the *changes* on top of the existing
// terrain. Reuses the host's folding transform, sunlight and spell clock.
import { Mesh, BufferAttribute, BufferGeometry, DynamicDrawUsage, Vector3 } from 'three/webgpu';
import { attribute, uniform, positionGeometry, vec3, vec4, Fn, mix, smoothstep, sin } from 'three/tsl';
import { glass, daylight } from '../powers/show.js';

export class SurfaceView {
  constructor(show, field) {
    const { width: n } = field;
    const g = new BufferGeometry(), size = n * n;
    const data = new BufferAttribute(new Float32Array(size * 4), 4).setUsage(DynamicDrawUsage);
    const positions = new Float32Array(size * 3);
    for (let i = 0; i < size; i++) {
      positions[i * 3] = i % n;
      positions[i * 3 + 2] = Math.floor(i / n);
    }
    g.setAttribute('position', new BufferAttribute(positions, 3));
    g.setAttribute('melt', data);
    g.setIndex(new BufferAttribute(new Uint16Array(6 * (n - 1) ** 2), 1).setUsage(DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.origin = uniform(new Vector3());
    const layer = attribute('melt', 'vec4');
    const p = positionGeometry.add(this.origin).add(vec3(0, layer.x, 0));
    const out = Fn(() => {
      const wet = smoothstep(0.001, 0.04, layer.y);
      const ice = smoothstep(0.001, 0.018, layer.z);
      const powder = smoothstep(0, 0.04, layer.w);
      const soil = smoothstep(0, 0.06, layer.w.negate());
      const grain = sin(positionGeometry.z.mul(3.7).add(sin(positionGeometry.x.mul(2.8)).mul(3)));
      const wave = sin(positionGeometry.x.mul(2).add(grain).add(show.time.mul(2.2)));
      const blue = vec3(0.045, 0.15, 0.21).add(wave.mul(0.026));
      const glaze = vec3(0.38, 0.65, 0.81).add(grain.mul(0.08));
      const bank = mix(vec3(0.09, 0.065, 0.05), vec3(0.87, 0.93, 1), powder);
      const colour = mix(mix(bank, blue, wet), glaze, ice).mul(daylight());
      const alpha = soil.mul(0.53).max(powder.mul(0.74)).max(wet.mul(0.64)).max(ice.mul(0.85));
      return vec4(colour.mul(alpha), alpha);
    })();
    this.mesh = show.put(new Mesh(g, glass(out, p)), 'surface water and ice', 3);
    this.data = data;
  }

  move(f) { this.origin.value.set(f.left, 0, f.top); }
  hide() { this.mesh.visible = false; }

  draw(f) {
    this.move(f);
    const { width: n, water, ice, snow, natural, ground, packing } = f;
    const { geometry } = this.mesh, index = geometry.index.array;
    const a = this.data.array;
    let count = 0;
    for (let i = 0; i < water.length; i++) {
      const k = i * 4, drift = snow[i] * (1 - 0.65 * packing[i]) - natural[i];
      a[k] = ground[i] + 0.018 + Math.max(0, drift) + water[i] + ice[i];
      a[k + 1] = water[i] + ice[i];
      a[k + 2] = ice[i];
      a[k + 3] = drift;
      if (i < n || i % n === 0) continue;
      const j = k - 4 * n;
      if (a[k + 1] + a[k - 3] + a[j + 1] + a[j - 3] +
          Math.abs(drift) + Math.abs(a[k - 1]) + Math.abs(a[j + 3]) + Math.abs(a[j - 1]) < 0.002) continue;
      index[count++] = i - n - 1; index[count++] = i - 1; index[count++] = i;
      index[count++] = i - n - 1; index[count++] = i; index[count++] = i - n;
    }
    this.mesh.visible = count > 0;
    if (!count) return;
    geometry.setDrawRange(0, count);
    geometry.index.clearUpdateRanges();
    geometry.index.addUpdateRange(0, count);
    geometry.index.needsUpdate = this.data.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
