// The small sums that everything with bones is built on.
// Turns are stored as [x, y, z, w] inside long arrays.
export const Q = {
  mul(o, i, a, p, b, q) { const x = a[p], y = a[p + 1], z = a[p + 2], w = a[p + 3], X = b[q], Y = b[q + 1], Z = b[q + 2], W = b[q + 3]; o[i] = w * X + x * W + y * Z - z * Y; o[i + 1] = w * Y - x * Z + y * W + z * X; o[i + 2] = w * Z + x * Y - y * X + z * W; o[i + 3] = w * W - x * X - y * Y - z * Z; },
  // Turns the point (x, y, z) by the turn at a[p] and adds it to o[i].
  add(o, i, a, p, x, y, z) { const X = a[p], Y = a[p + 1], Z = a[p + 2], W = a[p + 3], tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x); o[i] += x + W * tx + Y * tz - Z * ty; o[i + 1] += y + W * ty + Z * tx - X * tz; o[i + 2] += z + W * tz + X * ty - Y * tx; },
  // The smallest turn from one direction to another, written to o[i].
  between(o, i, ax, ay, az, bx, by, bz) { const la = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = la + ax * bx + ay * by + az * bz; if (w < 1e-6 * la) { x = 1; y = z = 0; w = 0; } const l = Math.hypot(x, y, z, w) || 1; o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; o[i + 3] = w / l; },
  axis(o, i, x, y, z, a) { const s = Math.sin(a / 2); o[i] = x * s; o[i + 1] = y * s; o[i + 2] = z * s; o[i + 3] = Math.cos(a / 2); },
  // Blends b into a by t, the short way round.
  mix(o, i, b, q, t) { const s = o[i] * b[q] + o[i + 1] * b[q + 1] + o[i + 2] * b[q + 2] + o[i + 3] * b[q + 3] < 0 ? -t : t, k = 1 - t; const x = o[i] * k + b[q] * s, y = o[i + 1] * k + b[q + 1] * s, z = o[i + 2] * k + b[q + 2] * s, w = o[i + 3] * k + b[q + 3] * s, l = 1 / Math.hypot(x, y, z, w); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l; },
};
export const tmp = new Float64Array(16), wrap = (v) => v - Math.floor(v), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// Carries o[k] to a place without a jolt, closing half the gap every `half`
// seconds; o[v] is how fast it is going. The same at any frame rate.
export const spring = (o, k, v, to, half, dt) => { const y = 1.3863 / half, a = o[k] - to, b = o[v] + a * y, e = Math.exp(-y * dt); o[k] = to + e * (a + b * dt); o[v] = e * (o[v] - b * y * dt); };
