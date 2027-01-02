// Local surface patch. Index = z * width + x. Bed is elevation in metres.
// All three materials use metres of water equivalent, so changing phase
// doesn't require adjusting cell volume. The caller owns terrain sampling.
export class Surface {
  constructor(width, height, cellSize = 1) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
        width < 1 || height < 1 || !(cellSize > 0) || !Number.isFinite(cellSize)) {
      throw new RangeError('Expected positive grid dimensions and cell size');
    }
    this.width = width;
    this.height = height;
    this.cellSize = cellSize;
    const n = width * height;
    this.bed = new Float32Array(n);
    this.snow = new Float32Array(n);
    this.water = new Float32Array(n);
    this.ice = new Float32Array(n);
    // Temporary head (spell pressure) and barriers do not add any mass.
    this.pressure = new Float32Array(n);
    this.sealed = new Uint8Array(n);
    // Keep millimetre differences on high mountains, round to float32 once per tick.
    this._head = new Float64Array(n);
    this._delta = new Float64Array(n);
  }

  // Depths are per event. The return value is the amount actually converted.
  melt(i, depth) {
    if (!(depth > 0) || !Number.isInteger(i) || i < 0 || i >= this.water.length) return 0;
    const ice = Math.min(depth, this.ice[i]);
    const snow = Math.min(depth - ice, this.snow[i]);
    this.ice[i] -= ice;
    this.snow[i] -= snow;
    this.water[i] += ice + snow;
    return ice + snow;
  }

  freeze(i, depth) {
    if (!(depth > 0) || !Number.isInteger(i) || i < 0 || i >= this.water.length) return 0;
    const frozen = Math.min(depth, this.water[i]);
    this.water[i] -= frozen;
    this.ice[i] += frozen;
    return frozen;
  }

  // A gust moves loose snow one cardinal cell. Sweep downwind cells first
  // when applying this to a whole area to avoid repeatedly moving one drift.
  drift(i, dx, dz, depth) {
    const { width, snow } = this;
    if (!(depth > 0) || !Number.isInteger(i) || i < 0 || i >= snow.length ||
        !Number.isInteger(dx) || !Number.isInteger(dz) || Math.abs(dx) + Math.abs(dz) !== 1) return 0;
    const x = i % width + dx, j = i + dx + dz * width;
    if (x < 0 || x >= width || j < 0 || j >= snow.length) return 0;
    const moved = Math.min(depth, snow[i]);
    snow[i] -= moved;
    snow[j] += moved;
    return moved;
  }

  // One fixed tick in seconds. Relax the free surface towards level, with
  // diffusivity 1.25 m²/s. A cell exchanges at most 1/8 of its depth per
  // edge so even four dry neighbours cannot overdraw it or flip a checkerboard.
  // Edges are closed, and any sheet of ice seals its cell until thawed.
  step(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const { width, bed, snow, water, ice, sealed, pressure, cellSize, _head: head, _delta: delta } = this;
    const n = water.length, k = Math.min(0.125, 1.25 * dt / (cellSize * cellSize));
    delta.fill(0);
    for (let i = 0; i < n; i++) head[i] = bed[i] + snow[i] + water[i] + pressure[i];

    // Visit every shared edge once, exchanging equal and opposite amounts
    // from the same snapshot. No scan-order bias and no diagonal leaks.
    for (let i = 0; i < n; i++) {
      if (ice[i] > 0 || sealed[i]) continue;
      if ((i + 1) % width !== 0 && ice[i + 1] === 0 && !sealed[i + 1]) {
        const flow = k * Math.max(-water[i + 1], Math.min(water[i], head[i] - head[i + 1]));
        delta[i] -= flow;
        delta[i + 1] += flow;
      }
      if (i + width < n && ice[i + width] === 0 && !sealed[i + width]) {
        const flow = k * Math.max(-water[i + width], Math.min(water[i], head[i] - head[i + width]));
        delta[i] -= flow;
        delta[i + width] += flow;
      }
    }
    let motion = 0;
    for (let i = 0; i < n; i++) {
      water[i] += delta[i];
      motion = Math.max(motion, Math.abs(delta[i]));
    }
    return motion;
  }
}
