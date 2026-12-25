// Draws people. Every person is one draw call; a small texture carries where
// the bones of each one are now and were a frame ago, and the dyes they wear.
import * as THREE from 'three/webgpu';
import { attribute, texture, textureLoad, ivec2, int, vec3, vec4, normalize, varying, uniform, dot, mix, clamp, pow, positionWorld, positionGeometry, cameraPosition, faceDirection, select, modelWorldMatrix } from 'three/tsl';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { surface, bump, shaped, airLight, day, MOVING_LAYER as MOVING } from '../world/light.js';
import { Build, Pose, UPPER } from './pose.js';

const WIDE = 384, ROOM = 48, NEAR = [4.2, 11, 26], KINDS = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, i8: Int8Array, u8: Uint8Array };

const m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), v3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);

export async function loadPeople(stage, base = 'people/') {
  const loader = new KTX2Loader().detectSupport(stage.renderer), [head, raw, c, n] = await Promise.all([fetch(`${base}people.json`).then((r) => r.json()), fetch(`${base}people.bin`).then((r) => r.arrayBuffer()), loader.loadAsync(`${base}people_c.ktx2`), loader.loadAsync(`${base}people_n.ktx2`)]); loader.dispose();
  const b8 = new Uint8Array(raw), blob = b8[0] === 0x1f && b8[1] === 0x8b ? await new Response(new Blob([b8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw, array = (k) => { const [at, len, , kind] = head.index[k]; return new KINDS[kind](blob, at, len); };
  for (const t of [c, n]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } c.colorSpace = THREE.SRGBColorSpace; n.colorSpace = THREE.NoColorSpace;
  const { moves } = head, clips = {}; for (const [k, m] of Object.entries(moves.clips)) { const q = array(`${k}.q`), h = array(`${k}.h`), Qf = new Float32Array(q.length), H = new Float32Array(h.length); for (let i = 0; i < q.length; i++) Qf[i] = q[i] / 32767; for (let i = 0; i < h.length; i++) H[i] = i % 5 < 3 ? h[i] / 16000 : h[i]; clips[k] = { ...m, name: k, q: Qf, h: H }; }
  const M = { clips, gaits: ['stroll', 'walk', 'jog', 'run'].map((k) => clips[k]), upper: moves.bones.map((b) => UPPER.get(b) ?? 0), other: moves.bones.map((b) => moves.bones.indexOf(/[LR]$/.test(b) ? b.slice(0, -1) + (b.endsWith('L') ? 'R' : 'L') : b)) }, most = Math.max(...Object.values(head.people).map((q) => q.bones.length)); if (most * 3 > WIDE) throw new Error(`no room for ${most} bones`); const builds = Object.fromEntries(Object.entries(head.people).map(([k, i]) => [k, new Build(i)])), shapes = {};
  const shape = (who, L) => (shapes[`${who}${L}`] ??= (() => { const g = new THREE.BufferGeometry(), set = (k, name, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(array(`${who}_${L}.${k}`), size, norm)); set('p', 'position', 3, false); set('n', 'norm', 4, true); set('u', 'uv', 2, false); set('t', 'kind', 4, true); set('j', 'bone', 4, true); set('w', 'tie', 4, true); g.setIndex(new THREE.BufferAttribute(array(`${who}_${L}.i`), 1)); return g; })());
  return new People(stage, { head, c, n, M, builds, shape });
}

export class People {
  constructor(stage, D) {
    Object.assign(this, D); this.stage = stage; this.all = []; this.free = Array.from({ length: ROOM }, (_, i) => i); const sheet = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }; this.now = sheet(WIDE, ROOM); this.before = sheet(WIDE, ROOM); this.dyes = sheet(16, ROOM); this.material = null; this.group = new THREE.Group(); this.group.name = 'people'; stage.scene.add(this.group);
  }
  // Their light comes from the map they stand on, so each map gives them a new coat.
  enter(map) { this.material?.dispose(); this.sky = map.V.tex.sky; this.material = this.paint(); for (const it of this.all) { it.eye.material = it.shade.material = this.material; if (it.tool) it.tool.eye.material = it.tool.shade.material = this.material; } }
  leave() { for (const it of [...this.all]) this.remove(it); }
  paint() {
    const n4 = attribute('norm', 'vec4'), uv = varying(attribute('uv', 'vec2')), kind = attribute('kind', 'vec4').mul(255).add(0.5), sheet = varying(kind.x.floor()), s = int(sheet.add(0.5)), row = uniform(0).onObjectUpdate(({ object }, self) => { self.value = object.userData.row; }), J = attribute('bone', 'vec4').mul(255).add(0.5), W = attribute('tie', 'vec4');
    const lines = (t) => { const j = [J.x, J.y, J.z, J.w].map((v) => int(v).mul(3)), w = [W.x, W.y, W.z, W.w]; return [0, 1, 2].map((r) => j.reduce((a, b, i) => { const v = textureLoad(t, ivec2(b.add(r), int(row))).mul(w[i]); return a ? a.add(v) : v; }, null).toVar()); };
    const at = (m) => vec3(...m.map((r) => dot(r, vec4(positionGeometry, 1)))), now = lines(this.now), N = normalize(varying(modelWorldMatrix.mul(vec4(...now.map((r) => dot(r.xyz, n4.xyz)), 0)).xyz)).mul(faceDirection), dye = varying(textureLoad(this.dyes, ivec2(int(kind.y), int(row))).rgb), open = varying(n4.w);
    const c = texture(this.c, uv).depth(s).bias(-0.4), d = texture(this.n, uv).depth(s), is = (a, b = a) => select(sheet.greaterThan(a - 0.5).and(sheet.lessThan(b + 0.5)), 1, 0), skin = is(0, 3), hair = is(4), eye = is(5).mul(select(uv.y.lessThan(0.5), 1, 0)), velvet = is(6), silk = is(7).add(is(11, 12));
    const n = bump(N, uv, d.xy, skin.mul(0.55).add(hair.mul(0.6)).add(is(5, 13).mul(0.9)).sub(eye.mul(0.9))), V = normalize(cameraPosition.sub(positionWorld)), rim = clamp(dot(n, V)).oneMinus(), ao = open.mul(0.85).add(0.15);
    // Velvet is dark face on and glows at its edges, where the pile stands up; silk shines; skin lets a little red light through.
    const colour = c.rgb.mul(dye).mul(mix(1, rim.mul(rim).mul(1.25).add(0.74), velvet)), fuzz = c.rgb.mul(dye).add(0.012).mul(pow(rim, 3)).mul(velvet.mul(2.6).add(is(9).mul(0.9)).add(is(13).mul(0.6)));
    const m = surface({ colour: vec4(colour, c.a), normal: n, smooth: N, ao, open: ao, wrap: 0.18, through: mix(fuzz, c.rgb.mul(dye).mul(vec3(0.36, 0.12, 0.065)), skin).add(c.rgb.mul(dye).mul(hair).mul(0.5)), gloss: skin.mul(0.45).add(hair.mul(0.35)).add(silk.mul(1.0)).add(eye.mul(1.6)).add(is(10).mul(0.6)).add(0.05), rough: mix(d.z, 0.30, silk), sky: this.sky ?? null, air: airLight(positionWorld), farShade: true, glow: fuzz.mul(day.skyLight).mul(0.35).mul(ao) }, { side: THREE.DoubleSide, shadowSide: THREE.BackSide, alphaTest: 0.42 });
    m.positionNode = shaped(at(now), at(lines(this.before))); return m;
  }
  // Brings a person into the scene.
  add(who, { dye = null, seed = Math.random() } = {}) {
    const row = this.free.shift(); if (row === undefined) return null; const pose = new Pose(this.builds[who], this.M, seed), eye = new THREE.Mesh(this.shape(who, 0), this.material), shade = new THREE.Mesh(this.shape(who, 2), this.material); (dye ?? this.head.people[who].tint).forEach((q, i) => this.dyes.image.data.set([...q, 1], (row * 16 + i) * 4)); this.dyes.needsUpdate = true; shade.castShadow = true; shade.layers.set(MOVING);
    for (const o of [eye, shade]) { o.frustumCulled = false; o.receiveShadow = true; o.userData.row = row; o.name = who; o.matrixAutoUpdate = false; this.group.add(o); } const it = { who, row, pose, eye, shade, level: 0, ball: new THREE.Sphere(new THREE.Vector3(), 1.4), gone: false, first: true }; this.all.push(it); return it;
  }
  // Puts a tool into somebody's hands, or takes it away.
  give(it, name) {
    if ((it.tool?.name ?? null) === name) return; if (it.tool) { this.group.remove(it.tool.eye, it.tool.shade); this.free.push(it.tool.row); it.tool = null; } if (!name || !this.free.length) return; const row = this.free.shift(), eye = new THREE.Mesh(this.shape(name, 0), this.material), shade = new THREE.Mesh(this.shape(name, 2), this.material); this.dyes.image.data.set([1.15, 1.12, 1.05, 1], row * 64); this.dyes.needsUpdate = true; shade.castShadow = true; shade.layers.set(MOVING);
    for (const o of [eye, shade]) { o.frustumCulled = false; o.receiveShadow = true; o.userData.row = row; o.name = name; o.matrixAutoUpdate = false; this.group.add(o); } it.tool = { name, row, eye, shade, q: new THREE.Quaternion(), p: new THREE.Vector3(), first: true };
  }
  // Where a tool is: along both hands, in the right one, or hanging from it.
  wield(it) {
    const { tool: t, pose } = it, { p, g, B } = pose, R = B.at.handR, L = B.at.handL, palm = (i, x, out) => out.set(x * 0.085, -0.035, 0).applyQuaternion(q1.set(g[i * 4], g[i * 4 + 1], g[i * 4 + 2], g[i * 4 + 3])).add(v3.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); palm(R, -1, a); palm(L, 1, b);
    if (t.name === 'bucket') { t.q.setFromAxisAngle(up, pose.yaw + 1.57); t.p.copy(a).addScaledVector(up, -0.55); }
    else if (t.name === 'basket') { t.p.copy(a).add(b).multiplyScalar(0.5); t.p.y -= 0.10; t.q.setFromAxisAngle(up, pose.yaw); }
    else { const low = a.y < b.y ? a : b, high = low === a ? b : a; v3.copy(high).sub(low); if (t.name === 'axe') { v3.set(0, 0, 1).applyQuaternion(q1.set(g[R * 4], g[R * 4 + 1], g[R * 4 + 2], g[R * 4 + 3])); t.q.setFromUnitVectors(up, v3.normalize()); q2.setFromAxisAngle(up, pose.yaw); t.q.multiply(q2); t.p.copy(a).addScaledVector(v3, -0.12); } else { const d = v3.length(); if (d < 0.12) v3.copy(up); t.q.setFromUnitVectors(up, v3.normalize()); q2.setFromAxisAngle(up, pose.yaw + 0.6); t.q.multiply(q2); t.p.copy(low).addScaledVector(v3, -0.62); } }
    v3.set(pose.x, pose.y, pose.z); m4.compose(t.p.sub(v3), t.q, one); const e = m4.elements, o = t.row * WIDE * 4, d = this.now.image.data; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[o + r * 4 + c] = e[c * 4 + r]; if (t.first) { this.before.image.data.set(d.subarray(o, o + 12), o); t.first = false; }
  }
  remove(it) { this.give(it, null); this.group.remove(it.eye, it.shade); this.free.push(it.row); this.all.splice(this.all.indexOf(it), 1); it.gone = true; }
  // After everyone has moved: send the bones over.
  send(camera, frustum) {
    this.before.image.data.set(this.now.image.data); this.before.needsUpdate = true;
    for (const it of this.all) {
      const { pose, eye, shade } = it, d = Math.hypot(pose.x - camera.position.x, pose.z - camera.position.z, pose.y + 1 - camera.position.y), L = NEAR.findIndex((n) => d < n), lv = L < 0 ? 3 : L; this.now.image.data.set(pose.mat, it.row * WIDE * 4); if (it.first) { this.before.image.data.set(pose.mat, it.row * WIDE * 4); it.first = false; }
      it.ball.center.set(pose.x, pose.y + 0.95, pose.z); eye.visible = !it.hidden && (!frustum || frustum.intersectsSphere(it.ball)); shade.visible = !it.hidden && d < 26; if (lv !== it.level) { it.level = lv; eye.geometry = this.shape(it.who, lv); shade.geometry = this.shape(it.who, Math.max(2, lv)); } if (d < 25) eye.layers.enable(2); else eye.layers.disable(2);
      for (const o of [eye, shade]) { o.matrix.makeTranslation(pose.x, pose.y, pose.z); if (it.tilt) o.matrix.multiply(m4.makeTranslation(0, 0.9, 0)).multiply(m4.makeRotationFromQuaternion(it.tilt)).multiply(m4.makeTranslation(0, -0.9, 0)); o.matrixWorldNeedsUpdate = true; }
      if (it.tool) { const t = it.tool; this.wield(it); t.eye.visible = eye.visible && d < 60; t.shade.visible = shade.visible && d < 20; t.eye.geometry = this.shape(t.name, Math.min(2, lv)); for (const o of [t.eye, t.shade]) { o.matrix.copy(eye.matrix); o.matrixWorldNeedsUpdate = true; } }
    }
    this.now.needsUpdate = true;
  }
  shift(dx, dz) { for (const it of this.all) it.pose.shift(dx, dz); }
}
