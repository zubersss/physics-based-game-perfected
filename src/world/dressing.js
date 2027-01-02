// What lies and stands low in the winter country: stones under caps of snow, bushes, dead
// grass, ferns, leaves, sticks and roots, the old standing stone, and the lanterns along the
// ways. The Overlook's own shapes and sheets, each where that scene has it (tools/maps/
// dress.py); farther out more of the same grows by itself. The stones join the host's own
// list of stones, so they are walked round, lifted and thrown like any other.
import * as THREE from 'three/webgpu';
import { attribute, texture, modelWorldMatrix, positionWorld, positionGeometry, vec2, vec3, vec4, float, normalize, cross, dot, mix, smoothstep, max, varying, step, select, fract, sin, length, fwidth, cameraPosition } from 'three/tsl';
import { surface, placed, airLight, finer } from './light.js';
import { SHADOW_LAYER } from './shadows.js';
import { row, place, turned, swayed, Batch } from './crowd.js';
import { across, geometryOf, grey, SNOW, SUNNY } from './woodland.js';
import { STONES, chance } from './tile.js';
import { detail } from '../engine/detail.js';

const LAID = [...Array(STONES).keys()].map((i) => (i < 6 ? `rockA${i}` : `rockB${i - 6}`)).concat('bush_a', 'bush_b', 'bush_c', 'fern_a', 'fern_b', 'litter0', 'litter1', 'litter2', 'stick0', 'stick1', 'stick2', 'tussock', 'tuft', 'stump', 'idol', 'root0', 'root1', 'shrub0', 'shrub1', 'post', 'lantern', 'pit');
// Where each is read from: file, name of its shapes, its sheet, how far each of its four shapes is used (metres), how many at once, and what it throws a shadow as.
const small = (file, name, sheet, steps, o = {}) => ({ file, name, sheet, steps, room: [8, 12, 24, 48], ...o }), bush = (v) => ({ file: 'bush', name: (L, part) => `bush_${v}_${part}${L}`, sheet: null, steps: [9, 20, 48, 130], room: [24, 48, 110, 260], parts: ['wood', 'leaf'], casts: true });
const KINDS = {
  bush_a: bush('a'), bush_b: bush('b'), bush_c: bush('c'),
  ...Object.fromEntries(['a', 'b'].map((v) => [`fern_${v}`, small('fern', (L) => `fern_${v}${L}`, 'fern', [7, 15, 30, 60], { casts: true })])),
  ...Object.fromEntries([0, 1, 2].map((v) => [`litter${v}`, small('litter', (L) => `litter${v}_${L}`, 'leaf', [13, 22, 34, 52], { flat: true })])),
  ...Object.fromEntries([0, 1, 2].map((v) => [`stick${v}`, small('deadwood', (L) => `stick${v}_${L}`, 'stick', [7, 16, 32, 60], { room: [24, 48, 60, 60], stone: true, casts: true })])),
  tussock: small('grass', (L) => `tussock${L}`, 'tussock', [6, 13, 28, 75], { room: [40, 90, 260, 700], grass: true, casts: true }), tuft: small('grass', (L) => `tuft${L}`, 'tuft', [5, 10, 20, 42], { room: [40, 90, 200, 400], grass: true }),
  stump: small('deadwood', (L) => `stump0_${L}`, 'stump', [10, 24, 60, 190], { stone: true, casts: true, wide: 0.5, high: 0.9 }), idol: small('relics', (L) => `idol_${L}`, 'idol', [14, 34, 90, 500], { stone: true, casts: true, wide: 0.34, high: 2.8 }),
  ...Object.fromEntries([0, 1].map((v) => [`root${v}`, small('deadwood', (L) => `root${v}_${L}`, 'root', [10, 24, 60, 190], { stone: true, casts: true })])),
  ...Object.fromEntries([0, 1].map((v) => [`shrub${v}`, small('shrub', (L) => `shrub${v}_${L}`, 'ash', [8, 20, 48, 140], { red: true, casts: true })])),
  post: small('lamps', (L) => `post_${L}`, 'stick', [9, 24, 60, 170], { stone: true, casts: true, wide: 0.12, high: 2.6 }), lantern: small('lamps', (L) => `lantern_${L}`, 'lantern', [7, 18, 46, 260], { stone: true, glass: 1 }), pit: small('lamps', (L) => `pit_${L}`, 'pit', [9, 24, 60, 170], { stone: true, wide: 0.8, high: 0.4 }),
};
const HIGH = vec3(1.42, 1.22, 1.20);      // the mountains are of a greyer stone than the valley
const TINTS = { rockA: [0.75, 0.86, 0.69, 0.60], rockB: [0.75, 0.86, 0.69, 0.60], idol: [0.45, 1.0, 0.95, 0.98] }, HANG = [0.42, 1.72];      // how far out from its post, and how high, a lantern hangs
const SQUARE = 16;

