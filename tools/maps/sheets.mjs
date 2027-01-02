// Adds the scanned grounds of The Overlook (snow, patchy snow, trodden snow, leaves,
// pebbles, rock, and the relief the wind lays) to this game's own five, as further
// layers of the same two sheets. Nothing is packed again: the blocks are taken over
// bit for bit, so both keep exactly the picture they had.
//   node tools/maps/sheets.mjs <folder of snowworld> [public/maps/kingdom]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { zstdCompressSync, zstdDecompressSync, constants } from 'node:zlib';

const [from, to = 'public/maps/kingdom'] = process.argv.slice(2), kit = 'public/maps/autumn/';
const LAYERS = ['snow', 'patchy', 'trodden', 'leaves', 'pebbles', 'rock'];
const open = async (path) => {
  const b = await readFile(path), u = (o) => b.readUInt32LE(o), levels = u(40); if (u(12) !== 0 || u(44) !== 2) throw new Error(`${path}: not a packed UASTC sheet`);
  return { b, wide: u(20), high: u(24), layers: Math.max(1, u(32)), levels: Array.from({ length: levels }, (_, i) => { const o = 80 + i * 24, at = Number(b.readBigUInt64LE(o)), n = Number(b.readBigUInt64LE(o + 8)); return zstdDecompressSync(b.subarray(at, at + n)); }) };
};
await mkdir(to, { recursive: true });
for (const [name, more] of [['ground_c', LAYERS.map((n) => `g_${n}_a`)], ['ground_n', [...LAYERS, 'drift'].map((n) => `g_${n}_n`)]]) {
  const A = await open(`${kit}${name}.ktx2`), B = await Promise.all(more.map((n) => open(`${from}/public/assets/tex/${n}.ktx2`))), n = A.levels.length; if (B.some((q) => q.wide !== A.wide || q.high !== A.high || q.levels.length < n)) throw new Error('sizes differ');
  const packed = A.levels.map((l, i) => { const raw = Buffer.concat([l, ...B.map((q) => q.levels[i])]); return { raw: raw.length, z: zstdCompressSync(raw, { params: { [constants.ZSTD_c_compressionLevel]: 19 } }) }; });
  const first = A.b.readUInt32LE(48), kv = A.b.readUInt32LE(56) + A.b.readUInt32LE(60), head = Buffer.from(A.b.subarray(0, Math.max(kv, first + A.b.readUInt32LE(52)))); head.writeUInt32LE(A.layers + B.length, 32); let at = head.length; const body = [head];
  for (let i = n - 1; i >= 0; i--) { const o = 80 + i * 24; head.writeBigUInt64LE(BigInt(at), o); head.writeBigUInt64LE(BigInt(packed[i].z.length), o + 8); head.writeBigUInt64LE(BigInt(packed[i].raw), o + 16); body.push(packed[i].z); at += packed[i].z.length; }
  await writeFile(`${to}/${name}.ktx2`, Buffer.concat(body)); console.log(name, A.layers + B.length, 'layers,', n, 'levels,', (at / 1e6).toFixed(1), 'MB');
}
