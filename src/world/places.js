// The hamlet, the footbridge, the things lying about, and the cliff.
//
// A house is one draw call, however broken it is. Every vertex knows which
// piece it belongs to, and a small texture says where each piece has got to.
import * as THREE from 'three/webgpu';
import { attribute, texture, textureLoad, ivec2, int, vec2, vec3, vec4, float, mix, normalize, varying, smoothstep, cross, uniform, select, positionWorld, positionGeometry, dot, max, fract, floor } from 'three/tsl';
import { surface, bump, placed, airLight, day } from './light.js';
import { SHADOW_LAYER } from './shadows.js';

const WIDE = 512, NEAR = [13, 30, 62], fr = new THREE.Frustum(), pv = new THREE.Matrix4();

// Where every loose piece in the valley is: its middle, how far it has moved,
// and how it is turned. Unbroken pieces sit still at zero.
export class Pieces {
  constructor(room = 5120) {
    this.room = room; this.count = 0; const rows = Math.ceil(room * 3 / WIDE);
    const sheet = () => { const t = new THREE.DataTexture(new Float32Array(WIDE * rows * 4), WIDE, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.now = sheet(); this.before = sheet(); this.data = this.now.image.data; this.old = this.before.image.data;
    this.mid = new Float32Array(room * 3); this.half = new Float32Array(room * 3); this.stuff = new Uint8Array(room); this.owner = new Uint8Array(room); this.moved = false; this.settle = 0;
  }
  add(mid, half, stuff, owner) {
    const p = this.count++; this.mid.set(mid, p * 3); this.half.set(half, p * 3); this.stuff[p] = stuff; this.owner[p] = owner;
    for (const d of [this.data, this.old]) d.set([...mid, 0, 0, 0, 0, 1, 0, 0, 0, 1], p * 12);
    return p;
  }
  // offset, size (0 hides it) and turn of one piece
  put(p, x, y, z, qx, qy, qz, qw, size = 1) { const d = this.data, o = p * 12 + 4; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = qx; d[o + 5] = qy; d[o + 6] = qz; d[o + 7] = qw; this.moved = true; }
  home(p) { this.put(p, 0, 0, 0, 0, 0, 0, 1); }
  // Call once a frame, after the pieces have moved.
  flush() {
    if (this.moved) this.settle = 2;
    if (this.settle > 0) { this.settle--; this.now.needsUpdate = true; this.before.needsUpdate = true; }
    this.moved = false;
  }
  // Call before the pieces move, so that last frame's places are kept.
  keep() { if (this.settle > 0) this.old.set(this.data); }
  // Shader side: where a vertex at P belonging to piece p has got to.
  carry(P, p) {
    const at = (sheet) => { const i = int(p).mul(3), get = (k) => { const j = i.add(k); return textureLoad(sheet, ivec2(j.mod(WIDE), j.div(WIDE))); };
      const mid = get(0).xyz, off = get(1), q = get(2), v = P.sub(mid).mul(off.w), t = cross(q.xyz, v).mul(2); return v.add(t.mul(q.w)).add(cross(q.xyz, t)).add(mid).add(off.xyz); };
    return { now: at(this.now), before: at(this.before) };
  }
  turn(N, p) { const j = int(p).mul(3).add(2), q = textureLoad(this.now, ivec2(j.mod(WIDE), j.div(WIDE))), t = cross(q.xyz, N).mul(2); return N.add(t.mul(q.w)).add(cross(q.xyz, t)); }
}

const spin = (yaw, lean = 0) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -lean));

// Joins shapes that already stand in the world into one.
function join(parts) {
  const nv = parts.reduce((a, p) => a + p.p.length / 3, 0), ni = parts.reduce((a, p) => a + p.i.length, 0);
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), who = new Float32Array(nv * 2), idx = new Uint32Array(ni), v = new THREE.Vector3(); let a = 0, t = 0;
  for (const { p, n, u, i, m, q, scale = 1, piece, sheet, w } of parts) {
    const k = p.length / 3;
    for (let j = 0; j < k; j++) {
      v.set(p[j * 3], p[j * 3 + 1], p[j * 3 + 2]).multiplyScalar(scale).applyQuaternion(q).add(m).toArray(pos, (a + j) * 3);
      v.set(n[j * 4], n[j * 4 + 1], n[j * 4 + 2]).applyQuaternion(q); nor[(a + j) * 4] = v.x; nor[(a + j) * 4 + 1] = v.y; nor[(a + j) * 4 + 2] = v.z; nor[(a + j) * 4 + 3] = n[j * 4 + 3];
      who[(a + j) * 2] = piece + (w ? w[j * 2] : 0); who[(a + j) * 2 + 1] = w ? w[j * 2 + 1] : sheet;
    }
    uv.set(u, a * 2); for (let j = 0; j < i.length; j++) idx[t + j] = i[j] + a;
    a += k; t += i.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('norm', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('who', new THREE.BufferAttribute(who, 2));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? idx : new Uint16Array(idx), 1));
  return g;
}

