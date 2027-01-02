// The hamlets, towns and city walls, the footbridges, the things lying about,
// and the cliffs.
//
// Whole houses of one plan are drawn together in one go, each from a row that
// says where it stands. A house that has been hit is drawn by itself: every
// vertex knows which piece it belongs to, and a small texture says where each
// of its pieces has got to.
import * as THREE from 'three/webgpu';
import { attribute, texture, textureLoad, ivec2, int, vec2, vec3, vec4, float, mix, normalize, varying, smoothstep, cross, uniform, select, positionWorld, positionGeometry, dot, fract, max, step, sin, modelWorldMatrix } from 'three/tsl';
import { surface, bump, shaped, placed, airLight, day, groundHeight, finer } from './light.js';
import { bend } from './bend.js';
import { SHADOW_LAYER } from './shadows.js';
import { coldWall } from './dressing.js';
import { SNOW, SUNNY } from './woodland.js';
import { detail } from '../engine/detail.js';
import { lendCart } from './cart.js';
import { isRuin } from './ruins.js';

const WIDE = 512, PER = 1024, SLOTS = 16, NEAR = [13, 30, 62, 230], TIGHT = [10, 24, 56, 170], BRIDGE = 5, ROW = 8;      // where a house changes to a plainer shape; tall ones, which stand close together, sooner

// Every plan's pieces: where their middles are. And, for the few houses that
// are broken at any time, how far each piece has moved and how it is turned.
export class Pieces {
  constructor(room = 32) {
    const sheet = (rows) => { const t = new THREE.DataTexture(new Float32Array(WIDE * rows * 4), WIDE, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.mids = sheet(room); this.now = sheet(SLOTS * PER * 2 / WIDE); this.before = sheet(SLOTS * PER * 2 / WIDE); this.data = this.now.image.data; this.old = this.before.image.data; this.top = 0; this.free = Array.from({ length: SLOTS }, (_, i) => i); this.settle = 0; this.moved = false;
  }
  // Gives a plan's pieces their place in the table; returns where they start.
  plan(mids) { const base = this.top, d = this.mids.image.data; for (let i = 0; i < mids.length / 3; i++) d.set([mids[i * 3], mids[i * 3 + 1], mids[i * 3 + 2], 1], (base + i) * 4); this.top += mids.length / 3; this.mids.needsUpdate = true; return base; }
  take() { const s = this.free.shift(); if (s === undefined) return -1; for (let p = 0; p < PER; p++) this.put(s, p, 0, 0, 0, 0, 0, 0, 1); this.old.set(this.data); return s; }
  give(s) { if (s >= 0) this.free.push(s); }
  // offset in the house's own axes, turn, and size (0 hides it) of one piece
  put(s, p, x, y, z, qx, qy, qz, qw, size = 1) { const d = this.data, o = (s * PER + p) * 8; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = qx; d[o + 5] = qy; d[o + 6] = qz; d[o + 7] = qw; this.moved = true; }
  keep() { if (this.settle > 0) this.old.set(this.data); }                       // before the pieces move
  flush() { if (this.moved) this.settle = 2; if (this.settle > 0) { this.settle--; this.now.needsUpdate = this.before.needsUpdate = true; } this.moved = false; }   // after
}

const spin = (yaw, lean = 0) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -lean));

