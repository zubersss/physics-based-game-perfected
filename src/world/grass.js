// Ground cover: scanned grasses and weeds as cards at true size, sunk a little
// so that only the blades stand clear, and the leaves that have come down.
import * as THREE from 'three/webgpu';
import { attribute, texture, positionGeometry, vec2, vec3, vec4, float, normalize, mix, clamp, varying, sin, cos, cross, smoothstep, fract, floor, step } from 'three/tsl';
import { surface, flip, placed, airLight } from './light.js';
import { Scatter } from './scatter.js';

export function buildGrass(stage, V, land) {
  const field = new Scatter({ reach: 78, most: 26000, height: land.height, make(r, x0, z0, size, out) {
    for (let n = 0; n < 380; n++) {
      const x = x0 + r() * size, z = z0 + r() * size, a = r(), b = r(), d = r(), e = r();
      const edge = land.edge(x, z); if (edge < a * 0.3 - 0.03) continue;
      const litter = land.litter(x, z), meadow = land.meadow(x, z), shade = land.canopy(x, z);
      if (d < litter * 1.05) continue;                                  // leaf litter keeps the grass thin
      const lush = Math.min(1, edge / 6) * 0.35 + 0.65;
      const kind = b < 0.24 ? 0 : b < 0.44 ? 1 : b < 0.60 ? 2 : b < 0.74 ? 3 : b < 0.955 ? 5 : b < 0.985 ? (shade > 0.4 ? 7 : 6) : 4;
      // Tall clumps, and long grass leaning over the bank.
      const clump = Math.max(0, Math.sin(x * 1.3 + Math.sin(z * 0.9) * 2) * Math.sin(z * 1.1 + Math.sin(x * 0.7) * 2) - 0.25) * 1.1 + Math.max(0, 1 - edge / 1.4) * 0.55;
      const s = (1 + clump * (kind === 5 || kind > 3 ? 0.35 : 1)) * (kind === 7 ? 1.25 : kind === 5 ? 1.0 : kind === 4 ? 0.8 : 0.95) * (0.7 + e * 0.6) * lush;
      out.push(x, land.height(x, z) - s * (kind < 4 ? 0.13 : kind === 7 ? 0.02 : 0.05), z, a * 50, s, kind, e, Math.min(1, Math.max(0, meadow * 1.1 - 0.05 - shade * 0.25)));
    }
  } });
  const A = attribute('at', 'vec4'), K = attribute('kind', 'vec4'), q = positionGeometry.xy, c = cos(A.w), s = sin(A.w), size = K.x, cell = K.y;
  const uv = varying(vec2(cell.mod(2).add(0.5).add(q.x.mul(0.99)).div(2), floor(cell.div(2)).add(1).sub(q.y.mul(0.985).add(0.008)).div(4))), high = varying(q.y);
  const pic = texture(V.tex.plants_c, uv).bias(-0.7), rel = texture(V.tex.plants_n, uv);
  const lean = K.z.sub(0.5).mul(0.5), across = vec3(c, 0, s.negate()), out = vec3(s, 0, c);
  const tone = varying(K.w), dab = varying(fract(K.z.mul(13.7)));
  const tint = mix(mix(vec3(0.62, 0.92, 0.80), vec3(1.25, 1.35, 0.85), smoothstep(0.12, 0.80, tone.add(dab.mul(0.35)).sub(0.1))), vec3(3.0, 2.15, 0.95), step(0.80, dab.add(tone.mul(0.18)))).mul(dab.mul(0.35).add(0.85));
  const colour = pic.rgb.mul(tint).mul(mix(0.55, 1.2, smoothstep(0.24, 0.66, high)));
  const mat = surface({
    colour: vec4(colour, pic.a.mul(smoothstep(0.16, 0.40, high.add(pic.g.mul(0.5))))), normal: normalize(varying(vec3(0, 1, 0).add(out.mul(0.35))).add(flip(varying(out)).mul(0.12))), wrap: 0.35,
    through: colour.mul(vec3(1.1, 1.2, 0.6)), ao: rel.z.mul(0.4).add(0.6), open: mix(0.55, 1.0, high), air: airLight(A.xyz.add(vec3(0, 0.3, 0))), farShade: true,
  }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  mat.positionNode = placed(A.xyz.add(across.mul(q.x.mul(size))).add(vec3(0, 1, 0).add(out.mul(lean)).mul(q.y.mul(size).mul(0.5))));
  const mesh = new THREE.Mesh(field.geometry, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'grass';
  stage.scene.add(mesh);

  return { mesh, field };
}

// Fallen leaves, lying on the grass and riding on the stream.
export function buildFallen(stage, V, land) {
  const field = new Scatter({ reach: 46, most: 9000, full: 9, fall: 1.5, swell: 0.42, seed: 77, height: land.height, make(r, x0, z0, size, out) {
    for (let n = 0; n < 420; n++) {
      const x = x0 + r() * size, z = z0 + r() * size, a = r(), b = r(), c = r(), d = r(), edge = land.edge(x, z), wet = land.height(x, z) < 0.005;
      if (a > (wet ? 0.10 + 0.26 * Math.max(0, 1 + edge) : 0.05 + land.litter(x, z) * 0.7 + land.canopy(x, z) * 0.12)) continue;
      const y = wet ? 0.012 : land.height(x, z) + 0.015 + c * c * 0.13;
      out.push(x, y, z, b * 50, 0.085 + d * 0.06, Math.floor(c * 97) % 16, wet ? 0.04 : 0.25 + d * 0.8, r());
    }
  } });
  const A = attribute('at', 'vec4'), K = attribute('kind', 'vec4'), q = positionGeometry.xy, c = cos(A.w), s = sin(A.w), t = K.z.mul(K.w.sub(0.5).mul(2));
  const X = vec3(c, t.mul(0.6), s.negate()), Y = vec3(s, t, c), n = normalize(varying(cross(Y, X))), lift = q.x.mul(q.x).mul(K.z);
  const uv = varying(vec2(K.y.mod(4).add(0.5).add(q.x.mul(0.98)), floor(K.y.div(4)).add(1).sub(q.y.mul(0.98).add(0.01))).div(4));
  const pic = texture(V.tex.fallen_c, uv).bias(-0.4), colour = pic.rgb.mul(varying(K.w.mul(0.7).add(0.9)));
  const mat = surface({ colour: vec4(colour, pic.a), normal: flip(n), wrap: 0.3, through: colour.mul(0.7), air: airLight(A.xyz.add(vec3(0, 0.1, 0))), farShade: true }, { side: THREE.DoubleSide, alphaTest: 0.45 });
  mat.positionNode = placed(A.xyz.add(X.mul(q.x).add(Y.mul(q.y.sub(0.5))).add(vec3(0, lift, 0)).mul(K.x)));
  const mesh = new THREE.Mesh(field.geometry, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'fallen leaves';
  stage.scene.add(mesh);
  return { mesh, field };
}
