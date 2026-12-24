// The measuring weights. Each load puts one kind of work on the phone in the
// amounts the finished valley will need. None of this is game art.
import * as THREE from 'three/webgpu';
import {
  Fn, If, instancedArray, instanceIndex, uniform, uv, vec2, vec3, vec4, float, int, ivec2, hash, sin, cos, mix, max, clamp, normalize,
  smoothstep, dot, varying, texture, positionLocal, positionGeometry, positionWorld, cameraPosition, transformNormalToView, mx_noise_float,
} from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { SUN_DIR } from '../world/emptyValley.js';

const wind = { t: uniform(0), dt: uniform(1 / 30) };
export const tickWind = (dt) => { wind.t.value += dt; wind.dt.value = Math.min(dt, 1 / 20); };

// --- compressed textures ---------------------------------------------------

export async function loadTextures(stage) {
  const t0 = performance.now();
  const loader = new KTX2Loader().detectSupport(stage.renderer);
  try {
    const [colour, normal, surface] = await Promise.all(['colour', 'normal', 'surface'].map((n) => loader.loadAsync(`speedtest/${n}.ktx2`)));
    for (const t of [colour, normal, surface]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
    }
    colour.colorSpace = THREE.SRGBColorSpace;
    const name = Object.entries({ ASTC_4x4: THREE.RGBA_ASTC_4x4_Format, BC7: THREE.RGBA_BPTC_Format, ETC2: THREE.RGBA_ETC2_EAC_Format, raw: THREE.RGBAFormat }).find(([, v]) => v === colour.format)?.[0] ?? String(colour.format);
    return { colour, normal, surface, format: name, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { error: String(e?.message ?? e), ms: Math.round(performance.now() - t0) };
  } finally {
    loader.dispose();
  }
}

// --- boulders: triangles, draw calls, shadows ------------------------------

const boulderCache = new Map();
function boulder(triangles) {
  const d = Math.max(1, Math.round(Math.sqrt(triangles / 20)) - 1);
  if (!boulderCache.has(d)) {
    let g = new THREE.IcosahedronGeometry(1, d);
    const p = g.attributes.position, v = new THREE.Vector3();
    const wob = (x, y, z) => Math.sin(x * 2.1 + y) * Math.cos(z * 1.7 - x * 0.6) * 0.16 + Math.sin(y * 4.3 + z * 3.1) * 0.05 + Math.sin(x * 9 + y * 7 + z * 8) * 0.014;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      v.multiplyScalar(1 + wob(v.x, v.y, v.z));
      v.y *= 0.72;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-4);     // share corners, as a real optimised model does
    g.computeVertexNormals();
    boulderCache.set(d, g);
  }
  return boulderCache.get(d);
}

function scatter(i, n, near, far, spread) {
  const a = ((i * 0.6180339887) % 1 - 0.5) * spread;
  const r = near + (far - near) * Math.sqrt(((i * 0.7548776662) % 1));
  return [Math.sin(a) * r, -Math.cos(a) * r, a, r];
}

export function boulders({ triangles, draws, tex, shadows = false, origin }) {
  // Still objects are recorded once and replayed, not re-sent every frame.
  const group = globalThis.__noBundles ? new THREE.Group() : new THREE.BundleGroup();
  const geo = boulder(triangles / draws);
  const mats = [0, 1, 2, 3].map((k) => {
    const m = new THREE.MeshStandardNodeMaterial({ color: [0xffffff, 0xd9cdb8, 0xb9c0c6, 0xe8d4b4][k] });
    if (tex.colour) {
      const at = uv().mul(vec2(6 + k, 3 + k));
      m.map = null;
      m.colorNode = texture(tex.colour, at).rgb.mul(vec3(m.color.r, m.color.g, m.color.b));
      m.normalMap = tex.normal; tex.normal.repeat.set(6, 3);
      const s = texture(tex.surface, at);
      m.roughnessNode = s.g; m.aoNode = s.r;
    }
    return m;
  });
  for (let i = 0; i < draws; i++) {
    const [x, z, , r] = scatter(i, draws, 7, 70, 1.5);
    const s = 0.5 + ((i * 0.569840291) % 1) * (0.5 + r * 0.022);
    const m = new THREE.Mesh(geo, mats[i & 3]);
    m.position.set(origin.x + x, s * 0.35, origin.z + z);
    m.rotation.y = i * 2.4;
    m.scale.setScalar(s);
    m.castShadow = shadows; m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
  }
  return { object: group, dispose: () => mats.forEach((m) => m.dispose()) };
}

// --- leaf cards: many see-through layers, lit from behind ------------------

