// An active square of one-metre cells, anchored to the kingdom rather than
// to the camera. Only changed tiles survive outside the square (session-only).
import { Surface } from './surface.js';

const SIDE = 96, TILE = 8, CACHE_TILES = 128, SNAPSHOTS = 24;
const PLANES = ['water', 'ice', 'snow', 'warm', 'packing'];
const key = (x, z) => x * 65536 + z;
const clamp = (t) => Math.max(0, Math.min(1, t));

export class Field extends Surface {
  constructor(land) {
    super(SIDE, SIDE);
    this.land = land;
    this.tiles = new Map();
    this.warm = new Float32Array(SIDE ** 2);
    this.packing = new Float32Array(SIDE ** 2);
    this.natural = new Float32Array(SIDE ** 2);
    this.ground = new Float32Array(SIDE ** 2);
    this.reset();
  }

  reset() {
    this.tiles.clear();
    this.x0 = this.z0 = NaN;
    this.past = [];
    this.next = this.count = 0;
    for (const layer of PLANES) this[layer].fill(0);
    this.sealed.fill(0);
    this.pressure.fill(0);
  }

  get ready() { return Number.isFinite(this.x0); }
  get left() { return this.x0 - this.land.ox; }
  get top() { return this.z0 - this.land.oz; }

  // Local game coordinates in, flat cell index out. Re-basing the camera
  // changes land.ox/oz only. The stored material never needs to move.
  index(x, z) {
    const i = Math.round(x - this.left), j = Math.round(z - this.top);
    return i >= 0 && j >= 0 && i < SIDE && j < SIDE ? i + j * SIDE : -1;
  }

  center(x, z) {
    const nx = Math.round((x + this.land.ox) / TILE) * TILE - SIDE / 2;
    const nz = Math.round((z + this.land.oz) / TILE) * TILE - SIDE / 2;
    if (nx === this.x0 && nz === this.z0) return false;
    const dx = nx - this.x0, dz = nz - this.z0;
    const incoming = [], outgoing = [];
    for (let j = 0; j < SIDE; j += TILE) for (let i = 0; i < SIDE; i += TILE) {
      if (i + dx < 0 || i + dx >= SIDE || j + dz < 0 || j + dz >= SIDE || !this.ready) {
        const k = key(nx + i, nz + j);
        incoming.push([i, j, this.tiles.get(k)]);
        this.tiles.delete(k);
      }
      if (this.ready && (i - dx < 0 || i - dx >= SIDE || j - dz < 0 || j - dz >= SIDE)) {
        const tile = this.saveTile(i, j);
        if (tile) outgoing.push([key(this.x0 + i, this.z0 + j), tile]);
      }
    }
    for (const [k, tile] of outgoing) this.tiles.set(k, tile);
    while (this.tiles.size > CACHE_TILES) this.tiles.delete(this.tiles.keys().next().value);

    if (Math.abs(dx) < SIDE && Math.abs(dz) < SIDE) {
      const delta = dz * SIDE + dx;
      // Wrapped ends of rows are always overwritten by incoming tiles.
      for (const l of [...PLANES, 'natural', 'ground']) {
        this[l].copyWithin(Math.max(-delta, 0), Math.max(delta, 0));
      }
    }
    this.x0 = nx;
    this.z0 = nz;
    this.pressure.fill(0);
    this.sealed.fill(0);
    for (const [i, j, tile] of incoming) {
      for (let b = 0; b < TILE; b++) for (let a = 0; a < TILE; a++) {
        const n = i + a + SIDE * (j + b), X = this.left + i + a, Z = this.top + j + b;
        const h = this.land.height(X, Z);
        this.ground[n] = h;
        this.natural[n] = 0.09 * clamp((this.land.winter(X, Z) - 0.35) * 2);
        if (tile) {
          const off = (b * TILE + a) * PLANES.length;
          for (let c = 0; c < PLANES.length; c++) this[PLANES[c]][n] = tile[off + c];
        } else {
          this.snow[n] = this.natural[n];
          this.water[n] = this.ice[n] = this.warm[n] = this.packing[n] = 0;
        }
      }
    }
    return true;
  }

  saveTile(i, j) {
    let changed = false;
    for (let b = 0; b < TILE && !changed; b++) {
      for (let a = 0; a < TILE; a++) {
        const n = i + a + SIDE * (j + b);
        if (this.water[n] || this.ice[n] || this.snow[n] !== this.natural[n] ||
            this.warm[n] || this.packing[n]) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;
    const tile = new Float32Array(TILE ** 2 * PLANES.length);
    let off = 0;
    for (let b = 0; b < TILE; b++) for (let a = 0; a < TILE; a++) {
      const n = i + a + SIDE * (j + b);
      for (let c = 0; c < PLANES.length; c++) tile[off++] = this[PLANES[c]][n];
    }
    return tile;
  }

  // A 6-second circular history. Allocate progressively, reuse after warmup.
  record() {
    const entry = this.past[this.next] ??= {};
    entry.x = this.x0;
    entry.z = this.z0;
    for (const layer of PLANES) (entry[layer] ??= new Float32Array(SIDE ** 2)).set(this[layer]);
    this.next = (this.next + 1) % SNAPSHOTS;
    this.count = Math.min(SNAPSHOTS, this.count + 1);
  }

  // Only the ground covered by the time spell winds back. Don't modify the
  // history of unrelated terrain by teleporting material between windows.
  rewind(x, z, r) {
    if (!this.count) return false;
    this.next = (this.next + SNAPSHOTS - 1) % SNAPSHOTS;
    const entry = this.past[this.next];
    this.count--;
    this.disc(x, z, r, (n) => {
      // Stay in integer cells even if the camera's local origin is fractional.
      const a = n % SIDE + this.x0 - entry.x, b = Math.floor(n / SIDE) + this.z0 - entry.z;
      if (a >= 0 && a < SIDE && b >= 0 && b < SIDE) {
        for (const l of PLANES) this[l][n] = entry[l][b * SIDE + a];
      }
    });
    return true;
  }

  disc(x, z, radius, apply, reverse = false) {
    const l = this.left, t = this.top, x0 = Math.max(0, Math.ceil(x - l - radius));
    const x1 = Math.min(SIDE - 1, Math.floor(x - l + radius));
    const z0 = Math.max(0, Math.ceil(z - t - radius)), z1 = Math.min(SIDE - 1, Math.floor(z - t + radius));
    const r2 = radius * radius;
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const a = reverse ? x1 - i + x0 : i, b = reverse ? z1 - j + z0 : j;
      const d2 = (l + a - x) ** 2 + (t + b - z) ** 2;
      if (d2 < r2) apply(b * SIDE + a, 1 - d2 / r2, l + a, t + b);
    }
  }
}
