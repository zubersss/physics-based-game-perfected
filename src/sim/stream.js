// The streams as moving water: which way it runs, how it parts round stones,
// and waves that spread, bounce off the banks and carry foam along with them.
import * as THREE from 'three/webgpu';
import { If, Loop, texture, uniform, uniformArray, vec2, vec4, float, dot, exp, max, mix, smoothstep, length, clamp, sin, fract } from 'three/tsl';
import { Field } from './field.js';
import { groundHeight } from '../world/light.js';

const SIZE = 64, N = 256, CELL = SIZE / N, DROPS = 12;
const four = (n) => { const a = Array.from({ length: n }, () => new THREE.Vector4()); return { list: a, node: uniformArray(a, 'vec4') }; };

// Fixed atlas-space bounds. Include both ends of each group so the
// segment crossing its boundary is tested in the original river order.
function riverBounds(rivers) {
  const groups = [];
  for (const L of rivers) for (let start = 0; start < L.length / 4 - 1; start += 16) {
    const end = Math.min(start + 16, L.length / 4 - 1);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = start * 4; i <= end * 4; i += 4) {
      x0 = Math.min(x0, L[i]); x1 = Math.max(x1, L[i]);
      z0 = Math.min(z0, L[i + 1]); z1 = Math.max(z1, L[i + 1]);
    }
    groups.push({ L, start, end, x0, x1, z0, z1 });
  }
  return groups;
}