let leafTex;
function leafTexture() {
  if (leafTex) return leafTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996, r = 16 + 25 * Math.sqrt(i);
    g.save();
    g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(a * 1.7);
    g.fillStyle = `hsl(${22 + (i * 7) % 26} 78% ${44 + (i * 5) % 16}%)`;
    g.beginPath(); g.moveTo(-34, 0); g.quadraticCurveTo(-6, -23, 34, 0); g.quadraticCurveTo(-6, 23, -34, 0); g.fill();
    g.restore();
  }
  leafTex = new THREE.CanvasTexture(c);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  leafTex.generateMipmaps = true;
  return leafTex;
}

export function leafCards({ count, shadows = true, origin }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry().copy(quad);
  geo.instanceCount = count;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  // Where each card sits is worked out once and stored. Doing it in the vertex
  // stage would repeat the same sums four times a card, every frame.
  const place = instancedArray(count, 'vec4'), turn = instancedArray(count, 'vec4'), face = instancedArray(count, 'vec4');
  const init = Fn(() => {
    const i = float(instanceIndex), clump = i.mod(5);
    const h = (k) => hash(i.mul(11).add(k));      // whole-number seeds only: hash() drops fractions
    const dirN = normalize(vec3(h(1).sub(0.5), h(2).sub(0.35), h(3).sub(0.5)));
    const centre = vec3(clump.sub(2).mul(6.2), sin(clump.mul(2.3)).mul(1.2).add(7.2), sin(clump.mul(4.1)).mul(4).sub(19));
    const at = centre.add(dirN.mul(vec3(4.1, 3.1, 4.1)).mul(h(4).pow(0.33)));
    const yaw = h(6).mul(6.283);
    place.element(instanceIndex).assign(vec4(at, h(8).mul(0.26).add(0.34)));
    turn.element(instanceIndex).assign(vec4(cos(yaw), sin(yaw), h(7).sub(0.5).mul(2.4), h(5).mul(2).add(at.x.mul(0.4))));
    face.element(instanceIndex).assign(vec4(dirN, h(9)));
  })().compute(count);
  const P = place.toAttribute(), T = turn.toAttribute(), F = face.toAttribute();
  const at = P.xyz, size = P.w, dirN = F.xyz;
  const sway = sin(wind.t.mul(1.7).add(T.w)).mul(0.09);
  const tilt = T.z.add(sway);
  mat.positionNode = Fn(() => {
    const q = positionGeometry.xy.mul(size);
    const a = vec3(q.x, q.y.mul(cos(tilt)), q.y.mul(sin(tilt)));
    const c = T.x, s = T.y;
    return vec3(a.x.mul(c).add(a.z.mul(s)), a.y, a.z.mul(c).sub(a.x.mul(s))).add(at).add(vec3(sway, 0, sway.mul(0.6))).add(vec3(origin.x, 0, origin.z));
  })();
  const n = varying(dirN);
  mat.normalNode = transformNormalToView(n);
  const t = texture(leafTexture());
  const tint = varying(mix(vec3(0.95, 0.5, 0.18), vec3(1, 0.86, 0.36), F.w));
  mat.colorNode = vec4(t.rgb.mul(tint), t.a);
  mat.alphaTest = 0.45;
  mat.roughnessNode = float(0.7);
  // Light coming through the leaf from behind.
  const toEye = normalize(cameraPosition.sub(positionWorld));
  const L = vec3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
  const through = max(dot(toEye.negate(), L), 0).pow(3).mul(0.9).add(max(dot(n, L.negate()), 0).mul(0.25));
  mat.emissiveNode = t.rgb.mul(tint).mul(vec3(1.0, 0.72, 0.36)).mul(through).mul(1.6);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = shadows; mesh.receiveShadow = false; mesh.frustumCulled = false;
  return { object: mesh, init: [init], dispose: () => { geo.dispose(); mat.dispose(); } };
}

// --- grass: every blade is a spring, solved on the graphics chip -----------

