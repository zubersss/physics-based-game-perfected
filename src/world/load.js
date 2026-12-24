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

export async function loadValley(stage, base = 'valley/') {
  const loader = new KTX2Loader().detectSupport(stage.renderer);
  const [layout, blob, ...textures] = await Promise.all([
    fetch(`${base}valley.json`).then((r) => r.json()), unpack(`${base}valley.bin`),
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
  return { layout, tex, format, array, attr, shape };
}

// Reads a square map of the plot (256 m wide, centred) at any point, smoothly.
export function mapReader(data, size, channels = 1, channel = 0) {
  return (x, z) => {
    const u = Math.min(size - 1.001, Math.max(0, (x + 128) / 256 * size - 0.5)), v = Math.min(size - 1.001, Math.max(0, (z + 128) / 256 * size - 0.5));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, at = (p, q) => data[(q * size + p) * channels + channel];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
