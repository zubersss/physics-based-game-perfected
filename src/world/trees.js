// Trees and shrubs. Up close: scanned wood with thousands of leaf twigs on it.
// Farther off: a picture of the same tree, all drawn in one go.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, texture, userData, positionWorld, positionGeometry, vec2, vec3, vec4, float, int, normalize, cross, dot, mix, smoothstep, clamp, max, varying, modelWorldMatrix, step, select, floor, cameraPosition, atan, sin, cos, abs, fract, uniform, positionLocal, uniformArray, length,
} from 'three/tsl';
import { surface, bump, flip, day, placed, airLight, lens, finer, groundHeight, inReach, hazeNode } from './light.js';
import { bend, closed } from './bend.js';
import { detail } from '../engine/detail.js';
import { buildWoodland, WINTER_STEPS } from './woodland.js';
import { KINDS, SHARE, GROW, row, place, turned, woodShape, crowns, Batch, swayed, air, leafLeft, chanceOf } from './crowd.js';

const NEARBY = 46, far = uniform(NEARBY), STEPS = { maple: [13, 34, 44], spread: [14, 34, 46], shrub: [7, 14, 26], shrub2: [7, 14, 26], ...WINTER_STEPS };
// gold, orange, red, green
const TINT = [[1.55, 0.98, 0.42], [1.50, 0.98, 0.36], [1.25, 0.72, 0.28], [1.02, 1.0, 0.42]];

// Trees that share a slope turn together: here a stand still bright gold, there
// one gone to copper, and no two in it quite alike. Brightness, then greenness.
const budding = ([b, g], much) => [b * (1 - 0.52 * much), g * (1 + 1.55 * much)];      // new leaves near the gates of Rookhold
const grove = (x, z, u, v) => { const n = 0.5 + 0.5 * Math.sin(x * 0.0231 + 1.7 * Math.sin(z * 0.0127)) * Math.sin(z * 0.0193 + 1.4 * Math.sin(x * 0.0151) + 2.1), k = n * 0.55 + v * 0.45; return [0.70 + u * 0.26 + k * 0.12, 0.72 + k * 0.32]; };

const puff = [0, 0, 0], fr = new THREE.Frustum(), pv = new THREE.Matrix4();

