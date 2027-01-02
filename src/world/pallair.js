// What hangs in the air of the Pall: ash, sinking and turning over without ever settling; one
// pale thread of smoke that stands straight up out of the kiln whatever the wind does; and the
// dark smoke of hearths nobody tends, leaning away over the village.
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, uv, hash, instanceIndex, positionGeometry, cameraPosition, vec2, vec3, vec4, float, normalize, cross, dot, mix, smoothstep, max, sin, cos, fract, length, varying, step } from 'three/tsl';
import { placed, airLight, hazeNode, day } from './light.js';
import { detail } from '../engine/detail.js';

const FLAKES = 1500, BOX = [34, 15, 34], AHEAD = 10.5, PUFFS = 44;
const sheet = (rows) => { const p = [], t = [], i = []; for (let k = 0; k <= rows; k++) { p.push(-0.5, k / rows - 0.5, 0, 0.5, k / rows - 0.5, 0); t.push(0, k / rows, 1, k / rows); if (k) i.push(k * 2 - 2, k * 2 - 1, k * 2 + 1, k * 2 - 2, k * 2 + 1, k * 2); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(t), 2)); g.setIndex(i); return g; };

export function buildPallAir(stage, V, ground, wind) {
  const { scene, country: { pall } } = stage, smokes = V.layout.smokes ?? [], off = uniform(new THREE.Vector3()), centre = uniform(new THREE.Vector3()), lensAt = uniform(new THREE.Vector3()), clock = uniform(0), blow = [0, 0, 0], h = (k) => hash(instanceIndex.mul(9).add(k));
  const veil = () => { const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = false; m.lights = m.fog = false; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.colorNode = vec4(0, 0, 0, 1); return m; }, open = (order, name, g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; o.name = name; o.visible = false; scene.add(o); return o; };

  // --- ash ------------------------------------------------------------------------------------------
  const ash = (() => {
    const g = sheet(1); g.instanceCount = FLAKES; const t = clock, c = fract(vec3(h(1), h(2), h(3)).add(off.mul(h(6).mul(0.5).add(0.4))).sub(centre)).sub(0.5).mul(vec3(...BOX)).add(lensAt), p = c.add(vec3(sin(t.mul(0.7).add(h(4).mul(6.3))).mul(0.45), sin(t.mul(0.43).add(h(7).mul(6.3))).mul(0.25), cos(t.mul(0.6).add(h(5).mul(6.3))).mul(0.45)));
    const d = p.sub(cameraPosition), far = d.length(), v = d.div(far), r = normalize(vec3(v.z.negate(), 0, v.x)), up = cross(r, v), s = max(h(8).pow(4).mul(0.040).add(0.012), far.mul(h(4).pow(3).mul(0.0035).add(0.0026))), turn = sin(t.mul(h(2).mul(2.4).add(0.9)).add(h(1).mul(6.3))), roll = h(3).mul(6.3), a = vec2(positionGeometry.x.mul(turn.mul(0.6).add(0.55)), positionGeometry.y), q = vec2(a.x.mul(cos(roll)).sub(a.y.mul(sin(roll))), a.x.mul(sin(roll)).add(a.y.mul(cos(roll))));      // a flake shows its edge as it turns over
    const lit = airLight(p), pale = step(0.62, h(5)), body = varying(mix(vec3(0.050, 0.046, 0.052), vec3(0.42, 0.39, 0.43), pale).mul(mix(lit.down, lit.up, 0.6).add(day.sun.mul(0.10)))), k = varying(smoothstep(1.6, 4, far).mul(smoothstep(30, 20, far)).mul(h(7).mul(0.35).add(0.50)).mul(pall.here));
    const m = veil(); m.positionNode = placed(p.add(r.mul(q.x.mul(s))).add(up.mul(q.y.mul(s)))); m.outputNode = Fn(() => { const a = smoothstep(1, 0.45, length(uv().sub(0.5).mul(2))).mul(k); return vec4(body.mul(a), a); })(); return open(9, 'ash', g, m);
  })();

  // --- smoke -----------------------------------------------------------------------------------------
  const lay = (list, n) => { const rows = new Float32Array(list.length * n * 4), b = new THREE.InstancedBufferAttribute(rows, 4); return { list, n, b, set() { list.forEach(([x, y, z], i) => { for (let k = 0; k < n; k++) rows.set([x - ground.ox, y, z - ground.oz, i * 7.31 + k / n], (i * n + k) * 4); }); b.needsUpdate = true; } }; };
  const dark = lay(smokes.filter((s) => !s[3]), PUFFS), pale = lay(smokes.filter((s) => s[3]), 1), from = attribute('root', 'vec4');
  const hearths = dark.list.length ? (() => {
    const g = sheet(1); g.instanceCount = dark.list.length * PUFFS; g.setAttribute('root', dark.b); const w0 = from.w, t = fract(w0.add(clock.mul(0.016))), dir = vec3(wind.dir.x, 0, wind.dir.y), side = vec3(wind.dir.y.negate(), 0, wind.dir.x), c = from.xyz.add(dir.mul(t.pow(1.25).mul(46))).add(vec3(0, t.pow(0.72).mul(15), 0)).add(side.mul(sin(t.mul(9).add(w0.mul(11)).sub(clock.mul(0.12))).mul(t).mul(1.6))).add(vec3(0, sin(t.mul(17).add(w0.mul(23))).mul(t).mul(0.9), 0));
    const v = normalize(c.sub(cameraPosition)), r = normalize(vec3(v.z.negate(), 0, v.x)), s = t.pow(0.8).mul(6.6).add(0.55), p = c.add(r.mul(positionGeometry.x.mul(s))).add(vec3(0, positionGeometry.y.mul(s).mul(0.9), 0)), k = varying(smoothstep(0, 0.03, t).mul(t.oneMinus().pow(1.35))), lit = airLight(c), body = varying(mix(lit.up, lit.down, 0.35).mul(vec3(0.115, 0.104, 0.125)).add(day.sun.mul(0.012)));
    const m = veil(); m.positionNode = placed(p); m.outputNode = Fn(() => { const a = smoothstep(1, 0.05, length(uv().sub(0.5).mul(2))).mul(k).mul(0.42), air = hazeNode(); return vec4(mix(body, air.rgb, air.a).mul(a), a); })(); return open(8, 'hearth smoke', g, m);
  })() : null;
  const thread = pale.list.length ? (() => {
    const g = sheet(28); g.instanceCount = pale.list.length; g.setAttribute('root', pale.b); const y = positionGeometry.y.add(0.5), d = from.xyz.sub(cameraPosition), r = normalize(vec3(d.z.negate(), 0, d.x)), wide = y.mul(0.95).add(0.34), sway = sin(y.mul(9).sub(clock.mul(0.5))).mul(y).mul(0.16).add(sin(y.mul(23).sub(clock.mul(0.9))).mul(y).mul(0.05)), p = from.xyz.add(vec3(0, y.mul(34), 0)).add(r.mul(positionGeometry.x.mul(wide).add(sway))), lit = airLight(from.xyz), body = varying(mix(lit.up, lit.down, 0.3).mul(vec3(0.80, 0.76, 0.80)).add(day.sun.mul(0.16)));
    const m = veil(); m.positionNode = placed(p); m.outputNode = Fn(() => { const q = uv(), x = q.x.sub(0.5).mul(2), fine = sin(q.y.mul(61).sub(clock.mul(1.5)).add(sin(q.y.mul(17)).mul(2))).mul(0.18), a = smoothstep(0.95, 0.0, x.add(fine).abs()).mul(smoothstep(0, 0.02, q.y)).mul(q.y.oneMinus().pow(1.2)).mul(0.72), air = hazeNode(); return vec4(mix(body, air.rgb, air.a).mul(a), a); })(); return open(8, 'kiln smoke', g, m);
  })() : null;
  const move = () => { dark.set(); pale.set(); }; move(); ground.on('shift', move); const ahead = new THREE.Vector3(), heart = smokes[0];
  return {
    ash, hearths, thread,
    update(dt, camera) {
      const here = pall.here.value, { x, z } = camera.position, near = heart && Math.hypot(heart[0] - ground.ox - x, heart[2] - ground.oz - z) < 1500; clock.value = (clock.value + dt) % 36000; for (const o of [hearths, thread]) if (o) o.visible = near; ash.visible = here > 0.03; if (!ash.visible) return; ash.geometry.instanceCount = Math.round(FLAKES * Math.min(1, 0.6 + 0.2 * detail.now.reach));
      const D = wind.dir.value, q = wind.speed.value * 0.35 + 0.12; blow[0] += D.x * q * dt; blow[1] -= 0.17 * dt; blow[2] += D.y * q * dt; off.value.set(blow[0] / BOX[0], blow[1] / BOX[1], blow[2] / BOX[2]); camera.getWorldDirection(ahead); lensAt.value.copy(camera.position).addScaledVector(ahead, AHEAD); const one = (v, s) => v / s - Math.floor(v / s); centre.value.set(one(lensAt.value.x + ground.ox, BOX[0]), one(lensAt.value.y, BOX[1]), one(lensAt.value.z + ground.oz, BOX[2]));
    },
  };
}
