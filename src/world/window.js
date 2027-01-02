// The ground around the player. The map is ten kilometres across; this keeps a
// 512 m square of it in fine detail and slides it along as you walk, one 128 m
// tile at a time, made by workers in the background. Its pictures wrap round:
// a new tile simply overwrites the one that fell off the far side.
//
// The scene's own coordinates stay small. When the player gets far from their
// middle, everything is moved back by a whole window at once. The player never
// sees it, and numbers never grow large enough to make things shiver.
import * as THREE from 'three/webgpu';
import TileWorker from './tile.worker.js?worker&inline';
import { server, splitHeights } from './tilework.js';
import { Atlas, TILE, RES, STEP, LIGHT, AIR } from './tile.js';
import { lens } from './light.js';
import { Massifs } from './massif.js';

export const SPAN = 512, SIDE = SPAN / TILE;
const W = SPAN / STEP, M = W - 1, mod = (a, n) => ((a % n) + n) % n;

class Crew {
  constructor(count) { this.idle = []; this.queue = []; this.asked = new Map(); this.next = 1; this.wanted = count; this.all = []; }
  async open(init) {
    try {
      this.all = Array.from({ length: this.wanted }, () => new TileWorker());
      await Promise.all(this.all.map((w) => new Promise((ok, no) => {
        w.onmessage = ({ data }) => { if (data.id === 0) { this.idle.push(w); w.onmessage = (e) => this.back(w, e.data); return data.failed ? no(new Error(data.failed)) : ok(); } };
        w.onerror = (e) => no(e.error ?? new Error(e.message ?? 'worker refused')); w.postMessage({ id: 0, ask: { init } });
      })));
    } catch (e) {                                            // no workers here: do the work between frames instead
      console.debug('ground workers unavailable:', e?.message); for (const w of this.all) w.terminate(); this.all = []; this.idle = [];
      const serve = server(); serve({ init }); this.local = serve;
    }
  }
  // `rank` is how far away the work is; nearer work goes first.
  ask(ask, rank = 0) { return new Promise((ok) => { this.queue.push({ ask, rank, ok }); this.queue.sort((a, b) => a.rank - b.rank); this.pump(); }); }
  // Something all of them have to know. No answer comes.
  tell(ask) { if (this.local) this.local(ask); else for (const w of this.all) w.postMessage({ id: -1, ask }); }
  pump() {
    if (this.local) { if (!this.timer && this.queue.length) this.timer = setTimeout(() => { this.timer = 0; const q = this.queue.shift(); if (q) q.ok(this.local(q.ask)[0]); this.pump(); }, 4); return; }
    while (this.idle.length && this.queue.length) { const w = this.idle.pop(), q = this.queue.shift(), id = this.next++; this.asked.set(id, q); w.postMessage({ id, ask: q.ask }); }
  }
  back(w, { id, out, failed }) { if (id === -1) { if (failed) console.error(failed); return; } this.idle.push(w); const q = this.asked.get(id); this.asked.delete(id); if (failed) console.error(failed); else q?.ok(out); this.pump(); }
  close() { for (const w of this.all) w.terminate(); clearTimeout(this.timer); this.queue = []; }
}

