// The ground you see, from your feet to the far ridges, and the stones on it.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, texture, dFdx, dFdy, pow, min, dot, positionWorld, cameraPosition, length, sin, positionGeometry, vec2, vec3, vec4, float, int, normalize, mix, smoothstep, clamp, max, step, varying, select, property, floor, exp2, abs, modelWorldMatrix } from 'three/tsl';
import { surface, bump, groundLight, groundHeight, airLight, placed, lens, onWindow, onMap, onPeak, inReach, finer } from './light.js';
import { buildMassifs, dive } from './massif.js';
import { bend, lies } from './bend.js';
import { SHADOW_LAYER } from './shadows.js';
import { detail } from '../engine/detail.js';
import { coldStone } from './dressing.js';

// One sheet of squares around the eye, half a metre across at your feet and
// twice as wide with every ring, out to four kilometres. It is cut into eight
// slices so that those behind you cost nothing.
const HALF = 32, RINGS = 9, SLICES = 8;
function rings() {
  const pos = [], slices = Array.from({ length: SLICES + 1 }, () => []), side = HALF * 2 + 1;
  for (let L = 0; L < RINGS; L++) {
    const from = pos.length / 3; for (let j = -HALF; j <= HALF; j++) for (let i = -HALF; i <= HALF; i++) pos.push(i, L, j);
    for (let j = 0; j < HALF * 2; j++) for (let i = 0; i < HALF * 2; i++) {
      const x = i - HALF + 0.5, z = j - HALF + 0.5; if (L && Math.abs(x) < 14 && Math.abs(z) < 14) continue;
      const a = from + j * side + i, s = !L && Math.hypot(x, z) < 9 ? SLICES : Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * SLICES), t = slices[s];      // the middle is always drawn
      if ((i + j) & 1) t.push(a, a + side, a + 1, a + 1, a + side, a + side + 1); else t.push(a, a + side, a + side + 1, a, a + side + 1, a + 1);
    }
  }
  const p = new THREE.Float32BufferAttribute(pos, 3); return slices.map((s) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', p); g.setIndex(s); return g; });
}