// Reads them, and adds the stones to the map's own.
export async function readDressing(stage, V, { sheet, shape, mesh, tex }) {
  const files = new Map(), from = (f) => { if (!files.has(f)) files.set(f, mesh(f)); return files.get(f); }, made = {};
  const stones = await from('stones'), cold = LAID.slice(0, STONES).map((n) => [0, 1, 2, 3].map((L) => shape(stones.get(`${n}_${L}`))));
  await Promise.all([
    ...Object.entries(KINDS).map(async ([k, { file, name, parts = [''] }]) => { const all = await from(file); for (const part of parts) for (let L = 0; L < 4; L++) made[`${k}.${part}${L}`] = shape(all.get(name(L, part))); }),
    ...['rockA', 'rockB', 'stick', 'root', 'stump', 'idol', 'lantern', 'pit'].flatMap((n) => [sheet(`${n}_a`, { colour: true }), sheet(`${n}_n`)]), ...['leaf', 'fern_a', 'tussock_a', 'tuft_a'].map((n) => sheet(n, { colour: true })), sheet('hills', { colour: true }),
  ]);
  V.coldRocks = V.rocks.length; V.rocks.push(...cold); V.layout.info.rockLayer.push(...cold.map((_, i) => (i < 6 ? 0 : 1))); V.atlas.coldRocks = V.coldRocks; V.winter.made = made;
}

const dye = attribute('dye', 'vec4'), uv0 = attribute('uv', 'vec2'), N0 = attribute('norm', 'vec4');
// A scanned stone, piece of wood or relic, with the snow that lies on it.
function hard(V, [a, n], tint, { nv, st, c, tone, frost, gone = float(0), glass = 0, stick = false, at, pair = null }) {
  const two = (k) => { const p = texture(V.winter.tex[`${a}_${k}`], st).bias(finer(-0.4)); return pair ? mix(p, texture(V.winter.tex[`${n}_${k}`], st).bias(finer(-0.4)), pair) : p; }, t = two('a'), s = two('n'), { T } = across(st), B = normalize(cross(nv, T)), w = s.xy.mul(2).sub(1), high = dot(t.rgb, vec3(1.1)), lies = glass ? float(0) : c.z;
  const rough = normalize(nv.add(T.mul(w.x)).sub(B.mul(w.y))), n1 = normalize(mix(rough, nv, lies.mul(0.72))), P = positionWorld, lump = vec2(sin(P.x.mul(9.1).add(P.y.mul(6.3))).add(sin(P.z.mul(17).sub(P.x.mul(5)))), sin(P.z.mul(8.3).sub(P.y.mul(7.1))).add(sin(P.x.mul(19).add(P.z.mul(4))))).mul(0.055).mul(lies), n2 = normalize(n1.add(vec3(lump.x, 0, lump.y.negate())));
  const f = (glass ? float(0) : stick ? smoothstep(0.15, 0.6, n2.y) : max(smoothstep(0.55, 0.95, n2.y.add(high.sub(0.4).mul(0.35))).mul(0.80), lies)).mul(frost).mul(gone.oneMinus()).clamp(0, 1), own = glass ? t.rgb.mul(vec3(0.30, 0.30, 0.37)) : grey(t.rgb, tint[0], vec3(...tint.slice(1))), bare = glass ? own : mix(own, vec3(dot(own, vec3(0.3, 0.59, 0.11))).mul(HIGH), varying(smoothstep(140, 190, P.y)).mul(0.8));
  return surface({ colour: vec4(mix(bare, SNOW, f), 1), normal: n2, smooth: nv, ao: mix(c.x, float(1), f.mul(0.6)), sunny: mix(vec3(1), SUNNY, f), rough: t.a.mul(0.8).add(0.15), air: airLight(at ?? P), ...(glass ? { glow: vec3(5.2, 2.75, 0.95).mul(c.w.oneMinus()) } : {}) });
}
// The stones of the winter country. Both rock sheets in one material: a square of stones is one draw.
export function coldStone(V, country) { const layer = varying(step(0.5, N0.w)), P = positionWorld; return hard(V, ['rockA', 'rockB'], TINTS.rockA, { nv: normalize(varying(modelWorldMatrix.mul(vec4(N0.xyz, 0)).xyz)), st: varying(uv0), c: varying(dye), tone: float(0.5), frost: country.u.frost, pair: layer, at: P }); }

