// The trees of the winter country: The Overlook's own firs, ashes, oaks and maples, in
// their own shapes, bark, needles, frost and snow. They stand in the same lists, sway in
// the same wind and break under the same magic as every other tree here (trees.js,
// crowd.js, powers/timber.js); only what they look like is told in this file.
import * as THREE from 'three/webgpu';
import {
  attribute, texture, positionWorld, positionGeometry, vec2, vec3, vec4, float, normalize, cross, dot, mix, smoothstep, clamp, max, min, varying, step, select, floor, fract, sin, sign, abs, pow, log2, exp2, length, dFdx, dFdy, fwidth, cameraPosition, uniform, atan,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { KTX2Loader } from '../engine/ktx2.js';
import { surface, placed, airLight, finer } from './light.js';
import { row, place, turned, broken, standing, Batch, swayed } from './crowd.js';
import { WINTER, UNIT } from './tile.js';
import { RIME } from './winter.js';

const FILE = { acer: 'maple' }, PIC = { oak: [0, 11.485], ash: [1, 11.488], acer: [2, 11.65], hero: [0, 11.485], fir: [3, 10.133], fir2: [4, 6.774] };      // which row of the tree pictures, and half their width in metres
const BARK = { fir: [1.1, 0.80, 0.82], ash: [1.02, 0.60, 0.70], oak: [1.02, 0.60, 0.70], acer: [1.02, 0.60, 0.70], hero: [2.05, 1.50, 1.28] };
export const WINTER_STEPS = { fir: [10, 28, 46], fir2: [9, 26, 46], ash: [7, 24, 44], oak: [7, 24, 44], acer: [7, 24, 44], hero: [8, 30, 90] };
const isFir = (k) => k.startsWith('fir'), barkOf = (k) => (isFir(k) ? 'fir' : k);

// Shapes and sheets of The Overlook, read as they are.
export function shelf(stage, dir = 'winter/') {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), ktx = new KTX2Loader().detectSupport(stage.renderer), tex = {};
  const sheet = async (name, { colour = false, again = true, keen = 4 } = {}) => { const t = tex[name] = await ktx.loadAsync(`${dir}tex/${name}.ktx2`); t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = again ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = keen; return t; };
  const shape = (o, unit = 1) => {
    const { attributes: A, index } = o.geometry, n = A.position.count, p = new Float32Array(n * 3), norm = new Int8Array(n * 4), u = new Float32Array(n * 2), dye = new Uint8Array(n * 4), v = new THREE.Vector3(), M = o.matrixWorld, N = new THREE.Matrix3().getNormalMatrix(M);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(A.position, i).applyMatrix4(M).divideScalar(unit); p.set([v.x, v.y, v.z], i * 3); const ao = A.color.getX(i);
      v.fromBufferAttribute(A.normal, i).applyMatrix3(N).normalize(); norm.set([v.x * 127, v.y * 127, v.z * 127, ao * 127], i * 4); u.set([A.uv.getX(i), A.uv.getY(i)], i * 2); dye.set([ao * 255, A.color.getY(i) * 255, A.color.getZ(i) * 255, A.color.getW(i) * 255], i * 4);
    }
    return { p, n: norm, u, c: dye, i: index.array };
  };
  const mesh = async (file) => { const { scene } = await gltf.loadAsync(`${dir}mesh/${file}.glb`), out = new Map(); scene.updateMatrixWorld(true); scene.traverse((o) => { if (o.isMesh) out.set(o.name || o.parent.name, o); }); return out; };
  return { sheet, shape, mesh, tex, done: () => ktx.dispose() };
}

