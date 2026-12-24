// Trees and shrubs. Up close: scanned wood with thousands of leaf twigs on it.
// Past `FAR` metres: a picture of the same tree, all drawn in one go.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, texture, userData, positionWorld, positionGeometry, vec2, vec3, vec4, float, int, normalize, cross, dot, mix, smoothstep, clamp, max, varying, modelWorldMatrix, step, select, floor, cameraPosition, atan, sin, cos, abs, fract, uniform, positionLocal,
} from 'three/tsl';
import { surface, bump, flip, day, placed, airLight } from './light.js';
import { KINDS, SHARE, GROW, row, place, turned, woodShape, crowns, Batch } from './crowd.js';

const FAR = 46, STEPS = { maple: [13, 34, 44], spread: [14, 34, 46], shrub: [7, 14, 26], shrub2: [7, 14, 26] };
// gold, orange, red, green
const TINT = [[1.55, 0.98, 0.42], [1.50, 0.98, 0.36], [1.25, 0.72, 0.28], [1.02, 1.0, 0.42]];

const fr = new THREE.Frustum(), pv = new THREE.Matrix4();

export function buildTrees(stage, V) {
  const { leaves_c, leaves_n, wood_c, wood_n, far_c, far_n } = V.tex, info = V.layout.info;
  const world = turned, inWorld = place;

  // --- wood: five scanned barks in one sheet stack, moss on the damp side ---
  const uv = varying(attribute('uv', 'vec2')), n4 = attribute('norm', 'vec4'), N0 = varying(world(n4.xyz)), shade = varying(n4.w), layer = int(varying(float(attribute('layer', 'uvec4').x)).add(0.5));
  const bark = texture(wood_c, uv).depth(layer), rel = texture(wood_n, uv).depth(layer), moss = texture(wood_c, positionWorld.xz.add(positionWorld.y).mul(0.9)).depth(int(5));
  // Up close the scan's own bark is too coarse for a big trunk, so a tiling
  // bark is laid over it from the side and the front.
  const pl = varying(positionGeometry.mul(row.live.x).div(1.3)), nl = normalize(varying(n4.xyz)), sideOn = smoothstep(0.35, 0.65, nl.x.mul(nl.x).div(nl.x.mul(nl.x).add(nl.z.mul(nl.z)).max(0.001)));
  const bz = pl.zy.mul(vec2(1, -1)), bx = pl.xy.mul(vec2(1, -1)), six = int(6);
  const tile = mix(texture(wood_c, bx).depth(six).bias(-0.5), texture(wood_c, bz).depth(six).bias(-0.5), sideOn), tn = mix(texture(wood_n, bx).depth(six), texture(wood_n, bz).depth(six), sideOn).xy.mul(2).sub(1);
  const Nw = normalize(N0), foot = varying(row.hue.w), up = positionWorld.y.sub(foot);
  // Moss climbs from the foot, thickest where rain runs and in the bark's furrows.
  const run = texture(wood_n, vec2(atan(Nw.x, Nw.z).mul(0.32), up.mul(0.11)).add(varying(row.live.w))).depth(six).x;
  const mossy = smoothstep(0.42, 0.74, Nw.y.mul(0.35).add(smoothstep(6.5, 0.2, up).mul(0.62)).add(rel.x.sub(0.5).mul(0.35)).add(run.sub(0.5).mul(1.5)).add(-0.03));
  const woodColour = mix(mix(bark.rgb, tile.rgb.mul(bark.rgb.dot(vec3(0.33)).mul(3.2).add(0.55)), 0.75).mul(vec3(1.34, 1.14, 0.98)), moss.rgb.mul(vec3(1.95, 1.55, 0.55)), mossy.mul(0.85));
  const woodMat = surface({ colour: vec4(woodColour, 1), normal: normalize(bump(Nw, uv, rel.xy, float(0.6)).add(mix(varying(world(vec3(1, 0, 0))), varying(world(vec3(0, 0, 1))), sideOn).mul(tn.x.mul(0.9))).add(vec3(0, tn.y.mul(0.9), 0))), smooth: Nw, ao: shade.mul(0.75).add(0.55), air: airLight(inWorld(positionGeometry)) });
  woodMat.positionNode = placed(inWorld(woodShape()));

  // --- leaves: each card is a twig picture; its shape follows the crown ---
  const card = attribute('card', 'vec4'), grow = attribute('grow', 'vec4'), face = attribute('face', 'vec4'), round = attribute('round', 'vec4');
  // A card seen edge-on is a smear, so it shrinks away as it turns.
  const at = inWorld(card.xyz), facing = abs(dot(world(face.xyz), normalize(cameraPosition.sub(at))));
  const size = card.w.mul(row.live.y).mul(smoothstep(0.05, 0.42, facing)), q = positionGeometry.xy, side = cross(grow.xyz, face.xyz);
  const second = step(round.w, row.leafy.z), col = mix(row.leafy.x, row.leafy.y, second), line = step(0.5, face.w);
  const luv = varying(vec2(col.add(0.5).add(q.x).div(4), line.add(1).sub(q.y).div(2)));
  const leaf = texture(leaves_c, luv).bias(-0.7), lrel = texture(leaves_n, luv);
  const roundW = normalize(varying(world(round.xyz))), flatW = normalize(varying(world(face.xyz)));
  const ln = normalize(mix(roundW, flip(flatW), 0.28)), dab = varying(fract(face.w.mul(7.3).add(round.w.mul(3.1)))), open = varying(smoothstep(0.03, 0.30, grow.w));
  const tint = varying(row.hue.xyz).mul(dab.mul(0.42).add(0.79));
  const lc = leaf.rgb.mul(tint);
  const kind = lc.mul(1.35).add(0.95);                         // light bounced leaf to leaf takes on their colour
  const leafMat = surface({ colour: vec4(lc, leaf.a), normal: ln, wrap: 0.25, through: lc.mul(lc.add(0.4)).mul(2.6), ao: lrel.z.mul(0.5).add(0.5), open: open.mul(0.60).add(0.80).mul(kind), air: airLight(at) }, { side: THREE.DoubleSide, alphaTest: 0.5 });
  leafMat.positionNode = placed(inWorld(card.xyz.add(side.mul(q.x.mul(size))).add(grow.xyz.mul(q.y.mul(size)))));

  // Trees near the eye: one list for each kind and detail. The mirror has its
  // own, plainer ones, for the few trees whose picture would not do.
  const { scene } = stage, crown = crowns(V), lists = {};
  for (const k of KINDS) {
    const bare = [0, 1, 2, 3].map((L) => { const g = V.shape(`${k}${L}`); return { attributes: g.attributes, index: g.index }; });
    const set = (L, layer, room) => [new Batch(scene, bare[L], woodMat, { layer, room, name: 'wood' }), new Batch(scene, crown[k], leafMat, { layer, room, share: Math.round(crown[k].all * SHARE[L]), grow: GROW[L], name: 'leaves' })];
    lists[k] = { eye: [0, 1, 2, 3].map((L) => set(L, 0, 64)), mirror: set(2, 2, 16) };
  }
  const every = Object.values(lists).flatMap((l) => [...l.eye.flat(), ...l.mirror]);

  const plants = [...V.layout.trees, ...V.layout.shrubs].map((t, i) => {
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-Math.cos(t.to ?? 0), 0, -Math.sin(t.to ?? 0)), t.tilt ?? 0);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), lean.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw)), new THREE.Vector3().setScalar(t.scale));
    const r = (k) => { const v = Math.sin((i + 1) * 12.9898 * k) * 43758.5453; return v - Math.floor(v); };
    const base = TINT[t.a], b = 0.86 + r(1) * 0.3, tint = new THREE.Vector3(base[0] * b, base[1] * b * (0.92 + r(2) * 0.16), base[2] * b);
    const I = info[t.kind], ball = new THREE.Sphere(new THREE.Vector3(0, I.height * 0.55, 0).applyMatrix4(m), Math.hypot(I.reach, I.height * 0.5) * 1.05 * t.scale);
    return { t, tint, matrix: m, ball, picture: t.kind === 'maple' || t.kind === 'spread', near: false, mirror: false, level: 3, bare: 0, wet: 0, phase: r(3) * 6.283, push: new THREE.Vector3() };
  });

  // --- pictures: every tree past FAR, and the woods on the hills -----------
  const far = V.array('far'), nf = far.length / 6, count = nf + V.layout.trees.length;
  const quadFar = new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3), quadIndex = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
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
    pictures, plants, eye, crown, near: every.map((b) => b.mesh),
    // Which trees are near enough to be real, and how finely. Runs when the eye
    // has moved a step or so.
    pick(x, z) {
      seen.start(); mirrored.start();
      for (const p of plants) {
        const { t } = p, d = Math.hypot(t.x - x, t.z - z), st = STEPS[t.kind];
        p.near = d < (p.picture ? FAR : 40); p.mirror = d < (p.picture ? 13 : 9);
        if (p.picture && !p.near) seen.tree(p);
        if (p.picture && !p.mirror) mirrored.tree(p);
        const L = st.findIndex((s) => d < s); p.level = L < 0 ? 3 : L;
      }
      seen.done(); mirrored.done();
    },
    // Lists the near trees in view. Runs every frame: a few dozen rows.
    show(camera) {
      fr.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      for (const b of every) b.start();
      for (const p of plants) {
        if (p.near && fr.intersectsSphere(p.ball)) for (const b of lists[p.t.kind].eye[p.level]) b.add(p);
        if (p.mirror) for (const b of lists[p.t.kind].mirror) b.add(p);
      }
      for (const b of every) b.done();
    },
  };
}