export class Ground {
  constructor(stage, V) {
    this.stage = stage; this.V = V; this.size = V.layout.size; this.ox = 0; this.oz = 0;       // map place of the scene's zero point
    this.tiles = new Map(); this.spare = new Map(); this.asked = new Set(); this.arrived = []; this.listeners = { tile: [], drop: [], shift: [] };
    this.H = new Float32Array(W * W); this.G = new Uint8Array(W * W * 4); this.S = new Uint8Array(W * W * 4); this.reach = 0; this.seen = 0; this.atlas = new Atlas(V.atlas);
    const flat = (data, n, format, type = THREE.UnsignedByteType, wrap = THREE.RepeatWrapping) => { const t = new THREE.DataTexture(data, n, n, format, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = wrap; t.needsUpdate = true; return t; };
    const box = () => { const t = new THREE.Data3DTexture(new Uint8Array((SIDE * AIR) ** 2 * 5 * 4), SIDE * AIR, SIDE * AIR, 5); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
    const m = this.maps = { high: flat(new Uint16Array(W * W * 2), W, THREE.RGFormat, THREE.HalfFloatType), slope: flat(new Uint8Array(W * W * 4), W, THREE.RGBAFormat), ground: flat(new Uint8Array(W * W * 4), W, THREE.RGBAFormat), glow: flat(new Uint8Array((SIDE * LIGHT) ** 2 * 4), SIDE * LIGHT, THREE.RGBAFormat), up: box(), down: box() };
    // The whole map, coarsely, for everything past the window.
    const { height: C, n, covers } = this.atlas, lie = new Uint8Array(n * n * 4), cell = this.atlas.cell;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, dx = (C[j * n + Math.min(n - 1, i + 1)] - C[j * n + Math.max(0, i - 1)]) / (2 * cell), dz = (C[Math.min(n - 1, j + 1) * n + i] - C[Math.max(0, j - 1) * n + i]) / (2 * cell), l = 1 / Math.hypot(dx, 1, dz); lie[o * 4] = (-dx * l * 0.5 + 0.5) * 255; lie[o * 4 + 1] = (-dz * l * 0.5 + 0.5) * 255; lie[o * 4 + 2] = lie[o * 4 + 3] = 0; }
    const { biomes } = this.atlas; if (biomes) { const q = Math.round(Math.sqrt(biomes.length / 2)) / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4, k = (Math.floor(j * q) * n * q + Math.floor(i * q)) * 2; lie[o + 2] = biomes[k]; lie[o + 3] = biomes[k + 1]; } }      // whose country it is: winter, the Pall
    const edge = THREE.ClampToEdgeWrapping; m.top = flat(splitHeights(C), n, THREE.RGFormat, THREE.HalfFloatType, edge); m.lie = flat(lie, n, THREE.RGBAFormat, undefined, edge); m.cover = flat(new Uint8Array(covers), this.atlas.m, THREE.RGBAFormat, undefined, edge); m.hills = flat(new Uint8Array((n / 2) ** 2).fill(255), n / 2, THREE.RedFormat, undefined, edge);
    if (this.atlas.peaks) { const q = this.massifs = new Massifs(this); m.peak = q.peak; m.ridge = q.ridge; this.lie = lie; }
    lens.size.value = this.size; this.staging = new Map(); this.sun = [-0.8, 0.585, -0.13]; this.crew = new Crew(2);
    this.canopy = this.reader(this.G, 4, 3, 255); this.litter = this.reader(this.G, 4, 1, 255); this.meadow = this.reader(this.G, 4, 2, 255); this.worn = this.reader(this.S, 4, 3, 204); const e = this.reader(this.G, 4, 0, 255); this.edge = (x, z) => (e(x, z) - 0.5) * 8;
    const h = this.reader(this.H, 1, 0, 1); this.height = (x, z) => (this.has(x, z) ? h(x, z) : this.atlas.coarse(x + this.ox, z + this.oz));
  }
  on(what, f) { this.listeners[what].push(f); }
  tell(what, ...a) { for (const f of this.listeners[what]) f(...a); }
  has(x, z) { return this.tiles.has(Math.floor((x + this.ox) / TILE) * 4096 + Math.floor((z + this.oz) / TILE)); }
  // Reads a wrapped map smoothly at a place in the scene.
  reader(A, stride, c, top) { return (x, z) => { const u = x / STEP - 0.5, v = z / STEP - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), a = u - i0, b = v - j0, i = i0 & M, p = (i0 + 1) & M, j = (j0 & M) * W, q = ((j0 + 1) & M) * W; return ((A[(j + i) * stride + c] * (1 - a) + A[(j + p) * stride + c] * a) * (1 - b) + (A[(q + i) * stride + c] * (1 - a) + A[(q + p) * stride + c] * a) * b) / top; }; }
  async open(x, z) {
    await this.crew.open({ ...this.V.atlas, rocks: this.V.rocks, rockLayer: this.V.layout.info.rockLayer });
    this.relight(true); this.want(x, z);
    while (this.asked.size || this.arrived.length) { await new Promise((r) => setTimeout(r, 15)); while (this.arrived.length) this.accept(this.arrived.shift(), true); }
    this.box(); this.settle(x, z, 1);
  }
  // Asks for the tiles of the square around a place, nearest first.
  want(x, z) {
    const a = Math.round((x + this.ox) / TILE) - SIDE / 2, b = Math.round((z + this.oz) / TILE) - SIDE / 2; this.a = a; this.b = b;
    for (const [key, t] of this.tiles) if (t.i < a || t.i >= a + SIDE || t.j < b || t.j >= b + SIDE) { this.tiles.delete(key); this.tell('drop', t); }
    this.crew.queue = this.crew.queue.filter((q) => { const t = q.ask.tile; if (t && !q.ask.ahead && (t[0] < a || t[0] >= a + SIDE || t[1] < b || t[1] >= b + SIDE)) { this.asked.delete(t[0] * 4096 + t[1]); return false; } return true; });
    for (let j = b; j < b + SIDE; j++) for (let i = a; i < a + SIDE; i++) {
      const key = i * 4096 + j; if (this.tiles.has(key) || this.asked.has(key)) continue; this.asked.add(key); const made = this.spare.get(key); if (made) { if (made !== true) { this.spare.delete(key); this.arrived.push(made); } continue; }
      this.crew.ask({ tile: [i, j], sun: this.sun }, Math.hypot((i + 0.5) * TILE - this.ox - x, (j + 0.5) * TILE - this.oz - z)).then(({ tile }) => this.arrived.push(tile));
    }
  }
  // Makes the ground round a far place ready before anyone goes there.
  ahead(wx, wz) {
    const a = Math.round(wx / TILE) - SIDE / 2, b = Math.round(wz / TILE) - SIDE / 2, keep = new Set(), last = this.size / 2 / TILE; for (let j = b; j < b + SIDE; j++) for (let i = a; i < a + SIDE; i++) {
      const key = i * 4096 + j; keep.add(key); if (this.tiles.has(key) || this.asked.has(key) || this.spare.has(key) || Math.abs(i + 0.5) > last || Math.abs(j + 0.5) > last) continue; this.spare.set(key, true); this.crew.ask({ tile: [i, j], sun: this.sun, ahead: true }, Math.hypot((i + 0.5) * TILE - wx, (j + 0.5) * TILE - wz) - 1e4).then(({ tile }) => { if (this.asked.has(key)) { this.spare.delete(key); this.arrived.push(tile); } else if (this.spare.get(key) === true) this.spare.set(key, tile); });
    }
    for (const key of [...this.spare.keys()]) if (!keep.has(key)) this.spare.delete(key); this.crew.queue = this.crew.queue.filter((q) => !q.ask.ahead || keep.has(q.ask.tile[0] * 4096 + q.ask.tile[1]));
  }
  // Whether the ground at a place on the map could be stood on at once.
  made(wx, wz, r = 24) { for (const u of [-r, r]) for (const v of [-r, r]) { const key = Math.floor((wx + u) / TILE) * 4096 + Math.floor((wz + v) / TILE), t = this.spare.get(key); if (!this.tiles.has(key) && (!t || t === true)) return false; } return true; }
  patch(map, data, x, y, n) {
    let s = this.staging.get(map); if (!s) { s = new THREE.DataTexture(data, n, n, map.format, map.type); s.minFilter = s.magFilter = THREE.LinearFilter; this.staging.set(map, s); }
    s.image.data = data; s.needsUpdate = true; this.stage.renderer.copyTextureToTexture(s, map, null, new THREE.Vector2(x, y));
  }
  accept(t, many = false) {
    const key = t.i * 4096 + t.j; this.asked.delete(key); if (t.i < this.a || t.i >= this.a + SIDE || t.j < this.b || t.j >= this.b + SIDE) return;
    const u = mod(t.i, SIDE), v = mod(t.j, SIDE), { maps: m } = this;
    for (let r = 0; r < RES; r++) this.G.set(t.ground.subarray(r * RES * 4, (r + 1) * RES * 4), ((v * RES + r) * W + u * RES) * 4); this.earth?.arrive(t);      // what has been cut or dug there is laid down again
    for (let r = 0; r < RES; r++) { const o = (v * RES + r) * W + u * RES; this.H.set(t.height.subarray(r * RES, (r + 1) * RES), o); this.S.set(t.slope.subarray(r * RES * 4, (r + 1) * RES * 4), o * 4); }
    this.patch(m.high, t.high, u * RES, v * RES, RES); this.patch(m.slope, t.slope, u * RES, v * RES, RES); this.patch(m.ground, t.ground, u * RES, v * RES, RES); this.patch(m.glow, t.glow, u * LIGHT, v * LIGHT, LIGHT);
    this.fill(t, u, v); if (!many) this.box();
    this.tiles.set(key, t); t.x = t.i * TILE - this.ox; t.z = t.j * TILE - this.oz; for (const k of ['height', 'high', 'ground', 'glow', 'up', 'down']) delete t[k];
    this.tell('tile', t); if (this.lost?.length) this.redo(t);
  }
  fill(t, u, v) { const { maps: m } = this, n = SIDE * AIR; for (const k of ['up', 'down']) { const to = m[k].image.data, from = t[k]; for (let h = 0; h < 5; h++) for (let r = 0; r < AIR; r++) to.set(from.subarray((h * AIR + r) * AIR * 4, (h * AIR + r + 1) * AIR * 4), ((h * n + v * AIR + r) * n + u * AIR) * 4); } }
  // Something that kept the light off has gone (or, mended, come back): the
  // bounced light round it is worked out again in the background.
  uncover(x, z, r, back = false) {
    const X = x + this.ox, Z = z + this.oz; this.lost ??= []; if (back) this.lost = this.lost.filter((q) => Math.hypot(q[0] - X, q[1] - Z) > 0.3); else if (!this.lost.some((q) => Math.hypot(q[0] - X, q[1] - Z) < 0.3)) this.lost.push([X, Z, r]); this.dim ??= new Set();
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.dim.add(Math.floor((X + a * r * 1.5) / TILE) * 4096 + Math.floor((Z + b * r * 1.5) / TILE)); clearTimeout(this.later);
    this.later = setTimeout(() => { for (const key of this.dim) { const t = this.tiles.get(key); if (t) this.redo(t, true); } this.dim.clear(); }, 350);
  }
  redo(t, all = false) { const near = this.lost.filter((q) => q[0] > t.i * TILE - 40 && q[0] < (t.i + 1) * TILE + 40 && q[1] > t.j * TILE - 40 && q[1] < (t.j + 1) * TILE + 40); if (near.length || all) this.crew.ask({ relit: [t.i, t.j], lost: near }, 20).then(({ relit: q }) => { if (!q.glow || !this.tiles.has(t.i * 4096 + t.j)) return; const u = mod(t.i, SIDE), v = mod(t.j, SIDE); this.patch(this.maps.glow, q.glow, u * LIGHT, v * LIGHT, LIGHT); this.fill(q, u, v); this.box(); }); }
  box() { this.maps.up.needsUpdate = this.maps.down.needsUpdate = true; }
  // How far out the fine ground is complete, as a square around the player.
  settle(x, z, dt) {
    let r = 400;
    for (let j = this.b - 1; j <= this.b + SIDE; j++) for (let i = this.a - 1; i <= this.a + SIDE; i++) if (!this.tiles.has(i * 4096 + j)) { const X = i * TILE - this.ox, Z = j * TILE - this.oz; r = Math.min(r, Math.max(X - x, x - X - TILE, Z - z, z - Z - TILE)); }
    r = Math.max(0, Math.min(240, r - 1)); this.reach = r < this.reach ? r : this.reach + Math.min(r - this.reach, dt * 60 + (dt >= 1 ? 999 : 0)); lens.reach.value = Math.max(this.reach, 0.01);
  }
  update(camera, dt) {
    let { x, z } = camera.position;
    if (this.hopped) this.hopped = false; else lens.jump.value.set(0, 0, 0);
    if (Math.abs(x) > SPAN * 0.7 || Math.abs(z) > SPAN * 0.7) {
      const dx = Math.round(x / SPAN) * SPAN, dz = Math.round(z / SPAN) * SPAN; this.ox += dx; this.oz += dz; x -= dx; z -= dz; camera.position.x = x; camera.position.z = z; lens.jump.value.set(dx, 0, dz); lens.origin.value.set(this.ox, this.oz);
      for (const t of this.tiles.values()) { t.x -= dx; t.z -= dz; } this.tell('shift', dx, dz);
    }
    lens.eye.value.copy(camera.position);
    const a = (x + this.ox) / TILE - SIDE / 2, b = (z + this.oz) / TILE - SIDE / 2; if (Math.abs(a - this.a) > 0.62 || Math.abs(b - this.b) > 0.62) this.want(x, z);
    const t = this.arrived.shift(); if (t) this.accept(t); else if (this.massifs?.dim.size) this.massifs.light(); this.settle(x, z, dt);
    return !!t;
  }
  // The sun has moved: work out afresh where it reaches, a tile at a time.
  relight(first = false) {
    this.shadeHills(first ? -1 : 500); this.massifs?.relight(first);
    for (const t of this.tiles.values()) this.crew.ask({ shade: [t.i, t.j], sun: this.sun }, 300).then(({ shade }) => {
      if (!this.tiles.has(t.i * 4096 + t.j)) return; const s = t.slope; for (let k = 0; k < shade.length; k++) s[k * 4 + 2] = shade[k];
      this.patch(this.maps.slope, s, mod(t.i, SIDE) * RES, mod(t.j, SIDE) * RES, RES);
    });
  }
  // A cut has changed a mountain, or the land as it is seen from afar.
  peakAgain(P) { this.massifs.again(P); }
  topAgain(list) {
    if (!list.length) return; const { atlas: A, maps: m, lie } = this, { n, cell, height: C } = A; let i0 = n, j0 = n, i1 = 0, j1 = 0; for (const [i, j] of list) { i0 = Math.min(i0, i - 1); i1 = Math.max(i1, i + 1); j0 = Math.min(j0, j - 1); j1 = Math.max(j1, j + 1); } i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(n - 1, i1); j1 = Math.min(n - 1, j1);
    const w = i1 - i0 + 1, h = j1 - j0 + 1, high = new Float32Array(w * h), face = new Uint8Array(w * h * 4); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = j * n + i, q = (j - j0) * w + i - i0, dx = (C[j * n + Math.min(n - 1, i + 1)] - C[j * n + Math.max(0, i - 1)]) / (2 * cell), dz = (C[Math.min(n - 1, j + 1) * n + i] - C[Math.max(0, j - 1) * n + i]) / (2 * cell), l = 1 / Math.hypot(dx, 1, dz); high[q] = C[o]; lie[o * 4] = (-dx * l * 0.5 + 0.5) * 255; lie[o * 4 + 1] = (-dz * l * 0.5 + 0.5) * 255; face.set(lie.subarray(o * 4, o * 4 + 4), q * 4); }
    for (const [map, data] of [[m.top, splitHeights(high)], [m.lie, face]]) { const s = new THREE.DataTexture(data, w, h, map.format, map.type); s.minFilter = s.magFilter = THREE.LinearFilter; s.needsUpdate = true; this.stage.renderer.copyTextureToTexture(s, map, null, new THREE.Vector2(i0, j0)); s.dispose(); }
    // The workers reckon with it too: for the shade that hills throw, and for what they make from here on.
    this.crew.tell({ coarse: list.map(([i, j]) => [j * n + i, C[j * n + i]]) }); clearTimeout(this.dusk); this.dusk = setTimeout(() => this.shadeHills(300), 400);
  }
  shadeHills(rank) { this.crew.ask({ hills: true, sun: this.sun }, rank).then(({ hills }) => { this.maps.hills.image.data.set(hills); this.maps.hills.needsUpdate = true; }); }
  close() { clearTimeout(this.later); clearTimeout(this.dusk); this.earth?.close(); this.massifs?.close(); this.crew.close(); for (const t of [...Object.values(this.maps), ...this.staging.values()]) t.dispose(); }
}
