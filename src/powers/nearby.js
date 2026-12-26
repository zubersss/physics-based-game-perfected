// Each cell contains every object whose padded bounds touch it, in the same
// order as the source. A query needs only one cell, with no sorting or
// duplicates. The caller still tests the exact distance and current state.
const CELL = 16, empty = [];
const key = (i, j) => i + j * 65536;

export class Nearby {
  constructor(list, padding, buildings = false, radius = null) {
    this.list = list;
    this.padding = padding;
    this.cells = new Map();
    for (const item of list) {
      const x = buildings ? item.lx : item.x, z = buildings ? item.lz : item.z;
      // A metre of slack keeps roundoff at a cell boundary conservative.
      const r = padding + 1 + (buildings ? (item.list ? item.r + 4 : item.reach + 2) : radius ? radius(item) : 0);
      // Fall back to the source scan if a transform is not usable.
      if (!(Math.abs(x) < 1e7 && Math.abs(z) < 1e7 && r >= 0 && r < 1024)) {
        this.cells = null;
        return;
      }
      const right = Math.floor((x + r) / CELL), bottom = Math.floor((z + r) / CELL);
      for (let j = Math.floor((z - r) / CELL); j <= bottom; j++) {
        for (let i = Math.floor((x - r) / CELL); i <= right; i++) {
          const id = key(i, j);
          let cell = this.cells.get(id);
          if (!cell) this.cells.set(id, cell = []);
          cell.push(item);
        }
      }
    }
  }

  at(x, z, r) {
    if (!this.cells || r > this.padding) return this.list;
    return this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? empty;
  }
}