// Maps with mountains carry six more grounds in the same sheets, the scans of The
// Overlook; this is the one of bare rock. See tools/maps/sheets.mjs.
export const ROCK = 10;
// What the ground looks like at a place. The powers use it as well, for ground
// they have broken or folded up. A piece that has been cut out of a hill asks for
// what its own place looked like, and gives what it remembers of it: `given` holds
// the normal, the slope and ground dots, where it is now, and how near that is.
export function groundSkin(V, ground, P, given = null) {
  const { ground_c, ground_n } = V.tex, m = ground.maps, here = onWindow(P), near = given ? given.near : inReach(P).toVar('landNear'), peak = m.ridge ? onPeak(P).toVar('landPeak') : null;

  // Fine slopes close by, the coarse map's farther off.
  const s = given ? given.slope : texture(m.slope, here), wide = texture(m.lie, onMap(P)), crest = peak ? texture(m.ridge, peak.xy) : null, coarse = peak ? mix(vec2(wide.r, wide.g), vec2(crest.r, crest.g), peak.z) : vec2(wide.r, wide.g);
  const flat = given ? given.normal.xz : mix(coarse, vec2(s.r, s.g), near).mul(2).sub(1), base = given ? given.normal : vec3(flat.x, float(1).sub(flat.dot(flat)).max(peak ? 0.0004 : 0.05).sqrt(), flat.y);
  const lie = varying(texture(m.cover, onMap(P)).level(0));

  // Five scanned grounds, the last of them cobbles. Each point shows the two that belong there most,
  // and the taller one (pebble over mud, leaf over grass) wins at the seam.
  // The colour is worked out first and leaves the rest here for the lighting.
  const pick = { n: property('vec4', 'landDetail'), wet: property('float', 'landWet'), lean: property('vec3', 'landLean'), sun: property('vec3', 'landSun'), open: property('float', 'landOpen') };
  const colour = Fn(() => {
    const g = (given ? given.ground : texture(m.ground, here)).toVar(), edge = g.r.sub(0.5).mul(8), uv = P.xz.sub(flat.mul(P.y).mul(0.6)).mul(213 / 512), crag = peak ? float(0) : lie.a.mul(smoothstep(0.94, 0.78, base.y));
    const pebble = max(smoothstep(-0.20, 0.16, edge).oneMinus(), crag.mul(0.92)), mud = smoothstep(-0.15, 0.05, edge).mul(smoothstep(0.15, 0.75, edge).oneMinus()).mul(0.95);
    const litter = g.g.mul(1.5).mul(pebble.oneMinus()), grass = float(0.55).add(g.b.mul(0.25)).mul(pebble.oneMinus());
    // Trodden earth, with leaves blown into the ruts.
    const worn = s.a.div(0.8).min(1).toVar(), laid = smoothstep(0.80, 0.99, s.a), swept = texture(ground_c, P.xz.mul(53 / 512)).depth(int(3)).a, trodden = smoothstep(0.25, 0.62, worn.add(swept.sub(0.5).mul(0.35)));
    const a = float(grass.mul(trodden.oneMinus())).toVar(), ia = int(0).toVar(), b = float(mix(litter, swept.mul(0.9).add(0.12), trodden)).toVar(), ib = int(1).toVar();
    const consider = (w, i) => {
      const w0 = float(w).toVar(), first = w0.greaterThan(a), low = select(first, a, w0).toVar(), lowI = select(first, ia, int(i)).toVar();
      a.assign(select(first, w0, a)); ia.assign(select(first, int(i), ia));
      const second = low.greaterThan(b); b.assign(select(second, low, b)); ib.assign(select(second, lowI, ib));
    };
    const swap = b.greaterThan(a), ta = select(swap, b, a).toVar(), ti = select(swap, ib, ia).toVar();
    b.assign(select(swap, a, b)); ib.assign(select(swap, ia, ib)); a.assign(ta); ia.assign(ti);
    consider(max(mud, trodden.mul(0.78)), 2); consider(pebble, 3); consider(laid.mul(1.12), 4);
    const A = texture(ground_c, uv).depth(ia).bias(finer(-0.5)).toVar(), B = texture(ground_c, uv).depth(ib).bias(finer(-0.5)).toVar();
    const ha = A.a.mul(0.45).add(a), hb = B.a.mul(0.45).add(b), t = clamp(hb.sub(ha).div(0.2).mul(0.5).add(0.5)).toVar();
    // A few steps off, the scans blur into one flat tone. The same ground, read
    // seven times as large and again forty times, keeps its grain at any distance.
    // These are laid on at a slant, so that a cliff does not smear them.
    const off = length((given ? given.at : P).sub(cameraPosition)).toVar(), main = select(t.greaterThan(0.5), ib, ia).toVar(), slant = P.xz.add(vec2(0.71, 0.53).mul(P.y)).mul(213 / 512), wide1 = texture(ground_c, slant.mul(0.143)).depth(main).toVar(), wide2 = texture(ground_c, slant.mul(0.0247).add(0.31)).depth(main).toVar();
    const w1 = smoothstep(9, 46, off).mul(0.62).toVar(), w2 = smoothstep(55, 190, off).mul(0.55).toVar();
    for (const [X, i] of [[A, ia], [B, ib]]) { X.assign(vec4(mix(mix(X.rgb, wide1.rgb, w1.mul(select(i.equal(main), 1, 0.4))), wide2.rgb, w2.mul(select(i.equal(main), 1, 0.4))), X.a)); }
    const n = texture(ground_n, uv).depth(main).toVar();
    const tint = (i) => select(i.equal(int(0)), mix(vec3(0.46, 0.68, 0.60), vec3(1.0, 1.03, 0.84), smoothstep(0.25, 0.8, g.b)), select(i.equal(int(1)), vec3(1.05, 0.80, 0.56), select(i.equal(int(4)), vec3(1.02, 0.90, 0.76), mix(vec3(0.72, 0.64, 0.56), vec3(1.02, 0.94, 0.88), crag))));
    const c = mix(A.rgb.mul(tint(ia)), B.rgb.mul(tint(ib)), t).toVar(), green = a.mul(select(ia.equal(int(0)), 1, 0)).add(b.mul(select(ib.equal(int(0)), 1, 0))).clamp(0, 1), tufts = wide1.a.mul(0.55).add(wide2.a.mul(0.45));
    const gold = smoothstep(0.05, 0.75, sin(P.x.mul(0.6504).add(sin(P.z.mul(0.2454)).mul(1.3))).mul(sin(P.z.mul(0.5031).add(sin(P.x.mul(0.1841)).mul(1.6))))).mul(g.b.mul(0.8).add(0.3));
    c.assign(mix(c, c.mul(mix(vec3(1.15, 0.80, 0.50), mix(vec3(2.25, 1.52, 0.95), vec3(3.3, 1.95, 0.85), gold.mul(0.8)), smoothstep(0.30, 0.72, tufts))), green.mul(smoothstep(12, 60, off)))); const wet = smoothstep(0.06, -0.10, edge).toVar();
    c.mulAssign(wet.mul(0.5).oneMinus());
    // Farther off: meadow, the floor of the woods, or bare rock.
    const red = lie.b, woods = mix(mix(vec3(0.30, 0.185, 0.055), vec3(0.27, 0.12, 0.04), smoothstep(0.35, 0.6, red)), vec3(0.20, 0.07, 0.035), smoothstep(0.6, 0.85, red)).mul(0.62);
    const afar = mix(mix(mix(vec3(0.075, 0.120, 0.028), vec3(0.185, 0.205, 0.050), lie.g), woods, smoothstep(0.25, 0.8, lie.r).mul(0.48)), vec3(0.27, 0.24, 0.215), crag);
    pick.n.assign(mix(vec4(0.5, 0.5, 0.8, 1), n, near)); pick.wet.assign(wet.mul(near));
    if (!peak) return vec4(mix(afar.mul(wide2.a.mul(1.5).add(0.25)), c, near), 1);

    // Mountains are rock wherever they are steep or have been cut open.
    const all = mix(afar.mul(wide2.a.mul(1.5).add(0.25)), c, near).toVar(), nn = pick.n.xy.mul(2).sub(1).mul(0.9), gx = dFdx(P).toVar(), gy = dFdy(P).toVar(); pick.lean.assign(vec3(nn.x, 0, nn.y.negate()));
    const cut = smoothstep(0.985, 1, mix(given ? g.a : crest.b.mul(peak.z), g.a, near)).toVar(), steep = max(lie.a, peak.z).mul(smoothstep(0.90, 0.74, base.y.add(wide1.a.sub(0.5).mul(0.10)))).mul(given ? given.natural : 1), stone = max(cut, steep).toVar();
    If(stone.greaterThan(0.004), () => {
      const q = rock(V, P, base, gx, gy, off, cut); all.assign(mix(all, q.colour, stone)); pick.lean.assign(mix(pick.lean, q.lean, stone)); pick.n.assign(mix(pick.n, vec4(0.5, 0.5, q.rough, 1), stone)); pick.wet.mulAssign(stone.oneMinus());
    });
    if (V.country?.pall) If(wide.a.greaterThan(0.01), () => {
      const q = V.country.pall.skin(V, { uv, wide: wide1.a, far: wide2.a, g: given ? vec4(0) : g, P, near, worn, off }), t = smoothstep(0.25, 0.75, wide.a.add(swept.sub(0.5).mul(0.35))).mul(stone.mul(0.7).oneMinus()).toVar(), w = q.wet.mul(t).toVar(); all.assign(mix(all, q.colour, t)); pick.wet.assign(max(pick.wet.mul(t.oneMinus()), w)); pick.lean.assign(mix(pick.lean, q.lean, t.mul(q.earth)).mul(w.oneMinus())); pick.n.assign(mix(pick.n, vec4(0.5, 0.5, 0.02, 1), w));
    });
    return vec4(all, 1);
  });
  const winter = V.country && m.lie ? wide.b.toVar('landWinter') : null; if (winter) {
    // Where it is winter the ground is the other country's. Over the border both lie side by side.
    const both = Fn(() => {
      const all = vec4(0, 0, 0, 1).toVar(); pick.sun.assign(vec3(1)); pick.open.assign(1); pick.n.assign(vec4(0.5, 0.5, 0.9, 1)); pick.wet.assign(0); pick.lean.assign(vec3(0));
      If(winter.lessThan(0.996), () => { all.assign(colour()); });
      If(winter.greaterThan(0.004), () => {
        const g = given ? given.ground : texture(m.ground, here), edge = mix(float(4), g.r.sub(0.5).mul(8), near).toVar(), bare = crest && !given ? mix(crest.b.mul(peak.z), g.a, near) : g.a.mul(near), cut = smoothstep(0.985, 1, bare).toVar();
        const open = crest && ground.massifs.sky ? texture(ground.massifs.sky, peak.xy).rg.toVar() : null, q = V.country.skin(V, { P, base, worn: s.a.div(0.8).min(1).mul(near), edge, shade: g.a.mul(near).mul(cut.oneMinus()), w: winter, cut, natural: given ? given.natural : float(1), off: length((given ? given.at : P).sub(cameraPosition)).toVar(), pick, known: crest ? open ? vec4(crest.b.div(0.667).min(1), peak.z.mul(smoothstep(0, 0.02, open.r)), open) : vec4(crest.b.div(0.667).min(1), peak.z, 1, 0) : null });
        const t = smoothstep(0.30, 0.62, winter).toVar(); all.assign(vec4(mix(all.rgb, q.colour, t), 1)); pick.lean.assign(mix(pick.lean, q.normal.sub(base), t)); pick.n.assign(mix(pick.n, vec4(0.5, 0.5, q.rough, 1), t)); pick.sun.assign(mix(vec3(1), pick.sun, t)); pick.open.assign(mix(float(1), pick.open, t)); pick.wet.assign(mix(pick.wet, smoothstep(0.35, -0.10, edge).mul(near), t));
      }); return all;
    }); const c = both(); return { colour: c, normal: normalize(base.add(pick.lean)), base, wet: pick.wet, rough: pick.n.z.mul(0.55).add(0.1), sunny: pick.sun, open: pick.open, hill: crest && !given ? vec2(crest.a, peak.z.mul(smoothstep(4, 24, peak.w))) : undefined };
  }
  const c = colour(), nn = pick.n.xy.mul(2).sub(1).mul(0.9); return { colour: c, normal: normalize(base.add(peak ? pick.lean : vec3(nn.x, 0, nn.y.negate()))), base, wet: pick.wet, rough: pick.n.z.mul(0.55).add(0.1) };
}
// Bare rock, looked at from whichever two sides show it best, so that nothing is
// smeared down a wall. Where the third side takes over, it counts for nothing.
function rock(V, P, N, gx, gy, off, cut) {
  const { ground_c, ground_n } = V.tex, n = abs(N).toVar(), x = int(0), y = int(1), z = int(2), from = (v, k) => select(k.equal(y), v.xz, vec2(select(k.equal(x), v.z, v.x), v.y.negate())), back = (s, k) => select(k.equal(y), vec3(s.x, 0, s.y.negate()), select(k.equal(x), vec3(0, s.y, s.x), vec3(s.x, s.y, 0)));
  const a = select(n.y.greaterThanEqual(max(n.x, n.z)), y, select(n.x.greaterThan(n.z), x, z)).toVar(), b = select(a.equal(y), select(n.x.greaterThan(n.z), x, z), select(a.equal(x), select(n.y.greaterThan(n.z), y, z), select(n.y.greaterThan(n.x), y, x))).toVar();
  const size = (k) => select(k.equal(y), n.y, select(k.equal(x), n.x, n.z)), least = min(n.x, min(n.y, n.z)), wa = size(a).sub(least), wb = size(b).sub(least), t = pow(wb.div(wa.add(wb).max(1e-3)).mul(2), 3).mul(0.5).toVar();
  const at = (T, k, by) => texture(T, from(P, k).mul(by)).depth(int(ROCK)).grad(from(gx, k).mul(by), from(gy, k).mul(by)), NEAR = 109 / 512, WIDE = 17 / 512, FAR = 3 / 512, ONCE = Math.PI * 2 / 512;      // all of it repeats after 512 m, so that nothing jumps when the map slides
  const c = mix(at(ground_c, a, NEAR), at(ground_c, b, NEAR), t).toVar(), na = at(ground_n, a, NEAR).toVar(), nb = at(ground_n, b, NEAR).toVar(), w = at(ground_c, a, WIDE).toVar(), f = at(ground_c, a, FAR).toVar(), grey = vec3(0.3, 0.5, 0.2), MEAN = 0.254;
  // Broad light and dark, and layers that lie nearly level through the whole mountain.
  const broad = dot(w.rgb, grey).div(MEAN).mul(dot(f.rgb, grey).div(MEAN)), layer = sin(P.y.mul(0.55).add(sin(P.x.mul(ONCE * 2)).add(sin(P.z.mul(ONCE))).mul(2.3)).add(w.a.mul(2.2))).mul(0.5).add(0.5);
  const tone = mix(vec3(0.80, 0.98, 1.0), vec3(1.02, 1.05, 0.92), layer).mul(mix(float(0.86), float(1.12), layer)).mul(broad.mul(0.55).add(0.45)), lean = mix(back(na.xy.mul(2).sub(1), a), back(nb.xy.mul(2).sub(1), b), t).mul(0.95);
  return { colour: c.rgb.mul(tone).mul(mix(na.a, nb.a, t).mul(0.6).add(0.4)).mul(mix(float(1), float(1.16), cut)), lean: lean.mul(smoothstep(260, 40, off).mul(0.75).add(0.25)), rough: mix(na.b, nb.b, t) };
}

