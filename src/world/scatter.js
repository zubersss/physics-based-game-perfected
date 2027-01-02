// Small things in great numbers: grass, and leaves on the ground. The land is
// cut into squares, and what grows on one is worked out once and stays with the
// graphics chip, eight pieces to a handful. For a picture only the list of
// handfuls in view is sent, and all of one kind is a single draw call. Each
// piece finds out for itself, from how far off it is, how large it should be
// or whether it is there at all, so none of them ever pops up.
import * as THREE from 'three/webgpu';
import { attribute, textureLoad, texture, uniform, ivec2, int, vec4, float, floor, fract, length, clamp, smoothstep, max } from 'three/tsl';
import { bend, closed } from './bend.js';
import { lens } from './light.js';
import { Rows } from '../engine/rows.js';

const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(), wide = new THREE.PerspectiveCamera();

// When this frame's sowing has to stop.
export const sowing = { until: 0 };

const HAND = 8, LINE = 512, PER = LINE / HAND, SPARE = 1.2;      // pieces in a handful; places in one line of the sheet, and handfuls; how many more are kept ready than are seen
let state = 0;
const roll = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class Scatter {
  // `tries` places are looked at in every square. sow(r, x, z, put) says what
  // stands at one of them, if anything: put(x, y, z, turn 0-1, size, kind, a 0-1, b 0-1).
  // Out to `full` metres all of them are drawn; from there on fewer, and larger ones.
  constructor(stage, { tile = 4, reach, most, tries, large, full = 7, fall = 1.25, swell = 0.36, ground, sow, seed = 11, rows = 1, room }) {
    Object.assign(this, { tile, reach, most, tries, large, full, fall, swell, ground, sow, seed, ci: 0, cj: 0, thin: 1, count: 0, late: false });
    const lines = Math.ceil((room ?? most) * 4.4 / LINE); this.hands = lines * PER; this.next = 0; this.owner = new Array(this.hands).fill(null); this.rank = new Int32Array(this.hands);
    this.sheet = new THREE.DataTexture(new Float32Array(LINE * lines * 4), LINE, lines, THREE.RGBAFormat, THREE.FloatType); this.sheet.name = 'sown'; this.sheet.needsUpdate = true; this.lines = new Rows(stage, [this.sheet]);
    const list = this.list = new Float32Array(Math.ceil((room ?? most) / HAND * 1.7) * 4); this.buffer = new THREE.InstancedInterleavedBuffer(list, 4);
    this.tiles = new Map(); this.last = [1e9, 0, 9, 9]; this.stamp = 0; this.turn = 0;
    this.far = uniform(new THREE.Vector4(full, fall, swell, reach));
    const g = this.geometry = new THREE.InstancedBufferGeometry(), pos = [], which = [], idx = [];
    for (let n = 0; n < HAND; n++) for (let k = 0; k <= rows; k++) { const o = n * (rows + 1) * 2 + k * 2; pos.push(-0.5, k / rows, k, 0.5, k / rows, k); which.push(n, n); if (k) idx.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('which', new THREE.Float32BufferAttribute(which, 1)); g.setIndex(idx); g.setAttribute('hand', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0)); g.instanceCount = 0;
  }
  // For the shader: where a piece stands and how it is turned; its size, kind
  // and two numbers of its own.
  read() {
    const H = attribute('hand', 'vec4'), id = int(H.w.add(0.5)), q = textureLoad(texture(this.sheet), ivec2(id.mod(PER).mul(HAND).add(int(attribute('which', 'float').add(0.5))), id.div(PER))).toVar(), T = this.tile;
    const x = floor(q.x.div(4096)), z = q.x.sub(x.mul(4096)), t = floor(q.z.div(65536)), sa = q.z.sub(t.mul(65536)), s = floor(sa.div(256)), a = sa.sub(s.mul(256)), k = floor(q.w.div(131072)), br = q.w.sub(k.mul(131072)), b = floor(br.div(512)), rank = br.sub(b.mul(512)).div(511);
    const at = vec4(H.x.add(x.mul(T / 4095)), H.y.add(q.y), H.z.add(z.mul(T / 4095)), t.mul(50 / 255)).toVar();
    const f = this.far, off = length(lens.eye.xz.sub(closed(at.xz))), share = f.x.div(max(off, f.x)).pow(f.y).toVar(), here = clamp(share.mul(SPARE).sub(rank).div(share.mul(SPARE - 1))).mul(smoothstep(f.w, f.w.mul(0.86), off));
    return [at, vec4(s.mul(this.large / 255).mul(here).mul(share.pow(f.z.negate())), k, a.div(255), b.div(255)).toVar()];
  }
  key(i, j) { return (i + this.ci) * 65536 + j + this.cj; }
  // Works out what stands in a square, as many places as asked for.
  grow(t, i, j, upTo) {
    const { tile, sheet, large, tries } = this, D = sheet.image.data, x0 = i * tile, z0 = j * tile, base = Math.imul(i + this.ci, 73856093) ^ Math.imul(j + this.cj, 19349663) ^ Math.imul(this.seed, 83492791); let n = t.n, o = 0;
    const put = (x, y, z, turn, size, kind, a, b) => {
      const h = Math.floor(t.count / HAND); if (h >= t.hands.length) { const id = this.take(t, h); if (id < 0) return; t.hands.push(id); }
      const id = t.hands[h], c = (x_) => Math.max(0, Math.min(4095, Math.round((x_) / tile * 4095))), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255))); o = (id * HAND + t.count % HAND) * 4;
      D[o] = c(x - x0) * 4096 + c(z - z0); D[o + 1] = y - t.y; D[o + 2] = byte(turn) * 65536 + byte(size / large) * 256 + byte(a); D[o + 3] = kind * 131072 + byte(b) * 512 + Math.round(n / tries * 511);
      this.lines.mark(Math.floor(id / PER)); t.at.push(n); t.count++;
    };
    for (; n < upTo; n++) { state = (base + Math.imul(n, 0x9e3779b1)) | 0; roll(); this.sow(roll, x0 + roll() * tile, z0 + roll() * tile, put); }
    t.n = upTo;
  }
  // A place for one more handful: the next one round that nobody in this picture needs.
  take(t, rank) {
    for (let k = 0; k < this.hands; k++) {
      const id = this.next; this.next = (this.next + 1) % this.hands; const was = this.owner[id];
      if (was) { if (was.turn === this.turn || was === t) continue; this.drop(was, this.rank[id]); }
      this.owner[id] = t; this.rank[id] = rank; this.sheet.image.data.fill(0, id * HAND * 4, (id + 1) * HAND * 4); for (let q = 0; q < HAND; q++) this.sheet.image.data[(id * HAND + q) * 4 + 3] = 511; this.lines.mark(Math.floor(id / PER));
      return id;
    }
    return -1;
  }
  // A square loses its handfuls from this one on, and will grow them again when it is seen.
  drop(t, from) { for (let k = from; k < t.hands.length; k++) this.owner[t.hands[k]] = null; t.hands.length = from; if (t.count > from * HAND) { t.count = from * HAND; t.n = t.at[t.count]; t.at.length = t.count; } }
  shift(dx, dz) { this.ci += dx / this.tile; this.cj += dz / this.tile; this.last[0] = 1e9; }
  fit([reach, most, full]) { this.reach = reach; this.most = most; this.full = full; this.last[0] = 1e9; }
  again() { this.last[0] = 1e9; }
  // The ground between these two corners has changed: what stands there is worked out anew.
  mow(x0, z0, x1, z1) { const { tile, tiles } = this, a = Math.floor(x0 / tile), b = Math.floor(z0 / tile), c = Math.floor(x1 / tile), d = Math.floor(z1 / tile), gone = []; for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) { const key = this.key(i, j), t = tiles.get(key); if (t) gone.push([key, t]); } for (const [key, t] of gone) { this.drop(t, 0); tiles.delete(key); } this.again(); }
  square(i, j) { const key = this.key(i, j); let t = this.tiles.get(key); if (!t) { t = { n: 0, count: 0, hands: [], at: [], y: this.ground.height((i + 0.5) * this.tile, (j + 0.5) * this.tile), turn: -1 }; this.tiles.set(key, t); if (this.tiles.size > 9000) this.sweep(); } return t; }
  sweep() { for (const [key, t] of this.tiles) { if (t.turn === this.turn) continue; this.drop(t, 0); this.tiles.delete(key); if (this.tiles.size < 7500) break; } }
  // Makes the list anew when the view has moved enough to matter.
  fill(camera, yaw, pitch) {
    const { x, z } = camera.position, L = this.last, { tile, reach, ground, tries } = this;
    if (Math.hypot(x - L[0], z - L[1]) < 0.8 && Math.abs(yaw - L[2]) < 0.06 && Math.abs(pitch - L[3]) < 0.08 && this.stamp === bend.stamp) return this.ahead(x, z);
    this.last = [x, z, yaw, pitch]; this.stamp = bend.stamp; this.turn++;
    wide.copy(camera, false); wide.clearViewOffset(); wide.fov = camera.fov + 9; wide.updateProjectionMatrix(); wide.updateMatrixWorld();
    fr.setFromProjectionMatrix(pv.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse), camera.coordinateSystem);
    // Seen from above, how far to either side of straight ahead the view can reach. What lies
    // outside of that is passed over before anything is asked about its ground.
    const m = wide.matrixWorld.elements, ahead = Math.hypot(m[8], m[10]) || 1e-6, ax = -m[8] / ahead, az = -m[10] / ahead, up = Math.tan(wide.fov * Math.PI / 360), base = ahead - up * Math.abs(m[9]), side = base > 0.05 ? Math.atan(up * wide.aspect / base) : Math.PI;
    // Round the eye, and with the land folded also round the place it draws near.
    const R = Math.ceil(reach / tile), seen = [], round = (dx, dz) => {
      const X = x + dx, Z = z + dz, ci = Math.floor(X / tile), cj = Math.floor(Z / tile), all = dx || dz ? bend.all : 0; for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        const cx = (i + 0.5) * tile, cz = (j + 0.5) * tile, d = Math.hypot(cx - X, cz - Z); if (d > reach || (bend.focus && bend.moved(cx, cz) !== all)) continue;
        if (d > tile * 3 && side < 3 && ax * (cx - X) + az * (cz - Z) < d * Math.cos(Math.min(Math.PI, side + tile * (all ? 2 : 0.9) / d + 0.12))) continue;
        const t = this.tiles.get(this.key(i, j)); ball.center.set(cx - dx, (t ? t.y : ground.height(cx, cz)) - (all ? bend.fall : 0), cz - dz); ball.radius = tile * (all ? 2 : 0.9);
        if (d < tile * 1.3 || fr.intersectsSphere(ball)) seen.push([d, i, j]);
      }
    };
    round(0, 0); if (bend.focus) round(bend.fx * bend.all, bend.fz * bend.all); seen.sort((a, b) => a[0] - b[0]);
    // New squares are sown a few milliseconds' worth at a time, the nearest first;
    // all that grows shares those milliseconds.
    let n = 0, all = 0; const until = Math.max(sowing.until, performance.now() + 1), D = this.list, room = D.length / 4, full = this.full * this.thin; this.late = false; for (const s of seen) { const t = this.tiles.get(this.key(s[1], s[2])); if (t) t.turn = this.turn; }
    for (const [d, i, j] of seen) {
      const share = Math.min(1, (full / Math.max(full, d - tile * 0.72)) ** this.fall * SPARE), upTo = Math.ceil(share * tries); let t = this.tiles.get(this.key(i, j));
      if (!t || t.n < upTo) {
        if (!ground.has((i + 0.5) * tile, (j + 0.5) * tile)) { this.late = true; continue; }
        if (performance.now() < until) { t ??= this.square(i, j); t.turn = this.turn; this.grow(t, i, j, Math.min(tries, Math.ceil(upTo * 1.35))); } else { this.late = true; if (!t) continue; }
      }
      // As many as are thinned out only further on.
      let lo = 0, hi = t.count; while (lo < hi) { const m = (lo + hi) >> 1; if (t.at[m] < upTo) lo = m + 1; else hi = m; } all += lo; const x0 = i * tile, z0 = j * tile;
      for (let h = 0, k = Math.ceil(lo / HAND); h < k && h < t.hands.length && n < room; h++) { const o = n++ * 4; D[o] = x0; D[o + 1] = t.y; D[o + 2] = z0; D[o + 3] = t.hands[h]; }
    }
    this.far.value.set(full, this.fall, this.swell, reach); this.count = all; this.thin = all > this.most ? this.thin * (this.most / all) ** 0.5 : Math.min(1, this.thin * 1.015);
    this.geometry.instanceCount = n; this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, n * 4); this.buffer.needsUpdate = true; this.lines.send(); if (this.late) this.last[0] = 1e9;
  }
  // With time to spare, the squares behind and beside the player are sown too,
  // so that turning round finds them there.
  round(x, z) { do this.ahead(x, z, 2500); while (this.spiral && this.spiral.at < this.spiral.of.length && performance.now() < sowing.until && this.lines.stage.webgpu); }
  ahead(x, z, ms = 1.2) {
    if (!this.lines.stage.webgpu) return;
    const until = Math.min(sowing.until, performance.now() + ms), { tile, reach, tries, ground } = this, ci = Math.floor(x / tile), cj = Math.floor(z / tile), R = Math.ceil(reach * 1.08 / tile), all = (2 * R + 1) ** 2, full = this.full * this.thin; if (this.spiral?.R !== R) this.spiral = { R, of: Array.from({ length: all }, (_, k) => [k % (2 * R + 1) - R, Math.floor(k / (2 * R + 1)) - R]).filter(([a, b]) => Math.hypot(a, b) <= R).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)), at: 0, ci, cj };
    const S = this.spiral; if (S.ci !== ci || S.cj !== cj) { S.ci = ci; S.cj = cj; S.at = 0; } let sown = false;
    for (let q = 0; S.at < S.of.length && q < 700; q++, S.at++) {
      const i = ci + S.of[S.at][0], j = cj + S.of[S.at][1], cx = (i + 0.5) * tile, cz = (j + 0.5) * tile, d = Math.hypot(cx - x, cz - z), upTo = Math.ceil(Math.min(1, (full / Math.max(full, d - tile * 1.5)) ** this.fall * SPARE) * tries); let t = this.tiles.get(this.key(i, j)); if (t && t.n >= upTo) continue; if (!ground.has(cx, cz)) continue;
      if (performance.now() > until) break; t ??= this.square(i, j); const was = t.turn; t.turn = this.turn; this.grow(t, i, j, upTo); t.turn = was; sown = true;
    }
    if (sown) this.lines.send();
  }
  dispose() { this.sheet.dispose(); this.geometry.dispose(); }
}
