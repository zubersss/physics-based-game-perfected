// The ground you walk on, the hills around it, and the stones.
import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, positionWorld, vec2, vec3, vec4, float, int, normalize, mix, smoothstep, clamp, max, step, varying, modelWorldMatrix, select, cameraPosition, property, positionLocal } from 'three/tsl';
import { surface, bump, day, groundLight, airLight } from './light.js';
import { SHADOW_LAYER } from './shadows.js';
import { mapReader } from './load.js';

const N = 512;                                        // height map: half a metre a sample

export function buildLand(stage, V) {
  const half = V.array('height'), H = new Float32Array(N * N), slope = new Uint8Array(N * N * 4), G = V.array('ground');
  for (let i = 0; i < H.length; i++) H[i] = THREE.DataUtils.fromHalfFloat(half[i]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const at = (a, b) => H[Math.min(N - 1, Math.max(0, b)) * N + Math.min(N - 1, Math.max(0, a))];
    const dx = at(i + 1, j) - at(i - 1, j), dz = at(i, j + 1) - at(i, j - 1), l = 1 / Math.hypot(dx, 1, dz), o = (j * N + i) * 4;
    slope[o] = (-dx * l * 0.5 + 0.5) * 255; slope[o + 1] = (-dz * l * 0.5 + 0.5) * 255; slope[o + 2] = Math.max(0, Math.min(1, (H[j * N + i] + 1.5) / 3)) * 255; slope[o + 3] = 255;
  }
  const map = (data, size, format) => { const t = new THREE.DataTexture(data, size, size, format); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const slopeMap = map(slope, N, THREE.RGBAFormat), groundMap = map(new Uint8Array(G), 1024, THREE.RGBAFormat), W = V.array('worn'), wornMap = map(new Uint8Array(W), 1024, THREE.RedFormat);
  const P = positionWorld, here = P.xz.div(256).add(0.5);
  const { ground_c, ground_n } = V.tex;

  const s = texture(slopeMap, here), flat = vec2(s.r, s.g).mul(2).sub(1), base = vec3(flat.x, float(1).sub(flat.dot(flat)).max(0.05).sqrt(), flat.y);

  // Four scanned grounds. Each point shows the two that belong there most,
  // and the taller one (pebble over mud, leaf over grass) wins at the seam.
  // The colour is worked out first and leaves the rest here for the lighting.
  const pick = { n: property('vec4', 'landDetail'), wet: property('float', 'landWet'), g: property('vec4', 'landMap') };
  const colour = Fn(() => {
    const g = texture(groundMap, here).toVar(), edge = g.r.sub(0.5).mul(8), uv = P.xz.sub(flat.mul(P.y).mul(0.6)).div(2.4);
    const pebble = smoothstep(-0.20, 0.16, edge).oneMinus(), mud = smoothstep(-0.15, 0.05, edge).mul(smoothstep(0.15, 0.75, edge).oneMinus()).mul(0.95);
    const litter = g.g.mul(1.5).mul(pebble.oneMinus()), grass = float(0.55).add(g.b.mul(0.25)).mul(pebble.oneMinus());
    // Trodden earth, with leaves blown into the ruts.
    const worn = texture(wornMap, here).r.toVar(), swept = texture(ground_c, P.xz.div(9.7)).depth(int(3)).a, trodden = smoothstep(0.25, 0.62, worn.add(swept.sub(0.5).mul(0.35)));
    const a = float(grass.mul(trodden.oneMinus())).toVar(), ia = int(0).toVar(), b = float(mix(litter, swept.mul(0.9).add(0.12), trodden)).toVar(), ib = int(1).toVar();
    const consider = (w, i) => {
      const w0 = float(w).toVar(), first = w0.greaterThan(a), low = select(first, a, w0).toVar(), lowI = select(first, ia, int(i)).toVar();
      a.assign(select(first, w0, a)); ia.assign(select(first, int(i), ia));
      const second = low.greaterThan(b); b.assign(select(second, low, b)); ib.assign(select(second, lowI, ib));
    };
    const swap = b.greaterThan(a), ta = select(swap, b, a).toVar(), ti = select(swap, ib, ia).toVar();
    b.assign(select(swap, a, b)); ib.assign(select(swap, ia, ib)); a.assign(ta); ia.assign(ti);
    consider(max(mud, trodden.mul(0.78)), 2); consider(pebble, 3);
    const A = texture(ground_c, uv).depth(ia).bias(-0.5).toVar(), B = texture(ground_c, uv).depth(ib).bias(-0.5).toVar();
    const ha = A.a.mul(0.45).add(a), hb = B.a.mul(0.45).add(b), t = clamp(hb.sub(ha).div(0.2).mul(0.5).add(0.5)).toVar();
    const na = texture(ground_n, uv).depth(ia), nb = texture(ground_n, uv).depth(ib), n = mix(na, nb, t).toVar();
    const tint = (i) => select(i.equal(int(0)), mix(vec3(0.46, 0.68, 0.60), vec3(1.0, 1.03, 0.84), smoothstep(0.25, 0.8, g.b)), select(i.equal(int(1)), vec3(1.05, 0.80, 0.56), vec3(0.72, 0.64, 0.56)));
    const c = mix(A.rgb.mul(tint(ia)), B.rgb.mul(tint(ib)), t).toVar();
    const wet = smoothstep(0.24, 0.02, P.y).toVar();
    c.mulAssign(wet.mul(0.5).oneMinus());
    pick.n.assign(n); pick.wet.assign(wet); pick.g.assign(g);
    return vec4(c, 1);
  });
  const nn = pick.n.xy.mul(2).sub(1).mul(0.9), normal = normalize(base.add(vec3(nn.x, 0, nn.y.negate())));
  const { wet } = pick;
  const mat = surface({ colour: colour(), normal, smooth: base, light: groundLight(P), farShade: true, gloss: wet.mul(0.9), rough: pick.n.z.mul(0.55).add(0.1), sky: V.tex.sky });

  const plot = new THREE.Mesh(V.shape('plot'), mat);
  plot.receiveShadow = true; plot.castShadow = false; plot.frustumCulled = false; plot.layers.enable(2); plot.name = 'plot';
  stage.scene.add(plot);

  // Hills: a wooded floor glimpsed between far trees, mostly haze.
  const outerGeo = V.shape('outer'); outerGeo.computeVertexNormals();
  const outer = new THREE.Mesh(outerGeo, surface({ colour: vec4(0.13, 0.085, 0.055, 1), normal: normalize(varying(attribute('normal', 'vec3'))), open: float(0.6) }));
  outer.frustumCulled = false; outer.layers.enable(2); outer.receiveShadow = false; outer.name = 'hills';
  stage.scene.add(outer);

  const height = mapReader(H, N);
  const ground = [0, 1, 2, 3].map((c) => mapReader(G, 1024, 4, c));
  return {
    plot, outer, slopeMap, groundMap, height,
    edge: (x, z) => (ground[0](x, z) / 255 - 0.5) * 8, litter: (x, z) => ground[1](x, z) / 255, meadow: (x, z) => ground[2](x, z) / 255, canopy: (x, z) => ground[3](x, z) / 255, worn: (() => { const r = mapReader(W, 1024); return (x, z) => r(x, z) / 255; })(),
  };
}

// Stones are joined up by neighbourhood: one draw call for each 16 m square.
const CELL = 16, NEAR = [9, 22, 48];
export function buildStones(stage, V, land) {
  const cells = new Map();
  for (const r of V.layout.rocks) { const k = `${Math.floor(r.x / CELL)},${Math.floor(r.z / CELL)}`; if (!cells.has(k)) cells.set(k, { stones: [], levels: [], x: 0, z: 0 }); cells.get(k).stones.push(r); }
  const uv = varying(attribute('uv', 'vec2')), n0 = attribute('norm', 'vec4'), N = normalize(varying(n0.xyz)), layer = int(varying(step(0.5, n0.w)).add(0.5));
  const c = texture(V.tex.rock_c, uv).bias(-0.5).depth(layer), d = texture(V.tex.rock_n, uv).depth(layer), P = positionWorld;
  const wet = smoothstep(0.17, 0.03, P.y), under = smoothstep(0.05, -0.15, P.y);
  const grey = c.rgb.dot(vec3(0.33, 0.45, 0.22));
  const stone = mix(vec3(grey).mul(vec3(1.12, 1.0, 0.92)), c.rgb, 0.50).mul(1.75).mul(wet.mul(0.5).oneMinus());
  const mat = surface({ colour: vec4(stone, 1), normal: bump(N, uv, d.xy, float(1.1)), smooth: N, gloss: wet.mul(1.0).add(0.12), rough: mix(d.z, 0.22, wet), sky: V.tex.sky, open: mix(1, 0.4, under), air: airLight(positionLocal) });

  const build = (cell, L) => {
    const parts = cell.stones.map((s) => {
      const size = s.scale * 2.4, lv = Math.min(3, L + (size < 0.35 ? 2 : size < 0.7 ? 1 : 0)), k = `rock${s.kind}_${lv}`;
      return { s, p: V.array(`${k}.p`), n: V.array(`${k}.n`), u: V.array(`${k}.u`), i: V.array(`${k}.i`), y: V.layout.info.rockLayer[s.kind] };
    });
    const nv = parts.reduce((a, p) => a + p.p.length / 3, 0), ni = parts.reduce((a, p) => a + p.i.length, 0);
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), tuv = new Float32Array(nv * 2), idx = new Uint32Array(ni); let v = 0, t = 0;
    for (const { s, p, n, u, i, y } of parts) {
      const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), m = p.length / 3;
      for (let q = 0; q < m; q++) {
        const x = p[q * 3], z = p[q * 3 + 2], a = v + q;
        pos[a * 3] = s.x + (x * cs + z * sn) * s.scale; pos[a * 3 + 1] = s.y + p[q * 3 + 1] * s.scale; pos[a * 3 + 2] = s.z + (z * cs - x * sn) * s.scale;
        const nx = n[q * 4], nz = n[q * 4 + 2];
        nor[a * 4] = nx * cs + nz * sn; nor[a * 4 + 1] = n[q * 4 + 1]; nor[a * 4 + 2] = nz * cs - nx * sn; nor[a * 4 + 3] = y ? 127 : 0;
      }
      tuv.set(u, v * 2);
      for (let q = 0; q < i.length; q++) idx[t + q] = i[q] + v;
      v += m; t += i.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('norm', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  };
  const group = new THREE.Group(); group.name = 'stones'; stage.scene.add(group);
  for (const cell of cells.values()) {
    cell.x = cell.stones.reduce((a, s) => a + s.x, 0) / cell.stones.length; cell.z = cell.stones.reduce((a, s) => a + s.z, 0) / cell.stones.length;
    cell.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); cell.mesh.receiveShadow = true;
    // The mirror and the shadows get a plainer copy; the detail would be lost there.
    cell.plain = new THREE.Mesh(cell.mesh.geometry, mat); cell.plain.castShadow = cell.plain.receiveShadow = true;
    for (const m of [cell.mesh, cell.plain]) { m.matrixAutoUpdate = false; group.add(m); }
  }
  return {
    group,
    pick(x, z) {
      for (const c of cells.values()) {
        const d = Math.max(0, Math.hypot(c.x - x, c.z - z) - CELL * 0.45), L = NEAR.findIndex((n) => d < n), lv = L < 0 ? 3 : L;
        c.mesh.visible = d < 95;
        c.plain.visible = d < 30; c.plain.layers.set(SHADOW_LAYER); if (d < 26) c.plain.layers.enable(2);
        if (c.level === lv || !c.mesh.visible) continue;
        c.level = lv; c.mesh.geometry = c.levels[lv] ??= build(c, lv); const rough = Math.max(2, lv); c.plain.geometry = c.levels[rough] ??= build(c, rough);
      }
    },
  };
}
