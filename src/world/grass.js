// Ground cover: scanned grasses and weeds as cards at true size, sunk a little
// so that only the blades stand clear, and the leaves that have come down.
import * as THREE from 'three/webgpu';
import { attribute, texture, positionGeometry, vec2, vec3, vec4, float, normalize, mix, clamp, varying, sin, cos, cross, smoothstep, fract, floor, step } from 'three/tsl';
import { uniformArray, int, select, length } from 'three/tsl';
import { surface, flip, placed, airLight, lens } from './light.js';
import { stem } from '../sim/wind.js';
import { Scatter } from './scatter.js';
import { RICHEST } from '../engine/detail.js';

// For each plant: how high it reaches, then its left and right limits at four
// heights from foot to tip.
const TRIM = [
  [0.68, [-0.5, 0.5], [-0.5, 0.5], [-0.41, 0.5], [-0.28, 0.13]], [0.95, [-0.5, 0.5], [-0.5, 0.5], [-0.28, 0.2], [-0.19, 0.13]],
  [0.83, [-0.5, 0.5], [-0.47, 0.49], [-0.38, 0.4], [-0.18, 0.17]], [0.97, [-0.5, 0.5], [-0.5, 0.5], [-0.5, 0.45], [-0.36, 0.19]],
  [0.52, [-0.45, 0.5], [-0.48, 0.5], [-0.43, 0.44], [-0.29, 0.3]], [0.74, [-0.5, 0.5], [-0.43, 0.5], [-0.4, 0.31], [-0.06, 0.12]],
  [0.5, [-0.5, 0.47], [-0.47, 0.43], [-0.38, 0.41], [-0.39, 0.31]], [0.5, [-0.47, 0.44], [-0.46, 0.44], [-0.2, 0.39], [-0.08, 0.22]],
];