// A bluff of split rock, from the sheet the mountains wear, laid on from whichever side shows it best. `white` is where snow lies on it.
export function coldWall(V, country, white) {
  const { ground_c: A, ground_n: N } = V.tex, P = positionWorld, nv = normalize(varying(modelWorldMatrix.mul(vec4(N0.xyz, 0)).xyz)), q = P.add(vec3(3.1, 0, 7.7)), w = nv.abs().pow(vec3(4)), x = w.x.div(w.x.add(w.z).max(1e-4)), side = (T, a, c) => mix(texture(T, vec2(q.x.div(a), q.y.negate().div(c))).depth(10).bias(finer(-0.4)), texture(T, vec2(q.z.div(a), q.y.negate().div(c))).depth(10).bias(finer(-0.4)), x);
  const t = side(A, 2.3, 2.9), s = side(N, 2.3, 2.9), tall = side(N, 1.7, 7.5), e = s.xy.mul(2).sub(1).mul(0.9).add(tall.xy.mul(2).sub(1).mul(1.0)), lies = smoothstep(0.35, 0.65, varying(white).add(t.a.sub(0.5).mul(0.35))).mul(country.u.frost.min(1)), dust = smoothstep(0.35, 0.85, nv.y.add(e.y.mul(0.4)).add(t.a.sub(0.4).mul(0.5))).mul(0.8).mul(country.u.frost);
  const n = normalize(nv.add(mix(vec3(e.x, e.y, 0), vec3(0, e.y, e.x), x).mul(0.8).mul(lies.oneMinus()))), rock = mix(t.rgb, vec3(dot(t.rgb, vec3(0.3, 0.59, 0.11))), 0.55).mul(vec3(1.12, 1.02, 1.0)).mul(tall.a.mul(0.7).add(0.45)), f = max(lies, dust).min(1);
  return surface({ colour: vec4(mix(rock, SNOW, f), 1), normal: n, smooth: nv, ao: N0.w.mul(mix(s.a, float(1), f)), sunny: mix(vec3(1), SUNNY, f), rough: s.b, air: airLight(P), farShade: true });
}

