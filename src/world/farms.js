// The four farmhouses and the granary of The Overlook, as that game has them: its scanned
// shapes, its boards and straw laid over them close by, snow on the roofs and blown against
// the walls, lamps behind the small windows and smoke from a chimney. Where they stand is
// told by the map (tools/maps/dress.py).
import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, uniform, time, uv, positionGeometry, cameraPosition, vec2, vec3, vec4, float, normalize, cross, dot, mix, smoothstep, step, max, abs, sin, cos, fract, length, varying } from 'three/tsl';
import { surface, placed, airLight, hazeNode, day, finer } from './light.js';
import { geometryOf, SNOW, SUNNY } from './woodland.js';
import { SHADOW_LAYER } from './shadows.js';
import { detail } from '../engine/detail.js';

const STEPS = [30, 75, 210], PUFFS = 34, SPREAD = [[-3.3, -0.4], [3.3, 6.1], [-8.6, -4.6], [6.4, 8.8]];      // how far each shape of a house is used; and where along its front each group of windows lies
export async function readFarms(V, { sheet, shape, mesh }) {
  if (!V.layout.farms) return; const all = await mesh('houses'); await Promise.all([sheet('house_a', { colour: true }), sheet('d_plank'), sheet('d_straw')]);
  V.winter.farms = Object.fromEntries([...new Set(V.layout.farms.map((h) => h.kind))].map((k) => [k, [0, 1, 2, 3].map((L) => shape(all.get(k + L)))]));
}