export function buildPlaces(stage, V, land) {
  const { scene } = stage, { layout, tex } = V, pieces = new Pieces(), info = layout.info, group = new THREE.Group(); group.name = 'places'; scene.add(group);
  const raw = (n) => ({ p: V.array(`${n}.p`), n: V.array(`${n}.n`), u: V.array(`${n}.u`), i: V.array(`${n}.i`), w: layout.index[`${n}.w`] ? V.array(`${n}.w`) : null });
  const lamp = uniform(0.35);                       // how brightly the windows glow; more toward night

  // --- what houses are made of ---------------------------------------------
  const who = attribute('who', 'vec2'), n4 = attribute('norm', 'vec4'), uv = varying(attribute('uv', 'vec2')), sheet = varying(who.y), ly = int(sheet.add(0.5)), id = varying(fract(who.x.mul(0.61803)));
  const moved = pieces.carry(positionGeometry, who.x), N = normalize(varying(pieces.turn(n4.xyz, who.x))), open = varying(n4.w);
  const is = (k) => select(ly.equal(int(k)), 1, 0), tint = [[0.62, 0.45, 0.30], [1.75, 1.50, 1.12], [1.62, 1.32, 0.80], [1.05, 0.92, 0.78], [0.62, 0.66, 0.70], [1.15, 0.98, 0.80], [1.25, 1.05, 0.85], [1.35, 1.25, 1.10], [0.95, 0.82, 0.68], [1, 1, 1]];
  const hue = tint.reduce((a, c, i) => a.add(vec3(...c).mul(is(i))), vec3(0));
  const build = (props) => {
    const c = texture(props ? tex.props_c : tex.build_c, uv).depth(ly).bias(-0.5), d = texture(props ? tex.props_n : tex.build_n, uv).depth(ly), pane = props ? float(0) : is(9), wetFoot = smoothstep(0.7, 0.05, positionWorld.y.sub(1.1)).mul(props ? 0 : 0.25);
    const dust = props ? vec3(1.25) : hue.mul(id.mul(0.22).add(0.89)), base = mix(c.rgb.mul(dust).mul(wetFoot.oneMinus()), vec3(0.20, 0.13, 0.05), pane);
    const nor = normalize(mix(bump(N, uv, d.xy, float(props ? 0.8 : 1.0)), N, pane)), ao = open.mul(1.5).min(1).mul(0.75).add(0.25);
    const m = surface({ colour: vec4(base, 1), normal: nor, smooth: N, ao, open: ao, wrap: 0.05, gloss: pane.mul(0.8).add(0.06), rough: mix(d.z, 0.25, pane), sky: tex.sky, air: airLight(varying(moved.now)), farShade: true, glow: props ? null : vec3(2.6, 1.25, 0.36).mul(pane).mul(lamp) });
    m.positionNode = placed(moved.now, moved.before);
    return m;
  };
  const houseMat = build(false), propMat = build(true);

  const show = (name, mat) => {
    const eye = new THREE.Mesh(new THREE.BufferGeometry(), mat), shade = new THREE.Mesh(eye.geometry, mat);
    for (const m of [eye, shade]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.receiveShadow = true; m.name = name; group.add(m); }
    shade.castShadow = true; shade.layers.set(SHADOW_LAYER);
    return { eye, shade };
  };
  const steps = (d, near = NEAR) => { const L = near.findIndex((n) => d < n); return L < 0 ? 3 : L; };
  // Each house, with its own things, comes apart as one family of pieces.
  const homes = layout.houses.map((h, i) => {
    const m = new THREE.Vector3(h.x, h.y, h.z), q = spin(h.yaw), I = info.houses[h.plan], mid = V.array(`house${h.plan}.mid`), half = V.array(`house${h.plan}.half`), stuff = V.array(`house${h.plan}.stuff`), v = new THREE.Vector3(), a = new THREE.Vector3();
    const first = pieces.count;
    for (let k = 0; k < I.pieces; k++) {
      v.fromArray(mid, k * 3).applyQuaternion(q).add(m);
      // the piece's box, grown to fit its new heading
      const c = Math.abs(Math.cos(h.yaw)), s = Math.abs(Math.sin(h.yaw)); a.set(half[k * 3] * c + half[k * 3 + 2] * s, half[k * 3 + 1], half[k * 3] * s + half[k * 3 + 2] * c);
      pieces.add(v.toArray(), a.toArray(), stuff[k], i);
    }
    const levels = [], make = (L) => levels[L] ??= join([{ ...raw(`house${h.plan}_${L}`), m, q, piece: first }]);
    return { ...h, at: m, q, first, count: I.pieces, size: I.size, make, ...show(h.plan === 5 ? 'bridge' : 'house', houseMat), ball: new THREE.Sphere(m.clone().add(new THREE.Vector3(0, 2.5, 0)), 8.5), broken: false, level: -1 };
  });
  // Things: kept by the house they stand nearest to.
  const stands = homes.map((h) => ({ h, list: [], levels: [], ...show('things', propMat), level: -1 }));
  layout.props.forEach((o) => {
    const s = stands.reduce((a, b) => (Math.hypot(a.h.x - o.x, a.h.z - o.z) < Math.hypot(b.h.x - o.x, b.h.z - o.z) ? a : b)), z = info.props[o.kind].size.map((k) => k * o.scale / 2), q = spin(o.yaw, o.lean);
    const at = new THREE.Vector3(o.x, o.y, o.z), mid = new THREE.Vector3(0, z[2], 0).applyQuaternion(q).add(at);
    const thing = { ...o, at, q, half: [z[0], z[2], z[1]], piece: pieces.add(mid.toArray(), [Math.max(z[0], z[1]), z[2], Math.max(z[0], z[1])], [14, 13].includes(o.kind) ? 3 : 0, 6) };
    s.list.push(thing);
  });

  // --- the cliff --------------------------------------------------------------
  const stone = (() => {
    const c = texture(tex.cliff_c, uv).depth(ly).bias(-0.6), d = texture(tex.cliff_n, uv).depth(ly), P = positionWorld, Nw = normalize(varying(n4.xyz));
    // Up close the scan is stretched thin; a second, finer rock fills in.
    const fine = texture(tex.rock_n, P.zy.mul(0.31)).depth(int(1)), moss = texture(tex.wood_c, P.xz.mul(0.45)).depth(int(5));
    const nn = normalize(bump(Nw, uv, d.xy, float(1.2)).add(vec3(0, fine.y.sub(0.5), fine.x.sub(0.5)).mul(0.5))), damp = smoothstep(0.55, 0.86, nn.y.add(fine.x.sub(0.5).mul(0.5)));
    const grey = mix(c.rgb, vec3(dot(c.rgb, vec3(0.33, 0.45, 0.22))).mul(vec3(1.06, 0.98, 0.95)), 0.35).mul(1.45);
    return surface({ colour: vec4(mix(grey, moss.rgb.mul(vec3(1.5, 1.3, 0.55)), damp.mul(0.85)), 1), normal: nn, smooth: Nw, wrap: 0.05, gloss: float(0.08), rough: d.z, sky: tex.sky, air: airLight(positionGeometry), farShade: true });
  })();
  const cliffs = layout.cliffs.map((c) => {
    const m = new THREE.Vector3(c.x, c.y, c.z), q = spin(c.yaw), levels = [], make = (L) => levels[L] ??= join([{ ...raw(`cliff${c.kind}_${L}`), m, q, scale: c.scale, piece: 0, sheet: c.kind }]);
    const s = show('cliff', stone), size = info.cliff[c.kind].size; s.eye.layers.enable(2);
    return { ...c, at: m, make, ...s, ball: new THREE.Sphere(m.clone().add(new THREE.Vector3(0, size[2] * c.scale / 2, 0)), Math.hypot(size[0], size[2]) * c.scale / 2), level: -1 };
  });

  return {
    pieces, homes, things: stands, cliffs, group, lamp, houseMat, propMat,
    // Choose detail by distance; runs every step or so.
    pick(x, z) {
      for (const h of homes) {
        const d = Math.max(0, Math.hypot(h.x - x, h.z - z) - 4), L = h.broken ? Math.min(1, steps(d)) : steps(d);
        if (L !== h.level) { h.level = L; h.eye.geometry = h.make(L); h.shade.geometry = h.make(h.broken ? 1 : Math.max(2, L)); }
        h.shade.visible = d < 62; if (h.plan === 5) h.eye.layers.enable(2);
      }
      for (const s of stands) {
        const d = Math.max(0, Math.hypot(s.h.x - x, s.h.z - z) - 5), L = steps(d, [9, 24, 48]); s.far = d > 75; s.shade.visible = d < 45 && s.list.length > 0;
        if (L !== s.level && s.list.length) { s.level = L; const make = (l) => s.levels[l] ??= join(s.list.map((o) => ({ ...raw(`props${o.kind}_${l}`), m: o.at, q: o.q, scale: o.scale, piece: o.piece, sheet: o.kind }))); s.eye.geometry = make(L); s.shade.geometry = make(Math.max(2, L)); }
      }
      for (const c of cliffs) { const d = Math.max(0, Math.hypot(c.x - x, c.z - z) - 14 * c.scale / 2), L = steps(d, [16, 42, 95]); if (L !== c.level) { c.level = L; c.eye.geometry = c.make(L); c.shade.geometry = c.make(Math.max(2, L)); } c.shade.visible = d < 60; }
    },
    show(camera) {
      fr.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      for (const h of homes) h.eye.visible = h.broken || fr.intersectsSphere(h.ball);
      for (const s of stands) s.eye.visible = s.list.length > 0 && !s.far && (s.h.broken || fr.intersectsSphere(s.h.ball));
      for (const c of cliffs) c.eye.visible = fr.intersectsSphere(c.ball);
    },
  };
}