// Joins shapes into one, each set down at its own place.
function join(parts) {
  const nv = parts.reduce((a, p) => a + p.p.length / 3, 0), ni = parts.reduce((a, p) => a + p.i.length, 0);
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), who = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), v = new THREE.Vector3(); let a = 0, t = 0;
  for (const { p, n, u, i, m, q, scale = 1, piece = 0, sheet = 0, w } of parts) {
    const k = p.length / 3;
    for (let j = 0; j < k; j++) {
      v.set(p[j * 3], p[j * 3 + 1], p[j * 3 + 2]).multiplyScalar(scale).applyQuaternion(q).add(m).toArray(pos, (a + j) * 3);
      v.set(n[j * 4], n[j * 4 + 1], n[j * 4 + 2]).applyQuaternion(q); nor[(a + j) * 4] = v.x; nor[(a + j) * 4 + 1] = v.y; nor[(a + j) * 4 + 2] = v.z; nor[(a + j) * 4 + 3] = n[j * 4 + 3];
      who[(a + j) * 2] = piece + (w ? w[j * 2] : 0); who[(a + j) * 2 + 1] = w ? w[j * 2 + 1] : sheet;
    }
    uv.set(u, a * 2); for (let j = 0; j < i.length; j++) idx[t + j] = i[j] + a; a += k; t += i.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('norm', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('who', new THREE.BufferAttribute(who, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// The houses of one plan at one distance, drawn together.
class Street {
  constructor(group, shape, material, name, casts) { this.shape = shape; this.material = material; this.name = name; this.casts = casts; this.group = group; this.room = 0; this.count = 0; this.grow(12); }
  grow(room) {
    const old = this.data; this.room = room; this.data = new Float32Array(room * ROW); if (old) this.data.set(old); const g = new THREE.InstancedBufferGeometry(); for (const a in this.shape.attributes) g.setAttribute(a, this.shape.attributes[a]); g.setIndex(this.shape.index);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, ROW); g.setAttribute('site', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0)); g.setAttribute('way', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4)); g.instanceCount = 0;
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); } const m = this.mesh = new THREE.Mesh(g, this.material); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = this.casts; m.name = this.name; m.visible = false; if (this.casts) m.layers.set(SHADOW_LAYER); this.group.add(m);
  }
  add(h) { if (this.count >= this.room) this.grow(this.room * 2); const d = this.data; let o = this.count++ * ROW; d[o++] = h.lx; d[o++] = h.y; d[o++] = h.lz; d[o++] = h.seed; d[o++] = h.cos; d[o++] = h.sin; d[o++] = h.hue; d[o] = h.data.cold; }
  done() { this.mesh.geometry.instanceCount = this.count; this.mesh.visible = this.count > 0; if (this.count) { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.count * ROW); this.buffer.needsUpdate = true; } this.count = 0; }
}

