// Ground cover: scanned grasses and weeds as small cards. The plot is cut into
// 4 m squares; squares in view are copied into one list, so all the grass on
// screen is a single draw call, thinning out with distance.
import * as THREE from 'three/webgpu';
import { attribute, texture, positionGeometry, vec2, vec3, vec4, float, normalize, mix, clamp, varying, sin, cos, smoothstep, fract, floor } from 'three/tsl';
import { surface, flip } from './light.js';

const TILE = 4, REACH = 78, MOST = 26000, PER = 300, STRIDE = 8;
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function buildGrass(stage, V, land) {
  const data = new Float32Array(MOST * STRIDE), buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE); buffer.setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('at', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('kind', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  const A = attribute('at', 'vec4'), K = attribute('kind', 'vec4'), q = positionGeometry.xy, c = cos(A.w), s = sin(A.w), size = K.x, cell = K.y;
  const uv = varying(vec2(cell.mod(2).add(0.5).add(q.x.mul(0.99)).div(2), floor(cell.div(2)).add(1).sub(q.y.mul(0.985).add(0.008)).div(4))), high = varying(q.y);
  const pic = texture(V.tex.plants_c, uv).bias(-0.7), rel = texture(V.tex.plants_n, uv);
  const lean = K.z.sub(0.5).mul(0.5), across = vec3(c, 0, s.negate()), out = vec3(s, 0, c);
  const tone = varying(K.w), dab = varying(fract(K.z.mul(13.7)));
  const tint = mix(vec3(1.05, 1.06, 0.40), vec3(2.3, 1.62, 0.46), clamp(tone.add(dab.mul(0.35)).sub(0.1))).mul(dab.mul(0.35).add(0.85));
  const colour = pic.rgb.mul(tint).mul(mix(0.42, 1.2, smoothstep(0.12, 0.62, high)));
  const mat = surface({
    colour: vec4(colour, pic.a), normal: normalize(varying(vec3(0, 1, 0).add(out.mul(0.35))).add(flip(varying(out)).mul(0.12))), wrap: 0.35,
    through: colour.mul(vec3(1.1, 1.2, 0.6)), ao: rel.z.mul(0.4).add(0.6), open: mix(0.6, 1.0, high),
  }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  mat.positionNode = A.xyz.add(across.mul(q.x.mul(size))).add(vec3(0, 1, 0).add(out.mul(lean)).mul(q.y.mul(size).mul(0.5)));
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'grass';
  stage.scene.add(mesh);

  const tiles = new Map();
  const make = (i, j) => {
    const r = random(i * 7919 + j * 104729 + 11), out = []; let far = 0;
    for (let n = 0; n < PER; n++) {
      const x = (i + r()) * TILE, z = (j + r()) * TILE, a = r(), b = r(), d = r(), e = r();
      const edge = land.edge(x, z); if (edge < 0.16 + a * 0.35) continue;
      const litter = land.litter(x, z), meadow = land.meadow(x, z), shade = land.canopy(x, z);
      if (d < litter * 1.05) continue;                                  // leaf litter keeps the grass thin
      const lush = Math.min(1, edge / 6) * 0.35 + 0.65;
      const kind = b < 0.24 ? 0 : b < 0.44 ? 1 : b < 0.60 ? 2 : b < 0.74 ? 3 : b < 0.955 ? 5 : b < 0.985 ? (shade > 0.4 ? 7 : 6) : 4;
      const s = (kind === 7 ? 1.25 : kind === 5 ? 1.0 : kind === 4 ? 0.8 : 0.95) * (0.7 + e * 0.6) * lush;
      out.push(x, land.height(x, z) - s * (kind < 4 ? 0.13 : kind === 7 ? 0.02 : 0.05), z, a * 50, s, kind, e, Math.min(1, Math.max(0, meadow * 1.1 - 0.05 - shade * 0.25)));
    }
    return { list: new Float32Array(out), n: out.length / STRIDE, y: land.height((i + 0.5) * TILE, (j + 0.5) * TILE) };
  };
  const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), TILE * 0.9), wide = new THREE.PerspectiveCamera();
  let lx = 1e9, lz = 0, lyaw = 9, lp = 9;
  return {
    mesh,
    // Refill the list when the view has moved enough to matter.
    fill(camera, yaw, pitch) {
      const { x, z } = camera.position;
      if (Math.hypot(x - lx, z - lz) < 0.8 && Math.abs(yaw - lyaw) < 0.06 && Math.abs(pitch - lp) < 0.08) return;
      lx = x; lz = z; lyaw = yaw; lp = pitch;
      wide.copy(camera, false); wide.clearViewOffset(); wide.fov = camera.fov + 9; wide.updateProjectionMatrix(); wide.updateMatrixWorld();
      fr.setFromProjectionMatrix(pv.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse), camera.coordinateSystem);
      const R = Math.ceil(REACH / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE), seen = [];
      for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        if (Math.abs(i + 0.5) > 31 || Math.abs(j + 0.5) > 31) continue;
        const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE, d = Math.hypot(cx - x, cz - z); if (d > REACH) continue;
        const key = i * 1000 + j, t = tiles.get(key);
        ball.center.set(cx, t ? t.y : land.height(cx, cz), cz); if (d > 5 && !fr.intersectsSphere(ball)) continue;
        seen.push([d, key, i, j]);
      }
      seen.sort((a, b) => a[0] - b[0]);
      let n = 0;
      for (const [d, key, i, j] of seen) {
        let t = tiles.get(key); if (!t) tiles.set(key, t = make(i, j));
        const near = Math.max(0, d - 2), share = near < 7 ? 1 : (7 / near) ** 1.25, m = Math.min(MOST - n, Math.round(t.n * share)); if (m <= 0) continue;
        data.set(t.list.subarray(0, m * STRIDE), n * STRIDE);
        const grow = share ** -0.36; if (grow > 1.02) for (let k = 0; k < m; k++) data[(n + k) * STRIDE + 4] *= grow;
        n += m;
      }
      g.instanceCount = n; buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * STRIDE); buffer.needsUpdate = true;
    },
  };
}
