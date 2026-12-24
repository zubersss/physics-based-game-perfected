// The hamlets, the footbridges, the things lying about, and the cliffs.
//
// A house is one draw call, however broken it is. Every vertex knows which
// piece it belongs to; when a house is broken a small texture says where each
// of its pieces has got to. Houses built to one plan share their shape.
import * as THREE from 'three/webgpu';
import { attribute, texture, textureLoad, ivec2, int, vec2, vec3, vec4, float, mix, normalize, varying, smoothstep, cross, uniform, select, positionWorld, positionGeometry, dot, fract, max, modelWorldMatrix } from 'three/tsl';
import { surface, bump, shaped, airLight, day, groundHeight } from './light.js';
import { SHADOW_LAYER } from './shadows.js';

const WIDE = 512, PER = 1024, SLOTS = 10, NEAR = [13, 30, 62];

// Every plan's pieces: where their middles are. And, for the few houses that
// are broken at any time, how far each piece has moved and how it is turned.
export class Pieces {
  constructor() {
    const sheet = (rows) => { const t = new THREE.DataTexture(new Float32Array(WIDE * rows * 4), WIDE, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.mids = sheet(16); this.now = sheet(SLOTS * PER * 2 / WIDE); this.before = sheet(SLOTS * PER * 2 / WIDE); this.data = this.now.image.data; this.old = this.before.image.data; this.top = 0; this.free = Array.from({ length: SLOTS }, (_, i) => i); this.settle = 0; this.moved = false;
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

export function buildPlaces(stage, V, ground) {
  const { scene } = stage, { layout, tex } = V, pieces = new Pieces(), info = layout.info, group = new THREE.Group(); group.name = 'places'; scene.add(group);
  const raw = (n) => ({ p: V.array(`${n}.p`), n: V.array(`${n}.n`), u: V.array(`${n}.u`), i: V.array(`${n}.i`), w: layout.index[`${n}.w`] ? V.array(`${n}.w`) : null }), zero = new THREE.Vector3(), still = new THREE.Quaternion();

  // --- what houses are made of ---------------------------------------------
  const who = attribute('who', 'vec2'), n4 = attribute('norm', 'vec4'), uv = varying(attribute('uv', 'vec2')), sheet = varying(who.y), ly = int(sheet.add(0.5)), id = varying(fract(who.x.mul(0.61803).add(modelWorldMatrix.element(3).x.mul(0.377))));
  const state = uniform(new THREE.Vector2(0, -1)).onObjectUpdate(({ object }, self) => { self.value.set(object.userData.base ?? 0, object.userData.slot ?? -1); });       // where this plan starts in the table, and its broken pieces' slot
  const load = (t, j) => textureLoad(t, ivec2(j.mod(WIDE), j.div(WIDE)));
  const carry = (t) => { const j = int(state.y.max(0).mul(PER).add(who.x)).mul(2), off = load(t, j), q = load(t, j.add(1)), mid = load(pieces.mids, int(state.x.add(who.x))).xyz, v = positionGeometry.sub(mid).mul(off.w), k = cross(q.xyz, v).mul(2); return select(state.y.lessThan(0), positionGeometry, v.add(k.mul(q.w)).add(cross(q.xyz, k)).add(mid).add(off.xyz)); };
  const turned = (() => { const q = load(pieces.now, int(state.y.max(0).mul(PER).add(who.x)).mul(2).add(1)), k = cross(q.xyz, n4.xyz).mul(2); return select(state.y.lessThan(0), n4.xyz, n4.xyz.add(k.mul(q.w)).add(cross(q.xyz, k))); })();
  const N = normalize(varying(modelWorldMatrix.mul(vec4(turned, 0)).xyz)), open = varying(n4.w), foot = varying(modelWorldMatrix.element(3).y);
  // Thatch and shingle, limewashed clay, oak, fieldstone.
  const is = (k) => select(ly.equal(int(k)), 1, 0), tint = [[0.62, 0.45, 0.30], [1.0, 1.0, 1.0], [1.62, 1.32, 0.80], [1.05, 0.92, 0.78], [0.62, 0.66, 0.70], [1.15, 0.98, 0.80], [1.25, 1.05, 0.85], [1.35, 1.25, 1.10], [0.95, 0.82, 0.68], [1, 1, 1]];
  const hue = tint.reduce((a, c, i) => a.add(vec3(...c).mul(is(i))), vec3(0));
  const build = (props) => {
    const c = texture(props ? tex.props_c : tex.build_c, uv).depth(ly).bias(-0.5), d = texture(props ? tex.props_n : tex.build_n, uv).depth(ly), pane = props ? float(0) : is(9), up = positionWorld.y.sub(foot), damp = smoothstep(0.75, 0.05, up).mul(props ? 0 : 0.28);
    const lime = props ? float(0) : is(1), wash = vec3(dot(c.rgb, vec3(0.33, 0.45, 0.22))).mul(0.60).add(0.56).mul(vec3(1.0, 0.86, 0.64)).mul(0.86);
    const ruddy = props ? is(0).mul(0.88) : float(0);                                            // the scanned barrels were painted red
    const dust = props ? vec3(1.25) : hue.mul(id.mul(0.22).add(0.89)), base = mix(mix(mix(c.rgb.mul(dust), vec3(dot(c.rgb, vec3(0.5, 0.3, 0.2))).mul(vec3(1.25, 0.86, 0.52)), ruddy), wash.mul(id.mul(0.1).add(0.95)), lime).mul(damp.oneMinus()), vec3(0.20, 0.13, 0.05), pane);
    const nor = normalize(mix(bump(N, uv, d.xy, float(props ? 0.8 : 1.0)), N, pane)), moved = props ? float(0) : varying(select(state.y.lessThan(0), 0, load(pieces.now, int(state.y.max(0).mul(PER).add(who.x)).mul(2)).xyz.length().mul(4).min(1))), soot = max(open.mul(1.25).min(1), moved.mul(0.75)).mul(0.78).add(0.22), ao = mix(soot, soot.mul(0.25).add(0.66), lime);      // big limewashed panels carry their shade too coarsely to show it in full
    const m = surface({ colour: vec4(base, 1), normal: nor, smooth: N, ao, open: ao, wrap: 0.05, gloss: pane.mul(0.8).add(0.06), rough: mix(d.z, 0.25, pane), sky: tex.sky, air: airLight(props ? positionWorld : positionWorld.add(modelWorldMatrix.mul(vec4(n4.xyz, 0)).xyz.mul(1.3))), farShade: true, glow: props ? null : vec3(2.6, 1.25, 0.36).mul(pane).mul(day.lamp) });
    m.positionNode = shaped(carry(pieces.now), carry(pieces.before)); return m;
  };
  const houseMat = build(false), propMat = build(true), at = new THREE.Vector3();
  const show = (name, mat, data = {}) => {
    const eye = new THREE.Mesh(new THREE.BufferGeometry(), mat), shade = new THREE.Mesh(eye.geometry, mat); shade.castShadow = true; shade.layers.set(SHADOW_LAYER);
    for (const m of [eye, shade]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.name = name; m.userData = data; group.add(m); }
    return { eye, shade, data };
  };
  const steps = (d, near = NEAR) => { const L = near.findIndex((n) => d < n); return L < 0 ? 3 : L; };
  const place = (o) => { at.set(o.x - ground.ox, o.y, o.z - ground.oz); o.eye.matrix.compose(at, o.q, new THREE.Vector3().setScalar(o.size1 ?? 1)); o.shade.matrix.copy(o.eye.matrix); for (const m of [o.eye, o.shade]) m.matrixWorldNeedsUpdate = true; o.ball.center.copy(at).add(o.lift); o.lx = at.x; o.lz = at.z; };

  const plans = info.houses.map((I, k) => ({ ...I, base: pieces.plan(V.array(`house${k}.mid`)), mid: V.array(`house${k}.mid`), half: V.array(`house${k}.half`), stuff: V.array(`house${k}.stuff`), levels: [] }));
  const planShape = (k, L) => (plans[k].levels[L] ??= join([{ ...raw(`house${k}_${L}`), m: zero, q: still }]));
  const homes = layout.houses.map((h) => ({ ...h, q: spin(h.yaw), I: plans[h.plan], ...show(h.plan === 5 ? 'bridge' : 'house', houseMat, { base: plans[h.plan].base, slot: -1 }), ball: new THREE.Sphere(new THREE.Vector3(), 8.5), lift: new THREE.Vector3(0, 2.5, 0), broken: false, level: -1 }));
  // Things belong to the hamlet they lie in and are drawn with it in one go.
  const stands = layout.hamlets.map((g) => ({ ...g, x: g.x, y: 0, z: g.z, q: still, list: [], levels: [], ...show('things', propMat, { base: 0, slot: -1 }), ball: new THREE.Sphere(new THREE.Vector3(), 32), lift: new THREE.Vector3(0, g.y ?? 1.1, 0), level: -1, broken: false }));
  for (const o of layout.props) { const s = stands.reduce((a, b) => (Math.hypot(a.x - o.x, a.z - o.z) < Math.hypot(b.x - o.x, b.z - o.z) ? a : b)); if (Math.hypot(s.x - o.x, s.z - o.z) < 32) { const z = info.props[o.kind].size.map((k) => k * o.scale / 2), q = spin(o.yaw, o.lean), m = new THREE.Vector3(o.x - s.x, o.y, o.z - s.z); s.list.push({ ...o, q, m, mid: new THREE.Vector3(0, z[2], 0).applyQuaternion(q).add(m), half: [z[0], z[2], z[1]], stuff: o.kind === 14 || o.kind === 13 ? 3 : 0, piece: s.list.length }); } }
  for (const s of stands) s.data.base = pieces.plan(s.list.flatMap((o) => o.mid.toArray()));

  // --- the cliffs -------------------------------------------------------------
  const stone = (() => {
    const c = texture(tex.cliff_c, uv).depth(ly).bias(-0.6), d = texture(tex.cliff_n, uv).depth(ly), P = positionWorld, Nw = normalize(varying(modelWorldMatrix.mul(vec4(n4.xyz, 0)).xyz));
    // Up close the scan is stretched thin; a second, finer rock fills in.
    const fine = texture(tex.rock_n, P.zy.mul(159 / 512)).depth(int(1)), moss = texture(tex.wood_c, P.xz.mul(230 / 512)).depth(int(5)), low = P.y.sub(groundHeight(P));
    const nn = normalize(bump(Nw, uv, d.xy, float(1.2)).add(vec3(0, fine.y.sub(0.5), fine.x.sub(0.5)).mul(0.5))), damp = smoothstep(0.55, 0.86, nn.y.add(fine.x.sub(0.5).mul(0.5)).add(smoothstep(1.2, 0, low).mul(0.35)));
    const grey = mix(c.rgb, vec3(dot(c.rgb, vec3(0.33, 0.45, 0.22))).mul(vec3(1.06, 0.98, 0.95)), 0.35).mul(1.45);
    return surface({ colour: vec4(mix(grey, moss.rgb.mul(vec3(1.5, 1.3, 0.55)), damp.mul(0.85)), 1), normal: nn, smooth: Nw, wrap: 0.05, gloss: float(0.08), rough: d.z, sky: tex.sky, air: airLight(P), farShade: true });
  })();
  const rockShape = info.cliff.map(() => []), rockAt = (k, L) => (rockShape[k][L] ??= join([{ ...raw(`cliff${k}_${L}`), m: zero, q: still, sheet: k }]));
  const cliffs = layout.cliffs.map((c) => { const s = show('cliff', stone), size = info.cliff[c.kind].size; s.eye.layers.enable(2); return { ...c, q: spin(c.yaw), size1: c.scale, ...s, ball: new THREE.Sphere(new THREE.Vector3(), Math.hypot(size[0], size[2]) * c.scale / 2), lift: new THREE.Vector3(0, size[2] * c.scale / 2, 0), level: -1 }; });

  const all = [...homes, ...stands, ...cliffs]; for (const o of all) place(o);
  let live = [];
  return {
    pieces, homes, stands, cliffs, plans, group, houseMat, propMat,
    shift() { for (const o of all) place(o); },
    // Choose detail by distance; runs every step or so.
    pick(x, z) {
      live = [];
      for (const h of homes) {
        const d = Math.max(0, Math.hypot(h.lx - x, h.lz - z) - 4); if (d > 520) { h.eye.visible = h.shade.visible = false; continue; } const L = h.broken ? Math.min(1, steps(d)) : steps(d); live.push(h);
        if (L !== h.level || h.changed) { h.changed = false; h.level = L; h.eye.geometry = planShape(h.plan, L); h.shade.geometry = planShape(h.plan, h.broken ? 1 : Math.max(2, L)); }
        h.shade.visible = d < 62; if (h.plan === 5) h.eye.layers.enable(2);
      }
      for (const s of stands) {
        const d = Math.max(0, Math.hypot(s.lx - x, s.lz - z) - 18), L = steps(d, [7, 24, 48]); s.shade.visible = d < 45 && s.list.length > 0; if (d > 75 || !s.list.length) { s.eye.visible = false; continue; } live.push(s);
        if (L !== s.level) { s.level = L; const make = (l) => (s.levels[l] ??= join(s.list.map((o) => ({ ...raw(`props${o.kind}_${l}`), m: o.m, q: o.q, scale: o.scale, piece: o.piece, sheet: o.kind })))); s.eye.geometry = make(L); s.shade.geometry = make(Math.max(2, L)); }
      }
      for (const c of cliffs) { const d = Math.max(0, Math.hypot(c.lx - x, c.lz - z) - 7 * c.scale); if (d > 1300) { c.eye.visible = c.shade.visible = false; continue; } live.push(c); const L = steps(d, [16, 42, 95]); if (L !== c.level) { c.level = L; c.eye.geometry = rockAt(c.kind, L); c.shade.geometry = rockAt(c.kind, Math.max(2, L)); } c.shade.visible = d < 60; }
    },
    show(camera, frustum) { for (const o of live) o.eye.visible = o.broken || frustum.intersectsSphere(o.ball); },
  };
}