export function buildLand(stage, V, ground) {
  const P = positionWorld, { colour, normal, base, wet, rough, sunny, open, hill } = groundSkin(V, ground, P);
  const paint = () => surface({ colour, normal, smooth: base, light: groundLight(P), farShade: true, gloss: wet.mul(0.9), rough, sky: V.tex.sky, ...(sunny ? { sunny, open, hill } : {}) }), mat = paint(), mountains = ground.massifs ? buildMassifs(stage, ground, paint) : null;
  // Rings step from one size to the next without a crack: toward a ring's rim
  // every other corner slides onto its neighbour.
  mat.positionNode = placed(Fn(() => {
    const g = positionGeometry.xz, cell = exp2(positionGeometry.y).mul(0.5), middle = floor(lens.eye.xz.div(cell.mul(2))).mul(cell).mul(2), p = middle.add(g.mul(cell)).toVar(), d = abs(p.sub(lens.eye.xz));
    p.subAssign(g.mod(2).mul(cell).mul(smoothstep(0.80, 0.93, max(d.x, d.y).div(cell.mul(HALF)))));
    p.assign(lies(p)); const y = groundHeight(vec3(p.x, 0, p.y)); return vec3(p.x, mountains ? y.sub(dive(p, onPeak(vec3(p.x, 0, p.y)), cell)) : y, p.y);
  })());

  const plots = rings().map((g) => { const o = new THREE.Mesh(g, mat); o.receiveShadow = true; o.castShadow = false; o.frustumCulled = false; o.matrixAutoUpdate = false; o.layers.enable(2); o.renderOrder = 4; o.name = 'ground'; stage.scene.add(o); return o; });
  const fwd = new THREE.Vector3();
  return {
    plots, mountains, height: ground.height, edge: ground.edge, litter: ground.litter, meadow: ground.meadow, canopy: ground.canopy, worn: ground.worn, get ox() { return ground.ox; }, get oz() { return ground.oz; },
    // How much of a place is bare rock: on a mountain wherever it is steep or has been cut, and there nothing grows.
    crag: (x, z) => {
      const { atlas } = ground, X = x + ground.ox, Z = z + ground.oz, c = atlas.cover(X, Z, 3), high = mountains && atlas.peak(X, Z) !== null; if (c <= 0.02 && !high) return 0;
      const l = Math.hypot(ground.height(x + 1, z) - ground.height(x - 1, z), ground.height(x, z + 1) - ground.height(x, z - 1)), own = c > 0.02 ? c * Math.min(1, l * 0.9) : 0; return high ? Math.min(1, Math.max(own, (l - 1) / 0.7, ground.earth?.bareAt(X, Z) ?? 0)) * 1.12 : own;
    },
    winter: (x, z) => ground.atlas.region(x + ground.ox, z + ground.oz, 0), pall: (x, z) => ground.atlas.region(x + ground.ox, z + ground.oz, 1),
    level: (() => { const W = { d: 0, half: 0, level: 0, drop: 0 }; return (x, z) => ground.atlas.water(x + ground.ox, z + ground.oz, W).level; })(),
    show(camera) {
      mountains?.show(camera); camera.getWorldDirection(fwd); const flat = Math.hypot(fwd.x, fwd.z), yaw = Math.atan2(fwd.x, fwd.z), half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) / Math.max(flat, 0.3) + Math.PI / SLICES + 0.12;
      plots.forEach((o, i) => { const d = Math.abs(((yaw - (i + 0.5) / SLICES * 2 * Math.PI) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); o.visible = i === SLICES || d < half || flat < 0.55; });
    },
  };
}

