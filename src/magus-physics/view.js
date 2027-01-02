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
    this.patch = uniform(new Vector3());
    const layer = attribute('melt', 'vec4');
    const p = positionGeometry.add(this.origin).add(vec3(0, layer.x, 0));
    const out = Fn(() => {
      // Anchor the texture to the kingdom. A streaming-window step or a
      // camera rebase must not slide grain and cracks across stationary ice.
      const world = positionGeometry.add(this.patch);
      const x = world.x, z = world.z;
      const grain = sin(z.mul(3.1).add(x.mul(1.2))).add(sin(x.mul(4.9).sub(z.mul(2.3))).mul(0.5));
      const wet = smoothstep(0.001, 0.045, layer.y);
      const sheet = layer.z.mul(grain.mul(0.23).add(1));
      const ice = smoothstep(0.002, 0.032, sheet);
      const powder = smoothstep(0, 0.04, layer.w);
      const soil = smoothstep(0, 0.06, layer.w.negate());
      const wave = sin(x.mul(1.7).add(z.mul(7.4)).add(grain).add(show.time.mul(2.2)));
      const ripple = sin(z.mul(19).sub(x.mul(3.6)).add(show.time.mul(3.8)).add(grain.mul(2)));
      const sparkle = smoothstep(1.36, 1.62, wave.add(ripple.mul(0.65)));
      const blue = mix(vec3(0.09, 0.27, 0.33), vec3(0.025, 0.10, 0.16),
        smoothstep(0.015, 0.32, layer.y)).add(wave.mul(0.013)).add(sparkle.mul(0.11));
      const vein = sin(x.mul(2.7).sub(z.mul(1.7)).add(grain.mul(0.46)))
        .add(sin(z.mul(3.4).add(x.mul(3.5))).mul(0.82)).abs();
      const cracks = smoothstep(0.018, 0.072, vein).oneMinus();
      const rim = smoothstep(0.03, 0.095, sheet).oneMinus();
      const glaze = vec3(0.26, 0.49, 0.63).add(grain.mul(0.035)).add(cracks.mul(0.26)).add(rim.mul(0.24));
      const bank = mix(vec3(0.09, 0.065, 0.05), vec3(0.87, 0.93, 1), powder);
      const colour = mix(mix(bank, blue, wet), glaze, ice).mul(daylight());
      const alpha = soil.mul(0.53).max(powder.mul(0.74)).max(wet.mul(0.64)).max(ice.mul(0.85));
      return vec4(colour.mul(alpha), alpha);
    })();
    this.mesh = show.put(new Mesh(g, glass(out, p)), 'surface water and ice', 3);
    this.data = data;
  }

  move(f) {
    this.origin.value.set(f.left, 0, f.top);
    this.patch.value.set(f.x0, 0, f.z0);
  }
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