export function grass({ count, origin }) {
  const base = instancedArray(count, 'vec4');    // x, z, height, phase
  const bend = instancedArray(count, 'vec4');    // bend x, z, speed x, z
  const init = Fn(() => {
    const i = float(instanceIndex);
    const a = hash(i.mul(3)).sub(0.5).mul(1.25), r = hash(i.mul(3).add(1)).pow(0.62).mul(34).add(1.6);
    base.element(instanceIndex).assign(vec4(sin(a).mul(r), cos(a).mul(r).negate(), hash(i.mul(3).add(2)).mul(0.32).add(0.24), hash(i.mul(5).add(9)).mul(6.283)));
    bend.element(instanceIndex).assign(vec4(0));
  })().compute(count);
  const update = Fn(() => {
    const b = base.element(instanceIndex), s = bend.element(instanceIndex);
    const gust = mx_noise_float(vec3(b.x.mul(0.09).sub(wind.t.mul(0.55)), b.y.mul(0.09), wind.t.mul(0.12)));
    const push = vec2(gust.mul(1.5).add(0.45), gust.mul(0.5).add(sin(wind.t.mul(3.1).add(b.w)).mul(0.12))).mul(9);
    const force = push.sub(s.xy.mul(26)).sub(s.zw.mul(3.2));
    const v = s.zw.add(force.mul(wind.dt)).toVar();
    const x = clamp(s.xy.add(v.mul(wind.dt)), vec2(-1.1), vec2(1.1));
    s.assign(vec4(x, v));
  })().compute(count);

  // 7 corners, 5 triangles a blade.
  const geo = new THREE.InstancedBufferGeometry();
  const pos = [];
  for (let k = 0; k < 3; k++) { const y = k / 3; pos.push(-1, y, 0, 1, y, 0); }
  pos.push(0, 1, 0);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  geo.instanceCount = count;

  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const b = base.toAttribute(), s = bend.toAttribute();
  const y = positionGeometry.y;
  const side = vec2(cos(b.w), sin(b.w));
  mat.positionNode = Fn(() => {
    const w = float(0.011).mul(float(1).sub(y.mul(0.72)));
    const lean = vec2(sin(b.w).mul(0.35), cos(b.w).mul(0.35)).add(s.xy).mul(y.mul(y)).mul(b.z);
    const drop = float(1).sub(dot(lean, lean).mul(0.9));
    return vec3(b.x.add(side.x.mul(positionGeometry.x).mul(w)).add(lean.x), y.mul(b.z).mul(drop), b.y.add(side.y.mul(positionGeometry.x).mul(w)).add(lean.y)).add(vec3(origin.x, 0, origin.z));
  })();
  mat.normalNode = transformNormalToView(normalize(vec3(side.y.negate().mul(0.35), 1, side.x.mul(0.35))));
  const ty = varying(y), tone = varying(hash(b.w.mul(100000)));
  mat.colorNode = mix(vec3(0.07, 0.075, 0.025), mix(vec3(0.46, 0.38, 0.13), vec3(0.34, 0.36, 0.11), tone), ty);
  mat.roughnessNode = float(0.75);
  mat.emissiveNode = vec3(0.30, 0.23, 0.06).mul(ty.mul(ty)).mul(0.55);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { object: mesh, init: [init], computes: [update], dispose: () => { geo.dispose(); mat.dispose(); } };
}

// --- loose leaves in the air ----------------------------------------------

export function debris({ count, origin }) {
  const pos = instancedArray(count, 'vec4'), vel = instancedArray(count, 'vec4');
  const init = Fn(() => {
    const i = float(instanceIndex);
    pos.element(instanceIndex).assign(vec4(hash(i.mul(4)).sub(0.5).mul(50), hash(i.mul(4).add(1)).mul(9), hash(i.mul(4).add(2)).mul(-48).sub(2), hash(i.mul(4).add(3)).mul(6.28)));
    vel.element(instanceIndex).assign(vec4(0));
  })().compute(count);
  const update = Fn(() => {
    const p = pos.element(instanceIndex), v = vel.element(instanceIndex);
    const g = mx_noise_float(vec3(p.x.mul(0.11).sub(wind.t.mul(0.5)), p.y.mul(0.2), p.z.mul(0.11)));
    const target = vec3(g.mul(5).add(2.2), g.mul(2.4).sub(0.55), sin(p.w.add(wind.t)).mul(1.4));
    const nv = v.xyz.add(target.sub(v.xyz).mul(wind.dt.mul(1.8))).toVar();
    const np = p.xyz.add(nv.mul(wind.dt)).toVar();
    If(np.y.lessThan(0.03), () => { np.y.assign(0.03); nv.assign(nv.mul(vec3(0.6, -0.2, 0.6))); });
    If(np.x.greaterThan(25), () => { np.x.subAssign(50); np.y.assign(hash(float(instanceIndex).add(wind.t.mul(977))).mul(9)); });
    p.assign(vec4(np, p.w.add(wind.dt.mul(nv.length()))));
    v.assign(vec4(nv, 0));
  })().compute(count);
  const quad = new THREE.PlaneGeometry(0.075, 0.05);
  const geo = new THREE.InstancedBufferGeometry().copy(quad);
  geo.instanceCount = count;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const p = pos.toAttribute();
  mat.positionNode = Fn(() => {
    const q = positionGeometry.xy, c = cos(p.w), s = sin(p.w);
    return vec3(q.x.mul(c), q.y.mul(s).add(q.x.mul(s).mul(0.5)), q.y.mul(c)).add(p.xyz).add(vec3(origin.x, 0, origin.z));
  })();
  mat.normalNode = transformNormalToView(vec3(0, 1, 0));
  mat.colorNode = varying(mix(vec3(0.62, 0.2, 0.05), vec3(0.8, 0.5, 0.1), hash(float(instanceIndex))));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { object: mesh, init: [init], computes: [update], dispose: () => { geo.dispose(); mat.dispose(); } };
}