export function buildGrass(stage, V, land, wind) {
  const cover = new Float64Array(5);
  const field = new Scatter({ rows: 3, reach: 78, most: 26000, room: RICHEST.grass[1], height: land.height, make(r, x0, z0, size, out) {
    for (let n = 0; n < 380; n++) {
      const x = x0 + r() * size, z = z0 + r() * size, a = r(), b = r(), d = r(), e = r();
      land.coverAt(x, z, cover);
      const edge = cover[0];
      if (edge < a * 0.3 - 0.03 || a < land.crag(x, z) * 0.9 || cover[4] > 0.12 + b * b * 0.5) continue;
      const litter = cover[1], meadow = cover[2], shade = cover[3];
      if (d < litter * 1.05) continue;                                  // leaf litter keeps the grass thin
      const lush = Math.min(1, edge / 6) * 0.35 + 0.65;
      const kind = b < 0.24 ? 0 : b < 0.44 ? 1 : b < 0.60 ? 2 : b < 0.74 ? 3 : b < 0.955 ? 5 : b < 0.985 ? (shade > 0.4 ? 7 : 6) : 4;
      // Tall clumps, and long grass leaning over the bank.
      const clump = Math.max(0, Math.sin((x + land.ox) * 1.3 + Math.sin((z + land.oz) * 0.9) * 2) * Math.sin((z + land.oz) * 1.1 + Math.sin((x + land.ox) * 0.7) * 2) - 0.25) * 1.1 + Math.max(0, 1 - edge / 1.4) * 0.55;
      const s = (1 + clump * (kind === 5 || kind > 3 ? 0.35 : 1)) * (kind === 7 ? 1.25 : kind === 5 ? 1.0 : kind === 4 ? 0.8 : 0.95) * (0.7 + e * 0.6) * lush;
      out.push(x, land.height(x, z) - s * (kind < 4 ? 0.13 : kind === 7 ? 0.02 : 0.05), z, a * 50, s, kind, e, Math.min(1, Math.max(0, meadow * 1.1 - 0.05 - shade * 0.25)));
    }
  } });
  // Each card is cut close around its plant (measured from the pictures), so
  // little time goes on drawing empty air.
  const cut = uniformArray(TRIM.flatMap(([top, ...rows]) => rows.map(([l, r], i) => new THREE.Vector4(l, r, 0.12 + (top - 0.12) * i / 3, 0))), 'vec4');
  const A = attribute('at', 'vec4'), K = attribute('kind', 'vec4'), c = cos(A.w), s = sin(A.w), cell = K.y, shrunk = lens.loops.reduce((k, l) => { const d = length(A.xz.sub(l.xy)).div(l.z.max(0.01)); return k.mul(select(d.lessThan(1), d.mul(d).oneMinus().mul(0.55), 1)); }, float(1)), size = K.x.mul(shrunk);
  const edge = cut.element(int(cell).mul(4).add(int(positionGeometry.z))), q = vec2(select(positionGeometry.x.lessThan(0), edge.x, edge.y), edge.z);
  const uv = varying(vec2(cell.mod(2).add(0.5).add(q.x.mul(0.99)).div(2), floor(cell.div(2)).add(1).sub(q.y.mul(0.985).add(0.008)).div(4))), high = varying(q.y);
  const pic = texture(V.tex.plants_c, uv).bias(-0.7);
  // The field says how far the stems lean here; each plant trembles in its own time.
  const own = (t) => sin(t.mul(K.z.mul(3).add(5.2)).add(K.z.mul(41))).mul(0.05), leanNow = wind.bend.at(A.xz).xy.toVar(), leanWas = wind.bend.was(A.xz).xy, shiver = (b, t) => b.add(b.mul(own(t).mul(2.4))).add(vec2(own(t), own(t.add(3)).mul(0.6)).mul(0.5));
  const lean = K.z.sub(0.5).mul(0.5), across = vec3(c, 0, s.negate()), out = vec3(s, 0, c);
  const silver = leanNow.dot(vec2(0.8, 0.13)).mul(0.55).clamp(-0.22, 0.5);
  const tone = K.w, dab = fract(K.z.mul(13.7));
  // Gold gathers in drifts a few steps across. The waves repeat every 512 m, so nothing jumps when the map slides.
  const drift = smoothstep(0.05, 0.75, sin(A.x.mul(0.6504).add(sin(A.z.mul(0.2454)).mul(1.3))).mul(sin(A.z.mul(0.5031).add(sin(A.x.mul(0.1841)).mul(1.6))))).mul(tone.mul(0.8).add(0.3));
  // Cool in the hollows, sunny on the swells, with strokes of dry gold.
  const tint = varying(mix(mix(vec3(0.66, 0.94, 0.80), vec3(1.10, 1.20, 0.86), smoothstep(0.12, 0.80, tone.add(dab.mul(0.35)).sub(0.1))), vec3(2.7, 2.0, 0.85), smoothstep(0.62, 1.0, dab.add(tone.mul(0.22)).add(drift.mul(0.34))).mul(smoothstep(0.15, 0.6, q.y))).mul(dab.mul(0.35).add(0.85)).mul(mix(0.62, 1.22, smoothstep(0.2, 0.66, q.y))).mul(silver.mul(q.y).add(1)));
  const colour = pic.rgb.mul(tint);
  const mat = surface({
    colour: vec4(colour, pic.a.mul(smoothstep(0.16, 0.40, high.add(pic.g.mul(0.5))))), normal: normalize(varying(vec3(0, 1, 0).add(out.mul(0.35)))), wrap: 0.35,
    through: colour.mul(vec3(1.1, 1.2, 0.6)), open: varying(mix(0.62, 1.05, q.y)), air: airLight(A.xyz.add(vec3(0, 0.3, 0))), farShade: true, small: true, foot: A.xyz,
  }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  const load = wind.heftAt(A.xz), bowed = select(load.greaterThan(1), float(1).div(load.sub(1).mul(0.42).add(1)), load.oneMinus().mul(0.16).add(1)), tall = select(cell.lessThan(4), K.z.mul(0.28).add(0.56), float(0.5)).mul(bowed);       // grass stands a little taller than the scans, as the paintings have it
const stand = (b, t) => A.xyz.add(across.mul(q.x.mul(size))).add(stem(vec3(0, 1, 0).add(out.mul(lean)), shiver(b, t), q.y).mul(q.y.mul(size).mul(tall)));
  mat.positionNode = placed(stand(leanNow, wind.time), stand(leanWas, wind.was));
  const mesh = new THREE.Mesh(field.geometry, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'grass';
  stage.scene.add(mesh);

  return { mesh, field };
}

// Fallen leaves, lying where the wind has not yet been.
export function buildFallen(stage, V, land, wind) {
  const cover = new Float64Array(5);
  const field = new Scatter({ reach: 46, most: 9000, room: RICHEST.fallen[1], full: 9, fall: 1.5, swell: 0.42, seed: 77, height: land.height, make(r, x0, z0, size, out) {
    for (let n = 0; n < 420; n++) {
      const x = x0 + r() * size, z = z0 + r() * size, a = r(), b = r(), c = r(), d = r();
      land.coverAt(x, z, cover);
      const edge = cover[0], wet = edge < 0; if (edge < -0.35) continue;
      if (a > (wet ? 0.3 : 0.07 + Math.max(cover[1], cover[4] * 0.55) * 0.7 + cover[3] * 0.24)) continue;
      const y = wet ? land.level(x, z) + 0.012 : land.height(x, z) + 0.015 + c * c * 0.13;
      out.push(x, y, z, b * 50, 0.085 + d * 0.06, Math.floor(c * 97) % 16, wet ? 0.04 : 0.25 + d * 0.8, r());
    }
  } });
  const A = attribute('at', 'vec4'), K = attribute('kind', 'vec4'), q = positionGeometry.xy, c = cos(A.w), s = sin(A.w), t = K.z.mul(K.w.sub(0.5).mul(2));
  const X = vec3(c, t.mul(0.6), s.negate()), Y = vec3(s, t, c), n = normalize(varying(cross(Y, X))), lift = q.x.mul(q.x).mul(K.z);
  const uv = varying(vec2(K.y.mod(4).add(0.5).add(q.x.mul(0.98)), floor(K.y.div(4)).add(1).sub(q.y.mul(0.98).add(0.01))).div(4));
  const pic = texture(V.tex.fallen_c, uv).bias(-0.4), colour = pic.rgb.mul(varying(K.w.mul(0.7).add(0.9)));
  const mat = surface({ colour: vec4(colour, pic.a), normal: flip(n), wrap: 0.3, through: colour.mul(0.7), air: airLight(A.xyz.add(vec3(0, 0.1, 0))), farShade: true, small: true, foot: A.xyz }, { side: THREE.DoubleSide, alphaTest: 0.45 });
  const gone = step(wind.marks.at(A.xz).z, K.w.mul(0.85).add(0.12));
  mat.positionNode = placed(A.xyz.add(X.mul(q.x).add(Y.mul(q.y.sub(0.5))).add(vec3(0, lift, 0)).mul(K.x.mul(gone))));
  const mesh = new THREE.Mesh(field.geometry, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'fallen leaves';
  stage.scene.add(mesh);
  return { mesh, field };
}
