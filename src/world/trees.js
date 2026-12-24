// Trees and shrubs. Up close: scanned wood with thousands of leaf twigs on it.
// Past `FAR` metres: a picture of the same tree, all drawn in one go.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, texture, userData, positionWorld, positionGeometry, vec2, vec3, vec4, float, int, normalize, cross, dot, mix, smoothstep, clamp, max, varying, modelWorldMatrix, step, select, floor, cameraPosition, atan, sin, cos, abs, fract, uniform, positionLocal,
} from 'three/tsl';
import { surface, bump, flip, day, placed, airLight } from './light.js';

const FAR = 46, STEPS = { maple: [13, 34, 44], spread: [14, 34, 46], shrub: [7, 14, 26], shrub2: [7, 14, 26] };
const SHARE = [0.68, 0.42, 0.27, 0.18], GROW = [0.9, 1.1, 1.36, 1.65];
// gold, orange, red, green
const TINT = [[1.55, 0.98, 0.42], [1.50, 0.98, 0.36], [1.25, 0.72, 0.28], [1.02, 1.0, 0.42]];

export function buildTrees(stage, V) {
  const { leaves_c, leaves_n, wood_c, wood_n, far_c, far_n } = V.tex, info = V.layout.info;
  const world = (v) => normalize(modelWorldMatrix.mul(vec4(v, 0)).xyz);

  // --- wood: five scanned barks in one sheet stack, moss on the damp side ---
  const uv = varying(attribute('uv', 'vec2')), n4 = attribute('norm', 'vec4'), N0 = varying(world(n4.xyz)), shade = varying(n4.w), layer = int(varying(float(attribute('layer', 'uvec4').x)).add(0.5));
  const bark = texture(wood_c, uv).depth(layer), rel = texture(wood_n, uv).depth(layer), moss = texture(wood_c, positionWorld.xz.add(positionWorld.y).mul(0.9)).depth(int(5));
  // Up close the scan's own bark is too coarse for a big trunk, so a tiling
  // bark is laid over it from the side and the front.
  const pl = varying(positionGeometry.mul(userData('size', 'float')).div(1.3)), nl = normalize(varying(n4.xyz)), sideOn = smoothstep(0.35, 0.65, nl.x.mul(nl.x).div(nl.x.mul(nl.x).add(nl.z.mul(nl.z)).max(0.001)));
  const bz = pl.zy.mul(vec2(1, -1)), bx = pl.xy.mul(vec2(1, -1)), six = int(6);
  const tile = mix(texture(wood_c, bx).depth(six).bias(-0.5), texture(wood_c, bz).depth(six).bias(-0.5), sideOn), tn = mix(texture(wood_n, bx).depth(six), texture(wood_n, bz).depth(six), sideOn).xy.mul(2).sub(1);
  const Nw = normalize(N0), foot = userData('foot', 'float'), up = positionWorld.y.sub(foot);
  const mossy = smoothstep(0.36, 0.72, Nw.y.mul(0.45).add(smoothstep(3.6, 0.4, up).mul(0.55)).add(rel.x.sub(0.5).mul(0.5)).add(dot(Nw, day.toSun).mul(-0.12)));
  const woodColour = mix(mix(bark.rgb, tile.rgb.mul(bark.rgb.dot(vec3(0.33)).mul(3.2).add(0.55)), 0.75).mul(vec3(1.22, 1.10, 1.02)), moss.rgb.mul(vec3(1.5, 1.15, 0.6)), mossy.mul(0.8));
  const woodMat = surface({ colour: vec4(woodColour, 1), normal: normalize(bump(Nw, uv, rel.xy, float(0.6)).add(world(vec3(sideOn.oneMinus(), 0, sideOn)).mul(tn.x.mul(0.9))).add(vec3(0, tn.y.mul(0.9), 0))), smooth: Nw, ao: shade.mul(0.75).add(0.55), air: airLight(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz) });
  const wide = userData('wide', 'float');
  woodMat.positionNode = placed(positionGeometry.add(n4.xyz.mul(wide.mul(smoothstep(3.4, 0.6, positionGeometry.y)))));

  // --- leaves: each card is a twig picture; its shape follows the crown ---
  const card = attribute('card', 'vec4'), grow = attribute('grow', 'vec4'), face = attribute('face', 'vec4'), round = attribute('round', 'vec4');
  // A card seen edge-on is a smear, so it shrinks away as it turns.
  const at = modelWorldMatrix.mul(vec4(card.xyz, 1)).xyz, facing = abs(dot(world(face.xyz), normalize(cameraPosition.sub(at))));
  const size = card.w.mul(userData('grow', 'float')).mul(smoothstep(0.05, 0.42, facing)), q = positionGeometry.xy, side = cross(grow.xyz, face.xyz);
  const second = step(round.w, userData('mix', 'float')), col = mix(userData('a', 'float'), userData('b', 'float'), second), row = step(0.5, face.w);
  const luv = varying(vec2(col.add(0.5).add(q.x).div(4), row.add(1).sub(q.y).div(2)));
  const leaf = texture(leaves_c, luv).bias(-0.7), lrel = texture(leaves_n, luv);
  const roundW = normalize(varying(world(round.xyz))), flatW = normalize(varying(world(face.xyz)));
  const ln = normalize(mix(roundW, flip(flatW), 0.28)), dab = varying(fract(face.w.mul(7.3).add(round.w.mul(3.1)))), open = varying(smoothstep(0.03, 0.30, grow.w));
  const tint = userData('tint', 'vec3').mul(dab.mul(0.42).add(0.79));
  const lc = leaf.rgb.mul(tint);
  const kind = lc.mul(1.35).add(0.95);                         // light bounced leaf to leaf takes on their colour
  const leafMat = surface({ colour: vec4(lc, leaf.a), normal: ln, wrap: 0.25, through: lc.mul(lc.add(0.4)).mul(2.6), ao: lrel.z.mul(0.5).add(0.5), open: open.mul(0.60).add(0.80).mul(kind), air: airLight(modelWorldMatrix.mul(vec4(card.xyz, 1)).xyz) }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  leafMat.positionNode = placed(card.xyz.add(side.mul(q.x.mul(size))).add(grow.xyz.mul(q.y.mul(size))));

  const quad = new THREE.BufferAttribute(new Float32Array([-0.36, 0, 0, 0.36, 0, 0, 0.36, 1, 0, -0.36, 1, 0]), 3), quadIndex = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  const kinds = {};
  for (const k of ['maple', 'spread', 'shrub', 'shrub2']) {
    const I = info[k], centre = new THREE.Vector3(0, I.height * 0.55, 0), radius = Math.hypot(I.reach, I.height * 0.5) * 1.05;
    const inst = ['card', 'grow', 'face', 'round'].map((a) => [a, V.attr(`${k}.${a}`, THREE.InstancedBufferAttribute)]);
    kinds[k] = [0, 1, 2, 3].map((L) => {
      const wood = V.shape(`${k}${L}`); wood.boundingSphere = new THREE.Sphere(centre.clone(), radius);
      const leaves = new THREE.InstancedBufferGeometry(); leaves.setAttribute('position', quad); leaves.setIndex(quadIndex);
      for (const [a, b] of inst) leaves.setAttribute(a, b);
      leaves.instanceCount = Math.round(I.cards * SHARE[L]); leaves.boundingSphere = new THREE.Sphere(centre.clone(), radius);
      return { wood, leaves };
    });
  }

  const group = new THREE.Group(); group.name = 'trees'; stage.scene.add(group);
  const plants = [...V.layout.trees, ...V.layout.shrubs].map((t, i) => {
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-Math.cos(t.to ?? 0), 0, -Math.sin(t.to ?? 0)), t.tilt ?? 0);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), lean.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw)), new THREE.Vector3().setScalar(t.scale));
    const r = (k) => { const v = Math.sin((i + 1) * 12.9898 * k) * 43758.5453; return v - Math.floor(v); };
    const base = TINT[t.a], b = 0.86 + r(1) * 0.3, tint = new THREE.Vector3(base[0] * b, base[1] * b * (0.92 + r(2) * 0.16), base[2] * b);
    const data = { a: t.a, b: t.b, mix: t.mix, tint, grow: 1, foot: t.y, size: t.scale, wide: (t.wide - 1) * 0.11 };
    const mesh = (mat, leaf) => { const o = new THREE.Mesh(kinds[t.kind][3][leaf ? 'leaves' : 'wood'], mat); o.matrixAutoUpdate = false; o.matrix.copy(m); o.matrixWorld.copy(m); o.receiveShadow = true; o.layers.enable(2); Object.assign(o.userData, data); group.add(o); return o; };
    return { t, tint, matrix: m, wood: mesh(woodMat), leaves: mesh(leafMat, true), picture: t.kind === 'maple' || t.kind === 'spread', level: -1 };
  });

  // --- pictures: every tree past FAR, and the woods on the hills -----------
  const far = V.array('far'), nf = far.length / 6, count = nf + V.layout.trees.length;
  const quadFar = new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3);
  const list = () => {
    const data = new Float32Array(count * 12), buffer = new THREE.InstancedInterleavedBuffer(data, 12), g = new THREE.InstancedBufferGeometry(); buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', quadFar); g.setIndex(quadIndex);
    ['at', 'look', 'hue'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    let n = 0;
    const add = (x, y, z, size, kind, colour, yaw, r, g, b) => { data.set([x, y, z, size, kind, colour, yaw, 1, r, g, b, 0], n * 12); n++; };
    for (let i = 0; i < nf; i++) {
      const [x, y, z, h, c, r] = far.subarray(i * 6, i * 6 + 6), k = r < 0.3 ? 1 : 0, K = info[k ? 'spread' : 'maple'], T = TINT[c], b = 0.8 + ((r * 91.7) % 1) * 0.35;
      add(x, y - 0.1, z, h * K.span / K.height, k, c, (r * 57.3) % 1 * 6.283, T[0] * b, T[1] * b, T[2] * b);
    }
    return { g, start() { n = nf; }, tree({ t, tint }) { add(t.x, t.y, t.z, info[t.kind].span * t.scale, t.kind === 'spread' ? 1 : 0, t.a, t.yaw, tint.x, tint.y, tint.z); }, done() { g.instanceCount = n; buffer.clearUpdateRanges(); buffer.addUpdateRange(nf * 12, (n - nf) * 12); buffer.needsUpdate = true; } };
  };
  const seen = list(), mirrored = list();
  const A = attribute('at', 'vec4'), K = attribute('look', 'vec4'), U = attribute('hue', 'vec4');
  const eye = uniform(new THREE.Vector3());               // the real eye, also while the reflection is drawn
  const to = eye.sub(A.xyz), dir = normalize(vec2(to.x, to.z)), turn = atan(dir.x, dir.y).sub(K.z), view = floor(turn.div(Math.PI / 2).add(4.5)).mod(4);
  const cell = K.x.mul(16).add(K.y.mul(4)).add(view).add(0.5), cx = floor(cell.mod(8)), cy = floor(cell.div(8));
  const right = vec3(dir.y, 0, dir.x.negate()), fq = positionGeometry.xy;
  const fuv = varying(vec2(cx.add(fq.x.mul(0.98)).add(0.5).div(8), cy.add(1).sub(fq.y.mul(0.98).add(0.005)).div(4)));
  const pic = texture(far_c, fuv), pn = texture(far_n, fuv), nxz = pn.xy.mul(2).sub(1), yaw = varying(K.z);
  const nx = nxz.x, nz = nxz.y.negate(), c0 = cos(yaw), s0 = sin(yaw);
  const fn = normalize(vec3(nx.mul(c0).add(nz.mul(s0)), float(1).sub(nxz.dot(nxz)).max(0.02).sqrt(), nz.mul(c0).sub(nx.mul(s0))));
  const fraw = pic.rgb.mul(varying(U.xyz)), away = varying(smoothstep(45, 190, eye.sub(A.xyz).length()));
  const fc = mix(fraw, vec3(dot(fraw, vec3(0.35, 0.5, 0.15))).mul(vec3(1.12, 0.98, 0.90)), away.mul(0.55));   // colour thins with distance
  const farMat = surface({ colour: vec4(fc, pic.a), normal: fn, wrap: 0.25, through: fc.mul(fc.add(0.4)).mul(0.8), open: smoothstep(0.03, 0.30, pn.z).mul(0.6).add(0.4).mul(fc.mul(1.6).add(0.75)), air: airLight(A.xyz.add(vec3(0, fq.y.mul(A.w), 0))) }, { side: THREE.DoubleSide, alphaTest: 0.45 });
  farMat.positionNode = placed(A.xyz.add(right.mul(fq.x.mul(A.w))).add(vec3(0, fq.y.mul(A.w), 0)));
  const show = (g, name, layer) => { const o = new THREE.Mesh(g, farMat); o.frustumCulled = false; o.name = name; o.layers.set(layer); stage.scene.add(o); return o; };
  const pictures = show(seen.g, 'far trees', 0);
  show(mirrored.g, 'mirrored trees', 2);                    // the stream mirrors pictures of all but the nearest trees

  return {
    group, pictures, plants, eye,
    pick(x, z) {
      seen.start(); mirrored.start();
      for (const p of plants) {
        const { t } = p, d = Math.hypot(t.x - x, t.z - z), st = STEPS[t.kind], near = d < (p.picture ? FAR : 40), mirror = d < (p.picture ? 13 : 9);
        p.wood.visible = p.leaves.visible = near;
        for (const o of [p.wood, p.leaves]) mirror ? o.layers.enable(2) : o.layers.disable(2);
        if (p.picture && !near) seen.tree(p);
        if (p.picture && !mirror) mirrored.tree(p);
        if (!near) continue;
        let L = st.findIndex((s) => d < s); if (L < 0) L = 3;
        if (L !== p.level) { p.level = L; const g = kinds[t.kind][L]; p.wood.geometry = g.wood; p.leaves.geometry = g.leaves; p.leaves.userData.grow = GROW[L]; }
      }
      seen.done(); mirrored.done();
    },
  };
}
