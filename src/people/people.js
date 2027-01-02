// Draws people. All of one kind at one distance are one draw call; a small
// texture has a row for each of them and for each thing they hold: where the
// bones are now and were a frame ago, and the dyes they wear.
import { Rows } from '../engine/rows.js';
import * as THREE from 'three/webgpu';
import { attribute, texture, textureLoad, ivec2, int, vec3, vec4, normalize, varying, dot, mix, clamp, pow, positionWorld, positionGeometry, cameraPosition, select, smoothstep, vec2, float, abs, min, max, step, fwidth, sin, length, fract, luminance } from 'three/tsl';
import { KTX2Loader } from '../engine/ktx2.js';
import { surface, bump, shaped, airLight, day, MOVING_LAYER as MOVING, finer } from '../world/light.js';
import { Build, Pose, UPPER } from './pose.js';
import { bend, atHim } from '../world/bend.js';
import { spear } from '../world/cart.js';
import { detail } from '../engine/detail.js';

const TURNS = 192, WIDE = 196, ROOM = 220, NEAR = [4.2, 11, 26], KINDS = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, i8: Int8Array, u8: Uint8Array };

const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), SAW = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0))), chin = new THREE.Vector3(), dir = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), v3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);

export async function loadPeople(stage, base = 'people/') {
  const loader = new KTX2Loader().detectSupport(stage.renderer), [head, raw, c, n] = await Promise.all([fetch(`${base}people.json`).then((r) => r.json()), fetch(`${base}people.bin`).then((r) => r.arrayBuffer()), loader.loadAsync(`${base}people_c.ktx2`), loader.loadAsync(`${base}people_n.ktx2`)]); loader.dispose();
  const b8 = new Uint8Array(raw), blob = b8[0] === 0x1f && b8[1] === 0x8b ? await new Response(new Blob([b8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw, array = (k) => { const [at, len, , kind] = head.index[k]; return new KINDS[kind](blob, at, len); };
  for (const t of [c, n]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } c.colorSpace = THREE.SRGBColorSpace; n.colorSpace = THREE.NoColorSpace;
  const { moves } = head, clips = {}; for (const [k, m] of Object.entries(moves.clips)) { const q = array(`${k}.q`), h = array(`${k}.h`), Qf = new Float32Array(q.length), H = new Float32Array(h.length); for (let i = 0; i < q.length; i++) Qf[i] = q[i] / 32767; for (let i = 0; i < h.length; i++) H[i] = i % 5 < 3 ? h[i] / 16000 : h[i]; clips[k] = { ...m, name: k, q: Qf, h: H }; }
  const M = { clips, gaits: ['stroll', 'walk', 'jog', 'run'].map((k) => clips[k]), upper: moves.bones.map((b) => UPPER.get(b) ?? 0), other: moves.bones.map((b) => moves.bones.indexOf(/[LR]$/.test(b) ? b.slice(0, -1) + (b.endsWith('L') ? 'R' : 'L') : b)) }, most = Math.max(...Object.values(head.people).map((q) => q.bones.length)); if (most * 3 > TURNS * 2) throw new Error(`no room for ${most} bones`); const builds = Object.fromEntries(Object.entries(head.people).map(([k, i]) => [k, new Build(i)])), shapes = {};
  const shape = (who, L) => (shapes[`${who}${L}`] ??= who === 'spear' ? spear(L) : (() => { const g = new THREE.BufferGeometry(), set = (k, name, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(array(`${who}_${L}.${k}`), size, norm)); set('p', 'position', 3, false); set('n', 'norm', 4, true); set('u', 'uv', 2, false); set('t', 'kind', 4, true); set('j', 'bone', 4, true); set('w', 'tie', 4, true); g.setIndex(new THREE.BufferAttribute(array(`${who}_${L}.i`), 1)); return g; })());
  return new People(stage, { head, c, n, M, builds, shape });
}

export class People {
  constructor(stage, D) {
    Object.assign(this, D); this.stage = stage; this.all = []; this.free = Array.from({ length: ROOM - 2 }, (_, i) => i + 2); this.batches = new Map();                      // the first two rows are the magus', whose cloak needs both
    const sheet = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }; this.now = sheet(WIDE, ROOM); this.before = sheet(WIDE, ROOM); this.dyes = sheet(16, ROOM); this.lines = new Rows(stage, [this.now, this.before]); this.material = null; this.group = new THREE.Group(); this.group.name = 'people'; stage.scene.add(this.group);
  }
  // Their light comes from the map they stand on, so each map gives them a new coat.
  enter(map) { this.material?.dispose(); this.sky = map.V.tex.sky; this.material = this.paint(); for (const b of this.batches.values()) b.mesh.material = this.material; }
  leave() { for (const it of [...this.all]) this.remove(it); }
  paint() {
    const n4 = attribute('norm', 'vec4'), uv = varying(attribute('uv', 'vec2')), kind = attribute('kind', 'vec4').mul(255).add(0.5), sheet = varying(kind.x.floor()), s = int(sheet.add(0.5)), row = int(attribute('row', 'float').add(0.5)), J = attribute('bone', 'vec4').mul(255).add(0.5), W = attribute('tie', 'vec4');
    const lines = (t) => { const j = [J.x, J.y, J.z, J.w].map((v) => int(v).mul(3)), w = [W.x, W.y, W.z, W.w]; return [0, 1, 2].map((r) => j.reduce((a, b, i) => { const v = textureLoad(t, ivec2(b.add(r).mod(TURNS), row.add(b.add(r).div(TURNS)))).mul(w[i]); return a ? a.add(v) : v; }, null).toVar()); };
    // Which side of the cloth is seen is told by its smooth shape, not by each
    // triangle, or the edge of a fold shows every one of them.
    const over = select(kind.y.floor().equal(8), smoothstep(0.88, 0.60, positionGeometry.y).mul(0.034).add(smoothstep(1, 0.9, positionGeometry.y).mul(0.006)), 0), shaped_ = positionGeometry.add(n4.xyz.mul(over));      // an apron hangs clear of the skirt beneath it
    const at = (m) => vec3(...m.map((r) => dot(r, vec4(shaped_, 1)))), now = lines(this.now), n0 = normalize(varying(vec3(...now.map((r) => dot(r.xyz, n4.xyz))))), N = n0.mul(select(dot(n0, cameraPosition.sub(positionWorld)).lessThan(0), -1, 1)), dyed = textureLoad(this.dyes, ivec2(int(kind.y), row)), dye = varying(dyed.rgb), told = varying(vec4(n4.w, select(row.equal(0).and(int(kind.y).equal(3)), 1, 0), select(row.lessThan(2), 0, 1), dyed.a.sub(1))), open = told.x;
    // The dead wear what they died in: grey, fouled and torn, with pale eyes.
    const rot = clamp(told.w), lost = told.w.sub(1).max(0), blot = (a, b, c) => sin(uv.x.mul(a).add(sin(uv.y.mul(b)).mul(1.7)).add(c)).mul(sin(uv.y.mul(a * 0.83).add(sin(uv.x.mul(b * 1.1)).mul(1.9)).sub(c))), foul = smoothstep(-0.25, 0.75, blot(7.1, 4.3, 0.7).add(blot(23, 13, 2.1).mul(0.45))).mul(rot);
    const fresh = texture(this.c, uv).depth(s).bias(finer(-0.4)), d = texture(this.n, uv).depth(s), is = (a, b = a) => select(sheet.greaterThan(a - 0.5).and(sheet.lessThan(b + 0.5)), 1, 0), skin = is(0, 3), hair = is(4), eye = is(5).mul(select(uv.y.lessThan(0.5), 1, 0)), velvet = is(6), silk = is(7).add(is(11, 12));
    const cloth = is(0, 5).oneMinus(), threads = blot(11, 6.7, 4.2).add(blot(31, 17, 1.3).mul(0.28)), slit = sin(uv.x.mul(19).add(sin(uv.y.mul(2.3)).mul(2.1))).mul(sin(uv.y.mul(3.1).add(sin(uv.x.mul(5.7)).mul(2.4)))).add(sin(uv.x.mul(83).add(uv.y.mul(9))).mul(0.045)), holed = max(smoothstep(0.945, 0.965, slit).mul(cloth).mul(rot), step(threads.mul(0.42).add(0.55), lost).mul(step(0.001, lost))), frayed = smoothstep(0.80, 0.94, slit).mul(cloth).mul(rot), pale = luminance(fresh.rgb), c = vec4(mix(mix(fresh.rgb, vec3(pale), rot.mul(skin).mul(0.7)).mul(mix(vec3(1), mix(vec3(0.42, 0.36, 0.44), vec3(1), smoothstep(0.25, 0.85, open)), rot.mul(skin))), vec3(0.085, 0.062, 0.045), max(foul.mul(cloth.mul(0.42).add(skin.mul(0.34))), frayed.mul(0.75))), fresh.a.mul(holed.oneMinus()));
    const n = bump(N, uv, d.xy, skin.mul(0.55).add(hair.mul(0.6)).add(is(5, 13).mul(0.9)).sub(eye.mul(0.9))), V = normalize(cameraPosition.sub(positionWorld)), rim = clamp(dot(n, V)).oneMinus(), ao = open.mul(0.85).add(0.15);
    // Velvet is dark face on and glows at its edges, where the pile stands up; silk shines; skin lets a little red light through.
    // The magus' cloak is heavy wool with a worked border: two gold cords, and
    // between them two strands that wind about each other. It is five by seven
    // and a half spans wide on the cloth, a span being twenty centimetres.
    const cape = told.y.mul(is(9)), fromSide = float(5).sub(abs(uv.x)), fromHem = float(7.5).sub(uv.y), onHem = step(fromHem, fromSide), into = min(fromSide, fromHem).mul(20).toVar(), along = mix(uv.y.sub(1).mul(3.08), uv.x.mul(3.1), onHem).mul(Math.PI), soft = fwidth(into).mul(0.7).add(0.10).toVar(), cord = (at, wide) => smoothstep(soft, soft.negate(), abs(into.sub(at)).sub(wide)), wave = sin(along).mul(1.85), knot = smoothstep(soft.add(0.1), soft.negate(), length(vec2(into.sub(4.9), fract(along.div(Math.PI)).sub(0.5).mul(6.4))).sub(0.60)), gold = max(max(cord(1.15, 0.55), cord(8.6, 0.38)), max(max(cord(wave.add(4.9), 0.42), cord(wave.negate().add(4.9), 0.42)), knot)).mul(cape).mul(step(1.02, uv.y)).toVar(), ground = smoothstep(9.0, 8.4, into).mul(cape), thread = sin(into.mul(9).add(along.mul(14))).mul(0.18).mul(smoothstep(0.35, 0.12, soft)).add(1);
    const twill = sin(uv.x.add(uv.y).mul(150)).mul(sin(uv.x.sub(uv.y.mul(0.4)).mul(210))).mul(smoothstep(0.32, 0.12, soft)).mul(0.16), mottle = sin(uv.x.mul(1.9).add(sin(uv.y.mul(1.3)).mul(1.4))).mul(sin(uv.y.mul(1.1).add(sin(uv.x.mul(2.3))))).mul(0.10), worn = smoothstep(1.5, 0.1, fromHem.add(mottle.mul(4))).mul(0.34);
    const wool = c.rgb.mul(dye).mul(vec3(0.60, 0.74, 0.72)).mul(twill.add(mottle).add(1)).mul(ground.mul(0.45).oneMinus()), muddy = mix(wool, vec3(0.055, 0.042, 0.024), worn), trimmed = mix(muddy, vec3(0.50, 0.275, 0.060).mul(thread).mul(worn.mul(0.8).oneMinus()), gold);
    const colour = mix(c.rgb.mul(dye).mul(mix(1, rim.mul(rim).mul(1.25).add(0.74), velvet)), trimmed, cape), blind = eye.mul(rot), fuzz = c.rgb.mul(dye).add(0.012).mul(pow(rim, 3)).mul(velvet.mul(2.6).add(is(9).mul(0.9)).add(is(13).mul(0.6)));
    const m = surface({ colour: vec4(mix(colour, vec3(0.60, 0.60, 0.50), blind), c.a), normal: n, smooth: N, ao, open: ao, wrap: 0.18, through: mix(fuzz, c.rgb.mul(dye).mul(mix(vec3(0.36, 0.12, 0.065), vec3(0.07, 0.06, 0.06), rot)), skin).add(c.rgb.mul(dye).mul(hair).mul(0.5)), gloss: skin.mul(0.45).add(hair.mul(0.35)).add(silk.mul(1.0)).add(eye.mul(1.6)).add(is(10).mul(0.6)).add(gold.mul(1.5)).mul(rot.mul(0.6).oneMinus()).add(0.05), rough: mix(mix(d.z, 0.30, silk), 0.36, gold), sky: this.sky ?? null, air: airLight(positionWorld), farShade: true, warm: told.z, glow: fuzz.mul(day.skyLight).mul(0.35).mul(ao).add(vec3(0.16, 0.15, 0.10).mul(blind)) }, { side: THREE.DoubleSide, shadowSide: THREE.BackSide, alphaTest: 0.42 });
    // Where each stands, and how much smaller or larger than life.
    const stand = (m, t) => { const s = textureLoad(t, ivec2(TURNS, row)).toVar(); return at(m).mul(s.w.add(1)).add(s.xyz); }; m.positionNode = shaped(stand(now, this.now), stand(lines(this.before), this.before)); m.stays = () => atHim(textureLoad(this.now, ivec2(TURNS, row))); return m;
  }
  // All of one shape that are to be drawn, for the eye or for the shadows.
  batch(name, L, casts) {
    const key = `${name}${L}${casts ? 's' : ''}`; let b = this.batches.get(key); if (b) return b; const from = this.shape(name, L), g = new THREE.InstancedBufferGeometry(), rows = new THREE.InstancedBufferAttribute(new Float32Array(ROOM), 1); for (const k in from.attributes) g.setAttribute(k, from.attributes[k]); g.setIndex(from.index); g.setAttribute('row', rows); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, this.material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.visible = false; mesh.name = name; if (casts) { mesh.castShadow = true; mesh.layers.set(MOVING); } else if (L < 3) mesh.layers.enable(2); this.group.add(mesh); b = { mesh, g, rows, n: 0 }; this.batches.set(key, b); return b;
  }
  draw(name, L, row, casts = false) { this.lines.mark(row); if (!row) this.lines.mark(1); const b = this.batch(name, L, casts); if (b.rows.array[b.n] !== row) { b.rows.array[b.n] = row; b.new = true; } b.n++; }
  // Brings a person into the scene.
  add(who, { dye = null, seed = Math.random(), dead = 0 } = {}) {
    const wide = this.builds[who].n * 3 > TURNS, row = wide ? (this.all.some((i) => i.row === 0) ? undefined : 0) : this.free.shift(); if (row === undefined) return null; const pose = new Pose(this.builds[who], this.M, seed); (dye ?? this.head.people[who].tint).forEach((q, i) => this.dyes.image.data.set([...q, 1 + dead], (row * 16 + i) * 4)); this.dyes.needsUpdate = true;
    const it = { who, row, pose, tools: [], level: 0, ball: new THREE.Sphere(new THREE.Vector3(), 1.4), gone: false, first: true }; this.all.push(it); return it;
  }
  // What becomes of one of the dead: burnt black, and falling to dust (`gone` from 0 to 1).
  wear(it, { gone = 0, char = 0 } = {}) { const d = this.dyes.image.data, o = it.row * 64, k = 1 - 0.9 * char; it.dyes ??= d.slice(o, o + 64); for (let i = 0; i < 64; i++) d[o + i] = i % 4 === 3 ? 2 + gone : it.dyes[i] * k; this.dyes.needsUpdate = true; }
  // Puts tools into somebody's hands, or takes them away.
  give(it, ...names) {
    names = names.filter(Boolean); if (it.tools.length === names.length && it.tools.every((t, i) => t.name === names[i])) return; for (const t of it.tools) this.free.push(t.row); it.tools = [];
    for (const name of names) { if (!this.free.length) return; const row = this.free.shift(); this.dyes.image.data.set([1.15, 1.12, 1.05, 1], row * 64); this.dyes.needsUpdate = true; it.tools.push({ name, row, level: 0, q: new THREE.Quaternion(), p: new THREE.Vector3(), first: true }); }
  }
  // Where a tool is: along both hands, in one of them, or hanging from it.
  wield(it, t) {
    const { pose } = it, { p, g, B } = pose, R = B.at.handR, L = B.at.handL, turned = (i) => q1.set(g[i * 4], g[i * 4 + 1], g[i * 4 + 2], g[i * 4 + 3]), palm = (i, x, out) => out.set(x * 0.085, -0.035, 0).applyQuaternion(turned(i)).add(v3.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); palm(R, -1, a); palm(L, 1, b);
    const by = (x, y, z) => t.p.sub(v3.set(x, y, z).applyQuaternion(t.q)), basis = (y, z) => { y.normalize(); z.addScaledVector(y, -z.dot(y)).normalize(); t.q.setFromRotationMatrix(m4.makeBasis(v3.crossVectors(y, z), y, z)); };
    switch (t.name) {
      case 'bucket': t.q.setFromAxisAngle(up, pose.yaw + 1.57); t.p.copy(a).addScaledVector(up, -0.55); break;
      case 'basket': t.p.copy(a).add(b).multiplyScalar(0.5); t.p.y -= 0.10; t.q.setFromAxisAngle(up, pose.yaw); break;
      case 'bowl': t.q.setFromAxisAngle(up, pose.yaw); t.p.copy(b); t.p.y -= 0.005; break;
      case 'hammer': t.q.copy(turned(R)).multiply(q2.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2)); t.p.copy(a); by(0, 0.07, 0); break;
      case 'saw': t.q.copy(turned(R)).multiply(SAW); t.p.copy(a); by(0, 0.085, -0.25); break;
      // Upright at his side; levelled at whoever comes near.
      case 'spear': { const k = t.level ?? 0, s = Math.sin(pose.yaw), c = Math.cos(pose.yaw); v3.set(s * k + c * -0.05 * (1 - k), 1 - k * 1.02, c * k + s * 0.05 * (1 - k)).normalize(); t.q.setFromUnitVectors(up, v3); t.p.copy(a).addScaledVector(v3, -0.93 + 0.13 * k); break; }
      case 'axe': v3.set(0, 0, 1).applyQuaternion(turned(R)); t.q.setFromUnitVectors(up, v3.normalize()); t.p.copy(a).addScaledVector(v3, -0.12); q2.setFromAxisAngle(up, pose.yaw); t.q.multiply(q2); break;
      // Under the chin, its neck in the left hand; the bow in the right, across the strings.
      case 'fiddle': case 'rod': {
        const n = B.at.neck * 3, s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), out = 0.07, on = 0.10; chin.set(p[n] + c * out + s * on, p[n + 1] - 0.01, p[n + 2] - s * out + c * on); dir.copy(b).sub(chin).normalize();
        if (t.name === 'fiddle') { t.p.copy(chin); basis(dir, v4.copy(up)); } else { dir.multiplyScalar(0.13).add(chin); dir.y += 0.045; dir.sub(a).normalize(); t.p.copy(a).addScaledVector(dir, -0.04); basis(dir, v4.copy(up)); } break;
      }
      // Along the line between the two hands.
      default: { const low = a.y < b.y ? a : b, high = low === a ? b : a; v3.copy(high).sub(low); if (v3.length() < 0.12) v3.copy(up); t.q.setFromUnitVectors(up, v3.normalize()); t.p.copy(low).addScaledVector(v3, t.name === 'spade' ? -0.42 : -0.62); q2.setFromAxisAngle(up, pose.yaw + (t.name === 'spade' ? 0 : 0.6)); t.q.multiply(q2); }
    }
    m4.compose(v3.set(t.p.x - pose.x, t.p.y - pose.y, t.p.z - pose.z), t.q, one); const e = m4.elements, o = t.row * WIDE * 4, d = this.now.image.data; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[o + r * 4 + c] = e[c * 4 + r];
  }
  remove(it) { this.give(it); if (it.row) this.free.push(it.row); this.all.splice(this.all.indexOf(it), 1); it.gone = true; }
  // Head over heels: the whole of one row turned about the middle.
  tip(row, tilt) {
    const d = this.now.image.data, o = row * WIDE * 4, e = m4.makeTranslation(0, 0.9, 0).multiply(m5.makeRotationFromQuaternion(tilt)).multiply(m5.makeTranslation(0, -0.9, 0)).elements; for (let j = 0; j < TURNS * 4; j += 12) for (let c = 0; c < 4; c++) { const x = d[o + j + c], y = d[o + j + 4 + c], z = d[o + j + 8 + c], w = c === 3 ? 1 : 0; d[o + j + c] = e[0] * x + e[4] * y + e[8] * z + e[12] * w; d[o + j + 4 + c] = e[1] * x + e[5] * y + e[9] * z + e[13] * w; d[o + j + 8 + c] = e[2] * x + e[6] * y + e[10] * z + e[14] * w; }
  }
  // After everyone has moved: send the bones over.
  send(camera, frustum) {
    const d4 = this.now.image.data, was = this.before.image.data, L4 = TURNS * 4, S = WIDE * 4; was.set(d4); for (const b of this.batches.values()) b.n = 0; const C = camera.position;
    for (const it of this.all) {
      const { pose, row } = it, o = row * S, m = pose.mat, { x, y, z } = it.at ?? pose, small = (it.at?.k ?? it.small ?? 1) - 1; if (it.hidden) { it.first = true; continue; }
      if (m.length <= L4) d4.set(m, o); else { d4.set(m.subarray(0, L4), o); d4.set(m.subarray(L4), o + S); } if (it.tilt) this.tip(row, it.tilt); d4[o + L4] = x; d4[o + L4 + 1] = y; d4[o + L4 + 2] = z; d4[o + L4 + 3] = small; if (it.first) was.set(d4.subarray(o, o + (m.length <= L4 ? S : 2 * S)), o);
      const him = it.who === 'magus', d = him ? Math.hypot(x - C.x, y + 1 - C.y, z - C.z) : bend.away(C, x, y + 1, z), more = detail.now.reach, lv = it.level = d < NEAR[0] * more ? 0 : d < NEAR[1] * more ? 1 : d < NEAR[2] * more ? 2 : 3; it.ball.center.set(x, y + 0.95, z); const seen = him || !frustum || frustum.intersectsSphere(it.ball); if (seen) this.draw(it.who, lv, row); if (d < 26) this.draw(it.who, 2, row, true);
      for (const t of it.tools) { if (d > 60) continue; this.wield(it, t); const q = t.row * S; if (it.tilt) this.tip(t.row, it.tilt); d4[q + L4] = x; d4[q + L4 + 1] = y; d4[q + L4 + 2] = z; d4[q + L4 + 3] = small; if (t.first || it.first) { was.set(d4.subarray(q, q + S), q); t.first = false; } if (seen) this.draw(t.name, Math.min(2, lv), t.row); if (d < 20) this.draw(t.name, 2, t.row, true); }
      it.first = false;
    }
    for (const b of this.batches.values()) { b.mesh.visible = b.n > 0; b.g.instanceCount = b.n; if (b.new) { b.rows.needsUpdate = true; b.new = false; } } this.lines.send();
  }
  shift(dx, dz) { for (const it of this.all) it.pose.shift(dx, dz); const d = this.now.image.data; for (let r = 0; r < ROOM; r++) { d[(r * WIDE + TURNS) * 4] -= dx; d[(r * WIDE + TURNS) * 4 + 2] -= dz; } }
}
