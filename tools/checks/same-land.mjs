// Proves that the original valley has stayed what it was: makes its tiles with the
// tile maker of an earlier commit and with today's, and compares every byte.
//   node tools/checks/same-land.mjs [commit, default fd82d08] [how many wild tiles]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { DataUtils } from 'three/webgpu';
import { unstep } from '../../src/world/heights.js';
import * as now from '../../src/world/tile.js';

const [ref = 'fd82d08', wild = '24'] = process.argv.slice(2), dir = 'public/maps/autumn/', KINDS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array, f16: Uint16Array };
await mkdir('.cache/same', { recursive: true }); await writeFile('.cache/same/tile.mjs', execFileSync('git', ['show', `${ref}:src/world/tile.js`], { maxBuffer: 1e8 })); const old = await import(resolve('.cache/same/tile.mjs'));
const layout = JSON.parse(await readFile(`${dir}map.json`, 'utf8')), raw = await readFile(`${dir}map.bin`), b = raw[0] === 0x1f ? gunzipSync(raw) : raw, blob = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), array = (name) => { const [at, n, , kind] = layout.index[name]; return new KINDS[kind](blob, at, n); };
// heights, unpacked the way the original loader did it, number by number
const { size, low, high, info } = layout, lo = array('top.low'), hi = array('top.high'), n = Math.round(Math.sqrt(lo.length)), height = new Float32Array(n * n), k = (high - low) / 65535; let start = 0; for (let j = 0; j < n; j++) { let v = start; for (let i = 0; i < n; i++) { const o = j * n + i, d = lo[o] | (hi[o] << 8); v = (v + d) & 65535; if (!i) start = v; height[o] = low + v * k; } }
const mine = unstep(lo, hi, n, n, low, high); let bad = 0; const same = (what, p, q) => { const a = new Uint8Array(p.buffer, p.byteOffset, p.byteLength), c = new Uint8Array(q.buffer, q.byteOffset, q.byteLength); let d = a.length === c.length ? 0 : 1; for (let i = 0; i < a.length && i < c.length; i++) if (a[i] !== c[i]) d++; if (d) { bad++; console.log(`  ${what}: ${d} bytes differ`); } return a.length; }; same('coarse heights', height, mine);
info.houses.forEach((h) => { h.solid ??= [[0, 0, h.size[0] / 2, h.size[1] / 2]]; }); const each = (name, c) => Array.from({ length: c }, (_, i) => array(name + i).slice()), own = array('height'), home = { height: new Float32Array(own.length), ground: array('ground').slice(), worn: array('worn').slice(), glow: array('home.glow').slice(), air: array('home.air').slice(), trees: layout.trees, shrubs: layout.shrubs, rocks: layout.rocks, eye: layout.eye }; for (let i = 0; i < own.length; i++) home.height[i] = DataUtils.fromHalfFloat(own[i]);
const atlas = { size, height, covers: array('cover').slice(), rough: array('rough').slice(), rivers: each('river', layout.rivers), ways: each('way', layout.ways), hamlets: layout.hamlets, houses: layout.houses, cliffs: layout.cliffs, info, home, fit: { ground: array('fit.ground').slice(), air: array('fit.air').slice() } };
const make = ({ Atlas, TileMaker, hillShade }) => { const A = new Atlas(structuredClone(atlas)); return { A, M: new TileMaker(A), hillShade }; }, P = make(old), Q = make(now), list = [[-1, -1], [0, 0], [-2, 0], [1, -1], [-3, -3], [1, 1]];
for (const h of layout.hamlets.slice(0, 6)) list.push([Math.floor(h.x / 128), Math.floor(h.z / 128)]); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; while (list.length < 12 + +wild) list.push([Math.floor((rnd() - 0.5) * 76), Math.floor((rnd() - 0.5) * 76)]);
const sun = [0.5, 0.35, 0.3]; let bytes = 0; for (const [i, j] of list) { const p = P.M.make(i, j), q = Q.M.make(i, j); for (const c of Object.keys(p)) { if (ArrayBuffer.isView(p[c])) bytes += same(`tile ${i},${j} ${c}`, p[c], q[c]); else if (JSON.stringify(p[c]) !== JSON.stringify(q[c])) { bad++; console.log(`  tile ${i},${j} ${c}: differs`); } } bytes += same(`tile ${i},${j} shade`, P.M.shade(i, j, sun), Q.M.shade(i, j, sun)); }
bytes += same('shade of the hills', P.hillShade(P.A, sun), Q.hillShade(Q.A, sun)); console.log(`${list.length} tiles, ${(bytes / 1e6).toFixed(1)} MB compared with ${ref}:`, bad ? `${bad} DIFFER` : 'all the same'); process.exit(bad ? 1 : 0);
