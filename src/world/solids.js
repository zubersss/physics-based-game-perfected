// What a body bumps into: trunks, walls, big stones and cliffs near the
// player. Kept as simple upright shapes and gathered afresh every few steps.
export const SLIM = 0.6;                                                        // a trunk thinner than this can be looked past

export class Solids {
  constructor(map) { this.map = map; this.posts = []; this.boxes = []; this.moving = new Set(); }      // moving: carts and the like, each keeping its own box where it is
  // more: how many times farther than for the magus himself.
  gather(x, z, more = 1) {
    const { trees, places, stones, ground, dressing, farms } = this.map, posts = this.posts = [], boxes = this.boxes = []; dressing?.posts(x, z, posts); farms?.walls(x, z, boxes);
    for (const p of trees.plants) if (p.picture && !p.gone && Math.abs(p.x - x) < 26 * more && Math.abs(p.z - z) < 26 * more) posts.push({ x: p.x, z: p.z, r: p.t.kind === 'spread' ? 0.8 * p.t.scale : 0.24 * p.t.scale, y0: p.y - 1, y1: p.y + 4.5 * p.t.scale, of: p }); else if (p.gone && !p.hidden && Math.abs(p.x - x) < 26 * more && Math.abs(p.z - z) < 26 * more) posts.push({ x: p.x, z: p.z, r: (p.t.kind === 'spread' ? 0.8 : 0.16) * p.t.scale, y0: p.y - 1, y1: p.y + p.cut[1] * p.t.scale, of: p });
    for (const c of stones.cells.values()) if (Math.abs(c.cx - ground.ox - x) < 32 && Math.abs(c.cz - ground.oz - z) < 32) for (const s of c.stones) { const r = stones.size(s); if (r > 0.34) posts.push({ x: s.x - ground.ox, z: s.z - ground.oz, r: r * 0.8, y0: s.y - 2, y1: s.y + r * 0.8, of: s }); }
    const box = (o, hx, hz, h, u = 0, v = 0) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); boxes.push({ x: o.lx + u * c + v * s, z: o.lz - u * s + v * c, c, s, hx, hz, y0: o.y - 2, y1: o.y + h, of: o }); };
    for (const h of places.homes) if (h.plan !== 5 && Math.abs(h.lx - x) < 34 * Math.min(more, 3) && Math.abs(h.lz - z) < 34 * Math.min(more, 3)) { const left = h.broken ? this.map.powers?.ruin.walls(h) : null; if (left) { for (const w of left) boxes.push({ x: w.x, z: w.z, c: Math.cos(w.yaw), s: Math.sin(w.yaw), hx: w.hx, hz: w.hz, y0: w.y0, y1: w.y1, of: h }); continue; } for (const [u, v, a, b] of h.I.solid) box(h, a, b, h.tall - 0.6, u, v); }
    for (const c of places.cliffs) if (Math.abs(c.lx - x) < 60 && Math.abs(c.lz - z) < 60) { const s = this.map.V.layout.info.cliff[c.kind].size; box(c, s[0] * c.scale * 0.40, s[1] * c.scale * 0.30, s[2] * c.scale * 0.92); }
  }
  local(b, x, z) { const dx = x - b.x, dz = z - b.z; return [dx * b.c - dz * b.s, dx * b.s + dz * b.c]; }
  // Moves a body out of whatever it has walked into.
  push(p, r) {
    for (const o of this.posts) { if (p.y > o.y1 - 0.25 || p.y < o.y0) continue; const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), R = o.r + r; if (d < R && d > 1e-4) { p.x += dx / d * (R - d); p.z += dz / d * (R - d); } }
    for (const b of this.moving.size ? [...this.boxes, ...this.moving] : this.boxes) { if (p.y > b.y1 || p.y < b.y0) continue; const [u, v] = this.local(b, p.x, p.z), a = b.hx + r - Math.abs(u), c = b.hz + r - Math.abs(v); if (a <= 0 || c <= 0) continue; const du = a < c ? Math.sign(u) * a : 0, dv = a < c ? 0 : Math.sign(v) * c; p.x += du * b.c + dv * b.s; p.z += -du * b.s + dv * b.c; }
  }
  // What a ball touches; only things as wide as a wall if `big`.
  hit(x, y, z, r, big = false) {
    for (const o of this.posts) if (!(big && o.r < SLIM) && y < o.y1 && y > o.y0 && Math.hypot(x - o.x, z - o.z) < o.r + r) return o; for (const b of this.boxes) { if (y > b.y1 || y < b.y0) continue; const [u, v] = this.local(b, x, z); if (Math.abs(u) < b.hx + r && Math.abs(v) < b.hz + r) return b; } return null;
  }
  shift(dx, dz) { for (const o of [...this.posts, ...this.boxes]) { o.x -= dx; o.z -= dz; } }
}