export function buildPlaces(stage, V, ground) {
  if (V.layout.routes) lendCart(V); const { scene } = stage, { layout, tex } = V, pieces = new Pieces(layout.biomes ? 96 : 32), info = layout.info, group = new THREE.Group(); group.name = 'places'; scene.add(group);
  const raw = (n) => ({ p: V.array(`${n}.p`), n: V.array(`${n}.n`), u: V.array(`${n}.u`), i: V.array(`${n}.i`), w: layout.index[`${n}.w`] ? V.array(`${n}.w`) : null }), zero = new THREE.Vector3(), still = new THREE.Quaternion();

  // --- what houses are made of ---------------------------------------------
  const who = attribute('who', 'vec2'), n4 = attribute('norm', 'vec4'), uv = varying(attribute('uv', 'vec2')), sheet = varying(who.y), ly = int(sheet.add(0.5)), site = attribute('site', 'vec4'), way = attribute('way', 'vec4');
  const state = uniform(new THREE.Vector4(0, -1)).onObjectUpdate(({ object }, self) => { const d = object.userData; self.value.set(d.base ?? 0, d.slot ?? -1, d.seed ?? 0, d.hue ?? 0); });       // where this plan starts in the table, its broken pieces' slot, its own luck and its colour
  // On a map that has a winter country: how deep in it this house or this lot of things stands.
  const cold = layout.biomes ? uniform(0).onObjectUpdate(({ object }, self) => { self.value = object.userData.cold ?? 0; }) : null, winter = (x, z) => (layout.biomes ? ground.atlas.region(x, z, 0) : 0);
  const load = (t, j) => textureLoad(t, ivec2(j.mod(WIDE), j.div(WIDE)));
  const carry = (t) => { const j = int(state.y.max(0).mul(PER).add(who.x)).mul(2), off = load(t, j), q = load(t, j.add(1)), mid = load(pieces.mids, int(state.x.add(who.x))).xyz, v = positionGeometry.sub(mid).mul(off.w), k = cross(q.xyz, v).mul(2); return select(state.y.lessThan(0), positionGeometry, v.add(k.mul(q.w)).add(cross(q.xyz, k)).add(mid).add(off.xyz)); };
  const turned = (() => { const q = load(pieces.now, int(state.y.max(0).mul(PER).add(who.x)).mul(2).add(1)), k = cross(q.xyz, n4.xyz).mul(2); return select(state.y.lessThan(0), n4.xyz, n4.xyz.add(k.mul(q.w)).add(cross(q.xyz, k))); })();
  const open = varying(n4.w), about = (v) => vec3(v.x.mul(way.x).add(v.z.mul(way.y)), v.y, v.z.mul(way.x).sub(v.x.mul(way.y)));
  // Thatch and shingle, limewashed clay, oak, fieldstone.
  const is = (k) => select(ly.equal(int(k)), 1, 0), tint = [[0.62, 0.45, 0.30], [1.0, 1.0, 1.0], [1.62, 1.32, 0.80], [1.05, 0.92, 0.78], [0.62, 0.66, 0.70], [1.15, 0.98, 0.80], [1.25, 1.05, 0.85], [1.35, 1.25, 1.10], [0.95, 0.82, 0.68], [1, 1, 1], [1.30, 1.14, 0.95], [0.86, 0.80, 0.74], [1, 1, 1], ...(layout.biomes ? [[0.36, 0.138, 0.098], [0.11, 0.105, 0.12], [0.60, 0.33, 0.22]] : [])];      // then the city's stone, tiles, and cloth; the Pall's brick, coal and rusty iron
  // What towns paint their walls: cream, ochre, rose, white, a grey green.
  const paint = (h) => { const p = [[1, 1, 1], [1.05, 0.84, 0.55], [1.02, 0.78, 0.66], [1.10, 1.14, 1.20], [0.84, 0.93, 0.78]]; return p.reduce((a, c, i) => a.add(vec3(...c).mul(select(int(h.add(0.5)).equal(int(i)), 1, 0))), vec3(0)); }, dyes = [[0.62, 0.10, 0.07], [0.13, 0.22, 0.42], [0.20, 0.34, 0.14], [0.72, 0.42, 0.08], [0.42, 0.12, 0.30]];
  // What a piece is made of is the same all over it, so it is settled at its
  // corners: colour and whether it is limewash; the town's paint or dye, and whether it is glass or cloth.
  const kindOf = int(who.y.add(0.5)), made = (k) => select(kindOf.equal(int(k)), 1, 0), hueAt = tint.reduce((a, c, i) => a.add(vec3(...c).mul(made(i))), vec3(0));
  const KIN = [[0.155, 0.118, 0.092], [0.030, 0.027, 0.030], [0.60, 0.545, 0.43], [0.165, 0.080, 0.048], [0.27, 0.030, 0.026], [0.022, 0.021, 0.024], [0.30, 0.235, 0.165], [0.40, 0.305, 0.165], [0.30, 0.100, 0.068]], kin = (w) => KIN.reduce((a, q, i) => a.add(vec4(...q, 1).mul(select(int(w.add(0.5)).equal(int(50 + i)), 1, 0))), vec4(0));      // see remains.js: grey wood, burnt wood, bone, rust, red cloth, soot, sacking, straw, brick
  // `many`: whole houses in rows; else one house or one lot of things, which may be in pieces.
  const build = (props, many = false) => {
    const seed = many ? site.w : state.z, ownAt = many ? way.z : state.w, idAt = fract(who.x.mul(0.61803).add(seed)), id = varying(idAt), dyeAt = dyes.reduce((a, q, i) => a.add(vec3(...q).mul(select(int(ownAt.add(0.5)).equal(int(i)), 1, 0))), vec3(0)), look = props ? null : varying(vec4(hueAt.mul(idAt.mul(0.22).add(0.89)).mul(layout.biomes ? mix(float(1), fract(idAt.mul(7.3)).mul(0.75).add(0.55), made(13)) : 1), made(1))), coat = props ? null : varying(vec4(mix(paint(ownAt), dyeAt, made(12)), made(9).add(made(12).mul(2)))), N = normalize(varying(many ? about(n4.xyz) : modelWorldMatrix.mul(vec4(turned, 0)).xyz)), foot = varying(many ? site.y : modelWorldMatrix.element(3).y);
    const own = layout.biomes ? (props ? int(select(sheet.lessThan(21.5), sheet.add(0.5), select(sheet.equal(52).or(sheet.equal(58)).or(sheet.equal(55)), 18, 12))) : int(select(sheet.lessThan(12.5), sheet.add(0.5), select(sheet.lessThan(13.5), 1, select(sheet.lessThan(14.5), 4, 5))))) : ly, c = texture(props ? tex.props_c : tex.build_c, uv).depth(own).bias(finer(-0.5)), d = texture(props ? tex.props_n : tex.build_n, uv).depth(own), pane = props ? float(0) : step(0.5, coat.w).mul(step(coat.w, 1.5)), up = positionWorld.y.sub(foot), damp = smoothstep(0.75, 0.05, up).mul(props ? 0 : 0.28);
    const lime = props ? float(0) : look.w, wash = vec3(dot(c.rgb, vec3(0.33, 0.45, 0.22))).mul(0.60).add(0.56).mul(vec3(1.0, 0.86, 0.64)).mul(0.86).mul(props ? 1 : coat.xyz);
    const dye = props ? null : coat.xyz, cloth = props ? null : step(1.5, coat.w), weave = props ? null : mix(dye, vec3(0.80, 0.70, 0.52), step(0.5, fract(uv.x.mul(3)))).mul(dot(c.rgb, vec3(0.33, 0.45, 0.22)).mul(1.5).add(0.45));
    const ruddy = props ? is(0).mul(0.88) : float(0);                                            // the scanned barrels were painted red
    const fired = props ? is(19).add(is(18)).min(1) : null, dust = props ? mix(vec3(1.25), mix(vec3(0.74, 0.42, 0.25), vec3(0.50, 0.47, 0.42), is(18)), fired).mul(id.mul(0.3).add(0.85)) : look.xyz; let base = mix(mix(mix(props ? c.rgb.mul(dust) : mix(c.rgb.mul(dust), weave, cloth), vec3(dot(c.rgb, vec3(0.5, 0.3, 0.2))).mul(vec3(1.25, 0.86, 0.52)), ruddy), wash.mul(id.mul(0.1).add(0.95)), lime).mul(damp.oneMinus()), vec3(0.20, 0.13, 0.05), pane);     const nor = normalize(mix(bump(N, uv, d.xy, float(props ? 0.8 : 1.0)), N, pane)), moved = props || many ? float(0) : varying(select(state.y.lessThan(0), 0, load(pieces.now, int(state.y.max(0).mul(PER).add(who.x)).mul(2)).xyz.length().mul(4).min(1))), soot = max(open.mul(1.25).min(1), moved.mul(0.75)).mul(0.78).add(0.22), ao = mix(soot, smoothstep(-0.2, 1.7, up).mul(0.14).add(0.74).add(soot.mul(0.05)), lime);      // big limewashed panels carry their shade too coarsely: it would show as creases
    // Soot of the Pall: on a ruin's timbers and walls, and what the remains there are made of.
    const grimy = cold ? (many ? varying(way.w) : cold).negate().clamp(0, 1) : null, W = positionWorld.mul(Math.PI * 2 / 512), patch = cold ? sin(W.x.mul(83).add(sin(W.z.mul(61)).mul(1.7)).add(W.y.mul(70))).mul(sin(W.z.mul(97).add(W.y.mul(54)))).mul(0.34).add(id.mul(0.55)).add(smoothstep(0.5, 4.5, up).mul(0.22)).add(c.g.sub(0.3).mul(-0.5)) : null, burnt = cold ? smoothstep(0.10, 0.72, patch.sub(lime.mul(0.16))).mul(grimy) : null, remains = props && cold ? varying(kin(who.y)) : null;
    if (cold) base = mix(base, vec3(dot(base, vec3(0.3, 0.5, 0.2))).mul(vec3(0.92, 0.86, 0.92)), grimy.mul(props ? 0.45 : 0.62).mul(props ? 1 : step(sheet.sub(13).abs(), 0.5).mul(0.7).oneMinus())).mul(mix(vec3(1), vec3(0.17, 0.155, 0.17), burnt)); if (remains) base = mix(base, remains.xyz.mul(dot(c.rgb, vec3(0.3, 0.5, 0.2)).mul(1.7).add(0.42)).mul(id.mul(0.3).add(0.85)), remains.w);
    // Snow lies on roofs, sills and heaps against the foot of the walls; less under the eaves.
    const snowy = cold ? smoothstep(0.22, 0.52, nor.y.add(d.x.sub(0.5).mul(0.35))).mul(smoothstep(0.12, 0.45, open)).max(smoothstep(0.42, 0.04, up.add(d.y.sub(0.5).mul(0.3))).mul(props ? 0 : 0.8)).mul(smoothstep(0.35, 0.65, many ? varying(way.w) : cold)).mul(pane.oneMinus()) : null;
    const m = surface({ colour: vec4(snowy ? mix(base, SNOW, snowy) : base, 1), ...(snowy && { sunny: mix(vec3(1), SUNNY, snowy) }), normal: nor, smooth: N, ao, open: ao, wrap: 0.05, gloss: pane.mul(0.8).add(0.06), rough: mix(d.z, 0.25, pane), sky: tex.sky, air: airLight(props ? positionWorld : positionWorld.add(many ? varying(about(n4.xyz)).mul(1.3) : modelWorldMatrix.mul(vec4(n4.xyz, 0)).xyz.mul(1.3))), farShade: true, glow: props ? null : vec3(2.6, 1.25, 0.36).mul(pane).mul(day.lamp) });
    m.positionNode = many ? placed(about(positionGeometry).add(site.xyz)) : shaped(carry(pieces.now), carry(pieces.before)); if (!props) m.foot = () => (many ? site.xyz : modelWorldMatrix.element(3).xyz); return m;
  };
  const houseMat = build(false), propMat = build(true), wholeMat = build(false, true), at = new THREE.Vector3();
  const show = (name, mat, data = {}) => {
    const eye = new THREE.Mesh(new THREE.BufferGeometry(), mat), shade = new THREE.Mesh(eye.geometry, mat); shade.castShadow = true; shade.layers.set(SHADOW_LAYER);
    for (const m of [eye, shade]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.name = name; m.userData = data; group.add(m); }
    return { eye, shade, data };
  };
  const steps = (d, near = NEAR) => { const { reach } = detail.now, L = near.findIndex((n) => d < n * reach); return L < 0 ? near.length : L; };
  const place = (o) => { at.set(o.x - ground.ox, o.y, o.z - ground.oz); if (o.eye) { o.eye.matrix.compose(at, o.q, new THREE.Vector3().setScalar(o.size1 ?? 1)); o.shade.matrix.copy(o.eye.matrix); for (const m of [o.eye, o.shade]) m.matrixWorldNeedsUpdate = true; } o.ball.center.copy(at).add(o.lift); o.lx = at.x; o.lz = at.z; };

  const plans = info.houses.map((I, k) => ({ ...I, base: pieces.plan(V.array(`house${k}.mid`)), mid: V.array(`house${k}.mid`), half: V.array(`house${k}.half`), stuff: V.array(`house${k}.stuff`), levels: [] }));
  // Houses are broken into their pieces beforehand. Each piece is made a few
  // millimetres larger all round, so that where they still fit together no
  // light and no leaf shows through the hairline between them.
  const close = (g, { mid, half }, by) => {
    const p = g.attributes.position.array, w = g.attributes.who.array, d = [0, 0, 0];
    for (let j = 0; j < p.length / 3; j++) {
      const o = w[j * 2] * 3, thin = half[o] <= half[o + 1] && half[o] <= half[o + 2] ? 0 : half[o + 1] <= half[o + 2] ? 1 : 2; let far = 0;      // walls grow along themselves, not thicker
      for (let c = 0; c < 3; c++) { d[c] = c === thin ? 0 : (p[j * 3 + c] - mid[o + c]) / Math.max(half[o + c], 0.01); far = Math.max(far, Math.abs(d[c])); }
      if (far > 0.05) for (let c = 0; c < 3; c++) p[j * 3 + c] += by * d[c] / far;
    }
    return g;
  };
  const planShape = (k, L) => (plans[k].levels[L] ??= close(join([{ ...raw(`house${k}_${L}`), m: zero, q: still }]), plans[k], [0.010, 0.014, 0.020, 0.030, 0.040][L]));
  // `solid` is what stands in a body's way, in the house's own axes; `reach` how far it extends from its middle.
  const painted = new Set(layout.hamlets.filter((g) => g.kind && g.kind !== 'village').map((g) => g.name)), homes = layout.houses.map((h) => {
    const I = plans[h.plan], [w, d] = I.size, tall = h.plan > BRIDGE ? I.size[2] : 5.2, luck = Math.abs(Math.sin(h.x * 12.9898 + h.z * 78.233) * 43758.5453) % 1, seed = (h.x * 0.377) % 1, hue = painted.has(h.hamlet) ? Math.floor(luck * 5) : 0, reach = Math.max(...I.solid.map(([u, v, a, b]) => Math.hypot(Math.abs(u) + a, Math.abs(v) + b)));
    return { ...h, q: spin(h.yaw), cos: Math.cos(h.yaw), sin: Math.sin(h.yaw), I, tall, reach, seed, hue, near: h.plan > BRIDGE ? TIGHT : NEAR, data: { base: I.base, slot: -1, seed, hue, cold: h.soot || isRuin(h.plan) ? -(h.soot ?? 0.5) : winter(h.x, h.z) }, ball: new THREE.Sphere(new THREE.Vector3(), Math.hypot(reach + 1.5, tall / 2 + 1)), lift: new THREE.Vector3(0, tall / 2, 0), broken: false, level: -1, city: painted.has(h.hamlet), w, d };
  });
  const single = (h) => { if (!h.eye) { Object.assign(h, show(h.plan === BRIDGE ? 'bridge' : 'house', houseMat, h.data)); place(h); } return h; };
  // The things that stand about in one place, at one distance.
  const less = (o) => { const big = Math.max(...o.half) * 2; return big < 0.16 ? 2 : big < 0.34 ? 1 : 0; }, lot = (s, l) => (s.levels[l] ??= join(s.list.map((o) => ({ ...raw(`props${o.kind}_${Math.min(3, l + less(o))}`), m: o.m, q: o.q, scale: o.scale, piece: o.piece, sheet: o.sheet ?? o.kind }))));
  const streets = new Map(), row = (k, L, casts) => { const key = k * 16 + L * 2 + (casts ? 1 : 0); let s = streets.get(key); if (!s) { if (L === 4 && !plans[k].far) L = 3; streets.set(key, s = new Street(group, planShape(k, L), wholeMat, 'houses', casts)); } return s; };
  // Things belong to the hamlet they lie in and are drawn with it in one go.
  // A town's are gathered by quarter, so that only those near by are drawn.
  const QUARTER = 30, stand = (g, x, z, r) => ({ ...g, x, y: 0, z, q: still, list: [], levels: [], ...show('things', propMat, { base: 0, slot: -1, cold: winter(x, z) }), r, ball: new THREE.Sphere(new THREE.Vector3(), r), lift: new THREE.Vector3(0, g.y ?? 1.1, 0), level: -1, broken: false }), stands = layout.hamlets.filter((g) => !g.kind).map((g) => stand(g, g.x, g.z, 32)), quarters = new Map();
  for (const o of layout.props) {
    const g = layout.hamlets.reduce((a, b) => (Math.hypot(a.x - o.x, a.z - o.z) < Math.hypot(b.x - o.x, b.z - o.z) ? a : b)); let s;
    if (g.kind) { const a = Math.round((o.x - g.x) / QUARTER), b = Math.round((o.z - g.z) / QUARTER), key = `${g.name} ${a} ${b}`; s = quarters.get(key); if (!s) { quarters.set(key, s = stand(g, g.x + a * QUARTER, g.z + b * QUARTER, 23)); stands.push(s); } } else s = stands.find((q) => q.name === g.name);
    if (Math.hypot(s.x - o.x, s.z - o.z) < 32) { const z = info.props[o.kind].size.map((k) => k * o.scale / 2), q = spin(o.yaw, o.lean), m = new THREE.Vector3(o.x - s.x, o.y, o.z - s.z); s.list.push({ ...o, q, m, mid: new THREE.Vector3(0, z[2], 0).applyQuaternion(q).add(m), half: [z[0], z[2], z[1]], stuff: o.kind === 14 || o.kind === 13 ? 3 : 0, piece: s.list.length }); }
  }
  for (const s of stands) if (layout.biomes && s.list.length) s.lift.y = s.list.reduce((a, o) => a + o.y, 0) / s.list.length + 0.5;      // a town on a hill: what lies about in it is looked for up there
  for (const s of stands) s.data.base = pieces.plan(s.list.flatMap((o) => o.mid.toArray()));

  // --- the cliffs -------------------------------------------------------------
  const stone = (() => {
    const c = texture(tex.cliff_c, uv).depth(ly).bias(finer(-0.6)), d = texture(tex.cliff_n, uv).depth(ly), P = positionWorld, Nw = normalize(varying(modelWorldMatrix.mul(vec4(n4.xyz, 0)).xyz));
    // Up close the scan is stretched thin; a second, finer rock fills in.
    const fine = texture(tex.rock_n, P.zy.mul(159 / 512)).depth(int(1)), moss = texture(tex.wood_c, P.xz.mul(230 / 512)).depth(int(5)), low = P.y.sub(groundHeight(P));
    const nn = normalize(bump(Nw, uv, d.xy, float(1.2)).add(vec3(0, fine.y.sub(0.5), fine.x.sub(0.5)).mul(0.5))), damp = smoothstep(0.55, 0.86, nn.y.add(fine.x.sub(0.5).mul(0.5)).add(smoothstep(1.2, 0, low).mul(0.35)));
    const grey = mix(c.rgb, vec3(dot(c.rgb, vec3(0.33, 0.45, 0.22))).mul(vec3(1.06, 0.98, 0.95)), 0.35).mul(1.45);
    return surface({ colour: vec4(mix(grey, moss.rgb.mul(vec3(1.5, 1.3, 0.55)), damp.mul(0.85)), 1), normal: nn, smooth: Nw, wrap: 0.05, gloss: float(0.08), rough: d.z, sky: tex.sky, air: airLight(P), farShade: true });
  })(), iced = layout.crags ? coldWall(V, stage.country, uv.x) : null;
  const rockShape = info.cliff.map(() => []), rockAt = (k, L) => (rockShape[k][L] ??= join([{ ...raw(`cliff${k}_${L}`), m: zero, q: still, sheet: k }]));
  const cliffs = layout.cliffs.map((c) => { const s = show('cliff', c.cold ? iced : stone), size = info.cliff[c.kind].size; s.eye.layers.enable(2); return { ...c, q: spin(c.yaw), size1: c.scale, ...s, ball: new THREE.Sphere(new THREE.Vector3(), Math.hypot(size[0], size[2]) * c.scale / 2), lift: new THREE.Vector3(0, size[2] * c.scale / 2, 0), level: -1 }; });

  const all = [...homes, ...stands, ...cliffs]; for (const o of all) place(o);
  // How far off a thing is, or will be once the land has been folded.
  const away = (o, x, z) => { const m = bend.moved(o.lx, o.lz); return Math.hypot(o.lx - x - bend.fx * m, o.lz - z - bend.fz * m); };
  let live = [], whole = [];
  // Things brought onto the map while it is played on: a lot of their own, which may stand anywhere, turned any way, and move.
  // Their places in the table of pieces are used again, sixteen to a lot.
  const spare = [], lay = (items, sizes, sheet) => {
    const list = items.map((o, piece) => { const scale = o.scale ?? 1, z = (sizes[o.kind] ?? info.props[o.kind].size).map((k) => k * scale / 2), made = !!sizes[o.kind], q = spin(o.yaw ?? 0, o.lean ?? 0); if (o.roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), o.roll)); const m = new THREE.Vector3(o.x, o.y, o.z), box = made ? new THREE.Box3().setFromArray(V.array(`props${o.kind}_3.p`)) : null, mid = box ? box.getCenter(new THREE.Vector3()).add(m) : new THREE.Vector3(0, z[2], 0).applyQuaternion(q).add(m), half = box ? box.getSize(new THREE.Vector3()).multiplyScalar(0.5).toArray() : [z[0], z[2], z[1]]; return { kind: o.kind, scale, q, m, mid, half, stuff: o.kind === 13 || o.kind === 14 || o.kind === 19 ? 3 : 0, piece, sheet: made ? sheet : o.kind }; });
    const base = spare.pop() ?? pieces.plan(new Float32Array(48)), d = pieces.mids.image.data; list.forEach((o, i) => d.set([...o.mid.toArray(), 1], (base + i) * 4)); pieces.mids.needsUpdate = true; const data = { base, slot: -1, cold: 0 }, s = { loose: true, name: '', x: 0, y: 0, z: 0, q: new THREE.Quaternion(), list, levels: [], ...show('things', propMat, data), r: 1.6, ball: new THREE.Sphere(new THREE.Vector3(), 2.2), lift: new THREE.Vector3(0, 0.8, 0), level: -1, broken: false }; stands.push(s); all.push(s); return s;
  }, put = (s) => { place(s); s.data.cold = winter(s.x, s.z); }, lift = (s) => { for (const m of [s.eye, s.shade]) group.remove(m); for (const g of s.levels) g?.dispose(); spare.push(s.data.base); for (const l of [stands, all, live]) { const i = l.indexOf(s); if (i >= 0) l.splice(i, 1); } };
  return {
    lay, put, lift, pieces, homes, stands, cliffs, plans, group, houseMat, propMat, planShape,
    shift() { for (const o of all) place(o); },
    // Every house at every distance, put together while loading: the largest take
    // long enough to be felt when one first comes into view.
    prepare() { plans.forEach((p, k) => { for (let L = 0; L < (p.far ? 5 : 4); L++) planShape(k, L); }); },
    // In a quiet frame: one lot of things that may be needed soon, the nearest first.
    ahead(x, z) { let best = null, near = 260, lack = 0; for (const s of stands) { if (!s.list.length) continue; const d = away(s, x, z); if (d >= near) continue; const l = [3, 2, 1, 0].find((k) => !s.levels[k]); if (l !== undefined) { near = d; best = s; lack = l; } } if (best) lot(best, lack); return !!best; },
    // Choose detail by distance; runs every step or so.
    pick(x, z) {
      live = []; whole = []; const more = detail.now.reach;
      for (const h of homes) {
        const d = Math.max(0, away(h, x, z) - Math.min(h.reach, 6)), alone = h.broken || h.plan === BRIDGE; if (h.eye && !alone) h.eye.visible = h.shade.visible = false;
        if (d > (h.plan === BRIDGE ? 520 : h.city ? 1700 : 900)) { if (h.eye) h.eye.visible = h.shade.visible = false; continue; } const step = steps(d, h.near);
        if (!alone) { h.level = step; h.cast = d < 62 * more ? (d < 26 * more ? 2 : 3) : 0; whole.push(h); continue; }
        const L = h.broken ? Math.min(1, step) : Math.min(3, step); single(h); live.push(h);
        if (L !== h.level || h.changed) { h.changed = false; h.level = L; h.eye.geometry = planShape(h.plan, L); h.shade.geometry = planShape(h.plan, h.broken ? 1 : Math.max(2, L)); }
        h.shade.visible = d < 62 * more; if (h.plan === BRIDGE) h.eye.layers.enable(2);
      }
      for (const s of stands) {                                     // an apple needs less detail than a barrel at the same distance
        const d = Math.max(0, away(s, x, z) - s.r * 0.55), L = steps(d, [7, 24, 48]); s.shade.visible = d < 45 * more && s.list.length > 0; if (d > 75 * more || !s.list.length) { s.eye.visible = false; continue; } live.push(s);
        if (L !== s.level) { s.level = L; s.eye.geometry = lot(s, L); s.shade.geometry = lot(s, Math.max(2, L)); }
      }
      for (const c of cliffs) { const d = Math.max(0, away(c, x, z) - 7 * c.scale); if (d > 1300) { c.eye.visible = c.shade.visible = false; continue; } live.push(c); const L = steps(d, [16, 42, 95]); if (L !== c.level) { c.level = L; c.eye.geometry = rockAt(c.kind, L); c.shade.geometry = rockAt(c.kind, Math.max(2, L)); } c.shade.visible = d < 60 * more; }
    },
    show(camera, frustum) {
      for (const o of live) o.eye.visible = o.broken || frustum.intersectsSphere(o.ball);
      for (const h of whole) { if (frustum.intersectsSphere(h.ball)) row(h.plan, h.level, false).add(h); if (h.cast) row(h.plan, h.cast, true).add(h); }
      for (const s of streets.values()) s.done();
    },
  };
}
