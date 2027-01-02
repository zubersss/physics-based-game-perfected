// Packs a map made by one of the scripts in this folder: a list of number
// arrays in one file (land.bin) and everything else as text (map.json). The
// game reads it with src/world/load.js. Shapes and textures are not packed
// again: a map names the folder it borrows them from, see src/maps.js.
import { writeFile, mkdir, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const KIND = new Map([[Float32Array, 'f32'], [Uint32Array, 'u32'], [Uint16Array, 'u16'], [Int8Array, 'i8'], [Uint8Array, 'u8']]);

export class Pack {
  constructor() { this.parts = []; this.index = {}; this.at = 0; }
  // One array under a name; `wide` is how many numbers belong together.
  add(name, a, wide = 1) { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length & 3)) & 3; this.index[name] = [this.at, a.length, wide, KIND.get(a.constructor)]; this.parts.push(b, Buffer.alloc(pad)); this.at += b.length + pad; return this; }
  // Heights as whole steps between `low` and `high`, each as the step from its
  // neighbour, low and high byte apart. They come out a fifth of the size that way.
  heights(name, H, wide, low, high) {
    const n = H.length, a = new Uint8Array(n), b = new Uint8Array(n), k = 65535 / (high - low); let start = 0, v = 0, off = 0;
    for (let o = 0; o < n; o++) { const q = Math.min(65535, Math.max(0, Math.round((H[o] - low) * k))), d = (q - (o % wide ? v : start)) & 65535; if (!(o % wide)) start = q; v = q; a[o] = d & 255; b[o] = d >> 8; off = Math.max(off, Math.abs(low + q / k - H[o])); }
    this.add(`${name}.low`, a); this.add(`${name}.high`, b); return off;
  }
  async write(dir, layout) {
    await mkdir(dir, { recursive: true }); await writeFile(join(dir, 'land.bin'), gzipSync(Buffer.concat(this.parts), { level: 9 })); await writeFile(join(dir, 'map.json'), JSON.stringify({ ...layout, index: this.index }));
    return (await stat(join(dir, 'land.bin'))).size + (await stat(join(dir, 'map.json'))).size;
  }
}
