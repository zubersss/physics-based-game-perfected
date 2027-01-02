// What the ground workers do. The same function runs inside a worker or, where
// workers are not allowed, on the page.
import { Atlas, TileMaker, joinStones, hillShade, RES } from './tile.js';

const view = new DataView(new ArrayBuffer(4));
function half(v) {
  view.setFloat32(0, v); const x = view.getInt32(0), s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = (x >> 12) & 0x7ff;
  if (e <= 0) { if (e < -10) return s; const k = (x & 0x7fffff) | 0x800000; return s | (k >> (14 - e)); }
  return s | (e << 10) | ((m + 1) >> 1);
}
// A height as two half-precision numbers, a round part and the rest, which
// together keep a tenth of a millimetre at any altitude.
export function splitHeights(h, out = new Uint16Array(h.length * 2)) { for (let i = 0; i < h.length; i++) { const a = Math.round(h[i] * 2) / 2; out[i * 2] = half(a); out[i * 2 + 1] = half(h[i] - a); } return out; }

export function server() {
  let atlas, maker, rocks, layer;
  return (q) => {
    if (q.init) { atlas = new Atlas(q.init); maker = new TileMaker(atlas); ({ rocks, rockLayer: layer } = q.init); return [{}]; }
    if (q.tile) {
      const [i, j] = q.tile, t = maker.make(i, j), s = maker.shade(i, j, q.sun); for (let k = 0; k < s.length; k++) t.slope[k * 4 + 2] = s[k]; delete t.near9; t.high = splitHeights(t.height);
      return [{ tile: t }, [t.height.buffer, t.high.buffer, t.ground.buffer, t.slope.buffer, t.glow.buffer, t.up.buffer, t.down.buffer]];
    }
    if (q.shade) { const s = maker.shade(q.shade[0], q.shade[1], q.sun); return [{ shade: s }, [s.buffer]]; }
    if (q.relit) { const t = maker.relit(...q.relit, q.lost); return [{ relit: t }, t.glow ? [t.glow.buffer, t.up.buffer, t.down.buffer] : []]; }
    if (q.coarse) { for (const [k, h] of q.coarse) atlas.height[k] = h; return [{}]; }
    if (q.hills) { const s = hillShade(atlas, q.sun); return [{ hills: s }, [s.buffer]]; }
    if (q.stones) { const g = joinStones(q.stones, q.level, rocks, layer, q.x, q.z); return [{ stones: g }, [g.pos.buffer, g.nor.buffer, g.uv.buffer, g.idx.buffer, ...(g.dye ? [g.dye.buffer] : [])]]; }
    return [{}];
  };
}
export { RES };
