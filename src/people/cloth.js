// Loose things on a moving body: robes and skirts, cloaks, wide sleeves, hair
// and beards. Each hangs on a few short chains. A robe is a ring of eight that
// the legs push about from the inside, so a knee lifts the cloth in front of it
// and a heel carries the hem away behind.
import { Q, tmp, clamp } from './turns.js';

// pull: how firmly it keeps its cut (per second squared, at the top and at the
// hem); air: how much the air drags it; calm: how soon it stops swinging.
const FEEL = { skirt: { pull: [46, 9], air: 0.17, calm: 4.2 }, cloak: { pull: [20, 3], air: 0.17, calm: 2.4 }, sleeve: { pull: [40, 26], air: 0.16, calm: 6 }, beard: { pull: [110, 60], air: 0.10, calm: 9 }, hair: { pull: [70, 30], air: 0.15, calm: 7 } };
const STEP = 1 / 60, FAST = 7, TENT = 0.1, TURN = 0.5, PAD = 0.075;

export class Loose {
  constructor(B, pose) {
    this.B = B; this.pose = pose; this.nodes = []; this.links = []; const group = {}, { chains } = B.info, { at } = B;
    this.lines = chains.map((c) => {
      const pts = [...c.bones.map((b) => B.joint[b]), c.end], first = this.nodes.length; pts.forEach((r, i) => { const F = FEEL[c.kind], t = pts.length > 2 ? Math.max(0, i - 1) / (pts.length - 2) : 1; this.nodes.push({ r, hold: i === 0, tie: i === 0 ? c.tie : null, clear: 0.06 + 0.025 * i, up: B.parent[c.bones[0]], kind: c.kind, row: i, air: F.air, calm: F.calm, pull: F.pull[0] + (F.pull[1] - F.pull[0]) * t, x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0, sx: 0, sy: 0, sz: 0 }); });
      for (let i = 0; i + 1 < pts.length; i++) this.link(first + i, first + i + 1, 1, 1); (group[c.kind] ??= []).push({ first, n: pts.length, loop: c.loop !== undefined }); return { c, first };
    });
    // Neighbours hold together sideways; pleats give when a stride needs room.
    for (const [k, give] of [['skirt', 1.32], ['cloak', 1.35]]) (group[k] ?? []).forEach((a, i, all) => { const b = all[i + 1] ?? (a.loop ? all[0] : null); if (b) for (let r = 1; r < a.n; r++) this.link(a.first + r, b.first + r, 0.55, give); });
    const mid = B.joint[at.neck]; for (const n of this.nodes) if (n.kind === 'cloak') { const a = Math.atan2(n.r[0] - mid[0], mid[2] - n.r[2]) * TURN; n.fx = Math.sin(a); n.fz = -Math.cos(a); }
    for (const k of ['cloak', 'skirt']) { const L = this.nodes.filter((n) => n.kind === k), top = Math.max(...L.map((n) => n.r[1])); for (const n of L) if (!n.hold) n.rise = 0.02 + (top - n.r[1]) * (k === 'cloak' ? 0.58 : 0.34); }
    this.ring = group.skirt?.[0].loop ? group.skirt : null; this.cloak = this.nodes.filter((n) => n.kind === 'cloak' && !n.hold); this.hem = new Float64Array(this.ring ? this.ring.length * 4 : 0); this.way = new Float64Array(this.ring ? this.ring.length * 2 : 0);
    // Points down the inside of each leg: joint, joint, how far between, how thick.
    this.legs = ['L', 'R'].flatMap((s) => [['thigh', 'shin', 0.35, 0.105], ['thigh', 'shin', 0.7, 0.095], ['thigh', 'shin', 1, 0.085], ['shin', 'foot', 0.33, 0.085], ['shin', 'foot', 0.67, 0.075], ['shin', 'foot', 1, 0.075]].map(([a, b, t, r]) => ({ a: at[a + s] * 3, b: at[b + s] * 3, t, r: r * (B.leg / 0.856) ** 0.7, x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0 })));
    this.trunk = [['hips', 'chest', 0.185, 0.17], ['chest', 'neck', 0.18, 0.12]].map(([a, b, q, w]) => [at[a] * 3, at[b] * 3, q, w]); this.thighs = ['L', 'R'].flatMap((s) => [[at[`thigh${s}`] * 3, at[`shin${s}`] * 3, 0.115, 0.085], [at[`shin${s}`] * 3, at[`foot${s}`] * 3, 0.085, 0.075]]); this.arms = ['L', 'R'].flatMap((s) => [[at[`arm${s}`] * 3, at[`fore${s}`] * 3, 0.075, 0.065], [at[`fore${s}`] * 3, at[`hand${s}`] * 3, 0.07, 0.06]]); this.fresh = true; this.was = [0, 0, 0, 0];
  }
  link(a, b, min, max) { const p = this.nodes[a].r, q = this.nodes[b].r, l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.links.push({ a: this.nodes[a], b: this.nodes[b], min: l * min, max: l * max }); }
  // A cloak lies on the shoulders, so its top goes with them and with the arms.
  rides(n, r) { const { B, pose: { g, p } } = this; let x = 0, y = 0, z = 0; for (const [b, w] of n.tie) { const J = B.joint[b], o = b * 3; Q.mul(tmp, 0, g, b * 4, B.align, b * 4); r[0] = p[o]; r[1] = p[o + 1]; r[2] = p[o + 2]; Q.add(r, 0, tmp, 0, n.r[0] - J[0], n.r[1] - J[1], n.r[2] - J[2]); x += r[0] * w; y += r[1] * w; z += r[2] * w; } r[0] = x; r[1] = y; r[2] = z; }
  raise(dy) { for (const n of [...this.nodes, ...this.legs]) { n.y += dy; n.oy += dy; if (n.ty !== undefined) { n.ty += dy; n.sy += dy; } } this.was[1] += dy; }
  shift(dx, dz) { for (const n of [...this.nodes, ...this.legs]) { n.x -= dx; n.ox -= dx; n.z -= dz; n.oz -= dz; if (n.tx !== undefined) { n.tx -= dx; n.tz -= dz; n.sx -= dx; n.sz -= dz; } } this.was[0] -= dx; this.was[2] -= dz; }