// Reads the shapes and pictures, and tells the rest of the game how large these trees are.
// Lengths are kept in units of `UNIT` metres, so a grown tree has about the scale a grown
// tree of the other woods has, and every power treats the two alike.
export async function readWoodland(stage, V, { sheet, shape, mesh, tex }) {
  const lent = {}, made = {}, info = {};
  await Promise.all([
    ...WINTER.map(async (k) => {
      const f = FILE[k] ?? k;
      for (const [name, o] of await mesh(f)) { const [, part, L] = name.match(/_(wood|leaf)(\d)$/) ?? []; if (!part) continue; const s = shape(o, UNIT); made[`${k}.${part}${L}`] = s; if (part === 'wood') for (const a of ['p', 'n', 'u', 'i']) lent[`${k}${L}.${a}`] = s[a]; }
      let base = 0, top = 0, reach = 0; for (const s of [made[`${k}.wood0`], made[`${k}.leaf0`]]) for (let i = 0; i < s.p.length; i += 3) { base = Math.min(base, s.p[i + 1]); top = Math.max(top, s.p[i + 1]); reach = Math.max(reach, Math.hypot(s.p[i], s.p[i + 2])); }
      info[k] = { base, top, height: top, reach, span: PIC[k][1] * 2 / UNIT, cards: 0, winter: true };
    }),
    ...['fir', 'ash', 'oak', 'maple', 'hero'].flatMap((n) => [sheet(`${n}_a`, { colour: true }), sheet(`${n}_n`)]),
    sheet('needles', { colour: true }), sheet('needles_n'), sheet('lace', { colour: true }), sheet('pic_a', { colour: true, again: false, keen: 1 }), sheet('pic_n', { again: false, keen: 1 }),
  ]);
  info.hero.span = info.oak.span * info.hero.height / info.oak.height;      // it has no picture of its own: far off an oak of its size stands in for it
  Object.assign(V.layout.info, info); Object.assign(V.atlas.info, Object.fromEntries(WINTER.map((k) => [k, { height: info[k].height, reach: info[k].reach }])));
  const was = V.array; V.array = (name) => lent[name] ?? was(name); const drop = V.dispose; V.dispose = () => { drop(); for (const t of Object.values(tex)) t.dispose(); };
  return V.woodland = { made };
}

// A slope in a scanned picture, turned into a slope of the thing it is laid on.
export const across = (st) => { const q0 = dFdx(positionWorld), q1 = dFdy(positionWorld), s0 = dFdx(st), s1 = dFdy(st), way = sign(s0.x.mul(s1.y).sub(s1.x.mul(s0.y))); return { T: normalize(q0.mul(s1.y).sub(q1.mul(s0.y)).mul(way).add(vec3(1e-9, 0, 1e-9))), B: normalize(q1.mul(s0.x).sub(q0.mul(s1.x)).mul(way).add(vec3(0, 1e-9, 1e-9))), N: normalize(cross(q0, q1)) }; };
export const geometryOf = ({ p, n, u, c, i }) => ({ attributes: { position: new THREE.BufferAttribute(p, 3), norm: new THREE.BufferAttribute(n, 4, true), uv: new THREE.BufferAttribute(u, 2), dye: new THREE.BufferAttribute(c, 4, true) }, index: new THREE.BufferAttribute(i, 1) });
export const grey = (c, s, by) => mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, s).mul(by);
// Snow is blue where the sun is not and cream where it is: `SUNNY` is what sunlight adds.
export const SNOW = RIME.mul(vec3(1.02, 1.06, 1.10)), SUNNY = vec3(1.14, 1.05, 0.93);
// On a mountain the last light only reaches the top of it, and a fir up there is darker and greyer, its snow warmer.
const HILL = vec3(0.92, 0.80, 0.74);

