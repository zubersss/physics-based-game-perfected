// Small helpers of the cut. They come from Verdigris (src/core/util.js) and are
// kept number for number, because how a cut piece falls depends on them.
import { Vector3 } from 'three/webgpu';

export const V3 = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Chance, from a seed that a test can set.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let now = rng((Math.random() * 1e9) | 0);
export const rand = () => now();
export const seed = (n) => { now = rng(n); };

// Smooth noise on the plane, about -1 to 1.
const PERM = new Uint8Array(512), G2 = new Float32Array(16);
{ const r = rng(90210), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; for (let i = 0; i < 8; i++) { G2[i * 2] = Math.cos(i * Math.PI / 4); G2[i * 2 + 1] = Math.sin(i * Math.PI / 4); } }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), g = (h, a, b) => { h = (h & 7) * 2; return G2[h] * a + G2[h + 1] * b; };
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = fade(xf), v = fade(yf), X = xi & 255, Y = yi & 255, A = PERM[X] + Y, B = PERM[X + 1] + Y;
  return 1.5 * lerp(lerp(g(PERM[A], xf, yf), g(PERM[B], xf - 1, yf), u), lerp(g(PERM[A + 1], xf, yf - 1), g(PERM[B + 1], xf - 1, yf - 1), u), v);
}
