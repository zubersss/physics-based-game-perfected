// Deer, rabbits, hens and ravens. Their movements are kept in a picture as
// the turn of every bone in every frame, so one draw call moves a whole herd.
import * as THREE from 'three/webgpu';
import { attribute, texture, textureLoad, ivec2, int, float, vec3, vec4, normalize, varying, mix, positionGeometry, positionWorld, faceDirection, dot } from 'three/tsl';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { surface, shaped, airLight, MOVING_LAYER } from '../world/light.js';

const ROOM = 48, COLS = 8, NEAR = [7, 20], KINDS = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, i8: Int8Array, u8: Uint8Array };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, k) => 1 - Math.exp(-dt * k), hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
// How near you may come, how fast they go, and how far.
const WAYS = {
  stag: { shy: 17, bolt: 9.5, turn: 2.2, tail: 1.6, stride: 0.42 }, doe: { shy: 20, bolt: 9.0, turn: 2.6, tail: 1.6, stride: 0.40 }, rabbit: { shy: 7.5, bolt: 6.5, turn: 6, tail: 0.7, stride: 0.75 }, hen: { shy: 1.7, bolt: 2.3, turn: 7, tail: 0.5, stride: 0.95 }, raven: { shy: 11, bolt: 8, turn: 1.6, tail: 1, stride: 1 },
};

