// Turf that tears loose. Where things lose their weight the ground itself lets
// go in pieces: grass still standing on top, soil and roots hanging under.
// Each piece is cut from the very ground it leaves, and falls back into it.
import * as THREE from 'three/webgpu';
import { attribute, positionGeometry, vec3, vec4, float, mix, smoothstep, normalize, cross, varying, length } from 'three/tsl';
import { surface, placed, groundHeight, groundLight, airLight, MOVING_LAYER } from '../world/light.js';
import { groundSkin } from '../world/land.js';
import { noise } from './show.js';

const ROOM = 40, ROW = 12, ROUND = 14;
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), axis = new THREE.Vector3();
let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// kind: 0 grass on top, 1 soil, 2 blade, 3 root
function piece() {
  const pos = [], nor = [], kind = [], idx = [], put = (x, y, z, nx, ny, nz, k) => { const l = Math.hypot(nx, ny, nz) || 1; pos.push(x, y, z); nor.push(nx / l, ny / l, nz / l); kind.push(k); return pos.length / 3 - 1; };
  const rag = Array.from({ length: ROUND }, (_, i) => 0.80 + rand() * 0.34 + (i % 3 ? 0 : 0.08)), ring = (r, y, k, wild, up) => Array.from({ length: ROUND + 1 }, (_, j) => { const i = j % ROUND, a = i / ROUND * Math.PI * 2, w = r * rag[i] * (1 + (Math.sin(i * 5.1 + y * 9) * 0.5) * wild); return put(Math.cos(a) * w, y + Math.sin(i * 3.7 + r * 5) * wild * 0.12, Math.sin(a) * w, Math.cos(a) * (1 - Math.abs(up)), up, Math.sin(a) * (1 - Math.abs(up)), k); });
  const strip = (A, B) => { for (let i = 0; i < ROUND; i++) idx.push(A[i], A[i + 1], B[i], B[i], A[i + 1], B[i + 1]); };
  const mid = put(0, 0, 0, 0, 1, 0, 0), t1 = ring(0.55, 0, 0, 0, 1), t2 = ring(1, 0, 0, 0, 1); for (let i = 0; i < ROUND; i++) idx.push(mid, t1[i + 1], t1[i]); strip(t1, t2);
  const s0 = ring(1, 0, 1, 0, 0.2), s1 = ring(1.02, -0.16, 1, 0.12, -0.1), s2 = ring(0.72, -0.36, 1, 0.35, -0.45), s3 = ring(0.36, -0.60, 1, 0.6, -0.75), tip = put(0.05, -0.72, -0.04, 0, -1, 0, 1); strip(s0, s1); strip(s1, s2); strip(s2, s3); for (let i = 0; i < ROUND; i++) idx.push(s3[i], s3[i + 1], tip);
  for (let i = 0; i < 46; i++) { const a = rand() * 6.283, r = Math.sqrt(rand()) * 0.93, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.22 + rand() * 0.34, w = 0.022 + rand() * 0.016, f = rand() * 6.283, bx = Math.cos(f) * w, bz = Math.sin(f) * w, lx = Math.cos(a) * 0.10 + (rand() - 0.5) * 0.2, lz = Math.sin(a) * 0.10 + (rand() - 0.5) * 0.2, n = [lx * 0.8, 1, lz * 0.8]; const A = put(x - bx, -0.02, z - bz, ...n, 2), B = put(x + bx, -0.02, z + bz, ...n, 2), C = put(x + lx * 0.5 - bx * 0.7, h * 0.6, z + lz * 0.5 - bz * 0.7, ...n, 2.5), D = put(x + lx * 0.5 + bx * 0.7, h * 0.6, z + lz * 0.5 + bz * 0.7, ...n, 2.5), E = put(x + lx * 1.3, h, z + lz * 1.3, ...n, 2.9); idx.push(A, B, C, C, B, D, C, D, E); }
  for (let i = 0; i < 16; i++) { const a = rand() * 6.283, r = 0.35 + rand() * 0.5, x = Math.cos(a) * r, z = Math.sin(a) * r, y = -0.36 - (0.85 - r) * 0.4, l = 0.16 + rand() * 0.34, w = 0.012 + rand() * 0.010, f = rand() * 6.283, bx = Math.cos(f) * w, bz = Math.sin(f) * w, lx = (rand() - 0.5) * 0.3, lz = (rand() - 0.5) * 0.3, n = [Math.cos(a), 0, Math.sin(a)]; const A = put(x - bx, y + 0.1, z - bz, ...n, 3), B = put(x + bx, y + 0.1, z + bz, ...n, 3), C = put(x + lx * 0.4 - bx, y - l * 0.5, z + lz * 0.4 - bz, ...n, 3), D = put(x + lx * 0.4 + bx, y - l * 0.5, z + lz * 0.4 + bz, ...n, 3), E = put(x + lx, y - l, z + lz, ...n, 3); idx.push(A, B, C, C, B, D, C, D, E); }
  return { pos, nor, kind, idx, disc: { mid, t1, t2 } };
}