const turn = (v, a) => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); }, tint = (c, sat, by) => mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, sat).mul(by);
// Soft lumps in one channel, the same that game rubs its soot and drifts from.
function fluff(n = 128) {
  const d = new Uint8Array(n * n), R = Array.from({ length: 5 }, (_, o) => { const m = 4 << o, r = new Float32Array(m * m); let s = 77 + o * 13; for (let i = 0; i < r.length; i++) { s = s * 16807 % 2147483647; r[i] = s / 2147483647; } return r; }), ease = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, a = 0.5; R.forEach((r, o) => { const m = 4 << o, X = x / n * m, Y = y / n * m, i = X | 0, j = Y | 0, u = ease(X - i), w = ease(Y - j), q = (e, f) => r[(f % m) * m + e % m]; v += a * ((q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - w) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * w); a *= 0.55; }); d[y * n + x] = Math.max(0, Math.min(255, v * 255 / 1.02)); }
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export function buildFarms(stage, V, ground) {
  const { scene, country } = stage, { tex, farms } = V.winter, { frost } = country.u, L = fluff(), own = (make, name) => uniform(make).onObjectUpdate(({ object }, self) => { self.value.copy(object.userData[name]); });
  const at = own(new THREE.Vector4(), 'at'), sc = own(new THREE.Vector3(1, 1, 1), 'scale'), lit = own(new THREE.Vector4(), 'lit'), N0 = attribute('norm', 'vec4').xyz, dye = attribute('dye', 'vec4'), big = positionGeometry.mul(sc), here = turn(big, at.w).add(at.xyz);
  const look = () => {
    const P = varying(here), n0 = normalize(varying(turn(N0.div(sc), at.w))), c = varying(dye), q = varying(big), ln = varying(N0), room = varying(positionGeometry.x), lamps = varying(lit), t = texture(tex.house_a, varying(attribute('uv', 'vec2'))).bias(finer(-0.3)).rgb, l = dot(t, vec3(0.3, 0.59, 0.11)), W = P.xz.sub(at.xz);
    const soot = texture(L, vec2(W.x.add(W.y).mul(0.31), q.y.mul(0.17))).r.toVar(), fine = texture(L, vec2(W.x.sub(W.y).mul(1.3), q.y.mul(0.55))).r, thatch = c.y, wall = thatch.oneMinus(), straw = step(0.5, thatch), end = step(abs(ln.z), abs(ln.x)), along = mix(q.x, q.z, end);
    // The scan was taken from across the yard: up close the grain of boards and straw is laid over it, along the wall it belongs to.
    const near = smoothstep(26, 9, length(P.sub(cameraPosition))).toVar(), d = mix(texture(tex.d_plank, vec2(along, q.y.negate()).div(2.1)), texture(tex.d_straw, vec2(along, q.y.negate()).div(vec2(1.5, 1.05))), straw).toVar(), T = normalize(turn(normalize(mix(vec3(1, 0, 0), vec3(0, 0, 1), end)), at.w)), g = d.xy.mul(2).sub(1).mul(near).mul(mix(mix(float(0.80), float(1.2), end), float(1.3), thatch)), n = normalize(n0.add(T.mul(g.x)).add(vec3(0, g.y, 0)));
    const base = mix(tint(t, 0.72, vec3(1.0, 0.95, 0.95)), tint(t, 0.85, vec3(1.08, 0.92, 0.80)), thatch).mul(mix(float(1), d.z.mul(2.32), near.mul(mix(mix(float(0.85), float(1), end), float(0.85), thatch)))).mul(mix(mix(vec3(0.46, 0.39, 0.36), vec3(0.66, 0.57, 0.50), soot), vec3(0.92, 0.84, 0.74), thatch));
    // Snow lies on what faces up, and the wind has laid a low bank of it along the walls.
    const bank = smoothstep(0.03, -0.03, q.y.sub(texture(L, vec2(along.mul(0.085).add(at.w), 0.37)).level(0).r.mul(0.62).add(texture(L, vec2(along.mul(0.43), 0.71)).level(0).r.mul(0.10)).sub(0.02))).mul(step(0.5, wall)), f = max(smoothstep(0.16, 0.42, n0.y.add(l.sub(0.3).mul(0.25))).mul(0.95), bank).mul(frost.mul(1.25).min(1));
    const some = SPREAD.reduce((s, [a, b], k) => max(s, step(a, room).mul(step(room, b)).mul([lamps.x, lamps.y, lamps.z, lamps.w][k])), float(0)), glow = vec3(1.0, 0.50, 0.17).mul(some).mul(wall).mul(smoothstep(0.055, 0.02, l)).mul(smoothstep(0.6, 1.0, q.y)).mul(smoothstep(2.6, 2.2, q.y)).mul(f.oneMinus()).mul(5.2);
    const m = surface({ colour: vec4(mix(base, SNOW, f), 1), normal: n, smooth: n0, ao: c.x.mul(mix(float(1), d.w, near)), sunny: mix(vec3(1), SUNNY, f), rough: float(0.9), air: airLight(here), farShade: true, glow: glow.add(fine.mul(0)) }, { side: THREE.DoubleSide }); m.positionNode = placed(here); return m;
  };
  const mat = look(), dark = new THREE.NodeMaterial(); dark.side = THREE.DoubleSide; dark.positionNode = here; const shapes = Object.fromEntries(Object.entries(farms).map(([k, s]) => [k, s.map((o) => { const { attributes, index } = geometryOf(o), g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(attributes)) g.setAttribute(n, a); g.setIndex(index); g.computeBoundingSphere(); return g; })]));
  const all = V.layout.farms.map((h) => {
    const user = { at: new THREE.Vector4(0, h.y, 0, h.yaw), scale: new THREE.Vector3(...h.scale), lit: new THREE.Vector4(...[0, 1, 2, 3].map((k) => (h.lit.includes(k) ? (k > 1 ? 0.30 : 1) : 0))) }, ball = new THREE.Sphere(new THREE.Vector3(), Math.hypot(...h.size) * 0.5 + 4);
    const add = (geometry, m, name) => { const o = new THREE.Mesh(geometry, m); o.userData = user; o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; o.name = name; scene.add(o); return o; }, group = shapes[h.kind].map((g) => { const o = add(g, mat, 'farmhouse'); o.receiveShadow = true; o.renderOrder = 3; o.layers.enable(2); return o; }), shade = add(shapes[h.kind][2], dark, 'farm shadow'); shade.layers.set(SHADOW_LAYER); shade.castShadow = true; return { ...h, user, ball, group, shade };
  });
  // --- smoke: soft puffs that rise, lean with the wind and fade ------------------------------------
  const smoke = (() => {
    const g = new THREE.InstancedBufferGeometry(), h = all[0], top = uniform(new THREE.Vector3()), i = attribute('puff', 'float'), now = uniform(0); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); g.setAttribute('puff', new THREE.InstancedBufferAttribute(Float32Array.from({ length: PUFFS }, (_, k) => k / PUFFS), 1)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = PUFFS;
    const t = fract(i.add(now.mul(0.028))), w0 = float(91.3), lean = country.outward(vec3(t.pow(1.6).mul(15), t.pow(0.8).mul(11), t.pow(1.6).mul(7))), c = top.add(lean).add(vec3(sin(t.mul(7).add(w0).sub(now.mul(0.25))).mul(t).mul(1.3), sin(t.mul(11).add(w0)).mul(t).mul(0.5), cos(t.mul(5.3).add(w0).sub(now.mul(0.2))).mul(t).mul(1.3))), v = normalize(c.sub(cameraPosition)), r = normalize(vec3(v.z.negate(), 0, v.x)), s = t.mul(5.4).add(0.8), p = c.add(r.mul(positionGeometry.x.mul(s))).add(vec3(0, positionGeometry.y.mul(s), 0)), k = varying(smoothstep(0, 0.08, t).mul(t.oneMinus().pow(1.6)));
    const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = false; m.lights = m.fog = false; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.colorNode = vec4(0, 0, 0, 1); m.positionNode = placed(p);
    m.outputNode = Fn(() => { const a = smoothstep(1, 0, length(uv().sub(0.5).mul(2))).mul(k).mul(0.30), air = hazeNode(); return vec4(mix(vec3(0.36, 0.39, 0.50).mul(varying(dot(mix(day.openUp, day.openDown, 0.25), vec3(1.9)).mul(0.333))).add(day.sun.mul(0.10 / Math.PI)), air.rgb, air.a).mul(a), a); })();
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 8; o.name = 'chimney smoke'; o.visible = false; scene.add(o); return { o, top, now, h };
  })();

  const move = () => { for (const h of all) { h.lx = h.x - ground.ox; h.lz = h.z - ground.oz; h.user.at.x = h.lx; h.user.at.z = h.lz; h.ball.center.set(h.lx, h.y + 3.5, h.lz); } smoke.top.value.set(smoke.h.lx, smoke.h.y + 0.08 + 7.9 * smoke.h.scale[1], smoke.h.lz); }; move(); ground.on('shift', move);
  return {
    all, smoke: smoke.o,
    // `dt` is the land's own time.
    show(camera, frustum, dt) {
      const { x, y, z } = camera.position, more = detail.now.reach; smoke.now.value = (smoke.now.value + dt) % 36000; smoke.o.visible = Math.hypot(smoke.h.lx - x, smoke.h.lz - z) < 900;
      for (const h of all) { const d = Math.hypot(h.lx - x, h.y - y, h.lz - z), seen = d < 2500 && frustum.intersectsSphere(h.ball), L = STEPS.findIndex((s) => d < s * more), at = L < 0 ? 3 : L; h.group.forEach((o, i) => { o.visible = seen && i === at; }); h.shade.visible = d < 110; }
    },
    // Their walls.
    walls(x, z, out) { for (const h of all) if (Math.abs(h.lx - x) < 44 && Math.abs(h.lz - z) < 44) { const c = Math.cos(h.yaw), s = Math.sin(h.yaw); out.push({ x: h.lx, z: h.lz, c, s, hx: h.size[0] / 2 + 0.2, hz: h.size[1] / 2 + 0.2, y0: h.y - 2, y1: h.y + 6, of: h }); } },
  };
}
