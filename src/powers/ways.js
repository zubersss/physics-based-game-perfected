// Small things all the powers share.
export const rnd = (n = 1) => (Math.random() - 0.5) * 2 * n, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); }, TAU = 6.2832, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const HUE = { wind: [0.85, 0.88, 0.80], storm: [0.75, 0.90, 1.5], time: [1.7, 1.15, 0.45], space: [1.0, 0.55, 2.2], gravity: [0.70, 0.50, 1.5], water: [0.55, 0.95, 1.15] };

// Outside the square there can be no hit. For all potential hits, including
// points on the boundary, use the original distance and caller's comparison.
export function nearDistance(dx, dz, radius) {
  return Math.abs(dx) > radius || Math.abs(dz) > radius ? Infinity : Math.hypot(dx, dz);
}