export function buildDressing(stage, V, ground, wind, pixel) {
  const { scene, country } = stage, { frost } = country.u, { tex, made } = V.winter, { atlas } = ground;
  const nv = normalize(varying(turned(N0.xyz))), st = varying(uv0), c = varying(dye), tone = varying(row.hue.x), at = place(positionGeometry), view = normalize(cameraPosition.sub(positionWorld)), foot = varying(row.hue.w), facing = (n, past) => n.mul(select(dot(n, view).lessThan(past), float(-1), float(1)));
  // Each thing nods with the wind, what is high on it the most.
  const nod = (much) => (t, stir) => at.add(vec3(sin(at.x.mul(1.7).add(at.y.mul(2.1)).add(t.mul(4.1))), 0, sin(at.z.mul(2.3).sub(t.mul(3.1)))).mul(dye.y).mul(stir.mul(much).add(much * 0.15))), sways = (m, much, p = nod(much)) => { m.positionNode = placed(p(wind.time, row.stir.x), p(wind.was, row.stir.y)); m.foot = () => place(vec3(0)); return m; };
  const both = { side: THREE.DoubleSide }, air = airLight(at), still = (m) => { m.positionNode = placed(at); return m; }, mats = {};
  // Thin rods: dark and plum below, russet at the tips, a pale line of snow along the top of each.
  const twig = () => {
    const P = positionWorld, up = smoothstep(0.1, 1.0, P.y.sub(foot).div(2.2)), high = sin(P.x.mul(13).add(sin(P.y.mul(9).add(P.z.mul(7))).mul(1.6))).mul(0.5).add(0.5), f = smoothstep(0.52, 0.95, nv.y.add(high.sub(0.45).mul(0.75))).mul(0.95).mul(frost).min(1);
    const m = surface({ colour: vec4(mix(mix(vec3(0.062, 0.036, 0.036), mix(vec3(0.150, 0.060, 0.044), vec3(0.125, 0.062, 0.070), tone), up), SNOW, f), 1), normal: nv, ao: mix(c.x, float(1), f.mul(0.6)), sunny: mix(vec3(1), SUNNY, f), air, small: true });
    const slim = dye.w.mul(0.05).mul(row.live.x), wide = max(length(at.sub(cameraPosition)).mul(pixel).mul(0.42).sub(slim), 0).mul(step(dye.w, 0.5)), q = nod(0.07); return sways(m, 0.07, (t, stir) => q(t, stir).add(turned(N0.xyz).mul(wide)));
  };
  // Dead leaves that never fell, and those that did.
  const leaf = (flat) => {
    const t = texture(tex.leaf, st).bias(finer(-0.5)), n = facing(nv, -0.25), f = (flat ? smoothstep(0.35, 1, fract(c.z.mul(5.7).add(tone))).mul(0.5) : smoothstep(0.1, 1, fract(c.z.mul(5.7).add(tone.mul(3)))).mul(0.8)).mul(frost).min(1), col = grey(t.rgb, 0.42, mix(vec3(1.0, 0.82, 0.93), vec3(1.12, 0.95, 0.99), c.z)).mul(tone.mul(0.3).add(0.85)).mul(flat ? vec3(0.82, 0.60, 0.54) : vec3(1));
    const m = surface({ colour: vec4(mix(col, SNOW, f), 1), normal: n, wrap: 0.25, through: col.mul(flat ? 0.3 : 1), ao: c.x.mul(0.8).add(0.2), sunny: mix(vec3(1), SUNNY, f), air, small: true }, both), q = nod(0.07), hangs = flat ? float(1) : step(0.3, fract(dye.z.mul(13.7).add(row.hue.x))); return flat ? still(m) : sways(m, 0.07, (w, stir) => mix(place(vec3(0)), q(w, stir), hangs));
  };
  const grass = (name) => {
    const t = texture(tex[`${name}_a`], st).bias(finer(-0.4)), n = nv.mul(select(nv.y.lessThan(0), float(-1), float(1))), col = grey(t.rgb, 0.7, mix(vec3(0.26, 0.12, 0.12), vec3(0.56, 0.30, 0.22), c.z.mul(0.5).add(tone.mul(0.5)))), f = c.y.mul(0.30).add(0.05).mul(frost).min(1);
    return sways(surface({ colour: vec4(mix(col, SNOW, f), 1), normal: n, wrap: 0.25, through: col.mul(0.5), ao: c.x, sunny: mix(vec3(1), SUNNY, f), air, small: true }, both), 0.10);
  };
  const fern = () => { const t = texture(tex.fern_a, st).bias(finer(-0.5)), n = nv.mul(select(nv.y.lessThan(0), float(-1), float(1))), col = grey(t.rgb, 0.25, vec3(1.75, 0.98, 0.72)), f = c.y.mul(0.22).mul(frost); return sways(surface({ colour: vec4(mix(col, SNOW, f), t.a.sub(0.42).div(max(fwidth(t.a), 0.02)).add(0.5).clamp(0, 1)), normal: n, wrap: 0.25, through: col.mul(0.5), ao: c.x, air, small: true }, { ...both, alphaTest: 0.5 }), 0.06); };
  const materialOf = (k, part, K) => {
    const key = part || `${K.sheet}${K.red ? ' red' : ''}`; return mats[key] ??= part === 'wood' ? twig() : part === 'leaf' ? leaf(false) : K.flat ? leaf(true) : K.grass ? grass(K.sheet) : K.sheet === 'fern' ? fern()
      : still(hard(V, [K.sheet, K.sheet], K.red ? [1, 1.30, 0.62, 0.58] : TINTS[K.sheet] ?? [0.75, 1.12, 0.96, 0.88], { nv, st, c, tone, frost, glass: K.glass, stick: K.sheet === 'stick', at }));
  };
  const lists = {}, every = [];
  for (const [k, K] of Object.entries(KINDS)) lists[k] = { ...K, batches: [0, 1, 2, 3].map((L) => (K.parts ?? ['']).map((part) => { const b = new Batch(scene, geometryOf(made[`${k}.${part}${L}`]), materialOf(k, part, K), { room: K.room[L], name: 'winter dressing', small: stage.webgpu && part !== '' }); if (K.casts && part !== 'leaf' && L > 0) { b.mesh.castShadow = true; b.mesh.layers.enable(SHADOW_LAYER); } every.push(b); return b; })) };

  // --- what stands where: 16 m squares, made when first needed ------------------------------------
  const squares = new Map(), own = new Map(), key = (a, b) => (a + 4096) * 16384 + b + 4096, W = { d: 0, half: 0, level: 0 }, Y = { d: 0 }; let near = [];
  { const P = atlas.laid; if (P) for (let o = 0; o < P.length; o += 7) if (P[o + 6] >= STONES) { const k = key(Math.floor(P[o] / SQUARE), Math.floor(P[o + 1] / SQUARE)); if (!own.has(k)) own.set(k, []); own.get(k).push(o); } }
  const put = (list, kind, x, z, y, yaw, scale, tone) => {
    const sx = x - ground.ox, sz = z - ground.oz, h = y < -900 ? ground.height(sx, sz) + (y + 999) : y, m = new THREE.Matrix4().compose(new THREE.Vector3(sx, h, sz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3().setScalar(scale));
    list.push({ kind, x: sx, z: sz, y: h, matrix: m, t: { a: 0, b: 0, mix: 0, wide: 1, scale, y: h }, tint: new THREE.Vector3(tone, 0, 0), foot: h, bare: 0, phase: x * 1.7 % 6.28, lx: 0, lz: 0, ox: 0, oz: 0, stir: 0.3, stirred: 0.3, wet: 0, fire: 0, ball: new THREE.Sphere(new THREE.Vector3(sx, h + scale, sz), 2.6 * scale) });
    if (kind === 'post') put(list, 'lantern', x + Math.cos(yaw) * HANG[0], z - Math.sin(yaw) * HANG[0], h + HANG[1], yaw, 1, tone);
  };
  // What grows by itself, away from The Overlook's own: bushes and dead grass along the edges of the woods.
  const wild = (list, a, b) => {
    const r = chance(a, b, 57), x0 = a * SQUARE, z0 = b * SQUARE; if (atlas.region(x0 + 8, z0 + 8, 0) < 0.6 || atlas.region(x0 + 8, z0 + 8, 1) > 0.3) return; const V0 = V.layout.portrait?.eye; if (V0 && Math.hypot(x0 + 8 - V0[0], z0 + 8 - V0[2]) < 48) return; const q = atlas.into(x0 + 8, z0 + 8, { x: 0, z: 0, deep: 0 }); if (Math.abs(q.x) < 136 && Math.abs(q.z) < 136) return;
    const m = atlas.onMountain(x0 + 8, z0 + 8), steep = (x, z) => Math.hypot(atlas.coarse(x + 4, z) - atlas.coarse(x - 4, z), atlas.coarse(x, z + 4) - atlas.coarse(x, z - 4)) / 8, woods = atlas.cover(x0 + 8, z0 + 8, 0), edge = 1 - Math.abs(woods - 0.45) * 1.6, free = (x, z, d) => atlas.way(x, z, Y).d > d && atlas.water(x, z, W).d > W.half + 1.5 && steep(x, z) < 0.6; if (m && m.up > 0.45) return;
    for (let n = Math.floor(r() * 2.6 * Math.max(0, edge) + r() * 0.5); n > 0; n--) { const x = x0 + r() * SQUARE, z = z0 + r() * SQUARE; if (free(x, z, 3.2)) put(list, `bush_${'abc'[Math.floor(r() * 3)]}`, x, z, -999.03, r() * 6.283, 0.75 + r() * 0.75, r()); }
    for (let n = r() < 0.55 ? 1 + Math.floor(r() * 2) : 0; n > 0; n--) { const cx = x0 + r() * SQUARE, cz = z0 + r() * SQUARE; for (let k = 2 + Math.floor(r() * 5); k > 0; k--) { const x = cx + (r() - 0.5) * 4, z = cz + (r() - 0.5) * 4; if (free(x, z, 1.8)) put(list, r() < 0.7 ? 'tussock' : 'tuft', x, z, -999.02, r() * 6.283, 0.55 + r() * 0.9, r()); } }
    if (r() < woods * 0.5) { const x = x0 + r() * SQUARE, z = z0 + r() * SQUARE; if (free(x, z, 2)) put(list, `stick${Math.floor(r() * 3)}`, x, z, -999.0, r() * 6.283, 0.62 + r() * 0.6, r()); }
  };
  const square = (a, b) => {
    const k = key(a, b); let list = squares.get(k); if (list) return list; list = []; const P = atlas.laid;
    for (const o of own.get(k) ?? []) put(list, LAID[P[o + 6]], P[o], P[o + 1], P[o + 2], P[o + 3], P[o + 4], P[o + 5]);
    wild(list, a, b); squares.set(k, list); return list;
  };
  // Ground that has just arrived is finer than what things were set down on before.
  ground.on('tile', (t) => { for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) squares.delete(key(t.i * 8 + a, t.j * 8 + b)); });
  ground.on('shift', () => { squares.clear(); near = []; });
  return {
    lists, get near() { return near; },
    pick(x, z) {
      near = []; const wx = x + ground.ox, wz = z + ground.oz, more = detail.now.reach, R = 150 * more; if (atlas.region(wx, wz, 0) < 0.02 && !own.size) return; const ca = Math.floor(wx / SQUARE), cb = Math.floor(wz / SQUARE), n = Math.ceil(R / SQUARE);
      for (let b = cb - n; b <= cb + n; b++) for (let a = ca - n; a <= ca + n; a++) { if (Math.hypot((a + 0.5) * SQUARE - wx, (b + 0.5) * SQUARE - wz) > R + 12) continue; for (const p of square(a, b)) { const d = Math.hypot(p.x - x, p.z - z), s = KINDS[p.kind].steps, L = s.findIndex((k) => d < k * more); if (L < 0) continue; p.level = L; near.push(p); } }
      if (squares.size > 2600) { for (const k of squares.keys()) { squares.delete(k); if (squares.size < 1800) break; } }
    },
    show(frustum) { for (const b of every) b.start(); for (const p of near) if (frustum.intersectsSphere(p.ball)) lists[p.kind].batches[p.level].forEach((b, i) => { if (!i || p.y < 150) b.add(p); });      // leaves hang on through the winter in the valley, not on the heights
      for (const b of every) b.done(); },
    // What of it stands in the way.
    posts(x, z, out) { for (const p of near) { const K = KINDS[p.kind]; if (K.wide && Math.abs(p.x - x) < 26 && Math.abs(p.z - z) < 26) out.push({ x: p.x, z: p.z, r: K.wide * p.t.scale, y0: p.y - 1, y1: p.y + K.high * p.t.scale, of: p }); } },
  };
}