export function buildTrees(stage, V, ground, wind) {
  air.time = wind.time; air.was = wind.was;
  const { leaves_c, leaves_n, wood_c, wood_n, far_c, far_n } = V.tex, info = V.layout.info;
  const world = turned, inWorld = place;

  // --- wood: five scanned barks in one sheet stack, moss on the damp side ---
  const n4 = attribute('norm', 'vec4'), sad = stage.country?.pall, pack1 = varying(vec4(attribute('uv', 'vec2'), sad ? vec2(row.stir.z, row.stir.w.add(step(row.leafy.z, -0.5).mul(4))) : row.stir.zw)), pack2 = varying(vec4(n4.w, float(attribute('layer', 'uvec4').x), row.hue.w, row.live.w)), uv = pack1.xy, N0 = varying(world(n4.xyz)), shade = pack2.x, layer = int(pack2.y.add(0.5));      // packed: a phone passes on sixteen at most
  // Ridges weather to a pale lilac grey, furrows stay deep and warm.
  const barkPaint = (c) => { const l = c.dot(vec3(0.33, 0.5, 0.17)); return mix(c.mul(vec3(1.16, 0.98, 0.86)), vec3(l).mul(vec3(2.05, 1.80, 1.72)), smoothstep(0.05, 0.22, l).mul(0.8)); };
  const bark = texture(wood_c, uv).depth(layer), rel = texture(wood_n, uv).depth(layer), moss = texture(wood_c, positionWorld.xz.add(positionWorld.y).mul(461 / 512)).depth(int(5));
  // Up close the scan's own bark is too coarse for a big trunk, so a tiling
  // bark is laid over it from the side and the front.
  const pl = varying(positionGeometry.mul(row.live.x).div(1.3)), nl = normalize(varying(n4.xyz)), sideOn = smoothstep(0.35, 0.65, nl.x.mul(nl.x).div(nl.x.mul(nl.x).add(nl.z.mul(nl.z)).max(0.001)));
  const bz = pl.zy.mul(vec2(1, -1)), bx = pl.xy.mul(vec2(1, -1)), six = int(6);
  const tile = mix(texture(wood_c, bx).depth(six).bias(finer(-0.5)), texture(wood_c, bz).depth(six).bias(finer(-0.5)), sideOn), tn = mix(texture(wood_n, bx).depth(six), texture(wood_n, bz).depth(six), sideOn).xy.mul(2).sub(1);
  const Nw = normalize(N0), foot = pack2.z, up = positionWorld.y.sub(foot);
  // Moss climbs from the foot, thickest where rain runs and in the bark's furrows.
  const run = texture(wood_n, vec2(atan(Nw.x, Nw.z).mul(0.32), up.mul(0.11)).add(pack2.w)).depth(six).x;
  const mossy = smoothstep(0.42, 0.74, Nw.y.mul(0.35).add(smoothstep(6.5, 0.2, up).mul(0.62)).add(rel.x.sub(0.5).mul(0.35)).add(run.sub(0.5).mul(1.5)).add(-0.03));
  const lifeless = sad ? step(2, pack1.w) : null, living = mix(barkPaint(mix(bark.rgb, tile.rgb.mul(bark.rgb.dot(vec3(0.33)).mul(3.2).add(0.55)), 0.75)), moss.rgb.mul(vec3(1.95, 1.55, 0.55))  , mossy.mul(0.85)), woodColour = sad ? mix(living, sad.wood(living), lifeless) : living;
  const charred = sad ? pack1.w.sub(lifeless.mul(4)) : pack1.w, damp = pack1.z, ember = smoothstep(0.15, 0.5, charred).mul(smoothstep(1, 0.6, charred)).mul(smoothstep(0.62, 0.95, run.mul(0.75).add(rel.x.mul(0.62)).add(sin(up.mul(5).sub(wind.time.mul(3)).add(run.mul(9))).mul(0.10))));
  const woodMat = surface({ colour: vec4(woodColour.mul(mix(vec3(1), vec3(0.10, 0.085, 0.08), smoothstep(0.1, 0.6, charred))).mul(damp.mul(0.38).oneMinus()), 1), glow: vec3(5, 1.3, 0.2).mul(ember), gloss: damp.mul(0.5), rough: float(0.35), normal: normalize(bump(Nw, uv, rel.xy, float(0.6)).add(mix(varying(world(vec3(1, 0, 0))), varying(world(vec3(0, 0, 1))), sideOn).mul(tn.x.mul(0.9))).add(vec3(0, tn.y.mul(0.9), 0))), smooth: Nw, ao: shade.mul(0.75).add(0.55), air: airLight(inWorld(positionGeometry)) });
  const stood = inWorld(woodShape()).toVar(); woodMat.positionNode = placed(swayed(stood), swayed(stood, false)); woodMat.foot = () => inWorld(vec3(0));

  // --- leaves: each card is a twig picture; its shape follows the crown ---
  const card = attribute('card', 'vec4'), grow = attribute('grow', 'vec4'), face = attribute('face', 'vec4'), round = attribute('round', 'vec4');
  // Seen edge-on a spray of leaves is only a streak, so each rolls about its own
  // twig toward the eye, and shrinks away at the turn where it would flip over.
  const at = inWorld(card.xyz), toEye = normalize(cameraPosition.sub(at)), stalk = world(grow.xyz).toVar(), flat = world(face.xyz).toVar(), seen = dot(flat, toEye).toVar();
  const open2 = normalize(toEye.sub(stalk.mul(dot(toEye, stalk))).add(flat.mul(0.02))), front = normalize(mix(flat, open2.mul(select(seen.lessThan(0), float(-1), float(1))), 0.72)).toVar(), side = cross(stalk, front).toVar();
  const size = card.w.mul(row.live.y).mul(row.live.x).mul(0.84).mul(smoothstep(0.015, 0.15, abs(seen))).mul(leafLeft(card.xyz, chanceOf(face.w, round.w))), q = positionGeometry.xy;
  const second = step(round.w, row.leafy.z), col = mix(row.leafy.x, row.leafy.y, second), line = step(0.5, face.w);
  const luv = varying(vec2(col.add(0.5).add(q.x).div(4), line.add(1).sub(q.y).div(2)));
  const leaf = texture(leaves_c, luv).bias(finer(-0.7)), lrel = texture(leaves_n, luv);
  const roundW = normalize(varying(world(round.xyz))), flatW = normalize(varying(front));
  const ln = normalize(mix(roundW, flip(flatW), 0.28)), own4 = varying(vec4(fract(face.w.mul(7.3).add(round.w.mul(3.1))), grow.w.max(0), row.stir.w.mul(2.0).sub(chanceOf(round.w, face.w).mul(1.35)), row.stir.z)), dab = own4.x, open = own4.y;      // packed, as above
  const tint = varying(row.hue.xyz).mul(dab.mul(0.42).add(0.79));
  // Fire runs through a crown leaf by leaf: a bright edge, then black, then gone.
  const alight = own4.z, black = smoothstep(0.18, 0.5, alight), burning = smoothstep(0.01, 0.07, alight).mul(smoothstep(0.24, 0.12, alight));
  const lc = leaf.rgb.mul(tint).mul(mix(vec3(1), vec3(0.09, 0.07, 0.06), black)).mul(own4.w.mul(0.3).oneMinus());
  const kind = lc.mul(1.35).add(0.95);                         // light bounced leaf to leaf takes on their colour
  const leafMat = surface({ colour: vec4(lc, leaf.a), normal: ln, wrap: 0.2, own: open.mul(0.62).add(0.38), through: lc.mul(lc.add(0.4)).mul(2.6), ao: lrel.z.mul(0.5).add(0.5), open: open.mul(0.85).add(0.55).mul(kind), glow: vec3(1.9, 0.36, 0.03).mul(burning), air: airLight(at), small: true }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  // Each twig nods on its stalk, faster and wider as the wind gets up.
  const nod = (t, stir) => { const p = face.w.mul(37).add(round.w.mul(19)).add(row.live.w); return sin(t.mul(3.1).add(p)).mul(0.05).add(sin(t.mul(9.3).add(p.mul(1.7))).mul(stir).mul(0.12)).add(sin(t.mul(17).add(p.mul(2.3))).mul(stir.mul(stir)).mul(0.07)); };
  const twig = (t, stir) => { const n = nod(t, stir); return at.add(side.mul(q.x.mul(size))).add(stalk.add(front.mul(n)).add(side.mul(n.mul(0.6))).mul(q.y.mul(size))); };
  leafMat.positionNode = placed(swayed(twig(wind.time, row.stir.x)), swayed(twig(wind.was, row.stir.y), false)); leafMat.foot = () => inWorld(vec3(0));

  // Trees near the eye: one list for each kind and detail. The mirror has its
  // own, plainer ones, for the few trees whose picture would not do.
  const { scene } = stage, crown = crowns(V), lists = {};
  for (const k of KINDS) {
    const bare = [0, 1, 2, 3].map((L) => { const g = V.shape(`${k}${L}`); return { attributes: g.attributes, index: g.index }; });
    const set = (L, layer, room) => [new Batch(scene, bare[L], woodMat, { layer, room, name: 'wood' }), new Batch(scene, crown[k], leafMat, { layer, room, share: Math.round(crown[k].all * SHARE[L]), grow: GROW[L], name: 'leaves', order: 1, small: stage.webgpu })];
    lists[k] = { eye: [0, 1, 2, 3].map((L) => set(L, 0, 64 + 64 * L)), mirror: set(2, 2, 16) };
  }
  // (the winter country's trees are added to these lists further down)
  const gather = () => Object.values(lists).flatMap((l) => [...l.eye.flat(), ...l.mirror]);

  // Trees come and go with the ground they stand on.
  const byTile = new Map(), marks = new Map(), extra = []; let plants = [], close = [];             // marks: what became of broken trees; extra: the parts lying about
  const nameOf = (p) => `${p.t.x.toFixed(1)},${p.t.z.toFixed(1)}`;
  const make = (t) => {
    const x = t.x - ground.ox, z = t.z - ground.oz, lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-Math.cos(t.to ?? 0), 0, -Math.sin(t.to ?? 0)), t.tilt ?? 0);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, t.y, z), lean.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw)), new THREE.Vector3().setScalar(t.scale));
    const r = (k) => { const v = Math.sin((t.x * 1.7 + t.z * 3.1) * k + k) * 43758.5453; return v - Math.floor(v); };
    const cold = t.tone !== undefined, base = TINT[t.a], [b, g] = cold ? [t.tone, 0] : t.fresh ? budding(grove(t.x, t.z, r(1.3), r(2.1)), t.fresh) : grove(t.x, t.z, r(1.3), r(2.1)), tint = cold ? new THREE.Vector3(t.tone, 0, t.hill) : new THREE.Vector3(base[0] * b, base[1] * b * g, base[2] * b);      // of a winter tree: its tone, how much of its snow has gone, and whether it stands on a mountain
    const I = info[t.kind], dead = t.dead ?? 0, ball = new THREE.Sphere(new THREE.Vector3(0, I.height * 0.55, 0).applyMatrix4(m), Math.hypot(I.reach, I.height * 0.5) * 1.05 * t.scale);
    return { t, x, y: t.y, z, tint, bright: b, green: g, matrix: m, ball, picture: cold || t.kind === 'maple' || t.kind === 'spread', near: false, mirror: false, level: 3, bare: dead, dead, wet: 0, fire: 0, phase: r(3.7) * 6.283, lx: 0, lz: 0, ox: 0, oz: 0, vx: 0, vz: 0, stir: 0.2, stirred: 0.2, stiff: 5 + 60 / (I.height * t.scale + 3) };
  };
  const relist = () => { plants = [...byTile.values()].flat(); woods.stale = true; };
  ground.on('tile', (t) => { byTile.set(t, t.plants.map((q) => { const p = make(q), was = marks.get(nameOf(p)); if (was) Object.assign(p, was); return p; })); relist(); });
  ground.on('drop', (t) => { byTile.delete(t); relist(); });
  ground.on('shift', (dx, dz) => { for (const p of plants) { p.x -= dx; p.z -= dz; p.matrix.elements[12] -= dx; p.matrix.elements[14] -= dz; p.ball.center.x -= dx; p.ball.center.z -= dz; } for (const p of extra) p.shift(dx, dz); woods.stale = true; });

  // --- pictures: every tree farther off, and the woods to the horizon ----------
  // Past the fine ground the same woods go on in wider and wider squares, one
  // larger picture for each.
  const WOODS = [{ cell: 11.5, from: 186, to: 430 }, { cell: 23, from: 415, to: 960 }, { cell: 50, from: 930, to: 2300 }, { cell: 112, from: 2230, to: 5200 }], ROOM = 13000, COLS = 8;
  const data = new Float32Array(ROOM * COLS), buffer = new THREE.InstancedInterleavedBuffer(data, COLS), fg = new THREE.InstancedBufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); fg.setAttribute('at', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); fg.setAttribute('look', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  const two = V.woodland ? new Float32Array(ROOM * COLS) : null, buffer2 = two && new THREE.InstancedInterleavedBuffer(two, COLS), fg2 = two && new THREE.InstancedBufferGeometry(); if (two) { fg2.setAttribute('position', fg.attributes.position); fg2.setIndex(fg.index); fg2.setAttribute('at', new THREE.InterleavedBufferAttribute(buffer2, 4, 0)); fg2.setAttribute('look', new THREE.InterleavedBufferAttribute(buffer2, 4, 4)); fg2.instanceCount = 0; }      // the winter country's own
  const three = sad ? new Float32Array(ROOM * COLS) : null, buffer3 = three && new THREE.InstancedInterleavedBuffer(three, COLS), fg3 = three && new THREE.InstancedBufferGeometry(); if (three) { fg3.setAttribute('position', fg.attributes.position); fg3.setIndex(fg.index); fg3.setAttribute('at', new THREE.InterleavedBufferAttribute(buffer3, 4, 0)); fg3.setAttribute('look', new THREE.InterleavedBufferAttribute(buffer3, 4, 4)); fg3.instanceCount = 0; }      // and the dead ones of the Pall
  const blocks = new Map(), ball = new THREE.Sphere(), wide = new THREE.PerspectiveCamera(), last = [1e9, 0, 9, 9];
  // One square block of far woods: rows measured from its own corner.
  const block = (w, L, i, j) => {
    const key = `${L},${i},${j}`; let b = blocks.get(key); if (b) return b;
    const rows = [], cold = [], ash = [], n = 8, { atlas } = ground, W = { d: 0, half: 0, level: 0 }, S = n * w.cell; let top = -1e9, low = 1e9;
    const grown = V.woodland ? Math.max(1, w.cell / 11.5) ** 0.5 : Math.max(1, w.cell / 11.5) ** 0.92;      // one stands for several, and is drawn larger for it; on the large map, where they stand on the skyline, not by so much
    // Far off the winter woods are painted groves, each of some thirty trees.
    const grove1 = (t) => { const size = 24 * (0.85 + t.tone * 0.35), y = atlas.coarse(t.x, t.z) - size * 0.104; top = Math.max(top, y + size); low = Math.min(low, y); cold.push(t.x - i * S, y, t.z - j * S, size, 5 + Math.floor(t.tone * 2.99) + (L + 1) * 8, Math.floor(t.yaw / 6.2832 * 3.99), t.tone, 0); }, level = (t) => Math.max(Math.abs(atlas.coarse(t.x + 25, t.z) - atlas.coarse(t.x - 25, t.z)), Math.abs(atlas.coarse(t.x, t.z + 25) - atlas.coarse(t.x, t.z - 25))) < 11;
    const far1 = (t, grow) => { const size = info[t.kind].span * t.scale * grow, y = atlas.coarse(t.x, t.z); top = Math.max(top, y + size); low = Math.min(low, y); cold.push(t.x - i * S, y, t.z - j * S, size, woodland.code(t.kind) + (L + 1) * 8, t.yaw, t.tone, t.hill * 2); };
    // Those that were planted: each of them while they can be told apart, and then one for several.
    if (woodland) { const one = w.cell < 30 ? 1 : w.cell < 60 ? 9 : 40; atlas.plantedIn(i * S, j * S, (i + 1) * S, (j + 1) * S, (t, sure, k) => { if (k % one === 0 && (sure || atlas.water(t.x, t.z, W).d > W.half + 2.5)) far1(t, one ** 0.32); }); }
    const warm = (t, grow) => { const k = t.kind === 'spread' ? 1 : 0, size = info[t.kind].span * t.scale * grow, y = atlas.coarse(t.x, t.z) - 0.02 * size, v = Math.abs(Math.sin(t.x * 7.7 + t.z) * 91.7) % 1, q = grove(t.x, t.z, v, v * 7 % 1); top = Math.max(top, y + size); low = Math.min(low, y); if (t.dead) { ash.push(t.x - i * S, y, t.z - j * S, size, k * 4 + (L + 1) * 8, t.yaw, v, 0); return; } rows.push(t.x - i * S, y, t.z - j * S, size, k * 4 + t.a + (L + 1) * 8, t.yaw, ...(t.fresh ? budding(q, t.fresh) : q)); };
    if (atlas.lone) { const one = w.cell < 30 ? 1 : w.cell < 60 ? 4 : 20; atlas.loneIn(i * S, j * S, (i + 1) * S, (j + 1) * S, (t, k) => { if (k % one === 0) (t.tone !== undefined ? far1 : warm)(t, one ** 0.3); }); }
    for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) {
      const t = atlas.tree(i * n + p, j * n + q, w.cell, L + 40); if (!t || (atlas.home && Math.max(Math.abs(t.x), Math.abs(t.z)) < 124)) continue; if (w.cell < 30 && atlas.water(t.x, t.z, W).d < W.half + 2.5) continue;
      if (t.tone !== undefined) { if (w.cell > 40 && !t.hill && level(t)) grove1(t); else far1(t, grown); continue; }
      const k = t.kind === 'spread' ? 1 : 0, size = info[t.kind].span * t.scale * grown, y = atlas.coarse(t.x, t.z) - 0.02 * size, v = Math.abs(Math.sin(t.x * 7.7 + t.z) * 91.7) % 1; top = Math.max(top, y + size); low = Math.min(low, y);
      if (t.dead) { ash.push(t.x - i * n * w.cell, y, t.z - j * n * w.cell, size, k * 4 + (L + 1) * 8, t.yaw, v, 0); continue; }
      rows.push(t.x - i * n * w.cell, y, t.z - j * n * w.cell, size, k * 4 + t.a + (L + 1) * 8, t.yaw, ...grove(t.x, t.z, v, v * 7 % 1));
    }
    blocks.set(key, b = { rows: new Float32Array(rows), cold: new Float32Array(cold), ash: new Float32Array(ash), y: (top + low) / 2, h: Math.max(0, top - low) }); if (blocks.size > 5000) for (const old of blocks.keys()) { blocks.delete(old); if (blocks.size < 4200) break; }
    return b;
  };
  const woods = {
    stale: true,
    fill(camera, yaw, pitch) {
      const { x, z } = camera.position; if (!this.stale && Math.hypot(x - last[0], z - last[1]) < 5 && Math.abs(yaw - last[2]) < 0.12 && Math.abs(pitch - last[3]) < 0.15) return;
      this.stale = false; last[0] = x; last[1] = z; last[2] = yaw; last[3] = pitch; let n = 0, n2 = 0, n3 = 0;
      wide.copy(camera, false); wide.clearViewOffset(); wide.fov = Math.min(120, camera.fov + 16); wide.far = 9000; wide.updateProjectionMatrix(); wide.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse), camera.coordinateSystem);
      // The nearest first: what stands in front hides the rest before any work goes into it.
      const near = []; for (const p of plants) { if (!p.picture || p.gone) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < 200 && fr.intersectsSphere(p.ball)) near.push([d, p]); }
      for (const [, p] of near.sort((a, b) => a[0] - b[0])) {
        if (p.t.tone !== undefined) { if (n2 >= ROOM) continue; const o = n2++ * COLS; two[o] = p.x; two[o + 1] = p.y; two[o + 2] = p.z; two[o + 3] = info[p.t.kind].span * p.t.scale; two[o + 4] = woodland.code(p.t.kind); two[o + 5] = p.t.yaw; two[o + 6] = p.t.tone; two[o + 7] = p.tint.y + p.t.hill * 2; continue; }
        if (p.dead) { if (n3 >= ROOM) continue; const o = n3++ * COLS, v = Math.abs(Math.sin(p.t.x * 7.7 + p.t.z) * 91.7) % 1; three[o] = p.x; three[o + 1] = p.y; three[o + 2] = p.z; three[o + 3] = info[p.t.kind].span * p.t.scale; three[o + 4] = p.t.kind === 'spread' ? 4 : 0; three[o + 5] = p.t.yaw; three[o + 6] = v; three[o + 7] = 0; continue; }
        if (n >= ROOM) continue;
        // Near ones are drawn in full for the eye; only the stream mirrors their picture.
        const o = n++ * COLS; data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z; data[o + 3] = info[p.t.kind].span * p.t.scale; data[o + 4] = (p.t.kind === 'spread' ? 4 : 0) + p.t.a; data[o + 5] = p.t.yaw; data[o + 6] = p.bright; data[o + 7] = p.green;
      }
      const seen = []; WOODS.forEach((w, L) => {
        const S = w.cell * 8, wx = x + ground.ox, wz = z + ground.oz, R = Math.ceil(w.to / S), ci = Math.floor(wx / S), cj = Math.floor(wz / S);
        for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
          const mx = (i + 0.5) * S - wx, mz = (j + 0.5) * S - wz, d = Math.hypot(mx, mz); if (d > w.to + S * 0.7 || d < w.from - S * 0.72) continue;
          ball.center.set(mx + x, camera.position.y, mz + z); ball.radius = S * 0.72 + 60; if (!fr.intersectsSphere(ball) && Math.abs(pitch) < 0.5) continue;
          const b = block(w, L, i, j); ball.center.y = b.y; ball.radius = S * 0.72 + b.h * 0.5; if (!(b.rows.length || b.cold.length || b.ash.length) || !fr.intersectsSphere(ball)) continue;
          seen.push([d, b, i * S - ground.ox, j * S - ground.oz]);
        }
      });
      for (const [, b, ax, az] of seen.sort((a, b) => a[0] - b[0])) {
        const add = (rows, data, n) => { const m = Math.min(ROOM - n, rows.length / COLS); if (m <= 0) return n; data.set(m * COLS < rows.length ? rows.subarray(0, m * COLS) : rows, n * COLS); for (let k = n * COLS, e = k + m * COLS; k < e; k += COLS) { data[k] += ax; data[k + 2] += az; } return n + m; };
        n = add(b.rows, data, n); if (two) n2 = add(b.cold, two, n2); if (three) n3 = add(b.ash, three, n3);
      }
      fg.instanceCount = this.count = n; buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * COLS); buffer.needsUpdate = true; if (two) { fg2.instanceCount = this.count2 = n2; buffer2.clearUpdateRanges(); buffer2.addUpdateRange(0, n2 * COLS); buffer2.needsUpdate = true; } if (three) { fg3.instanceCount = this.count3 = n3; buffer3.clearUpdateRanges(); buffer3.addUpdateRange(0, n3 * COLS); buffer3.needsUpdate = true; }
    },
  };
  const A = attribute('at', 'vec4'), K = attribute('look', 'vec4'), eye = lens.eye;               // the real eye, also while the reflection is drawn
  const code = K.x, band = floor(code.div(8)), kindOf = floor(code.mod(8).div(4)), leaf4 = code.mod(4), bands = uniformArray([new THREE.Vector2(NEARBY, 196), ...WOODS.map((w) => new THREE.Vector2(w.from, w.to))], 'vec2'), tones = uniformArray(TINT.map((c) => new THREE.Vector3(...c)), 'vec3');
  const to = eye.sub(A.xyz), away0 = length(eye.xz.sub(closed(A.xz))), dir = normalize(vec2(to.x, to.z)), turn = atan(dir.x, dir.y).sub(K.y), view = floor(turn.div(Math.PI / 2).add(4.5)).mod(4);
  // Each band of woods grows out of the ground as the one before it ends.
  const span = bands.element(int(band)), wake = smoothstep(span.x, span.x.mul(1.05), away0).mul(smoothstep(span.y, span.y.mul(0.955), away0)), mirrored = step(0.05, length(cameraPosition.sub(eye)));
  const own = mix(step(far, away0), step(13, away0), mirrored).mul(smoothstep(span.y, span.y.mul(0.955), away0)), Aw = A.w.mul(select(band.lessThan(0.5), own, wake));
  const cell = kindOf.mul(16).add(leaf4.mul(4)).add(view).add(0.5), cx = floor(cell.mod(8)), cy = floor(cell.div(8));
  // Seen from above a picture leans back to face the eye, about the middle of its crown.
  const steep = clamp(to.y.div(length(to)).max(0).mul(0.92).sub(0.06), 0, 0.86).toVar(), lean = vec3(dir.x.negate().mul(steep), steep.mul(steep).oneMinus().sqrt(), dir.y.negate().mul(steep)), lifted = (y) => vec3(0, 0.5, 0).add(lean.mul(y.sub(0.5)));
  const right = vec3(dir.y, 0, dir.x.negate()), fq = positionGeometry.xy;
  const fuv = varying(vec2(cx.add(fq.x.mul(0.98)).add(0.5).div(8), cy.add(1).sub(fq.y.mul(0.98).add(0.005)).div(4)));
  const pic = texture(far_c, fuv).bias(finer(-0.8)), pn = texture(far_n, fuv).bias(finer(-0.8)), nxz = pn.xy.mul(2).sub(1), yaw = varying(K.y);
  const nx = nxz.x, nz = nxz.y.negate(), c0 = cos(yaw), s0 = sin(yaw);
  const fn = normalize(vec3(nx.mul(c0).add(nz.mul(s0)), float(1).sub(nxz.dot(nxz)).max(0.02).sqrt(), nz.mul(c0).sub(nx.mul(s0))));
  const hueOf = varying(tones.element(int(leaf4)).mul(K.z).mul(vec3(1, K.w, 1))), leafy = dot(pic.rgb, vec3(0.5, 0.45, 0.05)), fraw = pic.rgb.mul(hueOf).mul(smoothstep(0.06, 0.55, leafy).mul(0.85).add(0.45)), away = varying(smoothstep(260, 1800, away0));
  const fc = mix(fraw, vec3(dot(fraw, vec3(0.35, 0.5, 0.15))).mul(vec3(1.12, 0.98, 0.90)), away.mul(0.45));   // colour thins with distance
  const farMat = surface({ colour: vec4(fc, pic.a), normal: fn, wrap: 0.05, own: smoothstep(0.02, 0.95, pn.z).mul(0.80).add(0.20), through: fc.mul(fc.add(0.4)).mul(0.62).mul(pn.z.mul(0.7).add(0.45)), open: pn.z.mul(0.78).add(0.36).mul(fc.mul(1.6).add(0.75)), air: airLight(A.xyz.add(vec3(0, fq.y.mul(A.w), 0))), small: true, far: true }, { side: THREE.DoubleSide, alphaTest: 0.45 });
  const swing = (t) => sin(t.mul(1.1).add(A.x.mul(0.31)).add(A.z.mul(0.23))).mul(0.006).add(0.008).mul(wind.speed).mul(fq.y.mul(fq.y)).mul(Aw) , stands = (t, sunk = 0) => A.xyz.add(right.mul(fq.x.mul(Aw).add(swing(t)))).add(lifted(sunk ? fq.y.sub(sunk) : fq.y).mul(Aw));
  farMat.positionNode = placed(stands(wind.time), stands(wind.was)); farMat.foot = () => A.xyz;
  const pictures = new THREE.Mesh(fg, farMat); pictures.frustumCulled = false; pictures.matrixAutoUpdate = false; pictures.renderOrder = 5; pictures.name = 'far trees'; pictures.layers.enable(2); stage.scene.add(pictures);
  // Past the baked shade each of them still darkens the ground it stands on,
  // to the side the sun leaves it. One soft ragged patch each.
  const lean2 = day.toSun.xz.negate().div(day.toSun.y.max(0.3)).mul(0.42), flatQ = vec2(fq.x.mul(2), fq.y.mul(2).sub(1)), under = A.xz.add(lean2.mul(Aw)).add(flatQ.mul(Aw.mul(0.46))), spread2 = varying(vec4(flatQ, A.x.mul(0.37).add(A.z.mul(0.61)), inReach(vec3(under.x, 0, under.y)).oneMinus().mul(smoothstep(1500, 700, away0)).mul(1)));
  const shading = (much) => { const shadeMat = new THREE.NodeMaterial(); shadeMat.transparent = true; shadeMat.depthWrite = false; shadeMat.lights = false; shadeMat.fog = false; shadeMat.side = THREE.DoubleSide; shadeMat.premultipliedAlpha = true; shadeMat.blending = THREE.CustomBlending; shadeMat.blendSrc = THREE.OneFactor; shadeMat.blendDst = THREE.OneMinusSrcAlphaFactor; shadeMat.colorNode = vec4(0, 0, 0, 1);
  shadeMat.outputNode = Fn(() => { const p = spread2.xy, r = length(p), rag = sin(p.x.mul(5.3).add(spread2.z)).mul(sin(p.y.mul(6.1).sub(spread2.z.mul(1.7)))).mul(0.20).add(sin(p.x.mul(13).add(p.y.mul(9)).add(spread2.z)).mul(0.07)); return vec4(0, 0, 0, smoothstep(0.95, 0.35, r.add(rag)).mul(much).mul(spread2.w).mul(varying(hazeNode().a).oneMinus())); })();
  shadeMat.positionNode = placed(vec3(under.x, groundHeight(vec3(under.x, 0, under.y)).add(Aw.mul(0.03)).add(0.15), under.y)); shadeMat.polygonOffset = true; shadeMat.polygonOffsetFactor = -2; shadeMat.polygonOffsetUnits = -8; return shadeMat; };
  const shades = new THREE.Mesh(fg, shading(0.58)); shades.frustumCulled = false; shades.matrixAutoUpdate = false; shades.renderOrder = 1; shades.name = 'far shade'; stage.scene.add(shades);
  // The winter country's trees: the same lists, with their own shapes and pictures.
  const woodland = V.woodland ? buildWoodland(stage, V, wind, { A, K, dir, right, lifted, Aw, stands }) : null; if (woodland) { Object.assign(lists, woodland.lists); for (const [mat, order, name, layer] of [[woodland.farMat, 5, 'far winter trees', 2], [shading(0.2), 1, 'far winter shade']]) { const m = new THREE.Mesh(fg2, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; m.name = name; if (layer) m.layers.enable(layer); stage.scene.add(m); } }
  if (three) {
    // The dead ones: wood alone, from a picture of their own (tools/maps/bare.py).
    const u3 = varying(vec2(view.add(0.5).add(fq.x.mul(0.98)).div(4), kindOf.add(1).sub(fq.y.mul(0.98).add(0.005)).div(2))), p3 = texture(V.tex.bare, u3).bias(finer(-0.5)), l3 = p3.xy.mul(2).sub(1), n3 = normalize(vec3(l3.x.mul(c0).sub(l3.y.mul(s0)), float(1).sub(l3.dot(l3)).max(0.02).sqrt(), l3.y.mul(c0).negate().sub(l3.x.mul(s0)))), grain = sin(fq.x.mul(211).add(K.z.mul(40))).mul(sin(fq.y.mul(173))).mul(0.10);
    const w3 = mix(vec3(0.034, 0.028, 0.029), vec3(0.145, 0.122, 0.116), smoothstep(0.30, 1.0, p3.z.mul(varying(K.z.mul(0.35).add(0.75))).add(grain))), m3 = surface({ colour: vec4(w3, p3.w), normal: n3, wrap: 0.1, open: p3.z, air: airLight(A.xyz.add(vec3(0, fq.y.mul(A.w), 0))), small: true, far: true }, { side: THREE.DoubleSide, alphaTest: 0.45 }); m3.positionNode = farMat.positionNode; m3.foot = () => A.xyz;
    for (const [mat, order, name, layer] of [[m3, 5, 'far dead trees', 2], [shading(0.16), 1, 'far dead shade']]) { const m = new THREE.Mesh(fg3, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; m.name = name; if (layer) m.layers.enable(layer); stage.scene.add(m); }
  }
  const every = gather();

  return {
    pictures, crown, woods, woodland, near: every.map((b) => b.mesh), get plants() { return plants; }, get close() { return close; }, extra, all: () => (extra.length ? [...plants, ...extra] : plants),
    // Remembers what has become of a tree, so that it is still so when you come back.
    mark(p) { marks.set(nameOf(p), { cut: p.cut, gone: p.gone, hidden: p.hidden, bare: p.bare, fire: p.fire }); woods.stale = true; }, unmark(p) { marks.delete(nameOf(p)); woods.stale = true; },
    // Which trees are near enough to be real, and how finely. Runs when the eye
    // has moved a step or so.
    pick(x, z) {
      close = []; const more = detail.now.reach, FAR = NEARBY * more;
      // Whole squares of ground out of reach are passed over, unless the land is folded.
      const some = [extra]; for (const [t, list] of byTile) { const out = !bend.focus && Math.max(Math.abs(t.i * 128 + 64 - ground.ox - x), Math.abs(t.j * 128 + 64 - ground.oz - z)) > 80 + FAR; if (!out || list.near) some.push(list); list.near = !out; }
      for (const list of some) for (const p of list) {
        const m = bend.moved(p.x, p.z), dx = p.x - x - bend.fx * m, dz = p.z - z - bend.fz * m, reach = p.picture ? FAR : 40 * more; if (dx > reach || dx < -reach || dz > reach || dz < -reach) { p.near = p.mirror = false; continue; }
        const d = Math.sqrt(dx * dx + dz * dz); p.near = d < reach; p.mirror = d < (p.picture ? 13 : 9); if (!p.near || p.hidden) continue;
        const L = STEPS[p.t.kind].findIndex((s) => d < s * more); p.level = L < 0 ? 3 : L; close.push(p);
      }
    },
    // More or less of everything, see detail.js. A crown close by has as many leaves as the step allows, and the more there are the smaller each.
    fit(now) { far.value = NEARBY * now.reach; bands.array[0].x = far.value; for (const k of KINDS) { const b = lists[k].eye[0][1]; b.geometry.setDrawRange(0, Math.round(crown[k].all * now.crowns) * 6); b.grow = GROW[0] * Math.sqrt(SHARE[0] / now.crowns); } },
    // Every near tree is a spring in the wind: slow and heavy when tall.
    blow(dt) {
      let most = 0;
      for (const p of close) {
        const h = Math.min(dt, 1 / 30) * (wind.pace?.(p.x, p.z) ?? 1); if (p.lies) { p.stirred = p.stir; continue; }
        wind.at(p.x, p.z, puff, p.y > -1e8 ? 3 : 0); const v = Math.hypot(puff[0], puff[2]), f = 0.028 + v * 0.0075, tx = puff[0] * f, tz = puff[2] * f; p.ox = p.lx; p.oz = p.lz; p.stirred = p.stir;
        p.vx += ((tx - p.lx) * p.stiff - p.vx * 1.5) * h; p.vz += ((tz - p.lz) * p.stiff - p.vz * 1.5) * h; p.lx = Math.max(-5, Math.min(5, p.lx + p.vx * h)); p.lz = Math.max(-5, Math.min(5, p.lz + p.vz * h)); p.stir += (Math.min(1.6, v * 0.14) - p.stir) * Math.min(1, h * 5); most = Math.max(most, Math.abs(p.lx - p.ox) + Math.abs(p.lz - p.oz));
      }
      return most;
    },
    // Lists the near trees in view. Runs every frame: a few dozen rows.
    show(camera, frustum, yaw, pitch) {
      woods.fill(camera, yaw, pitch);
      for (const b of every) b.start();
      for (const p of close) {
        if (frustum.intersectsSphere(p.ball)) for (const b of lists[p.t.kind].eye[p.level]) if (!(p.dead && p.bare >= 1 && b.mesh.name === 'leaves')) b.add(p);
        if (p.mirror) for (const b of lists[p.t.kind].mirror) b.add(p);
      }
      for (const b of every) b.done();
    },
  };
}