export async function loadAnimals(stage, base = 'people/') {
  const loader = new KTX2Loader().detectSupport(stage.renderer), [head, raw, skin] = await Promise.all([fetch(`${base}animals.json`).then((r) => r.json()), fetch(`${base}animals.bin`).then((r) => r.arrayBuffer()), loader.loadAsync(`${base}animals_c.ktx2`)]); loader.dispose();
  const b8 = new Uint8Array(raw), blob = b8[0] === 0x1f && b8[1] === 0x8b ? await new Response(new Blob([b8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw, array = (k) => { const [at, len, , kind] = head.index[k]; return new KINDS[kind](blob, at, len); };
  skin.colorSpace = THREE.SRGBColorSpace; skin.anisotropy = 4; const poses = new THREE.DataTexture(array('poses'), 120, head.frames, THREE.RGBAFormat, THREE.HalfFloatType); poses.needsUpdate = true; return { head, skin, poses, array };
}

export class Animals {
  constructor(stage, map, D, tools) {
    Object.assign(this, D, tools); this.stage = stage; this.map = map; this.all = []; this.tick = 0; this.cells = new Map(); this.free = Array.from({ length: ROOM }, (_, i) => i); this.group = new THREE.Group(); this.group.name = 'animals'; stage.scene.add(this.group);
    this.sheet = new THREE.DataTexture(new Float32Array(COLS * ROOM * 4), COLS, ROOM, THREE.RGBAFormat, THREE.FloatType); this.sheet.needsUpdate = true; this.D = this.sheet.image.data; const mat = this.paint(), kinds = Object.keys(this.head.kinds);
    this.herds = kinds.map((k) => ({ k, levels: [0, 1, 2].map((L) => { const g = new THREE.InstancedBufferGeometry(), set = (c, n, size, norm) => g.setAttribute(n, new THREE.BufferAttribute(this.array(`${k}_${L}.${c}`), size, norm)); set('p', 'position', 3, false); set('n', 'norm', 4, true); set('u', 'uv', 2, false); set('j', 'bone', 4, false); set('w', 'tie', 4, true); g.setIndex(new THREE.BufferAttribute(this.array(`${k}_${L}.i`), 1)); const who = new THREE.InstancedBufferAttribute(new Float32Array(24), 1); who.setUsage(THREE.DynamicDrawUsage); g.setAttribute('who', who); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.name = k; m.visible = false; if (L === 1) m.layers.enable(2); this.group.add(m); return m; }), shade: null }));
    for (const h of this.herds) { const g = h.levels[1].geometry.clone(); g.setAttribute('who', new THREE.InstancedBufferAttribute(new Float32Array(24), 1)); g.attributes.who.setUsage(THREE.DynamicDrawUsage); const m = h.shade = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = true; m.layers.set(MOVING_LAYER); m.name = h.k; m.visible = false; this.group.add(m); }
  }
  paint() {
    const n4 = attribute('norm', 'vec4'), uv = varying(attribute('uv', 'vec2')), J = attribute('bone', 'uvec4'), W = attribute('tie', 'vec4'), row = int(attribute('who', 'float').add(0.5)), cell = (i) => textureLoad(this.sheet, ivec2(i, row)), spot = cell(0).toVar(), was = cell(1).toVar(), beat = cell(2).toVar(), beaten = cell(3).toVar(), q = cell(4).toVar(), qq = cell(5).toVar(), tint = varying(cell(6).rgb), b = [J.x, J.y, J.z, J.w], w = [W.x, W.y, W.z, W.w];
    const table = (f) => [0, 1, 2].map((r) => b.reduce((a, j, i) => { const v = textureLoad(this.poses, ivec2(int(j).mul(3).add(r), int(f))).mul(w[i]); return a ? a.add(v) : v; }, null)), blend = (B) => { const A = table(B.x), C = table(B.y); return [0, 1, 2].map((r) => mix(A[r], C[r], B.z).toVar()); }, spin = (Q, v) => v.add(Q.xyz.cross(Q.xyz.cross(v).add(v.mul(Q.w))).mul(2)), put = (m, v, one) => vec3(...m.map((r) => dot(r, vec4(v, one))));
    const now = blend(beat), old = table(beaten.x), P = spin(q, put(now, positionGeometry, 1).mul(spot.w)).add(spot.xyz), O = spin(qq, put(old, positionGeometry, 1).mul(was.w)).add(was.xyz), N = normalize(varying(spin(q, put(now, n4.xyz, 0)))).mul(faceDirection), open = varying(n4.w), c = texture(this.skin, uv).bias(-0.4);
    const m = surface({ colour: vec4(c.rgb.mul(tint), c.a), normal: N, smooth: N, ao: open.mul(0.75).add(0.25), open, wrap: 0.2, through: c.rgb.mul(0.10), gloss: float(0.12), rough: float(0.6), sky: this.map.V.tex.sky, air: airLight(positionWorld), farShade: true }, { side: THREE.DoubleSide, shadowSide: THREE.BackSide, alphaTest: 0.42 }); m.positionNode = shaped(P, mix(O, P, beaten.w)); return m;
  }

  add(kind, x, z, more = {}) {
    const row = this.free.shift(); if (row === undefined) return null; const s = Math.random(), clips = this.head.kinds[kind].clips, it = { kind, row, x, z, y: this.map.land.height(x, z), yaw: s * 6.283, size: 0.9 + s * 0.2, clip: 'stand', t: s * 3, old: 'stand', oldT: 0, fade: 1, rate: 1, mode: 'calm', left: s * 5, vx: 0, vy: 0, vz: 0, speed: 0, first: true, q: new THREE.Quaternion(), hx: x, hz: z, clips, ways: WAYS[kind], bank: 0, ...more }; const shade = 0.85 + s * 0.3; this.D.set([shade, shade * (0.97 + 0.06 * hash(s)), shade, 1], (row * COLS + 6) * 4); this.all.push(it); return it;
  }
  remove(it) { this.free.push(it.row); this.all.splice(this.all.indexOf(it), 1); it.gone = true; }
  set(it, clip, rate = 1) { it.rate = rate; if (it.clip === clip || !it.clips[clip]) return; it.old = it.clip; it.oldT = it.t; it.clip = clip; it.t = clip === 'run' || clip === 'walk' || clip === 'fly' ? Math.random() * 0.3 : 0; it.fade = 0; }

  // Wild animals belong to squares of land and come and go with you.
  settle(me) {
    const { map } = this, { ground, land, V } = map, S = 128, cx = Math.floor((me.x + ground.ox) / S), cz = Math.floor((me.z + ground.oz) / S), good = (x, z, wild = true) => ground.has(x, z) && land.level(x, z) < land.height(x, z) - 0.1 && Math.abs(land.height(x + 2, z) - land.height(x, z)) + Math.abs(land.height(x, z + 2) - land.height(x, z)) < 1.1 && (!wild || !V.layout.hamlets.some((h) => Math.hypot(h.x - ground.ox - x, h.z - ground.oz - z) < 34));
    for (const [k, c] of this.cells) if (!c.hens && (Math.abs(c.i - cx) > 1 || Math.abs(c.j - cz) > 1)) { for (const a of [...this.all]) if (a.cell === c) this.remove(a); this.cells.delete(k); }
    for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
      const key = i * 4096 + j; if (this.cells.has(key)) continue; const c = { i, j }, at = (n) => hash(i * 13.7 + j * 91.3 + n * 7.7), place = (n) => { for (let q = 0; q < 14; q++) { const x = (i + at(n + q)) * S - ground.ox, z = (j + at(n + q + 40)) * S - ground.oz; if (good(x, z) && land.meadow(x, z) > 0.25 && Math.hypot(x - me.x, z - me.z) > 22) return [x, z]; } return null; }; if (!ground.has((i + 0.5) * S - ground.ox, (j + 0.5) * S - ground.oz)) continue; this.cells.set(key, c);
      const near = (p, n, r) => { for (let q = 0; q < 6; q++) { const x = p[0] + (at(n * 3 + q) - 0.5) * r * 2, z = p[1] + (at(n * 5 + q + 9) - 0.5) * r * 2; if (good(x, z)) return [x, z]; } return p; };
      if (at(1) < 0.34) { const p = place(100); if (p) { const n = 2 + Math.floor(at(2) * 3); this.add('stag', ...near(p, 1, 4), { cell: c, herd: p }); for (let q = 0; q < n; q++) this.add('doe', ...near(p, 2 + q, 7), { cell: c, herd: p }); } }
      if (at(3) < 0.5) { const p = place(200); if (p) for (let q = 0; q < 1 + Math.floor(at(4) * 3); q++) this.add('rabbit', ...near(p, 20 + q, 4), { cell: c }); }
      if (at(5) < 0.4) { const p = place(300); if (p) for (let q = 0; q < 2 + Math.floor(at(6) * 3); q++) this.add('raven', ...near(p, 40 + q, 5), { cell: c }); }
    }
    // Hens live by the doors.
    V.layout.hamlets.forEach((h, n) => { const x = h.x - ground.ox, z = h.z - ground.oz, d = Math.hypot(x - me.x, z - me.z), key = `hens ${n}`, c = this.cells.get(key); if (c && d > 170) { for (const a of [...this.all]) if (a.cell === c) this.remove(a); this.cells.delete(key); } else if (!c && d < 140 && ground.has(x, z)) { const cell = { hens: true }; this.cells.set(key, cell); let left = 7; for (const home of map.places.homes) if (left > 0 && home.plan !== 5 && Math.hypot(home.lx - x, home.lz - z) < 40 && hash(home.x) > 0.35) { const w = (home.I.size?.[1] ?? 5) / 2 + 2.6, X = home.lx + Math.sin(home.yaw) * w, Z = home.lz + Math.cos(home.yaw) * w; for (let q = 0; q < 3 && left-- > 0; q++) this.add('hen', X + (hash(q + home.z) - 0.5) * 3, Z + (hash(q * 3 + home.x) - 0.5) * 3, { cell }); } } });
  }
  // Startles what is near a place.
  alarm(x, z, reach, power = 1) { for (const a of this.all) if (Math.hypot(a.x - x, a.z - z) < reach * (a.kind === 'hen' ? 0.8 : 1.6)) this.bolt(a, x, z, power); }
  bolt(a, x, z, power = 1) { if (a.mode === 'fall') return; const { ways } = a; a.mode = a.kind === 'raven' ? 'fly' : 'run'; a.left = (a.kind === 'hen' ? 1.2 : a.kind === 'rabbit' ? 2.6 : a.kind === 'raven' ? 14 : 5) * (0.8 + Math.random() * 0.5) * Math.min(1.4, 0.8 + power * 0.3); a.way = Math.atan2(a.x - x, a.z - z) + (Math.random() - 0.5) * 0.9; a.up ??= 0; if (a.kind === 'raven') a.climb = 6 + Math.random() * 9; void ways; if (a.herd) for (const o of this.all) if (o.herd === a.herd && o.mode !== 'run') { o.mode = 'run'; o.left = a.left + Math.random(); o.way = a.way + (Math.random() - 0.5) * 0.4; o.wait = Math.random() * 0.35; } }
  shove(a, vx, vy, vz) { a.vx += vx; a.vy += vy; a.vz += vz; if (Math.abs(a.vy) > 0.8) { a.mode = 'fall'; a.lie = 0; } }

  update(dt, me) {
    const { map, stage } = this, { land } = map, going = Math.hypot(me.vx ?? 0, me.vz ?? 0); if (this.tick++ % 30 === 0) this.settle(me);
    for (const a of this.all) { if (a.limbo) continue;
      const { ways } = a, d = Math.hypot(me.x - a.x, me.z - a.z), pace = this.pace(a.x, a.z), t = dt * pace; let h = land.height(a.x, a.z), pitch = 0; a.d = d; const wary = ways.shy * (going > 3 ? 1.45 : going > 0.3 ? 1 : 0.55);
      if (a.mode === 'fall') { this.fall(a, t, h); this.write(a, t); continue; } if (d < wary && a.mode !== 'run' && a.mode !== 'fly') this.bolt(a, me.x, me.z, 0.7);
      map.wind.at(a.x, a.z, wind, 0.6); const blow = Math.hypot(wind[0], wind[2]); if (blow > 15 && a.mode !== 'fly') this.shove(a, wind[0] * 0.05 * (1 + (a.kind === 'hen') * 2), 1.4, wind[2] * 0.05 * (1 + (a.kind === 'hen') * 2));
      a.left -= t; let want = 0; if (a.wait > 0) { a.wait -= t; } else if (a.mode === 'run') {
        // Bolt, bending round trunks and away from water and steep ground.
        const look = a.kind === 'hen' ? 1 : 3.5, bad = (w) => { const x = a.x + Math.sin(w) * look, z = a.z + Math.cos(w) * look, y = land.height(x, z); return (land.level(x, z) > y - 0.05 ? 3 : 0) + (Math.abs(y - h) > look * 0.6 ? 2 : 0) + (map.solids.hit(x, y + 0.6, z, 0.5) ? 4 : 0); };
        if ((this.tick + a.row) % 4 === 0) { let best = a.way, low = bad(a.way); if (low) for (const s of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4]) { const b = bad(a.way + s) + Math.abs(s) * 0.4; if (b < low) { low = b; best = a.way + s; } } a.way = best; } want = ways.bolt * (a.kind === 'hen' ? 1 : 0.9 + a.size * 0.1); if (a.left < 0) { a.mode = 'calm'; a.left = 2 + Math.random() * 3; this.set(a, 'look'); a.hx = a.x; a.hz = a.z; if (d < wary * 1.6 && a.kind !== 'hen') this.bolt(a, me.x, me.z, 0.6); }
      } else if (a.mode === 'go') { const dx = a.tx - a.x, dz = a.tz - a.z; a.way = Math.atan2(dx, dz); want = a.kind === 'hen' ? 0.55 : a.kind === 'rabbit' ? 1.5 : 1.0; if (Math.hypot(dx, dz) < 0.3 || a.left < 0) { a.mode = 'calm'; a.left = 1 + Math.random() * 3; } } else if (a.mode === 'calm' && a.left < 0) this.idle(a);
      if (a.mode === 'fly') { this.fly(a, t, me, h); this.write(a, t); continue; }
      a.speed += (want - a.speed) * ease(t, a.mode === 'run' ? 5 : 6); if (a.speed > 0.08) { const by = turn(a.way - a.yaw), s = clamp(by, -ways.turn * 2 * t, ways.turn * 2 * t); a.yaw += s; a.bank += (clamp(-s / Math.max(t, 1e-3) * a.speed * 0.02, -0.35, 0.35) - a.bank) * ease(t, 6); a.x += Math.sin(a.yaw) * a.speed * t; a.z += Math.cos(a.yaw) * a.speed * t; if (d < 26) { spot.set(a.x, h, a.z); map.solids.push(spot, a.kind === 'hen' ? 0.14 : 0.35); a.x = spot.x; a.z = spot.z; } h = land.height(a.x, a.z); const fast = a.kind === 'hen' ? 'walk' : a.speed > 1.7 ? 'run' : a.clips.hop ? 'hop' : 'run'; if (a.speed > 0.35) this.set(a, fast, a.kind === 'hen' ? a.speed / 0.42 : fast === 'run' ? clamp(a.speed * a.ways.stride / 3.6, a.kind === 'stag' || a.kind === 'doe' ? 0.45 : 0.6, 1.5) : 1); } else { a.bank *= 1 - ease(t, 6); if (a.clip === 'run' || a.clip === 'walk' || a.clip === 'hop') this.set(a, 'stand'); }
      a.y += (h - a.y) * ease(t, 16); const e = a.kind === 'stag' || a.kind === 'doe' ? 0.7 : 0.18; if (a.kind !== 'hen' && d < 60) pitch = -Math.atan2(land.height(a.x + Math.sin(a.yaw) * e, a.z + Math.cos(a.yaw) * e) - land.height(a.x - Math.sin(a.yaw) * e, a.z - Math.cos(a.yaw) * e), 2 * e); a.tip = (a.tip ?? 0) + (pitch - (a.tip ?? 0)) * ease(t, 8); eu.set(a.tip, a.yaw, a.bank); a.q.setFromEuler(eu); if (a.mode === 'run' && d < 40 && (a.kind === 'stag' || a.kind === 'doe') && a.t < t * 1.2) stage.sound?.step('grass', 0.7, a); this.write(a, t);
    }
  }
  idle(a) {
    const r = Math.random(); if (a.kind === 'raven') { this.set(a, 'stand'); a.left = 1 + r * 6; if (r > 0.6) a.yaw += (Math.random() - 0.5) * 2; if (r > 0.93) this.bolt(a, a.x + Math.random() - 0.5, a.z + Math.random() - 0.5, 0); return; }
    if (r < (a.kind === 'hen' ? 0.55 : a.kind === 'rabbit' ? 0.22 : 0.15)) { const w = Math.random() * 6.283, far = a.kind === 'hen' ? 3 : 7, x = (a.herd?.[0] ?? a.hx) + Math.sin(w) * far * Math.random(), z = (a.herd?.[1] ?? a.hz) + Math.cos(w) * far * Math.random(); if (a.kind === 'hen' || a.kind === 'rabbit') { a.tx = x; a.tz = z; a.mode = 'go'; a.left = 5; return; } }
    const clip = r < 0.75 && a.clips.graze ? 'graze' : r < 0.9 ? 'look' : 'stand'; this.set(a, clip); const c = a.clips[clip]; a.left = c[1] / c[2] * (1 + Math.floor(Math.random() * 2)) - 0.1;
  }
  fly(a, t, me, h) {
    // Up and away, a wide circle, then down again somewhere quiet.
    a.up = a.y - h; const down = a.left < 0; a.way += (0.22 + 0.2 * Math.sin(a.row)) * t; const by = turn(a.way - a.yaw), s = clamp(by, -a.ways.turn * t, a.ways.turn * t); a.yaw += s; a.bank += (clamp(-s / Math.max(t, 1e-3) * 0.55, -0.7, 0.7) - a.bank) * ease(t, 3); a.speed += (a.ways.bolt - a.speed) * ease(t, 2.5); const climb = down ? -clamp(a.up * 0.5, 0.4, 2.4) : clamp((a.climb - a.up) * 0.7, -1.5, 3.2); a.vy += (climb - a.vy) * ease(t, 2.2); a.x += Math.sin(a.yaw) * a.speed * t + wind[0] * 0.25 * t; a.z += Math.cos(a.yaw) * a.speed * t + wind[2] * 0.25 * t; a.y = Math.max(h, a.y + a.vy * t); const beat = a.vy > 0.25 || Math.sin(a.t * 0.9 + a.row) > 0.1; this.set(a, beat ? 'fly' : 'glide', 1.15); if (down) a.speed = Math.max(1.5, Math.min(a.speed, 1.5 + a.up * 1.4));
    if (down && a.up < 0.12) { if (Math.hypot(me.x - a.x, me.z - a.z) < 20 || this.map.land.level(a.x, a.z) > h) { a.left = 6; a.climb = 6; } else { a.mode = 'calm'; a.left = 3; a.y = h; a.vy = 0; a.speed = 0; a.hx = a.x; a.hz = a.z; this.set(a, 'stand'); a.bank = 0; } } eu.set(-a.vy * 0.09, a.yaw, a.bank); a.q.setFromEuler(eu);
  }
  fall(a, t, h) {
    const w = this.weight(a.x, a.z, a.y); a.vy -= 9.8 * w * t; const air = Math.exp(-t * (w < 0.3 ? 1.2 : 0.2)); a.vx *= air; a.vz *= air; if (w < 0.3) a.vy *= air; a.x += a.vx * t; a.y += a.vy * t; a.z += a.vz * t; this.set(a, a.kind === 'raven' || a.kind === 'hen' ? (a.clips.fly ? 'fly' : 'walk') : 'run', 1.6);
    if (a.y <= h && a.vy <= 0) { a.y = h; a.vy = 0; const f = Math.exp(-t * 4); a.vx *= f; a.vz *= f; a.lie += t; eu.set(0, a.yaw, 0); q1.setFromEuler(eu); a.q.slerp(q1, ease(t, 5)); if (a.lie > 0.7) { a.mode = 'calm'; this.bolt(a, a.x - Math.sin(a.yaw), a.z - Math.cos(a.yaw), 1); } } else { q1.setFromAxisAngle(ax.set(a.vz, 0.2, -a.vx).normalize(), (1 + Math.hypot(a.vx, a.vz) * 0.4) * t); a.q.premultiply(q1); }
  }
  write(a, dt) {
    const D = this.D, o = a.row * COLS * 4, [s0, n0, f0] = a.clips[a.clip]; a.t += dt * a.rate; const loop = a.clip !== 'fall', f = loop ? (a.t * f0) % n0 : Math.min(n0 - 1, a.t * f0), i = Math.floor(f), j = loop ? (i + 1) % n0 : Math.min(n0 - 1, i + 1); D.copyWithin(o + 4, o, o + 4); D.copyWithin(o + 12, o + 8, o + 12); D.copyWithin(o + 20, o + 16, o + 20); a.fade = Math.min(1, a.fade + dt * (a.mode === 'run' ? 7 : 3.2));
    D[o] = a.x; D[o + 1] = a.y; D[o + 2] = a.z; D[o + 3] = a.size; if (a.fade < 1) { const [s1, n1, f1] = a.clips[a.old]; D[o + 8] = s1 + Math.floor(a.oldT * f1) % n1; D[o + 9] = s0 + i; D[o + 10] = a.fade; } else { D[o + 8] = s0 + i; D[o + 9] = s0 + j; D[o + 10] = f - i; } D[o + 11] = 0; D[o + 16] = a.q.x; D[o + 17] = a.q.y; D[o + 18] = a.q.z; D[o + 19] = a.q.w; if (a.first) { D.copyWithin(o + 4, o, o + 4); D.copyWithin(o + 20, o + 16, o + 20); D[o + 15] = 1; a.first = false; } else D[o + 15] = 0;
  }
  // After the camera has moved: who is seen, and how finely.
  send(camera, frustum) {
    this.sheet.needsUpdate = true; const { x, y, z } = camera.position;
    for (const h of this.herds) {
      const n = [0, 0, 0]; let ns = 0; for (const a of this.all) { if (a.kind !== h.k) continue; const d = Math.hypot(a.x - x, a.y - y, a.z - z), k = h.k === 'stag' || h.k === 'doe' ? 1.6 : 0.8, L = d < NEAR[0] * k ? 0 : d < NEAR[1] * k ? 1 : 2; if (d > 170 * k) continue; ball.center.set(a.x, a.y + 0.6 * k, a.z); ball.radius = 1.4 * k; if (d < 24 && ns < 24) h.shade.geometry.attributes.who.array[ns++] = a.row; if (frustum.intersectsSphere(ball) && n[L] < 24) h.levels[L].geometry.attributes.who.array[n[L]++] = a.row; }
      h.levels.forEach((m, L) => { m.visible = n[L] > 0; m.geometry.instanceCount = n[L]; if (n[L]) m.geometry.attributes.who.needsUpdate = true; }); h.shade.visible = ns > 0; h.shade.geometry.instanceCount = ns; if (ns) h.shade.geometry.attributes.who.needsUpdate = true;
    }
  }
  shift(dx, dz) { for (const a of this.all) { a.x -= dx; a.z -= dz; a.hx -= dx; a.hz -= dz; if (a.tx !== undefined) { a.tx -= dx; a.tz -= dz; } a.first = true; } const herds = new Set(this.all.map((a) => a.herd).filter(Boolean)); for (const p of herds) { p[0] -= dx; p[1] -= dz; } }
  close() { this.sheet.dispose(); this.all = []; }
}
const wind = [0, 0, 0], spot = new THREE.Vector3(), eu = new THREE.Euler(0, 0, 0, 'YXZ'), q1 = new THREE.Quaternion(), ax = new THREE.Vector3(), ball = new THREE.Sphere();