export function buildWoodland(stage, V, wind, far) {
  const { made } = V.woodland, { tex } = V.winter, { country } = stage, { frost } = country.u, { scene } = stage, shapes = Object.fromEntries(Object.entries(made).map(([k, s]) => [k, geometryOf(s)]));
  const dye = attribute('dye', 'vec4'), uv0 = attribute('uv', 'vec2'), N0 = attribute('norm', 'vec4');
  // What each tree has been told of itself: its tone, and how much of its snow has gone.
  const tone0 = row.hue.x, shaken = row.hue.y, hill = varying(row.hue.z), evening = (h) => h.mul(country.u.late).mul(-0.72).add(1), heights = (h) => mix(vec3(1), HILL, h), at = place(broken(positionGeometry)), view = normalize(cameraPosition.sub(positionWorld));
  const burnt = (c, black, high = float(0.5)) => mix(c, mix(vec3(0.012, 0.011, 0.011), vec3(0.075, 0.072, 0.070), smoothstep(0.55, 0.95, high)), black);
  const stand = (p) => placed(swayed(p), swayed(p, false));

  // --- bark, with a line of snow along the top of every bough ---------------------------------
  const bark = (name) => {
    const st = varying(vec4(uv0, tone0, shaken)), c = varying(vec4(dye.x, dye.z, row.stir.w, row.stir.z)), nv = normalize(varying(turned(N0.xyz))), a = texture(tex[`${FILE[name] ?? name}_a`], st.xy).bias(finer(-0.4)), s = texture(tex[`${FILE[name] ?? name}_n`], st.xy).bias(finer(-0.4));
    const { T } = across(st.xy), B = normalize(cross(nv, T)), w = s.xy.mul(2).sub(1).mul(1.2), high = dot(a.rgb, vec3(1.1)), rise = high.sub(0.3), lies = smoothstep(0.36, 0.60, c.y.add(rise.mul(0.35))).mul(smoothstep(-0.12, 0.22, nv.y.add(rise.mul(0.5))));
    const rough0 = normalize(nv.add(T.mul(w.x)).sub(B.mul(w.y))), n = normalize(mix(rough0, nv, lies.mul(0.72))), windward = country.outward(vec3(-0.62, 0.10, -0.78));
    const black = smoothstep(0.1, 0.6, c.z), f = max(max(smoothstep(0.34, 0.70, mix(nv.y, n.y, 0.4).add(rise.mul(0.25))), smoothstep(0.62, 0.80, dot(n, windward).add(high.sub(0.35).mul(1.5))).mul(0.19)), lies).mul(frost).mul(st.w.oneMinus()).mul(black.oneMinus()).clamp(0, 1);
    const ember = smoothstep(0.15, 0.5, c.z).mul(smoothstep(1, 0.6, c.z)).mul(smoothstep(0.62, 0.95, high.add(sin(positionWorld.y.mul(5).sub(wind.time.mul(3)).add(high.mul(9))).mul(0.12))));
    const m = surface({ colour: vec4(burnt(heights(hill).mul(mix(a.rgb.mul(vec3(...BARK[name])).mul(c.w.mul(0.38).oneMinus()), SNOW, f)), black, high), 1), normal: n, smooth: nv, ao: mix(c.x.mul(s.b), float(1), f.mul(0.6)), sunny: mix(vec3(1), SUNNY, f).mul(evening(hill)), glow: vec3(5, 1.3, 0.2).mul(ember), gloss: c.w.mul(0.5), rough: a.a.mul(0.8).add(0.15), air: airLight(at) });
    // A twig thinner than a point of the picture is drawn one point wide, so it stays a clean line.
    const slim = dye.w.mul(0.05).mul(row.live.x).mul(1 / UNIT), wide = max(length(at.sub(cameraPosition)).mul(pixel).mul(0.42).sub(slim), 0).mul(step(dye.w, 0.5)); m.positionNode = stand(at.add(turned(N0.xyz).mul(wide))); m.foot = () => place(vec3(0)); return m;
  };
  const pixel = uniform(0.0011), barks = {}; for (const k of WINTER) barks[barkOf(k)] ??= bark(barkOf(k));

  // --- what hangs on the boughs: needles under snow, or twigs thick with frost ------------------
  // Both are photographs on cards that are mostly empty.
  const crisp = (a) => a.sub(0.42).div(max(fwidth(a), 0.02)).add(0.5).clamp(0, 1), there = standing(positionGeometry);
  const st = varying(vec4(uv0, tone0, shaken)), c = varying(vec4(dye.x, dye.z, row.stir.w.mul(2).sub(fract(dye.z.mul(7.3).add(tone0.mul(5))).mul(1.35)), there.mul(step(row.live.z, fract(dye.z.mul(13.7).add(tone0)).mul(0.98).add(0.01))))), tone = st.z;
  const charring = smoothstep(0.18, 0.5, c.z), alight = smoothstep(0.01, 0.07, c.z).mul(smoothstep(0.24, 0.12, c.z)), there1 = step(0.99, c.w), blaze = vec3(1.9, 0.36, 0.03).mul(alight), nv = normalize(varying(turned(N0.xyz)));
  const needles = (() => {
    const q = texture(tex.needles, st.xy).bias(finer(-0.5)), s = texture(tex.needles_n, st.xy).bias(finer(-0.3)), { T, B, N: face } = across(st.xy), N = face.mul(select(dot(face, view).lessThan(0), float(-1), float(1))), w = s.xy.mul(2).sub(1), hoar = s.b;
    // Boughs were photographed from above and from the side; seen from below, the snow is on the other side of them.
    const below = step(fract(st.y.mul(2)), 0.6875).mul(step(N.y, 0)), snow = smoothstep(0.16, 0.80, hoar.sub(tone.mul(0.08))).mul(below.mul(-0.92).add(1)).mul(st.w.oneMinus()).mul(min(frost, 1)).mul(charring.oneMinus());
    const n = normalize(T.mul(w.x).sub(B.mul(w.y)).add(N.mul(max(dot(w, w).oneMinus(), 0.04).sqrt())).add(nv.mul(mix(float(0.9), float(0.25), snow)))), dark = mix(grey(q.rgb, 0.6, vec3(0.72, 0.88, 1.0)).mul(tone.mul(0.3).add(0.8)), vec3(0.040, 0.070, 0.066).mul(dot(q.rgb, vec3(0.45)).add(0.35)), smoothstep(0.2, 0.6, hoar));
    const col = mix(dark.mul(mix(vec3(1), vec3(1.0, 0.82, 0.78), hill)), SNOW.mul(dot(q.rgb, vec3(0.36)).add(0.08).min(1.02)), snow).mul(heights(hill)), ao = c.x.mul(0.9).add(0.1);
    return surface({ colour: vec4(burnt(col, charring), crisp(q.a).mul(there1)), normal: n, wrap: 0.15, own: smoothstep(0.12, 0.72, c.x).mul(0.8).add(0.2), sunny: mix(vec3(1), SUNNY, snow).mul(evening(hill)), through: col.mul(mix(float(0.5), float(0.2), snow)), ao, glow: blaze, air: airLight(at), small: true }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  })();
  const lace = (() => {
    const q = texture(tex.lace, st.xy).bias(finer(-0.5)), far1 = max(length(dFdx(st.xy).mul(vec2(2048, 1024))), length(dFdy(st.xy).mul(vec2(2048, 1024)))).max(1), n = nv.mul(select(dot(nv, view).lessThan(-0.35), float(-1), float(1))), white = dot(q.rgb, vec3(0.333));
    const rimed = mix(vec3(0.190, 0.142, 0.205), RIME.mul(1.03), smoothstep(0.30, 0.95, c.y).mul(smoothstep(0.62, 0.92, c.x)).mul(frost.mul(1.25)).mul(smoothstep(0, 0.9, tone).mul(0.75).add(0.25)).min(1)), twig = mix(vec3(0.072, 0.046, 0.070), rimed.mul(mix(float(1), float(0.45), st.w)), smoothstep(0.08, 0.55, white));
    const col = mix(twig, q.rgb.mul(vec3(1.0, 0.82, 0.86)), smoothstep(0.05, 0.22, q.r.sub(q.b))).mul(tone.mul(0.16).add(0.92)).mul(heights(hill));
    return surface({ colour: vec4(burnt(col, charring), crisp(q.a.mul(pow(far1, 0.15)).min(1)).mul(there1)), normal: n, wrap: 0.3, through: col.mul(0.8), sunny: mix(vec3(1), SUNNY, 0.5).mul(evening(hill)), ao: c.x.mul(c.x).mul(0.85).add(0.15), glow: blaze, air: airLight(at), small: true }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  })();
  // Each spray nods on its bough, the outer ones most.
  const nod = (t, stir) => vec3(sin(at.x.mul(1.7).add(at.y.mul(2.1)).add(t.mul(4.1))), sin(at.z.mul(1.9).add(at.x).sub(t.mul(5.3))).mul(0.6), sin(at.z.mul(2.3).sub(t.mul(3.1)))).mul(dye.y).mul(stir.mul(0.10).add(0.012));
  for (const m of [needles, lace]) { m.positionNode = placed(swayed(at.add(nod(wind.time, row.stir.x))), swayed(at.add(nod(wind.was, row.stir.y)), false)); m.foot = () => place(vec3(0)); }

  const lists = {}; for (const k of WINTER) {
    const set = (L, layer, room) => [new Batch(scene, shapes[`${k}.wood${L}`], barks[barkOf(k)], { layer, room, name: 'winter wood' }), new Batch(scene, shapes[`${k}.leaf${L}`], isFir(k) ? needles : lace, { layer, room, name: 'winter boughs', order: 1, small: stage.webgpu })];
    lists[k] = { eye: [0, 1, 2, 3].map((L) => set(L, 0, 64 + 64 * L)), mirror: set(2, 2, 16) };
  }

  // --- pictures of the same trees, farther off ---------------------------------------------------
  // Eight sides of each; from between two of them a tree is a little of both.
  const { A, K, dir, right, lifted, Aw } = far, kind = K.x.mod(8), many = step(4.5, kind), stands = (t, sunk) => far.stands(t, sunk).add(right.mul(positionGeometry.x.mul(Aw).mul(many).mul(select(K.x.greaterThan(31.5), float(2.4), float(1))))), wide = tex.pic_a.image.width, fq = positionGeometry.xy, kind1 = varying(kind), turn = atan(dir.y.negate(), dir.x).add(Math.PI / 2).sub(K.y).div(Math.PI / 4), side0 = floor(turn), part = turn.sub(side0), col = side0.mod(8).add(8).mod(8);
  // The last three rows hold groves instead: four to a row, twice as broad as high, each from one side only.
  const q = varying(vec4(mix(col.add(fq.x.mul(0.992)).add(0.5), K.y.mul(2).add(fq.x.mul(1.992)).add(1), many).div(8), kind.add(1).sub(fq.y.mul(0.992).add(0.004)).div(8), smoothstep(0.25, 0.75, part).mul(many.oneMinus()), fq.y)), r = varying(vec4(right.x, right.z, K.z, select(col.greaterThan(6.5), float(-0.875), float(0.125)).mul(many.oneMinus()))), up = varying(step(1.5, K.w)), gone = varying(K.w.mod(2));
  const lod0 = log2(max(length(dFdx(q.xy)), length(dFdy(q.xy))).mul(wide).max(1)).add(finer(-0.6)), lod = lod0.sub(step(2.5, kind1).mul(0.8)).max(0), one = texture(tex.pic_a, q.xy).level(lod), two = texture(tex.pic_a, q.xy.add(vec2(r.w, 0))).level(lod), share = q.z.mul(two.a).div(mix(one.a, two.a, q.z).max(0.001)), c0 = mix(one.rgb, two.rgb, share), cover = smoothstep(0.06, 0.80, mix(one.a, two.a, q.z).mul(smoothstep(0.995, float(0.985).sub(clamp(exp2(lod).mul(11.2 / wide), 0.01, 0.3)), q.w)));
  const s = texture(tex.pic_n, q.xy.add(vec2(select(share.greaterThan(0.5), r.w, float(0)), 0))).level(lod), nx = s.x.mul(2).sub(1), ny = s.y.mul(2).sub(1), R = vec3(r.x, 0, r.y), F = vec3(r.y.negate(), 0, r.x), fn = normalize(R.mul(nx).add(vec3(0, ny, 0)).add(F.mul(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.02).sqrt()))), open = s.b, t1 = r.z, fir = smoothstep(0, 0.02, c0.g.sub(c0.r.mul(1.12))), cold = min(frost, 1).mul(gone.oneMinus());
  const bareCol = mix(c0.mul(mix(vec3(0.94, 0.85, 1.06), vec3(0.98, 0.985, 1.03), smoothstep(0.12, 0.5, c0.g))), vec3(0.185, 0.152, 0.212), smoothstep(0.18, 0.62, c0.g).mul(smoothstep(0.95, 0.15, t1)).mul(0.80)), firCol = mix(grey(c0.mul(vec3(1.2, 1, 1)), 0.55, vec3(0.70, 0.92, 1.06)), RIME.mul(vec3(0.94, 0.99, 1.04)), smoothstep(mix(float(0.20), float(0.10), up), mix(float(0.52), float(0.36), up), c0.g).mul(cold));
  const body = mix(bareCol, firCol, fir).mul(t1.mul(0.30).add(0.84)).mul(mix(vec3(0.40, 0.45, 0.58), vec3(1.0, 0.97, 1.0), fract(t1.mul(17.3)))), foot = smoothstep(-0.05, 0.62, q.w).mul(0.62).add(0.38), rm = smoothstep(0.34, 0.80, open.add(fract(t1.mul(5.1).add(q.x.mul(37))).sub(0.5).mul(0.16))).mul(q.w.mul(0.55).add(0.62)).mul(fir.mul(mix(float(-0.44), float(-0.14), up)).add(0.62)).mul(cold).min(1), pc = mix(body, RIME, rm).mul(mix(vec3(1), mix(vec3(1.30, 1.10, 0.98), HILL.mul(1.12), max(rm, smoothstep(0.3, 0.6, c0.g))), up));
  const farMat = surface({ colour: vec4(pc, cover), normal: fn, own: smoothstep(0.05, 0.45, open).mul(foot), sunny: mix(vec3(1), SUNNY, rm).mul(evening(up)), through: pc.mul(s.a).mul(fir.mul(-0.7).add(0.9)), ao: open.mul(0.85).add(0.12).mul(foot), air: airLight(A.xyz.add(vec3(0, fq.y.mul(A.w), 0))), small: true, far: true }, { side: THREE.DoubleSide, alphaTest: 0.42 });
  farMat.positionNode = placed(stands(wind.time, 0.036), stands(wind.was, 0.036)); farMat.foot = () => A.xyz;

  // --- their shadows ---------------------------------------------------------------------------------
  const shadows = (Kind, common) => {
    const wood = new THREE.NodeMaterial(); wood.positionNode = at; const thin = (T, by = 1) => { const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.alphaTest = 0.4; m.positionNode = at; m.colorNode = vec4(vec3(0), texture(T, varying(uv0)).a.mul(by).mul(varying(there.mul(step(row.live.z, fract(dye.z.mul(13.7).add(tone0)).mul(0.98).add(0.01)))))); return m; }, green = thin(tex.needles), twigs = thin(tex.lace, 2.6), one = (k, part, L, m) => { const { attributes: { position, norm, uv, dye }, index } = shapes[`${k}.${part}${L}`]; return new Kind(scene, { attributes: part === 'wood' ? { position, norm } : { position, norm, uv, dye }, index }, m, common); };
    return Object.fromEntries(WINTER.map((k) => [k, { wood: [1, 2, 3].map((L) => one(k, 'wood', L, wood)), leaves: [2, 3].map((L) => one(k, 'leaf', L, isFir(k) ? green : twigs)) }]));
  };
  return { lists, farMat, shadows, pixel, code: (k) => PIC[k][0] };
}