export class Clods {
  constructor(stage, map) {
    this.stage = stage; this.map = map; this.list = []; this.group = new THREE.Group(); this.group.name = 'loose turf'; stage.scene.add(this.group);
    const { V, ground } = map, s = piece(), D = this.rows = new Float32Array(ROOM * ROW), B = this.buffer = new THREE.InstancedInterleavedBuffer(D, ROW), share = (g) => { ['ca', 'cb', 'cc'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(B, 4, i * 4))); g.instanceCount = 0; return g; };
    const g = this.shape = share(new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.pos), 3)); g.setAttribute('norm', new THREE.BufferAttribute(new Float32Array(s.nor), 3)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(s.kind), 1)); g.setIndex(s.idx);
    const ca = attribute('ca', 'vec4'), cb = attribute('cb', 'vec4'), cc = attribute('cc', 'vec4'), kind = attribute('kind', 'float'), p = positionGeometry, turned = (v, r) => v.add(cross(r.xyz, cross(r.xyz, v).add(v.mul(r.w))).mul(2)), size = ca.w;
    // Where each point of it belongs in the ground: the piece keeps that slope and that colour wherever it goes.
    const H = vec3(cc.x.add(p.x.mul(size)), 0, cc.y.add(p.z.mul(size))), fit = groundHeight(H).sub(groundHeight(vec3(cc.x, 0, cc.y))), low = smoothstep(-0.05, -0.3, p.y), lump = noise(vec3(p.x.mul(4.1).add(cc.z), p.y.mul(5), p.z.mul(4.1).sub(cc.z))).mul(low), local = vec3(p.x.mul(lump.mul(0.35).add(1)).mul(size), p.y.mul(mix(1, cc.w.mul(lump.mul(0.45).add(1)), low)).mul(size).add(fit), p.z.mul(lump.mul(0.35).add(1)).mul(size)), P = ca.xyz.add(turned(local, cb));
    const home = varying(H), k = varying(kind), N = normalize(varying(turned(attribute('norm', 'vec3'), cb))), spot = varying(p.mul(size)), skin = groundSkin(V, ground, home);
    const grain = noise(spot.mul(vec3(9, 13, 9)).add(cc.z)).mul(0.5).add(noise(spot.mul(31)).mul(0.35)), soil = mix(vec3(0.105, 0.066, 0.038), vec3(0.290, 0.195, 0.115), smoothstep(-0.45, 0.55, grain)).mul(mix(0.8, 1.15, smoothstep(-0.4, 0, spot.y))), blade = smoothstep(1.5, 2, k).mul(smoothstep(3, 2.95, k)), root = smoothstep(2.95, 3, k), under = smoothstep(0.4, 0.6, k).mul(smoothstep(1.6, 1.4, k)), green = mix(skin.colour.rgb, vec3(0.115, 0.175, 0.040), 0.45).mul(k.sub(2).mul(1.1).add(0.55)), c = mix(mix(mix(skin.colour.rgb, soil, under), green, blade), vec3(0.24, 0.18, 0.12), root);
    const mat = surface({ colour: vec4(c, 1), normal: normalize(N.add(vec3(grain.mul(0.8).mul(under), grain.mul(0.5).mul(under), grain.mul(-0.6).mul(under)))), air: airLight(P), dry: true, rough: float(0.9), ao: mix(1, 0.85, under), wrap: 0.25 }); mat.side = THREE.DoubleSide; mat.positionNode = placed(P);
    const add = (geo, m, name) => { const o = new THREE.Mesh(geo, m); o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; this.group.add(o); return o; };
    this.mesh = add(g, mat, 'turf'); this.mesh.receiveShadow = true; const dark = new THREE.NodeMaterial(); dark.positionNode = P; dark.side = THREE.DoubleSide; this.shade = add(g, dark, 'turf shade'); this.shade.layers.set(MOVING_LAYER); this.shade.castShadow = true;
    // The bare hollow each leaves behind.
    const h = share(new THREE.InstancedBufferGeometry()), { mid, t1, t2 } = s.disc, idx = []; for (let i = 0; i < ROUND; i++) idx.push(mid, t1[i + 1], t1[i], t1[i], t1[i + 1], t2[i], t2[i], t1[i + 1], t2[i + 1]); h.setAttribute('position', g.attributes.position); h.setIndex(idx); this.hollow = h;
    const open = varying(length(p.xz)), Q = varying(H), rough = noise(vec3(Q.x.mul(7), cc.z, Q.z.mul(7))).mul(0.5).add(noise(vec3(Q.x.mul(23), 2, Q.z.mul(23))).mul(0.4)), pit = smoothstep(1.02, 0.62, open.add(rough.mul(0.16)));
    const bare = surface({ colour: vec4(mix(vec3(0.150, 0.100, 0.060), vec3(0.040, 0.026, 0.016), pit).mul(rough.mul(0.5).add(1)), 1), normal: normalize(vec3(rough.mul(0.5), 1, rough.mul(-0.4))), light: groundLight(Q).mul(mix(0.9, 0.45, pit)), dry: true, rough: float(0.95) }); bare.positionNode = placed(vec3(H.x, groundHeight(H).add(0.02), H.z)); bare.polygonOffset = true; bare.polygonOffsetFactor = -1; bare.polygonOffsetUnits = -4; this.scar = add(h, bare, 'hollows'); this.scar.receiveShadow = true;
  }
  // Tears one out. `seat` is how high, from 0 to 1, it will hang.
  tear(x, z, size) {
    if (this.list.length >= ROOM) return null; const { map } = this, y = map.land.height(x, z); for (const c of this.list) if (Math.hypot(c.hx - x, c.hz - z) < (c.size + size) * 1.08) return null;
    const c = { hx: x, hz: z, hy: y, x, y, z, vy: 0.5, size, seat: Math.random(), tilt: 0, want: (Math.random() - 0.5) * 1.5, way: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.35, yaw: 0, t: Math.random() * 9, seed: Math.random() * 50, deep: 0.8 + Math.random() * 0.9, falling: false, down: 0 }; this.list.push(c);
    map.bits.toss(3, Math.round(14 + 26 * size), { x, y: y + 0.05, z, spread: size, vy: 1.5, wild: 0.9, life: 5 }, true); map.bits.toss(0, Math.round(5 + 10 * size), { x, y: y + 0.1, z, spread: size, vy: 0.5, wild: 0.5, life: 1.8 }); map.wind.paint(x, z, size * 1.1, { swept: 1 }); return c;
  }
  drop() { for (const c of this.list) c.falling = true; }
  // `g` is the light place, `k` how light it is there.
  update(dt, g, k) {
    const { list, map, stage } = this, high = 1 + 3.4 * k; if (!list.length) { if (this.mesh.visible) this.mesh.visible = this.shade.visible = this.scar.visible = false; return; }
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i]; c.t += dt; if (!map.ground.has(c.hx, c.hz)) { list.splice(i, 1); continue; } if (!g || k < 0.06 || Math.hypot(c.hx - g.x, c.hz - g.z) > g.r + 1.5) c.falling = true;
      if (c.down) { c.down += dt; c.y = c.hy - Math.min(1, c.down / 2.2) ** 2 * c.size * 0.55; if (c.down > 2.4) list.splice(i, 1); continue; }
      if (!c.falling) { const at = c.hy + high * (0.35 + 0.75 * c.seat) * (1.15 - c.size * 0.45) + Math.sin(c.t * 0.8) * 0.12; c.vy += (Math.min(1.9, Math.max(-1, (at - c.y) * 0.8)) - c.vy) * Math.min(1, dt * 1.7); c.y += c.vy * dt; c.tilt += (c.want * Math.min(1, (c.y - c.hy) * 0.6) - c.tilt) * Math.min(1, dt * 0.9); c.yaw += c.spin * dt; c.way += dt * 0.12; if (Math.random() < dt * 1.6) map.bits.toss(3, 2, { x: c.x, y: c.y - c.size * 0.6, z: c.z, spread: c.size * 0.5, vy: -0.3, wild: 0.3, life: 2.5 }, true); }
      else { c.vy -= 13 * dt; const left = Math.max(0.02, c.y - c.hy), e = Math.min(1, dt * (3 + 5 / left)); c.tilt -= c.tilt * e; c.yaw -= c.yaw * e; c.y += c.vy * dt; if (c.y <= c.hy) { c.y = c.hy; c.tilt = c.yaw = 0; c.down = 1e-3; const f = Math.min(1, -c.vy / 7); map.bits.toss(3, Math.round(10 + 30 * f * c.size), { x: c.x, y: c.hy + 0.08, z: c.z, spread: c.size, vy: 1 + 2 * f, wild: 1.6, life: 3 }, true); map.bits.toss(0, Math.round(6 + 18 * f), { x: c.x, y: c.hy + 0.1, z: c.z, spread: c.size * 1.1, vy: 0.5, wild: 1.2, life: 1.8 }); if (f > 0.3) { stage.sound?.play(['hit3', 'hit4'], { at: c, gain: 0.25 + 0.5 * f * c.size, rate: 0.55, reach: 18 }); map.powers?.shock(c.x, c.hy, c.z, 0.16 * f, 12); } } }
    }
    const D = this.rows; list.forEach((c, i) => { axis.set(Math.sin(c.way), 0, Math.cos(c.way)); q.setFromAxisAngle(axis, c.tilt).multiply(q2.setFromAxisAngle(axis.set(0, 1, 0), c.yaw)); D.set([c.x, c.y + 0.015, c.z, c.size, q.x, q.y, q.z, q.w, c.hx, c.hz, c.seed, c.deep], i * ROW); }); this.buffer.needsUpdate = true; this.shape.instanceCount = this.hollow.instanceCount = list.length; this.mesh.visible = this.shade.visible = this.scar.visible = true;
  }
  shift(dx, dz) { for (const c of this.list) { c.x -= dx; c.z -= dz; c.hx -= dx; c.hz -= dz; } }
  clear() { this.list.length = 0; this.mesh.visible = this.shade.visible = this.scar.visible = false; }
}