export class Stream {
  constructor(stage, ground, wind) {
    this.stage = stage; this.ground = ground; this.wind = wind; this.queue = []; this.x = 1e9; this.z = 0; this.wet = false; this.fresh = 0;
    this.run = new Float32Array(N * N * 4); this.high = new Float32Array(N * N); this.half = new Uint16Array(N * N * 4);
    this.groups = riverBounds(ground.atlas.rivers);
    const t = this.flow = new THREE.DataTexture(this.half, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
    this.lie = new Uint16Array(N * N); const q = this.stand = new THREE.DataTexture(this.lie, N, N, THREE.RedFormat, THREE.HalfFloatType); q.minFilter = q.magFilter = THREE.NearestFilter; q.wrapS = q.wrapT = THREE.RepeatWrapping; q.needsUpdate = true; this.base = uniform(0);        // the water's own height, from a level near the player
    this.waves = new Field(stage, { name: 'waves', size: SIZE, n: 512 }); this.d0 = four(DROPS); this.d1 = four(DROPS); this.nDrop = uniform(0, 'int'); this.rules();
  }
  // Which way the water runs (x, z), how much of it there is, how broken it is.
  flowAt(P) { return texture(this.flow, P.div(SIZE)).level(0); }

  // Works out the run of the water in the square around a place.
  pick(x, z, stones, force = false) {
    if (!force && Math.hypot(x - this.x, z - this.z) < 4) return;
    this.x = x; this.z = z; if (force) this.fresh = 2;
    const { run, high, ground, wet: wasWet } = this, R = SIZE / 2, at = (i, j) => (j & (N - 1)) * N + (i & (N - 1));
    const clean = !this.near || wasWet, near = this.near ??= new Float32Array(N * N);
    if (clean) { near.fill(1e9); run.fill(0); high.fill(-1e3); }
    this.wet = false;
    for (const { L, start, end, x0, x1, z0, z1 } of this.groups) {
      if (x0 - ground.ox - x > R + 5 || x1 - ground.ox - x < -R - 5 ||
          z0 - ground.oz - z > R + 5 || z1 - ground.oz - z < -R - 5) continue;
      for (let k = start; k < end; k++) {
        const ax = L[k * 4] - ground.ox, az = L[k * 4 + 1] - ground.oz, bx = L[k * 4 + 4] - ground.ox, bz = L[k * 4 + 5] - ground.oz; if (Math.min(Math.abs(ax - x), Math.abs(bx - x)) > R + 5 || Math.min(Math.abs(az - z), Math.abs(bz - z)) > R + 5) continue; this.wet = true;
        const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, half = L[k * 4 + 2], ux = dx / l, uz = dz / l, y = L[k * 4 + 3], y2 = L[k * 4 + 7], steep = Math.max(0, y - y2) / l, speed = Math.min(2.6, 0.95 / Math.max(half, 0.8) + 0.22 + steep * 5), steps = Math.max(1, Math.round(l / 0.45)), reach = half + 1.3, far = reach * reach, r = Math.ceil(reach / CELL);
        for (let s = 0; s < steps; s++) {
          const px = ax + dx * s / steps, pz = az + dz * s / steps, ci = Math.floor(px / CELL), cj = Math.floor(pz / CELL), lv = y + (y2 - y) * s / steps;
          for (let j = -r; j <= r; j++) { const Z = (cj + j + 0.5) * CELL, b = Z - pz; if (Math.abs(Z - z) > R) continue; for (let i = -r; i <= r; i++) { const X = (ci + i + 0.5) * CELL, a = X - px, d = a * a + b * b; if (d > far || Math.abs(X - x) > R) continue; const o = at(ci + i, cj + j); if (d >= near[o]) continue; near[o] = d; const v = speed * Math.max(0.12, 1 - d / far); run[o * 4] = ux * v; run[o * 4 + 1] = uz * v; run[o * 4 + 2] = 1; run[o * 4 + 3] = Math.min(1, steep * 2.2); high[o] = lv; } }
        }
      }
    }
    // Clear the textures once on leaving water. On dry land their zero
    // contents can stay on the GPU until we meet a stream again.
    if (!this.wet && !wasWet) return;
    this.lie.fill(0); this.half.fill(0);
    this.stand.needsUpdate = this.flow.needsUpdate = true;
    if (!this.wet) return;
    // Water parts round a stone just as it would round a post.
    for (const c of stones.cells.values()) if (Math.abs(c.cx - ground.ox - x) < R + 8 && Math.abs(c.cz - ground.oz - z) < R + 8) for (const s of c.stones) {
      const px = s.x - ground.ox, pz = s.z - ground.oz, size = stones.size(s), o0 = at(Math.floor(px / CELL), Math.floor(pz / CELL)); if (size < 0.16 || !run[o0 * 4 + 2] || s.y + size * 0.6 < high[o0]) continue; const r = size * 0.72, reach = Math.ceil(Math.min(5, r * 4) / CELL), ci = Math.floor(px / CELL), cj = Math.floor(pz / CELL);
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const X = (ci + i + 0.5) * CELL - px, Z = (cj + j + 0.5) * CELL - pz, d2 = X * X + Z * Z, d = Math.sqrt(d2), o = at(ci + i, cj + j) * 4; if (!run[o + 2]) continue; const u = run[o], v = run[o + 1]; if (d < r) { run[o + 2] = Math.min(run[o + 2], Math.max(0, (d / r - 0.55) * 2)); run[o] *= 0.2; run[o + 1] *= 0.2; run[o + 3] = 1; continue; } const q = r * r / d2, nx = X / d, nz = Z / d, un = u * nx + v * nz; run[o] = u + q * (u - 2 * un * nx); run[o + 1] = v + q * (v - 2 * un * nz); const sp = Math.hypot(u, v) || 1, lee = un / sp; run[o + 3] = Math.max(run[o + 3], Math.max(0, 1 - (d - r) / (r * (lee > 0.6 ? 2.6 : 0.9))) * (0.45 + 0.55 * Math.abs(lee))); }
    }
    let base = 0, best = 1e9; for (let o = 0; o < N * N; o++) if (near[o] < best) { best = near[o]; base = high[o]; } this.base.value = base;
    for (let o = 0; o < N * N; o++) if (near[o] < 1e9) {
      this.lie[o] = THREE.DataUtils.toHalfFloat(high[o] < -900 ? 0 : Math.max(-60, Math.min(60, high[o] - base)));
      for (let i = o * 4; i < o * 4 + 4; i++) this.half[i] = THREE.DataUtils.toHalfFloat(run[i]);
    }
  }
  // The same for the processor: the surface height here, or null on dry land.
  surface(x, z, height) { if (Math.abs(x - this.x) > 31 || Math.abs(z - this.z) > 31) return null; const o = (((Math.floor(z / CELL) % N) + N) % N) * N + (((Math.floor(x / CELL) % N) + N) % N); return this.run[o * 4 + 2] > 0.3 && this.high[o] > (height ?? this.ground.height(x, z)) ? this.high[o] : null; }
  current(x, z) { const o = (((Math.floor(z / CELL) % N) + N) % N) * N + (((Math.floor(x / CELL) % N) + N) % N); return [this.run[o * 4], this.run[o * 4 + 1]]; }
  // Something strikes the water: `up` metres a second, over `r` metres.
  drop(x, z, r, up, foam = 0) { this.queue.push([x, z, r, up, foam]); }

