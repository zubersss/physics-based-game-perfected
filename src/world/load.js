// Brings in everything the asset tools packed: shapes, maps, layout, textures.
import { lendRuins } from './ruins.js';
import { lendRemains } from './remains.js';
import * as THREE from 'three/webgpu';
import { KTX2Loader } from '../engine/ktx2.js';
import { unstep } from './heights.js';

const SHEETS = {
  leaves_c: 'colour', leaves_n: 'data', plants_c: 'colour', plants_n: 'data', fallen_c: 'colour', far_c: 'colour', far_n: 'data', wood_c: 'colour', wood_n: 'data',
  rock_c: 'colour', rock_n: 'data', ground_c: 'colour', ground_n: 'data', sky: 'data', ripples: 'data',
  build_c: 'colour', build_n: 'data', props_c: 'colour', props_n: 'data', cliff_c: 'colour', cliff_n: 'data',
};
const KINDS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array, f16: Uint16Array };

export async function unpack(url) {
  const raw = new Uint8Array(await (await fetch(url)).arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw.buffer;          // the server already unpacked it
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// The view up the stream from where you first stand is kept open to the hills.
const vista = ([x, z]) => (t) => { const dx = t.x - x, dz = z - t.z, a = Math.atan2(dx, dz) * 57.3, d = Math.hypot(dx, dz); return !(a > 4.2 && a < 10.6 && d > 64 && Math.sin(t.x * 12.9 + t.z * 78.2) < 0.75); };

// A map may borrow another's shapes and textures: `kit` is the folder those come
// from. Then only its own land is read from `base` (map.json and land.bin).
// `sheets` names those pictures that come from yet another folder.
export async function loadMap(stage, base, { kit = base, sheets = {} } = {}) {
  const loader = new KTX2Loader().detectSupport(stage.renderer), text = (dir) => fetch(`${dir}map.json`).then((r) => r.json()), names = Object.keys(SHEETS), apart = kit !== base;
  const [basic, blob, ...textures] = await Promise.all([
    text(kit), unpack(`${kit}map.bin`),
    ...names.map((n) => loader.loadAsync(`${sheets[n] ?? kit}${n}.ktx2`)), ...(apart ? [text(base), unpack(`${base}land.bin`)] : []),
  ]);
  loader.dispose(); const [land, ground] = apart ? textures.splice(names.length) : [], layout = apart ? { ...basic, ...land, index: basic.index } : basic;
  const tex = {};
  Object.entries(SHEETS).forEach(([name, use], i) => {
    const t = tex[name] = textures[i];
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = /ground|rock|wood|build|cliff/.test(name) ? 8 : 1;
    t.colorSpace = use === 'colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  });
  tex.sky.wrapT = THREE.ClampToEdgeWrapping;
  const format = Object.entries({ ASTC_4x4: THREE.RGBA_ASTC_4x4_Format, BC7: THREE.RGBA_BPTC_Format, ETC2: THREE.RGBA_ETC2_EAC_Format, raw: THREE.RGBAFormat }).find(([, f]) => f === tex.rock_c.format)?.[0] ?? String(tex.rock_c.format);

  const array = (name) => { const mine = land?.index[name], [at, n, , kind] = mine ?? basic.index[name]; return new KINDS[kind](mine ? ground : blob, at, n); }, lent = (name) => { const [at, n, , kind] = basic.index[name]; return new KINDS[kind](blob, at, n); };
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
  const { size, low, high, info } = layout, heights = (name, wide, rows, low, high, from = array) => unstep(from(`${name}.low`), from(`${name}.high`), wide, rows, low, high), n = Math.round(Math.sqrt(array('top.low').length)), height = heights('top', n, n, low, high);
  if (layout.crags) info.cliff = [...info.cliff.slice(0, 2), ...layout.crags];      // rocks of this map's own, after the kit's two
  // Towns of hundreds of houses come as numbers: which plan, where, how high, how turned, and whose.
  if (land?.index.homes) { const a = array('homes'), b = array('things'); layout.houses = Array.from({ length: a.length / 6 }, (_, i) => { const o = i * 6; return { plan: a[o], x: a[o + 1], z: a[o + 2], y: a[o + 3], yaw: a[o + 4], hamlet: layout.hamlets[a[o + 5]]?.name ?? '' }; }); layout.props = Array.from({ length: b.length / 7 }, (_, i) => { const o = i * 7; return { kind: b[o], x: b[o + 1], z: b[o + 2], y: b[o + 3], yaw: b[o + 4], scale: b[o + 5], lean: b[o + 6] }; }); }
  const self = { layout, array };
  info.houses.forEach((h) => { h.solid ??= [[0, 0, h.size[0] / 2, h.size[1] / 2]]; });
  // What the Pall has made of its villages.
  if (layout.biomes) { const B = array('biomes'), m = Math.round(Math.sqrt(B.length / 2)); lendRemains(self); lendRuins(self, (x, z) => B[(Math.min(m - 1, Math.max(0, Math.floor((z / size + 0.5) * m))) * m + Math.min(m - 1, Math.max(0, Math.floor((x / size + 0.5) * m)))) * 2 + 1] / 255); }
  // Mountains, on a net of their own, in whole centimetres. The valley of The Overlook lies on such a net as well, but it is no mountain: nothing there is laid open or lit as up on the heights.
  const valley = (p) => { const { inset, grid } = layout, [x, z] = (inset?.at ?? [1e9, 1e9]).map((v) => (v + grid.edge) / grid.cell); return x > p.i && z > p.j && x < p.i + p.w && z < p.j + p.h; };
  const peaks = layout.peaks?.map((p, q) => ({ ...p, rough: layout.relief ?? 1, H: heights(`peak${q}`, p.w, p.h, -50, 605.35), ...(land?.index[`rock${q}`] && !valley(p) ? { rock: array(`rock${q}`).slice(), open: array(`open${q}`).slice() } : {}) }));
  const plot = ({ trees, shrubs, rocks, eye }, from) => { const own = from('height'), height = new Float32Array(own.length); for (let i = 0; i < own.length; i++) height[i] = THREE.DataUtils.fromHalfFloat(own[i]); return { height, ground: from('ground').slice(), worn: from('worn').slice(), glow: from('home.glow').slice(), air: from('home.air').slice(), trees: trees.filter(vista(eye)), shrubs, rocks, eye }; };
  const home = layout.plot === false ? null : plot(layout, array), each = (name, count, from = array) => Array.from({ length: count }, (_, i) => from(name + i).slice());
  const shared = { info: Object.fromEntries(['maple', 'spread', 'shrub', 'shrub2', 'houses'].map((q) => [q, info[q]])), fit: { ground: array('fit.ground').slice(), air: array('fit.air').slice() } }, more = {};
  // A map of several countries: where each of them lies, its lakes, and the two
  // pieces of land it has taken over as they stand (see tools/maps/kingdom.py).
  if (layout.biomes) more.biomes = array('biomes').slice(); if (layout.lakes) Object.assign(more, { lakes: layout.lakes, shore: array('shore').slice() });
  if (layout.inset) { const { low: a, high: b } = layout.inset, H = Float32Array.from(array('inset.h'), (v) => a + v * (b - a) / 65535), D = Float32Array.from(array('inset.d'), (v) => (v - 16000) / 1000); more.inset = { ...layout.inset, H, D, n: Math.round(Math.sqrt(H.length)) }; }
  if (layout.guest) { const k = Math.round(Math.sqrt(lent('top.low').length)); more.guest = { ...layout.guest, land: { ...shared, size: basic.size, height: heights('top', k, k, basic.low, basic.high, lent), covers: lent('cover').slice(), rough: lent('rough').slice(), rivers: each('river', basic.rivers, lent), ways: each('way', basic.ways, lent), hamlets: basic.hamlets, houses: basic.houses, cliffs: basic.cliffs, home: plot(basic, lent) } }; }
  if (layout.wide) more.wide = layout.wide; if (layout.farms) more.farms = layout.farms; if (layout.hedges) more.hedges = layout.hedges; if (layout.portrait) more.bare = [layout.portrait.eye[0], layout.portrait.eye[2]];      // round here every stone is where a picture has it
  for (const n of ['planted', 'laid', 'mist', 'lone']) if (land?.index[n]) more[n] = array(n).slice();
  // What a picture shows of a mountain more finely than its net (see tools/maps/portrait.py).
  if (layout.portrait) { const { size: [w, h], file, light } = layout.portrait, sheet = Object.assign(document.createElement('canvas'), { width: w, height: h * 2 }), pen = sheet.getContext('2d'); (await Promise.all([file, light].map(async (f) => createImageBitmap(await (await fetch(base + f)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })))).forEach((b, i) => pen.drawImage(b, 0, i * h)); const t = tex.portrait = new THREE.CanvasTexture(sheet); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; }
  const atlas = { size, height, covers: array('cover').slice(), rough: array('rough').slice(), rivers: each('river', layout.rivers), ways: each('way', layout.ways), hamlets: layout.hamlets, houses: layout.houses, cliffs: layout.cliffs, ...shared, home, ...(peaks ? { peaks, grid: layout.grid, relief: layout.relief ?? 1 } : {}), ...more };
  const rocks = info.rockLayer.map((_, q) => [0, 1, 2, 3].map((L) => Object.fromEntries(['p', 'n', 'u', 'i'].map((a) => [a, array(`rock${q}_${L}.${a}`).slice()]))));
  return { layout, tex, format, array: self.array, attr, shape, atlas, rocks, dispose() { for (const t of Object.values(tex)) t.dispose(); } };
}
