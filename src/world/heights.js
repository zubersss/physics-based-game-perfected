// Heights as the map files keep them: whole steps between a lowest and a highest
// height, each as the step from the one before it, low and high byte apart.
export function unstep(lo, hi, wide, rows, low, high) {
  const H = new Float32Array(wide * rows), k = (high - low) / 65535; let start = 0;
  for (let j = 0; j < rows; j++) { let v = start; for (let i = 0; i < wide; i++) { const o = j * wide + i, d = lo[o] | (hi[o] << 8); v = (v + d) & 65535; if (!i) start = v; H[o] = low + v * k; } }
  return H;
}