// Stones are joined up by neighbourhood: one draw call for each 16 m square.
const CELL = 16, NEAR = [9, 22, 48];
export function buildStones(stage, V, ground) {
  const cells = new Map(), group = new THREE.Group(); group.name = 'stones'; stage.scene.add(group);
  const uv = varying(attribute('uv', 'vec2')), n0 = attribute('norm', 'vec4'), N = normalize(varying(modelWorldMatrix.mul(vec4(n0.xyz, 0)).xyz)), layer = int(varying(step(0.5, n0.w)).add(0.5));
  const c = texture(V.tex.rock_c, uv).bias(finer(-0.5)).depth(layer), d = texture(V.tex.rock_n, uv).depth(layer), P = positionWorld, edge = varying(texture(ground.maps.ground, onWindow(P)).level(0).r.sub(0.5).mul(8)), up = varying(P.y.sub(groundHeight(P)));
  // Wet near the stream's edge and close to the water, dry above.
  const wet = smoothstep(0.35, -0.1, edge).mul(smoothstep(0.62, 0.40, up.add(smoothstep(0.6, -0.4, edge).oneMinus().mul(0.45)))), under = smoothstep(-0.15, -0.6, edge).mul(smoothstep(0.5, 0.3, up));
  const grey = c.rgb.dot(vec3(0.33, 0.45, 0.22));
  const stone = mix(vec3(grey).mul(vec3(1.26, 1.01, 0.82)), c.rgb, 0.45).mul(1.95).mul(wet.mul(0.5).oneMinus());
  const mat = surface({ colour: vec4(stone, 1), normal: bump(N, uv, d.xy, float(1.1)), smooth: N, gloss: wet.mul(1.0).add(0.12), rough: mix(d.z, 0.22, wet), sky: V.tex.sky, open: mix(1, 0.4, under), air: airLight(P) });
  const place = (cell) => { for (const o of [cell.mesh, cell.plain]) { o.matrix.makeTranslation(cell.wx - ground.ox, 0, cell.wz - ground.oz); o.matrixWorldNeedsUpdate = true; } };
  // Those of the winter country are another rock, under snow. A square of stones is all of one or all of the other.
  const cold = V.coldRocks ? coldStone(V, stage.country) : null, isCold = (s) => !!cold && s.kind >= V.coldRocks;
  let waiting = 0;

  ground.on('tile', (t) => {
    const mine = []; for (const s of t.stones) { const a = Math.floor(s.x / CELL), b = Math.floor(s.z / CELL), k = (a * 65536 + b) * 2 + (isCold(s) ? 1 : 0); let cell = cells.get(k); if (!cell) { cells.set(k, cell = { wx: a * CELL, wz: b * CELL, stones: [], levels: [], level: -1 }); mine.push(k); } cell.stones.push(s); }
    for (const k of mine) {
      const cell = cells.get(k); cell.cx = cell.stones.reduce((a, s) => a + s.x, 0) / cell.stones.length; cell.cz = cell.stones.reduce((a, s) => a + s.z, 0) / cell.stones.length; cell.cy = cell.stones[0].y;
      // The mirror and the shadows get a plainer copy; the detail would be lost there.
      const own = k & 1 ? cold : mat; cell.big = Math.max(1, ...cell.stones.map((s) => s.scale)); cell.mesh = new THREE.Mesh(new THREE.BufferGeometry(), own); cell.plain = new THREE.Mesh(new THREE.BufferGeometry(), own); cell.mesh.receiveShadow = cell.plain.castShadow = cell.plain.receiveShadow = true;
      for (const o of [cell.mesh, cell.plain]) { o.matrixAutoUpdate = false; o.visible = false; group.add(o); } cell.plain.layers.set(SHADOW_LAYER); place(cell);
    }
    t.cells = mine;
  });
  ground.on('drop', (t) => { for (const k of t.cells ?? []) { const c = cells.get(k); c.gone = true; group.remove(c.mesh, c.plain); for (const g of c.levels) g?.dispose?.(); cells.delete(k); } });
  ground.on('shift', () => { for (const c of cells.values()) place(c); });

  const fetch = (cell, L, rank) => {
    if (cell.levels[L]) return cell.levels[L] === true ? null : cell.levels[L];
    cell.levels[L] = true; waiting++;
    ground.crew.ask({ stones: cell.stones, level: L, x: cell.wx, z: cell.wz }, rank).then(({ stones: q }) => {
      waiting--; if (cell.gone) return; const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(q.pos, 3)); g.setAttribute('norm', new THREE.BufferAttribute(q.nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(q.uv, 2)); if (q.dye) g.setAttribute('dye', new THREE.BufferAttribute(q.dye, 4, true)); g.setIndex(new THREE.BufferAttribute(q.idx, 1)); g.computeBoundingSphere(); cell.levels[L] = g; cell.level = -1; api.stale = true;
    });
    return null;
  };
  // How far a stone reaches from its middle.
  const reach = V.rocks.map((r) => { let m = 0; const { p } = r[3]; for (let i = 0; i < p.length; i += 3) m = Math.max(m, Math.hypot(p[i], p[i + 2])); return m * 0.85; });
  const api = {
    mat, matOf: (kind) => (V.coldRocks && kind >= V.coldRocks ? cold : mat), size: (s) => reach[s.kind] * s.scale, group, cells, stale: false, get busy() { return waiting > 0; },
    pick(x, z) {
      this.stale = false; const more = detail.now.reach;
      for (const c of cells.values()) {
        const m = bend.moved(c.cx - ground.ox, c.cz - ground.oz), d = Math.max(0, Math.hypot(c.cx - ground.ox - x - bend.fx * m, c.cz - ground.oz - z - bend.fz * m) - CELL * 0.45), L = NEAR.findIndex((n) => d < n * more), lv = L < 0 ? 3 : L;
        if (d > 95 * more * c.big) { c.mesh.visible = c.plain.visible = false; continue; }
        const g = fetch(c, lv, d), rough = Math.max(2, lv), h = d < 32 * more ? fetch(c, rough, d + 5) : null; if (g) { c.mesh.geometry = g; c.shown = true; } if (h) { c.plain.geometry = h; c.shaded = true; }
        c.mesh.visible = !!c.shown; c.plain.visible = !!c.shaded && d < 30 * more; if (d < 26) c.plain.layers.enable(2); else c.plain.layers.disable(2);
      }
    },
  };
  return api;
}
