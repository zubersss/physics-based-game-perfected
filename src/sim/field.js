// A square of the world held as a picture on the graphics chip and worked on
// there every frame: the wind, the lean of the grass, what is wet or frozen,
// the waves on the stream. The square slides along with the player and wraps
// round at its edges, like the ground does. Compute shaders do the work; on
// WebGL2 the same rule runs as a drawing pass instead.
import * as THREE from 'three/webgpu';
import { Fn, texture, storageTexture, textureStore, textureLoad, instanceIndex, ivec2, uvec2, vec2, uv, abs, max, smoothstep } from 'three/tsl';
import { lens } from '../world/light.js';

export class Field {
  // `size` metres across, `n` cells to a side. Sizes must divide 512 m, so that
  // moving the scene's zero point leaves every cell where it was.
  constructor(stage, { name, size, n }) {
    this.stage = stage; this.name = name; this.size = size; this.n = n; this.cell = size / n;
    const make = () => {
      if (stage.webgpu) { const t = new THREE.StorageTexture(n, n); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.generateMipmaps = false; this.dress(t); return { texture: t, dispose: () => t.dispose() }; }
      const rt = new THREE.RenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false }); this.dress(rt.texture); return rt;
    };
    this.now = make(); this.before = make();
    // All samples, including the ones baked into materials, follow these
    // nodes when the two WebGPU textures trade places.
    this.current = stage.webgpu ? texture(this.now.texture) : this.now.texture;
    this.previous = stage.webgpu ? texture(this.before.texture) : this.before.texture;
  }
  dress(t) { t.name = this.name; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; }
  // Reads the field at a place in the scene, now or a frame ago.
  at(P) { return texture(this.current, P.div(this.size)).level(0); }
  was(P) { return texture(this.previous, P.div(this.size)).level(0); }
  // rule({ P, old(dx, dz), oldAt(P) }) gives a cell's new value. P is its place
  // in the scene; `old` reads whole cells away, `oldAt` reads anywhere, smoothly.
  rule(f) {
    const { n, size, cell, previous: from } = this;
    const run = (ij) => {
      // The one copy of this cell that lies within half a field of the eye.
      const at = vec2(ij).add(0.5).mul(cell), P = at.add(lens.eye.xz.sub(at).div(size).add(0.5).floor().mul(size)).toVar();
      return f({ P, old: (dx = 0, dz = 0) => textureLoad(from, ivec2(ij).add(ivec2(dx, dz)).add(n).mod(n)), oldAt: (p) => texture(from, p.div(size)).level(0), inside: this.inside(P) });
    };
    if (this.stage.webgpu) {
      this.output = storageTexture(this.now.texture);
      this.step = Fn(() => {
        const ij = uvec2(instanceIndex.mod(n), instanceIndex.div(n));
        textureStore(this.output, ij, run(ivec2(ij))).toWriteOnly();
      })().compute(n * n);
    } else {
      const pass = (node) => { const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.toneMapped = false; return new THREE.QuadMesh(m); };
      const ij = ivec2(uv().mul(n)); this.quads = [pass(texture(this.now.texture, uv()).level(0)), pass(Fn(() => run(ij))())];
    }
    return this;
  }
  // 1 in the middle of the square, 0 at its rim, where old cells become new.
  inside(P) { const d = abs(P.sub(lens.eye.xz)); return smoothstep(this.size * 0.49, this.size * 0.44, max(d.x, d.y)); }
  // This rule writes every cell. Reuse the older texture as its destination
  // and leave the last result untouched as history. A paused field stays put.
  advance() {
    const old = this.before; this.before = this.now; this.now = old;
    this.previous.value = this.before.texture;
    this.current.value = this.output.value = this.now.texture;
    return this.step;
  }
  // WebGL2 only: the drawing passes, in place of the compute steps.
  draw() { const r = this.stage.renderer, was = r.getRenderTarget(); r.setRenderTarget(this.before); this.quads[0].render(r); r.setRenderTarget(this.now); this.quads[1].render(r); r.setRenderTarget(was); }
  dispose() { this.now.dispose(); this.before.dispose(); this.step?.dispose(); for (const q of this.quads ?? []) q.material.dispose(); }
}