// --- water: a height field of n x n cells, two steps a frame ---------------

export function water({ n, origin, steps = 2 }) {
  const cells = n * n;
  const A = instancedArray(cells, 'vec2'), B = instancedArray(cells, 'vec2');   // height, speed
  const at = (x, y) => clamp(y, int(0), int(n - 1)).mul(n).add(clamp(x, int(0), int(n - 1)));
  const init = Fn(() => {
    const x = float(instanceIndex.mod(n)).div(n), y = float(instanceIndex.div(n)).div(n);
    A.element(instanceIndex).assign(vec2(mx_noise_float(vec3(x.mul(9), y.mul(9), 0)).mul(0.06), 0));
    B.element(instanceIndex).assign(vec2(0));
  })().compute(cells);
  const stepFrom = (src, dst) => Fn(() => {
    const x = int(instanceIndex.mod(n)), y = int(instanceIndex.div(n));
    const c = src.element(instanceIndex);
    const avg = src.element(at(x.sub(1), y)).x.add(src.element(at(x.add(1), y)).x).add(src.element(at(x, y.sub(1))).x).add(src.element(at(x, y.add(1))).x).mul(0.25);
    const v = c.y.add(avg.sub(c.x).mul(1.7)).mul(0.9985).toVar();
    const px = float(x).div(n).sub(sin(wind.t.mul(0.7)).mul(0.3).add(0.5)), py = float(y).div(n).sub(cos(wind.t.mul(0.9)).mul(0.3).add(0.5));
    v.subAssign(smoothstep(0, 0.0009, px.mul(px).add(py.mul(py))).oneMinus().mul(0.012));
    dst.element(instanceIndex).assign(vec2(c.x.add(v).mul(0.9995), v));
  })().compute(cells);
  const computes = [];
  for (let s = 0; s < steps; s++) computes.push(s & 1 ? stepFrom(B, A) : stepFrom(A, B));

  const seg = 64, size = 26;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardNodeMaterial();
  const cell = Fn(([u]) => { const q = ivec2(u.mul(n - 1)); return A.element(at(q.x, q.y)).x; });
  mat.positionNode = positionLocal.add(vec3(0, cell(uv()).mul(1.4), 0));
  const e = 1 / n;
  const nx = cell(uv().sub(vec2(e, 0))).sub(cell(uv().add(vec2(e, 0)))), nz = cell(uv().add(vec2(0, e))).sub(cell(uv().sub(vec2(0, e))));
  mat.normalNode = transformNormalToView(normalize(vec3(nx.mul(5), 0.6, nz.mul(5))));
  mat.colorNode = vec3(0.02, 0.05, 0.045);
  mat.roughnessNode = float(0.06);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(origin.x - 6, 0.16, origin.z - 21);
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { object: mesh, init: [init], computes, dispose: () => { geo.dispose(); mat.dispose(); } };
}

// --- rigid bodies: big broken pieces, on the processor --------------------

export async function rigidBodies(count) {
  const { default: RAPIER } = await import('@dimforge/rapier3d-simd-compat');
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  world.createCollider(RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0));
  const bodies = [];
  for (let i = 0; i < count; i++) {
    const layer = Math.floor(i / 20), k = i % 20;
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation((k % 5) * 0.62 - 1.2 + (layer & 1) * 0.2, 0.3 + layer * 0.46, Math.floor(k / 5) * 0.62 - 0.9).setCanSleep(false));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.2, 0.3).setFriction(0.7), b);
    bodies.push(b);
  }
  let n = 0;
  return {
    // One game frame: two physics steps at 60 a second, and a blast now and
    // then so the pile never settles into an easy case.
    step() {
      if (n++ % 90 === 30) for (const b of bodies) { const p = b.translation(); b.applyImpulse({ x: p.x * 0.35, y: 0.5, z: p.z * 0.35 }, true); }
      world.step(); world.step();
    },
    dispose() { world.free(); },
  };
}
