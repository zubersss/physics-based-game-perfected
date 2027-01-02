// What drifts through the air of the winter country: falling snow, sheets of mist that lie on
// its river and before its walls, and snow blown off the summits. After The Overlook's own
// (its air.js); where the sheets lie is told by the map (tools/maps/dress.py).
import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, uniform, uv, hash, instanceIndex, positionGeometry, cameraPosition, vec2, vec3, vec4, float, normalize, cross, dot, mix, smoothstep, max, abs, sin, cos, fract, length, select, varying } from 'three/tsl';
import { placed, airLight, hazeNode, groundHeight, day } from './light.js';
import { detail } from '../engine/detail.js';

const lensAt = uniform(new THREE.Vector3());               // the middle of the box of flakes, a little before the eye
const FLAKES = 3000, BOX = [38, 17, 38], AHEAD = 11.5;
const quad = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; return g; };
// Soft lumps that repeat at their edges, in two sizes.
function lumps(size = 128) {
  const d = new Uint8Array(size * size * 4), cell = (x, y, n, k) => { const a = Math.sin(((x + n) % n) * 127.1 + ((y + n) % n) * 311.7 + k * 74.7) * 43758.5; return a - Math.floor(a); }, smooth = (t) => t * t * (3 - 2 * t);
  const one = (u, v, n, k) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), f = smooth(x - i), g = smooth(y - j), p = cell(i, j, n, k), q = cell(i + 1, j, n, k), r = cell(i, j + 1, n, k), s = cell(i + 1, j + 1, n, k); return (p + (q - p) * f) * (1 - g) + (r + (s - r) * f) * g; };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const u = i / size, v = j / size, o = (j * size + i) * 4, f = (n, k) => one(u, v, n, k) * 0.53 + one(u, v, n * 2, k + 1) * 0.27 + one(u, v, n * 4, k + 2) * 0.13 + one(u, v, n * 8, k + 3) * 0.07; d[o] = f(4, 0) * 255; d[o + 1] = f(8, 9) * 255; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export function buildFrostAir(stage, V, ground, wind) {
  const { scene, country } = stage, { u } = country, M = V.atlas.mist ?? new Float32Array(0), count = M.length / 8, soft = lumps(), blow = [0, 0, 0], off = uniform(new THREE.Vector3()), centre = uniform(new THREE.Vector3()), there = uniform(0), clock = uniform(0);
  const open = (order, name, mesh) => { mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; mesh.name = name; mesh.visible = false; scene.add(mesh); return mesh; };
  const veil = () => { const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = false; m.lights = false; m.fog = false; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.colorNode = vec4(0, 0, 0, 1); return m; };
  const over = (c, a) => vec4(c.mul(a), a), h = (k) => hash(instanceIndex.mul(7).add(k));

  // --- snow: a light, slow fall, brightest against the light ------------------------------------
  const flakes = (() => {
    const big = vec3(...BOX), c = fract(vec3(h(1), h(2), h(3)).add(off.mul(h(6).mul(0.4).add(0.35))).sub(centre)).sub(0.5).mul(big).add(lensAt), t = clock;
    const p = c.add(vec3(sin(t.mul(0.9).add(h(4).mul(6.3))).mul(0.3), 0, cos(t.mul(0.7).add(h(5).mul(6.3))).mul(0.3))), d = p.sub(cameraPosition), far = d.length(), v = d.div(far), r = normalize(vec3(v.z.negate(), 0, v.x)), up = cross(r, v), s = max(h(7).pow(5).mul(0.060).add(0.015), far.mul(h(9).pow(3).mul(0.0062).add(0.0032)));
    const glow = varying(max(dot(v, u.toSun), 0).pow(3).mul(0.6).add(0.9).mul(smoothstep(2.5, 5, far)).mul(smoothstep(34, 24, far)).mul(h(8).mul(0.35).add(0.35).add(h(9).pow(3).mul(0.3))).mul(there)), lit = airLight(p), body = varying(mix(lit.down, lit.up, 0.7).mul(0.95).add(day.sun.mul(0.11)));
    const m = veil(); m.positionNode = placed(p.add(r.mul(positionGeometry.x.mul(s))).add(up.mul(positionGeometry.y.mul(s)))); m.outputNode = Fn(() => over(body, smoothstep(1, 0.3, length(uv().sub(0.5).mul(2))).mul(glow).min(1)))(); return open(9, 'falling snow', new THREE.Mesh(quad(FLAKES), m));
  })();

  // --- mist: it creeps, it never clears ------------------------------------------------------------
  // A row is place, seed, width, height, strength and 0; or, for snow off a summit, where it starts, seed, how far it is carried, and 1.
  const g = quad(count), rows = new Float32Array(M), buffer = new THREE.InstancedInterleavedBuffer(rows, 8); g.setAttribute('lie', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('span', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  const sheets = (() => {
    const f = attribute('lie', 'vec4'), w = attribute('span', 'vec4'), plume = w.w, q0 = positionGeometry.xy, t = clock, d = f.xyz.sub(cameraPosition), away = d.xz.length(), rr = normalize(vec3(d.z.negate(), 0, d.x)), drift = t.mul(0.05).add(f.w.mul(40));
    const flat = f.xyz.add(rr.mul(q0.x.mul(w.x).add(sin(drift).mul(w.x.mul(0.12))))).add(vec3(0, q0.y.add(0.42).mul(w.y), 0));
    const long = length(w.xyz).max(0.01), ahead = w.xyz.div(long), side = normalize(cross(ahead, normalize(d))), s = q0.x.add(0.5), gust = sin(t.mul(0.31).add(f.w.mul(19))).mul(0.18).add(0.9), blown = f.xyz.add(w.xyz.mul(s).mul(gust)).add(side.mul(q0.y.mul(long).mul(0.57)));
    const at = mix(flat, blown, plume), p = varying(at), sd = varying(f.w), wide = varying(w.x), isPlume = varying(plume), k = varying(mix(w.z.mul(smoothstep(5, 16, away)), smoothstep(20, 60, away).mul(gust), plume)), lit = airLight(f.xyz), body = varying(mix(lit.up, lit.down, 0.25).mul(vec3(0.90, 0.80, 0.94)).add(day.sun.mul(mix(float(0.022), float(0.085), plume))));
    // Where the land rises through a sheet the sheet thins away, so no straight line is drawn on it.
    const bare = varying(at.y), room = varying(mix(w.y.mul(0.35), float(1.5), plume).max(0.6));
    const m = veil(); m.positionNode = placed(at); m.outputNode = Fn(() => {
      const q0 = uv().sub(0.5).mul(2), q = vec2(q0.x, q0.y.mul(mix(float(1), float(0.57).div(uv().x.pow(0.75).mul(0.52).add(0.05)), isPlume))).toVar(), air = hazeNode(), rise = bare.sub(groundHeight(p)).add(room.mul(0.25)).div(room);
      const s1 = vec2(uv().x.mul(wide).div(70).add(sd.mul(9)), uv().y.mul(0.18).add(sd)), n = texture(soft, s1.add(vec2(t.mul(0.0022), 0))).r.add(texture(soft, s1.mul(2.3).sub(vec2(t.mul(0.0035), sd))).g).mul(1.05);
      const low = smoothstep(1, 0.1, abs(q.x)).mul(smoothstep(0.95, -0.6, q.y.add(n.sub(1).mul(0.5)))).mul(smoothstep(0.95, -0.5, q.y.negate())).mul(smoothstep(0.30, 1.15, n.sub(q.y.negate().mul(0.45)))).mul(mix(float(0.42), float(1.7), smoothstep(40, 110, wide)));
      const x = uv().x, run = vec2(x.mul(1.1).sub(t.mul(0.16)).add(sd.mul(5)), uv().y.mul(0.16).add(sd.mul(3))), b = texture(soft, run.mul(vec2(0.5, 1))).r.mul(0.65).add(texture(soft, run.mul(vec2(0.9, 2.1)).sub(vec2(t.mul(0.13), 0))).r.mul(0.45)), torn = smoothstep(0.25, 0.95, b.sub(q.y.mul(q.y).mul(0.30)).add(x.oneMinus().mul(0.25))).mul(smoothstep(0, 0.05, x)).mul(x.oneMinus().pow(1.1)).mul(smoothstep(1, 0.1, abs(q.y))).mul(0.75);
      const a = mix(low.mul(smoothstep(0, 1, rise)), torn, isPlume).mul(k).mul(u.mist).clamp(0, 1); return over(mix(body, air.rgb, air.a.mul(0.9)), a);
    })(); return open(8, 'mist', new THREE.Mesh(g, m));
  })();

  let ox = NaN, oz = NaN, lie = 0; const ahead = new THREE.Vector3();
  const it = {
    flakes, sheets,
    // `dt` is the land's own time: when that stands still the flakes hang in the air.
    update(dt, camera) {
      const here = country.here.value; there.value = here; flakes.visible = here > 0.02; flakes.geometry.instanceCount = Math.round(FLAKES * Math.min(1, 0.6 + 0.2 * detail.now.reach)); clock.value = (clock.value + dt) % 100000;
      if (flakes.visible) {
        const D = wind.dir.value, q = wind.speed.value * 0.55 + 0.25; blow[0] += D.x * q * dt; blow[1] -= 0.48 * dt; blow[2] += D.y * q * dt; off.value.set(blow[0] / BOX[0], blow[1] / BOX[1], blow[2] / BOX[2]);
        camera.getWorldDirection(ahead); lensAt.value.copy(camera.position).addScaledVector(ahead, AHEAD); const one = (v, s) => v / s - Math.floor(v / s); centre.value.set(one(lensAt.value.x + ground.ox, BOX[0]), one(lensAt.value.y, BOX[1]), one(lensAt.value.z + ground.oz, BOX[2]));
      }
      if (ox !== ground.ox || oz !== ground.oz) { ox = ground.ox; oz = ground.oz; for (let i = 0; i < count; i++) { rows[i * 8] = M[i * 8] - ox; rows[i * 8 + 2] = M[i * 8 + 2] - oz; } buffer.needsUpdate = true; }
      // Far sheets first, so that near ones lie over them.
      if ((lie = (lie + 1) % 30) === 1 && count) { const { x, z } = camera.position, n = [...Array(count).keys()].map((i) => [Math.hypot(M[i * 8] - ox - x, M[i * 8 + 2] - oz - z), i]).filter(([d]) => d < 1600).sort((a, b) => b[0] - a[0]); n.forEach(([, i], k) => { for (let c = 0; c < 8; c++) rows[k * 8 + c] = M[i * 8 + c]; rows[k * 8] -= ox; rows[k * 8 + 2] -= oz; }); g.instanceCount = n.length; sheets.visible = n.length > 0; buffer.needsUpdate = true; }
    },
  };
  return it;
}