  rules() {
    const { time, rain } = this.wind, size = this.waves.cell, C2 = 1.55;
    // Each cell keeps its height, how fast that rises, foam, and whether it is water.
    this.waves.rule(({ P, old, oldAt, inside }) => {
      // Outside the channel smoothstep(0.35, 0.6, f.z) is zero. Write
      // that same zero to all four components, including on a newly dry
      // bank, without sampling neighbours or looping over impacts there.
      const f = this.flowAt(P).toVar(), result = vec4(0).toVar();
      If(f.z.greaterThan(0.35), () => {
        // Slowed time slows the stream; frost stops it.
        const dt = this.wind.dt.mul(this.wind.slowAt(P)).mul(smoothstep(0.5, 0.15, this.wind.marks.at(P).y)).toVar();
        const level = this.levelAt(P), deep = level.sub(groundHeight(vec4(P.x, 0, P.y, 1))), water = smoothstep(0.35, 0.6, f.z).mul(smoothstep(-0.02, 0.03, deep)).toVar();
        const here = old().toVar(), wall = (n) => mix(here.x, n.x, n.w.greaterThan(0.5).select(1, 0)), sum = wall(old(-1, 0)).add(wall(old(1, 0))).add(wall(old(0, -1))).add(wall(old(0, 1))), came = oldAt(P.sub(f.xy.mul(dt)));
        const h = mix(here.x, came.x, 0.9).toVar(), v = mix(here.y, came.y, 0.9).toVar(), foam = came.z.toVar(), quick = length(f.xy);
        v.addAssign(sum.sub(here.x.mul(4)).mul(C2 / (size * size)).mul(dt));
        // The bed and the stones keep running water restless; wind ruffles it; rain pocks it.
        const n = fract(sin(dot(P.mul(8).floor(), vec2(12.9898, 78.233)).add(time.mul(13).floor())).mul(43758.5453)), wave = sin(P.x.mul(5.1).add(time.mul(3.1)).add(sin(P.y.mul(3.7).sub(time.mul(2.3))).mul(1.6))).mul(sin(P.y.mul(4.6).sub(time.mul(2.7)).add(sin(P.x.mul(2.9).add(time)).mul(1.8))));
        v.addAssign(n.sub(0.5).mul(quick.mul(0.55).add(f.w.mul(1.5))).mul(dt).mul(7)); v.addAssign(wave.mul(f.w.mul(1.1).add(0.05).add(length(this.wind.roam(P)).mul(0.03))).mul(dt)); v.subAssign(n.greaterThan(float(1).sub(rain.mul(0.012))).select(0.55, 0));
        // Whoever wades drags a wake.
        Loop({ start: 0, end: this.wind.nBody, type: 'int' }, ({ i }) => { const b = this.wind.b0.node.element(i), m = this.wind.b1.node.element(i), d = P.sub(b.xz), w = exp(dot(d, d).div(b.w.mul(b.w).mul(0.35)).negate()).mul(smoothstep(0.1, -0.15, b.y.sub(level))), go = length(m.xy); v.addAssign(dot(d.div(max(length(d), 0.05)), m.xy).mul(0.9).sub(m.z.mul(-0.6)).mul(w).mul(dt).mul(9)); foam.addAssign(w.mul(go).mul(dt).mul(1.1)); });
        Loop({ start: 0, end: this.nDrop, type: 'int' }, ({ i }) => { const a = this.d0.node.element(i), d = P.sub(a.xy).div(a.z), q = dot(d, d), w = exp(q.negate()); v.addAssign(a.w.mul(w).mul(q.mul(1.4).oneMinus())); foam.addAssign(this.d1.node.element(i).x.mul(w)); });
        v.mulAssign(exp(dt.mul(-0.9))); h.addAssign(v.mul(dt)); h.mulAssign(exp(dt.mul(-0.55))); foam.addAssign(f.w.mul(0.75).add(smoothstep(0.35, 0.9, v.abs()).mul(1.2)).mul(quick.mul(0.8).add(0.2)).mul(dt)); foam.mulAssign(exp(dt.mul(-0.75)));
        result.assign(vec4(clamp(h, -1.2, 1.2).mul(water), clamp(v, -6, 6).mul(water), clamp(foam, 0, 1).mul(water), water).mul(vec4(inside, inside, inside, 1)));
      });
      return result;
    });
  }
  levelAt(P) { return texture(this.stand, P.div(SIZE)).level(0).r.add(this.base); }
  update() { let n = 0; while (n < DROPS && this.queue.length) { const [x, z, r, up, foam] = this.queue.shift(); this.d0.list[n].set(x, z, r, up); this.d1.list[n++].x = foam; } this.nDrop.value = n; }
  shift(dx, dz) { this.x -= dx; this.z -= dz; for (const q of this.queue) { q[0] -= dx; q[1] -= dz; } }
  dispose() { this.waves.dispose(); this.flow.dispose(); this.stand.dispose(); }
}