  update(dt, ground, wind) {
    const { B, pose, nodes, links, legs, was, ring } = this, { g, p } = pose, h = clamp(dt, 1e-4, 0.1), steps = clamp(Math.ceil(h / STEP - 0.3), 1, 5), d = h / steps, r = [0, 0, 0]; if (Math.hypot(pose.x - was[0], pose.y - was[1], pose.z - was[2]) > 1.6) this.fresh = true;
    // Where each point would hang if the cloth were stiff.
    for (const n of nodes) { const u = n.up, J = B.joint[u], o = u * 3; n.sx = n.tx; n.sy = n.ty; n.sz = n.tz; Q.mul(tmp, 0, g, u * 4, B.align, u * 4); r[0] = p[o]; r[1] = p[o + 1]; r[2] = p[o + 2]; Q.add(r, 0, tmp, 0, n.r[0] - J[0], n.r[1] - J[1], n.r[2] - J[2]); if (n.tie) this.rides(n, r); n.tx = r[0]; n.ty = r[1]; n.tz = r[2]; if (this.fresh) { n.x = n.ox = n.sx = r[0]; n.y = n.oy = n.sy = r[1]; n.z = n.oz = n.sz = r[2]; n.vx = n.vy = n.vz = 0; } }
    for (const l of legs) { l.ox = l.nx ?? 0; l.oy = l.ny ?? 0; l.oz = l.nz ?? 0; l.nx = p[l.a] + (p[l.b] - p[l.a]) * l.t; l.ny = p[l.a + 1] + (p[l.b + 1] - p[l.a + 1]) * l.t; l.nz = p[l.a + 2] + (p[l.b + 2] - p[l.a + 2]) * l.t; if (this.fresh) { l.ox = l.nx; l.oy = l.ny; l.oz = l.nz; } }
    // The whole wardrobe turns most of the way with him, so a quick turn does not wind it round his legs.
    if (this.fresh) { was[3] = pose.yaw; was[0] = pose.x; was[1] = pose.y; was[2] = pose.z; } const spin = Math.atan2(Math.sin(pose.yaw - was[3]), Math.cos(pose.yaw - was[3])) * 0.75, bx = (pose.x - was[0]) / h, by = clamp((pose.y - was[1]) / h, -6, 6), bz = (pose.z - was[2]) / h;
    if (Math.abs(spin) > 1e-4) { const c = Math.cos(spin), s = Math.sin(spin); for (const n of nodes) { if (n.hold) continue; const x = n.x - was[0], z = n.z - was[2], vx = n.vx - bx, vz = n.vz - bz; n.x = was[0] + c * x + s * z; n.z = was[2] - s * x + c * z; n.vx = bx + c * vx + s * vz; n.vz = bz - s * vx + c * vz; } }
    was[0] = pose.x; was[1] = pose.y; was[2] = pose.z; was[3] = pose.yaw; if (this.fresh) this.new = true; this.fresh = false; this.out = pose.yaw; this.cos = Math.cos(pose.yaw); this.sin = Math.sin(pose.yaw); if (ring) for (let k = 0; k < ring.length; k++) { const w = pose.yaw + (k + 0.5) / ring.length * 6.2832; this.way[k * 2] = Math.sin(w); this.way[k * 2 + 1] = Math.cos(w); }
    const first = this.new; this.new = false; const rounds = first ? 24 : steps, D = first ? STEP : d; for (let q = 1; q <= rounds; q++) {
      const t = first ? 1 : q / steps; for (const l of legs) { l.x = l.ox + (l.nx - l.ox) * t; l.y = l.oy + (l.ny - l.oy) * t; l.z = l.oz + (l.nz - l.oz) * t; }
      for (const n of nodes) {
        const tx = n.sx + (n.tx - n.sx) * t, ty = n.sy + (n.ty - n.sy) * t, tz = n.sz + (n.tz - n.sz) * t; n.ox = n.x; n.oy = n.y; n.oz = n.z; if (n.hold) { n.x = tx; n.y = ty; n.z = tz; if (n.tie) for (const b of this.arms) this.behind(n, p, b, PAD); continue; }
        const ax = wind[0] - n.vx, ay = wind[1] - n.vy, az = wind[2] - n.vz, fast = Math.hypot(ax, ay, az), k = n.air * Math.min(fast, 9) * (1 + 0.32 * Math.sin(pose.time * 6.1 + n.r[0] * 9 + n.row * 1.3) * Math.min(1, fast / 5)), keep = Math.exp(-n.calm * D);
        n.vx += (ax * k + (tx - n.x) * n.pull) * D; n.vy += (ay * k - 9.8 + (ty - n.y) * n.pull) * D; n.vz += (az * k + (tz - n.z) * n.pull) * D; n.vx = bx + (n.vx - bx) * keep; n.vy = by + (n.vy - by) * keep; n.vz = bz + (n.vz - bz) * keep; n.x += n.vx * D; n.y += n.vy * D; n.z += n.vz * D;
        // Wind from below fills a cloak and a robe; it never turns them inside out over his head.
        if (n.rise && n.y > ty + n.rise) { n.y = ty + n.rise; if (n.vy > by) n.vy = by; }
      }
      for (let k = 0; k < 4; k++) {
        for (const { a, b, min, max } of links) { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, L = Math.sqrt(x * x + y * y + z * z) || 1e-6, want = L > max ? max : L < min ? min : 0; if (!want) continue; const e = (L - want) / L, wa = a.hold ? 0 : b.hold ? 1 : 0.5, wb = b.hold ? 0 : a.hold ? 1 : 0.5; a.x += x * e * wa; a.y += y * e * wa; a.z += z * e * wa; b.x -= x * e * wb; b.y -= y * e * wb; b.z -= z * e * wb; }
        if (ring) { for (const l of legs) this.inside(l); if (k > 1) for (const n of this.cloak) this.outside(n); }
        for (const n of nodes) { if (n.hold) continue; if (n.kind === 'cloak') { if (k < 2) continue; for (const b of this.trunk) this.push(n, p, b, 0.03); if (n.row < 4) for (const b of this.arms) this.behind(n, p, b, PAD + 0.025); if (!ring) for (const b of this.thighs) this.push(n, p, b, 0.08); } else if (n.kind === 'hair' || n.kind === 'beard') this.push(n, p, this.trunk[1], -0.045); }
      }
      for (const n of nodes) {
        if (n.hold) continue; const y = ground(n.x, n.z) + 0.02; if (n.y < y) { n.y = y; n.x += (n.ox - n.x) * 0.3; n.z += (n.oz - n.z) * 0.3; } n.vx = (n.x - n.ox) / D; n.vy = (n.y - n.oy) / D; n.vz = (n.z - n.oz) / D;
        const vx = n.vx - bx, vy = n.vy - by, vz = n.vz - bz, v = Math.hypot(vx, vy, vz); if (v > FAST) { const e = FAST / v; n.vx = bx + vx * e; n.vy = by + vy * e; n.vz = bz + vz * e; }
      }
    }
    // Turn each link of a chain to follow its two ends.
    for (const { c, first } of this.lines) {
      const u = B.parent[c.bones[0]]; Q.mul(tmp, 8, g, u * 4, B.align, u * 4);
      c.bones.forEach((b, i) => { const m = nodes[first + i], n = nodes[first + i + 1]; r[0] = r[1] = r[2] = 0; Q.add(r, 0, tmp, 8, n.r[0] - m.r[0], n.r[1] - m.r[1], n.r[2] - m.r[2]); Q.between(tmp, 0, r[0], r[1], r[2], n.x - m.x, n.y - m.y, n.z - m.z); Q.mul(g, b * 4, tmp, 0, tmp, 8); p[b * 3] = m.x; p[b * 3 + 1] = m.y; p[b * 3 + 2] = m.z; });
    }
  }
  // Cuts the robe across at a height: for each chain, which link it passes and
  // how far down it. False where the robe does not reach.
  slice(y) {
    const { ring, nodes, hem } = this; let any = false; for (let k = 0; k < ring.length; k++) {
      const { first, n } = ring[k], o = k * 4; let m = first; while (m < first + n - 2 && nodes[m + 1].y > y) m++; const a = nodes[m], b = nodes[m + 1], t = (a.y - y) / Math.max(1e-3, a.y - b.y); if (t < -0.2) return false; hem[o + 3] = t > 1.12 ? -1 : m; const s = clamp(t); hem[o] = a.x + (b.x - a.x) * s; hem[o + 1] = a.z + (b.z - a.z) * s; hem[o + 2] = s; if (t <= 1.12) any = true;
    } return any;
  }
  // Which way the cloth between two chains faces.
  face(k, m) { const { hem } = this, a = k * 4, b = m * 4, ex = hem[b] - hem[a], ez = hem[b + 1] - hem[a + 1], l = Math.sqrt(ex * ex + ez * ez) || 1e-6, x = -ez / l + this.way[k * 2] * 0.7, z = ex / l + this.way[k * 2 + 1] * 0.7, q = Math.sqrt(x * x + z * z) || 1; this.nx = x / q; this.nz = z / q; this.u = l; this.ex = ex / l; this.ez = ez / l; }
  // Keeps a point of a leg inside the robe, by moving the robe.
  inside(l) {
    if (!this.slice(l.y)) return; const { ring, nodes, hem } = this, K = ring.length; for (let k = 0; k < K; k++) {
      const m = (k + 1) % K, a = k * 4, b = m * 4; if (hem[a + 3] < 0 && hem[b + 3] < 0) continue; this.face(k, m); const { nx, nz } = this, dx = l.x - hem[a], dz = l.z - hem[a + 1], e = dx * nx + dz * nz + l.r; if (e <= 0) continue; const along = dx * this.ex + dz * this.ez; if (along < -0.12 || along > this.u + 0.12) continue; const u = clamp(along / this.u), s = hem[a + 2], v = hem[b + 2]; let A = hem[a + 3], C = hem[b + 3]; A = A < 0 ? -1 : A; C = C < 0 ? -1 : C;
      const w = [A < 0 ? 0 : (1 - u) * (1 - s), A < 0 ? 0 : (1 - u) * s, C < 0 ? 0 : u * (1 - v), C < 0 ? 0 : u * v], N = [nodes[A], nodes[A + 1], nodes[C], nodes[C + 1]]; let sum = 0; for (let i = 0; i < 4; i++) { if (!w[i] || N[i].hold) { w[i] = 0; continue; } sum += w[i] * w[i]; } if (sum < 0.02) continue; const f = Math.min(e, 0.12) / sum; for (let i = 0; i < 4; i++) if (w[i]) { const o = Math.min(0.16, w[i] * f); N[i].x += nx * o; N[i].z += nz * o; }
    }
  }
  // Keeps a point of the cloak behind the robe.
  outside(n) {
    if (!this.slice(n.y)) return; const { ring, hem } = this, K = ring.length; let best = -1e9, bx = 0, bz = 0; for (let k = 0; k < K; k++) { this.face(k, (k + 1) % K); const d = (n.x - hem[k * 4]) * this.nx + (n.z - hem[k * 4 + 1]) * this.nz; if (d > best) { best = d; bx = this.nx; bz = this.nz; } } if (best < n.clear) { const e = Math.min(0.1, n.clear - best); n.x += bx * e; n.z += bz * e; }
  }
  // Lays a point of the cloak over an arm that reaches out behind or beside him:
  // the cloth is lifted the way it faces and slopes off to either side.
  behind(n, p, [a, b, ra, rb], pad) {
    const ux = this.cos * n.fx + this.sin * n.fz, uz = this.cos * n.fz - this.sin * n.fx, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], qx = n.x - p[a], qy = n.y - p[a + 1], qz = n.z - p[a + 2], su = x * ux + z * uz, qu = qx * ux + qz * uz, sx = x - su * ux, sz = z - su * uz;
    const t = clamp(((qx - qu * ux) * sx + qy * y + (qz - qu * uz) * sz) / (sx * sx + y * y + sz * sz + 1e-6)), ex = qx - qu * ux - sx * t, ey = qy - y * t, ez = qz - qu * uz - sz * t, far = Math.sqrt(ex * ex + ey * ey + ez * ez), r = ra + (rb - ra) * t + pad, out = su * t - qu + Math.sqrt(Math.max(0, r * r - far * far)); if (out <= 0 || far > r + TENT) return;
    const e = Math.min(0.3, out * clamp(1 - (far - r) / TENT)); n.x += ux * e; n.z += uz * e;
  }
  // Keeps a point outside a limb.
  push(n, p, [a, b, ra, rb], pad) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], t = clamp(((n.x - p[a]) * x + (n.y - p[a + 1]) * y + (n.z - p[a + 2]) * z) / (x * x + y * y + z * z)), dx = n.x - p[a] - x * t, dy = n.y - p[a + 1] - y * t, dz = n.z - p[a + 2] - z * t, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, r = ra + (rb - ra) * t + pad; if (l < r) { const e = (r - l) / l; n.x += dx * e; n.y += dy * e; n.z += dz * e; } }
}
