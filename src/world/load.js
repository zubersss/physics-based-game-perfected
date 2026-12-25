// Brings in everything the asset tools packed: shapes, maps, layout, textures.
import * as THREE from 'three/webgpu';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

const SHEETS = {
  leaves_c: 'colour', leaves_n: 'data', plants_c: 'colour', plants_n: 'data', fallen_c: 'colour', far_c: 'colour', far_n: 'data', wood_c: 'colour', wood_n: 'data',
  rock_c: 'colour', rock_n: 'data', ground_c: 'colour', ground_n: 'data', sky: 'data', ripples: 'data',
  build_c: 'colour', build_n: 'data', props_c: 'colour', props_n: 'data', cliff_c: 'colour', cliff_n: 'data',
};
const KINDS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array, f16: Uint16Array };

async function unpack(url) {
  const raw = new Uint8Array(await (await fetch(url)).arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw.buffer;          // the server already unpacked it
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// The view up the stream from where you first stand is kept open to the hills.
const vista = ([x, z]) => (t) => { const dx = t.x - x, dz = z - t.z, a = Math.atan2(dx, dz) * 57.3, d = Math.hypot(dx, dz); return !(a > 4.2 && a < 10.6 && d > 64 && Math.sin(t.x * 12.9 + t.z * 78.2) < 0.75); };

export async function loadMap(stage, base) {
  const loader = new KTX2Loader().detectSupport(stage.renderer);
  const [layout, blob, ...textures] = await Promise.all([
    fetch(`${base}map.json`).then((r) => r.json()), unpack(`${base}map.bin`),
    ...Object.keys(SHEETS).map((n) => loader.loadAsync(`${base}${n}.ktx2`)),
  ]);
  loader.dispose();
  const tex = {};
  Object.entries(SHEETS).forEach(([name, use], i) => {
    const t = tex[name] = textures[i];
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = /ground|rock|wood|build|cliff/.test(name) ? 4 : 1;
    t.colorSpace = use === 'colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  });
  tex.sky.wrapT = THREE.ClampToEdgeWrapping;
  const format = Object.entries({ ASTC_4x4: THREE.RGBA_ASTC_4x4_Format, BC7: THREE.RGBA_BPTC_Format, ETC2: THREE.RGBA_ETC2_EAC_Format, raw: THREE.RGBAFormat }).find(([, f]) => f === tex.rock_c.format)?.[0] ?? String(tex.rock_c.format);

  const array = (name) => { const [at, n, , kind] = layout.index[name]; return new KINDS[kind](blob, at, n); };
  const attr = (name, Kind = THREE.BufferAttribute) => new Kind(array(name), layout.index[name][2], /^[iu]8$/.test(layout.index[name][3]) && !name.endsWith('.y'));
  const shape = (name) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', attr(`${name}.p`));
    if (layout.index[`${name}.n`]) g.setAttribute('norm', attr(`${name}.n`));                        // normal, and shade in the fourth slot
    if (layout.index[`${name}.u`]) g.setAttribute('uv', attr(`${name}.u`));
    if (layout.index[`${name}.y`]) g.setAttribute('layer', attr(`${name}.y`));
    g.setIndex(attr(`${name}.i`));
    return g;
  };
  // What the ground workers need to know: the whole map, coarsely, and the
  // hand-made plot in the middle of it.
  const { size, low, high, info } = layout, lo = array('top.low'), hi = array('top.high'), n = Math.round(Math.sqrt(lo.length)), height = new Float32Array(n * n), k = (high - low) / 65535; let start = 0;
  for (let j = 0; j < n; j++) { let v = start; for (let i = 0; i < n; i++) { const o = j * n + i, d = lo[o] | (hi[o] << 8); v = (v + d) & 65535; if (!i) start = v; height[o] = low + v * k; } }
  info.houses.forEach((h) => { h.solid ??= [[0, 0, h.size[0] / 2, h.size[1] / 2]]; });
  const own = array('height'), home = { height: new Float32Array(own.length), ground: array('ground').slice(), worn: array('worn').slice(), glow: array('home.glow').slice(), air: array('home.air').slice(), trees: layout.trees.filter(vista(layout.eye)), shrubs: layout.shrubs, rocks: layout.rocks, eye: layout.eye };
  for (let i = 0; i < own.length; i++) home.height[i] = THREE.DataUtils.fromHalfFloat(own[i]);
  const each = (name, count) => Array.from({ length: count }, (_, i) => array(name + i).slice());
  const atlas = { size, height, covers: array('cover').slice(), rough: array('rough').slice(), rivers: each('river', layout.rivers), ways: each('way', layout.ways), hamlets: layout.hamlets, houses: layout.houses, cliffs: layout.cliffs, info: Object.fromEntries(['maple', 'spread', 'shrub', 'shrub2', 'houses'].map((q) => [q, info[q]])), home, fit: { ground: array('fit.ground').slice(), air: array('fit.air').slice() } };
  const rocks = info.rockLayer.map((_, q) => [0, 1, 2, 3].map((L) => Object.fromEntries(['p', 'n', 'u', 'i'].map((a) => [a, array(`rock${q}_${L}.${a}`).slice()]))));
  return { layout, tex, format, array, attr, shape, atlas, rocks, dispose() { for (const t of Object.values(tex)) t.dispose(); } };
}
