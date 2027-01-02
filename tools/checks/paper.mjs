// A map's land without a screen: the real coarse map, the real tiles and the
// real cut, for checks that run in plain Node in a few seconds.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three/webgpu';
import { Atlas, TileMaker, TILE, RES, STEP } from '../../src/world/tile.js';
import { splitHeights } from '../../src/world/tilework.js';
import { unstep } from '../../src/world/heights.js';
import { Earth } from '../../src/cut/earth.js';
import { Blade } from '../../src/cut/blade.js';

const KINDS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array, f16: Uint16Array }, W = 1024, M = W - 1;
const read = async (dir, name) => { const layout = JSON.parse(await readFile(`${dir}map.json`, 'utf8')), raw = await readFile(`${dir}${name}`), b = raw[0] === 0x1f ? gunzipSync(raw) : raw, blob = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); return { layout, array: (n) => { const [at, count, , kind] = layout.index[n]; return new KINDS[kind](blob, at, count); } }; };

// What the game's loader makes of the same two files, without shapes and pictures.
export async function readLand(dir = 'public/maps/trial/', kit = 'public/maps/autumn/') {
  const own = await read(dir, 'land.bin'), base = await read(kit, 'map.bin'), layout = { ...base.layout, ...own.layout }, array = (n) => (own.layout.index[n] ? own : base).array(n), heights = (name, w, h, low, high) => unstep(array(`${name}.low`), array(`${name}.high`), w, h, low, high), n = Math.round(Math.sqrt(array('top.low').length)), each = (name, c) => Array.from({ length: c }, (_, i) => array(name + i).slice());
  const peaks = layout.peaks?.map((p, q) => ({ ...p, rough: layout.relief ?? 1, H: heights(`peak${q}`, p.w, p.h, -50, 605.35) })); layout.info.houses.forEach((h) => { h.solid ??= [[0, 0, h.size[0] / 2, h.size[1] / 2]]; });
  return { layout, atlas: { size: layout.size, height: heights('top', n, n, layout.low, layout.high), covers: array('cover').slice(), rough: array('rough').slice(), rivers: each('river', layout.rivers), ways: each('way', layout.ways), hamlets: layout.hamlets, houses: layout.houses, cliffs: layout.cliffs, info: layout.info, home: null, peaks, grid: layout.grid, relief: layout.relief ?? 1 } };
}

// The ground window of src/world/window.js, as far as the cut knows it.
export class Paper {
  constructor(V) {
    this.size = V.layout.size; this.ox = this.oz = 0; this.H = new Float32Array(W * W); this.G = new Uint8Array(W * W * 4); this.S = new Uint8Array(W * W * 4); this.tiles = new Map(); this.atlas = new Atlas({ ...V.atlas, height: V.atlas.height.slice() }); this.maker = new TileMaker(new Atlas(V.atlas)); this.maps = { high: {}, slope: {}, ground: {} }; this.sent = { squares: 0, coarse: 0, peaks: 0 };
    this.stage = { renderer: { copyTextureToTexture: () => { this.sent.squares++; } } };
  }
  has(x, z) { return this.tiles.has(Math.floor(x / TILE) * 4096 + Math.floor(z / TILE)); }
  height(x, z) { if (!this.has(x, z)) return this.atlas.coarse(x, z); const u = x / STEP - 0.5, v = z / STEP - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), a = u - i0, b = v - j0, i = i0 & M, p = (i0 + 1) & M, j = (j0 & M) * W, q = ((j0 + 1) & M) * W, A = this.H; return (A[j + i] * (1 - a) + A[j + p] * a) * (1 - b) + (A[q + i] * (1 - a) + A[q + p] * a) * b; }
  // The sixteen tiles round a place; the ones left behind are forgotten.
  stand(x, z) {
    const a = Math.round(x / TILE) - 2, b = Math.round(z / TILE) - 2; for (const [k, t] of this.tiles) if (t.i < a || t.i >= a + 4 || t.j < b || t.j >= b + 4) this.tiles.delete(k);
    for (let j = b; j < b + 4; j++) for (let i = a; i < a + 4; i++) { const key = i * 4096 + j; if (this.tiles.has(key)) continue; const t = this.maker.make(i, j); t.high = splitHeights(t.height); this.accept(t, key); }
  }
  accept(t, key) {
    const u = (t.i & 3) * RES, v = (t.j & 3) * RES; for (let r = 0; r < RES; r++) this.G.set(t.ground.subarray(r * RES * 4, (r + 1) * RES * 4), ((v + r) * W + u) * 4); this.earth?.arrive(t);
    for (let r = 0; r < RES; r++) { const o = (v + r) * W + u; this.H.set(t.height.subarray(r * RES, (r + 1) * RES), o); this.S.set(t.slope.subarray(r * RES * 4, (r + 1) * RES * 4), o * 4); } this.tiles.set(key, t); delete t.height; delete t.high;
  }
  topAgain(list) { this.sent.coarse += list.length; }
  peakAgain(fresh) { this.sent.peaks += fresh.size; fresh.clear(); }
}

// Everything the cut asks of the world, with nothing in it but the land.
export function world(V, { mobile = false } = {}) {
  const ground = new Paper(V), earth = new Earth({ ground, V }, { mobile }), no = () => {}, none = () => [], log = { sounds: {}, dust: 0, craters: 0, slowest: 0 };
  const S = { earth, ground, mobile, log, frame: 0, clock: { t: 0 }, tasks: [], eye: new Vector3(), focus: new Vector3(), fields: { on: false, pace: () => 1, pull: () => 1, wind: (p, o) => o.set(0, 0, 0) }, skin: () => no, one: () => false, built: none, riders: none, dust: () => { log.dust++; }, sound: (k) => { log.sounds[k] = (log.sounds[k] ?? 0) + 1; } };
  for (const k of ['draw', 'undraw', 'hide', 'show', 'meets', 'felt', 'flash', 'lowered', 'trenched', 'restored', 'clear', 'plough', 'shove', 'chips', 'shake', 'splash']) S[k] = no; S.blade = new Blade(S);
  // One picture's worth of time, in the order the original keeps.
  S.update = (dt) => { const t = performance.now(); S.frame++; S.clock.t += dt; const jobs = S.tasks; S.tasks = []; for (const f of jobs) if (f(dt)) S.tasks.push(f); S.blade.peaks.run(dt); earth.tick(dt); log.slowest = Math.max(log.slowest, performance.now() - t); };
  return S;
}
