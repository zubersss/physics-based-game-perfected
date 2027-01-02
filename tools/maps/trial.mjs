// The trial map: one rock out of Verdigris, standing on a plain, to try the cut on.
// It is cut from the same land, point for point, that the original game cuts, so
// the two can be compared stroke by stroke. Nothing else is on it, and no player
// is ever shown it: it opens with ?map=trial.
//   node tools/checks/donor-cut.mjs <folder of phsyicsbased>      (writes .cache/donor/land.u16)
//   node tools/maps/trial.mjs
import { readFile } from 'node:fs/promises';
import { Pack } from './pack.mjs';
import { wideHeight } from '../../src/cut/net.js';

const EDGE = 1550, N = 1985, CELL = 1.5625, SIZE = 2560, COARSE = 8, PLAIN = 12, W = 512, I0 = 196, J0 = 698, RIM = 58;
const raw = await readFile(process.argv[2] ?? '.cache/donor/land.u16'), land = new Uint16Array(raw.buffer, raw.byteOffset, N * N), X = (i) => i * CELL - EDGE, smooth = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
// The rock and 400 m of land round it. Only the last sixty metres are levelled
// out, to meet the plain.
const H = new Float32Array(W * W); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = smooth((Math.min(i, j, W - 1 - i, W - 1 - j) - 3) * CELL / RIM), h = land[(J0 + j) * N + I0 + i] * 0.01 - 50; H[j * W + i] = Math.round((PLAIN + (h - PLAIN) * k + 50) * 100) * 0.01 - 50; }
const net = (x, z) => { const u = (x + EDGE) / CELL - I0, v = (z + EDGE) / CELL - J0, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= W - 1 || j >= W - 1) return PLAIN; const a = u - i, b = v - j, k = j * W + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + W] * (1 - a) + H[k + W + 1] * a) * b; };
const n = SIZE / COARSE, top = new Float32Array(n * n), m = 128, cover = new Uint8Array(m * m * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) top[j * n + i] = wideHeight(net, (i + 0.5) * COARSE - SIZE / 2, (j + 0.5) * COARSE - SIZE / 2);
// Steep places are bare rock, the rest is meadow.
for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const s = SIZE / m, x = (i + 0.5) * s - SIZE / 2, z = (j + 0.5) * s - SIZE / 2, e = 8, steep = Math.hypot(net(x + e, z) - net(x - e, z), net(x, z + e) - net(x, z - e)) / (2 * e); cover.set([0, 150, 110, smooth((steep - 0.35) / 0.4) * 255], (j * m + i) * 4); }
let low = 1e9, high = -1e9; for (const h of H) { low = Math.min(low, h); high = Math.max(high, h); } low = Math.floor(low) - 1; high = Math.ceil(high) + 1;
const pack = new Pack(), off = pack.heights('top', top, n, low, high); pack.add('cover', cover, 4); pack.heights('peak0', H, W, -50, 605.35);
// He stands where the first recorded stroke was made from.
const eye = [-845.5, 32.5], bytes = await pack.write('public/maps/trial', { name: 'trial', size: SIZE, low, high, eye: [...eye, net(...eye)], plot: false, relief: 0, rivers: 0, ways: 0, hamlets: [], houses: [], props: [], cliffs: [], trees: [], shrubs: [], rocks: [], grid: { edge: EDGE, n: N, cell: CELL }, peaks: [{ i: I0, j: J0, w: W, h: W }] });
console.log(`trial map: ${(bytes / 1e6).toFixed(2)} MB, land from ${low} to ${high} m, coarse heights within ${(off * 1000).toFixed(1)} mm`);
