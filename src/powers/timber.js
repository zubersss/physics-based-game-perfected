// Trees that break the way wood does. A trunk snaps across in long splinters
// and the crown goes over as one heavy body; a bolt of lightning splits one
// from top to bottom and the halves lean apart. Leaves burst off, bark burns.
import * as THREE from 'three/webgpu';
import { attribute, texture, int, float, vec3, vec4, varying, normalize, dot, smoothstep, uniform, modelWorldMatrix, positionWorld, mix } from 'three/tsl';
import { surface, bump, airLight } from '../world/light.js';
import { SHADOW_LAYER } from '../world/shadows.js';
import { KIND } from '../sim/bits.js';

const { Vector3, Quaternion, Matrix4 } = THREE, a = new Vector3(), b = new Vector3(), q = new Quaternion(), one = new Vector3(1, 1, 1), up = new Vector3(0, 1, 0), clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v)), rnd = (n = 1) => (Math.random() - 0.5) * 2 * n;

export class Timber {
  constructor(stage, map, bodies, fields) { this.stage = stage; this.map = map; this.bodies = bodies; this.fields = fields; this.shapes = {}; this.falling = []; this.next = []; this.cutting = false; this.fires = new Set(); this.mending = []; this.group = new THREE.Group(); this.group.name = 'torn wood'; stage.scene.add(this.group); this.mat = this.paint(); this.tears = ['snap', 'cleft'].map((n) => [0, 1].map((L) => map.V.shape(`${n}_${L}`))); }
  // Fresh wood: pale, dry, darker down in the grain.
  paint() {
    const { V } = this.map, uv = varying(attribute('uv', 'vec2')), n4 = attribute('norm', 'vec4'), ly = int(V.layout.info.props.findIndex((p) => p.name === 'bark_debris_01')), c = texture(V.tex.props_c, uv).depth(ly), d = texture(V.tex.props_n, uv).depth(ly), N = normalize(varying(modelWorldMatrix.mul(vec4(n4.xyz, 0)).xyz)); this.char = uniform(0).onObjectUpdate(({ object }, self) => { self.value = object.userData.char ?? 0; });
    const l = dot(c.rgb, vec3(0.33, 0.45, 0.22)), wood = mix(vec3(0.20, 0.095, 0.035), vec3(0.95, 0.66, 0.36), smoothstep(0.02, 0.34, l)), burnt = this.char, ember = smoothstep(0.35, 0.8, burnt).mul(smoothstep(0.10, 0.02, l));
    return surface({ colour: vec4(wood.mul(mix(vec3(1), vec3(0.08, 0.07, 0.065), burnt)), 1), normal: normalize(bump(N, uv, d.xy, float(1.2))), smooth: N, ao: smoothstep(0, 0.16, l).mul(0.6).add(0.4), wrap: 0.1, glow: vec3(4, 0.9, 0.12).mul(ember).mul(0.35), gloss: float(0.05), rough: d.z, air: airLight(positionWorld) }, { side: THREE.DoubleSide });
  }
  tear(kind, size) { const o = new THREE.Group(), [near, far] = this.tears[kind === 'snap' ? 0 : 1]; const eye = new THREE.Mesh(near, this.mat), shade = new THREE.Mesh(far, this.mat); shade.layers.set(SHADOW_LAYER); shade.castShadow = true; eye.receiveShadow = shade.receiveShadow = true; o.eye = eye; o.shade = shade; o.char = (v) => { eye.userData.char = shade.userData.char = v; }; o.size = size; for (const m of [eye, shade]) { m.matrixAutoUpdate = false; m.frustumCulled = false; o.add(m); } this.group.add(o); o.put = (M) => { for (const m of [eye, shade]) { m.matrix.copy(M); m.matrixWorldNeedsUpdate = true; } }; return o; }

  // Where a kind's trunk runs, and where its boughs end.
  shape(kind) {
    if (this.shapes[kind]) return this.shapes[kind]; const { V } = this.map, P = V.array(`${kind}0.p`), I = V.array(`${kind}0.i`), S = {}, top = V.layout.info[kind].height;
    // Only the part of the trunk where it is ever cut, picked out once.
    const low = []; for (let t = 0; t < I.length; t += 3) { const u = P[I[t] * 3 + 1], v = P[I[t + 1] * 3 + 1], w = P[I[t + 2] * 3 + 1]; if (Math.min(u, v, w) < 1.4 && Math.max(u, v, w) > 0.45) low.push(t); }
    S.at = (h) => { let n = 0, x = 0, z = 0; const pts = []; for (const t of low) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const p = I[t + i] * 3, r = I[t + j] * 3, y0 = P[p + 1] - h, y1 = P[r + 1] - h; if (y0 * y1 >= 0) continue; const k = y0 / (y0 - y1), X = P[p] + (P[r] - P[p]) * k, Z = P[p + 2] + (P[r + 2] - P[p + 2]) * k; pts.push([X, Z]); x += X; z += Z; n++; } if (!n) return [0, 0, 0.08]; x /= n; z /= n; pts.sort((u, v) => Math.hypot(u[0] - x, u[1] - z) - Math.hypot(v[0] - x, v[1] - z)); const e = pts[Math.floor(pts.length * 0.8)]; return [x, z, Math.hypot(e[0] - x, e[1] - z)]; };
    // The stems a cut at this height goes through, for trees that grow several from one foot.
    S.stems = (h) => {
      const pts = [], groups = []; for (const t of low) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const p = I[t + i] * 3, r = I[t + j] * 3, y0 = P[p + 1] - h, y1 = P[r + 1] - h; if (y0 * y1 < 0) { const k = y0 / (y0 - y1); pts.push([P[p] + (P[r] - P[p]) * k, P[p + 2] + (P[r + 2] - P[p + 2]) * k]); } }
      while (pts.length) { const g = [pts.pop()]; for (let n = 0; n < g.length; n++) for (let m = pts.length - 1; m >= 0; m--) if (Math.hypot(pts[m][0] - g[n][0], pts[m][1] - g[n][1]) < 0.065) g.push(...pts.splice(m, 1)); const x = g.reduce((s, q) => s + q[0], 0) / g.length, z = g.reduce((s, q) => s + q[1], 0) / g.length, d = g.map((q) => Math.hypot(q[0] - x, q[1] - z)).sort((a, b) => a - b); groups.push([x, z, d[Math.floor(d.length * 0.8)]]); }
      const most = Math.max(0, ...groups.map((g) => g[2])); return groups.filter((g) => g[2] > most * 0.3 && g[2] > 0.015).sort((a, b) => b[2] - a[2]).slice(0, 6);
    };
    // The far ends of the boughs, spread out as widely as they go. The winter trees are wide
    // and bare: on their low boughs they would stay standing, so only the crown bears them.
    const low1 = V.layout.info[kind].winter && !kind.startsWith('fir') ? 0.66 : 0.36, ends = [], from = [0, top * (low1 + 0.14), 0]; let far = null; for (let k = 0; k < 9; k++) { let best = 0; far = null; for (let i = 0; i < P.length; i += 9) { if (P[i + 1] < top * low1) continue; let d = Math.hypot(P[i] - from[0], P[i + 1] - from[1], P[i + 2] - from[2]); for (const e of ends) d = Math.min(d, Math.hypot(P[i] - e[0], P[i + 1] - e[1], P[i + 2] - e[2])); if (d > best) { best = d; far = [P[i], P[i + 1], P[i + 2]]; } } if (far) ends.push(far); }
    S.ends = ends; S.mid = [0, 1, 2].map((k) => ends.reduce((s, e) => s + e[k], 0) / ends.length); S.lean = kind === 'maple' ? [-0.72, 0.69, 0] : (() => { const c = S.at(1.0); return [1, 0, c[0]]; })(); return this.shapes[kind] = S;
  }
  // A loose part of a tree, drawn in the same lists as the standing ones.
  part(p, cut) {
    const e = new THREE.Sphere(p.ball.center.clone(), p.ball.radius * 1.15), o = { ...p, matrix: p.matrix.clone(), ball: e, cut, gone: true, hidden: false, lies: true, near: true, mirror: false, of: p, lx: 0, lz: 0, ox: 0, oz: 0, stir: 0.3, stirred: 0.3, foot: p.y - 7 }; o.mats = []; o.shift = (dx, dz) => { o.x -= dx; o.z -= dz; o.matrix.elements[12] -= dx; o.matrix.elements[14] -= dz; e.center.x -= dx; e.center.z -= dz; if (o.root) { o.root.x -= dx; o.root.z -= dz; } }; this.map.trees.extra.push(o); return o;
  }
  // Tells the map that a tree is no longer what it was. The lists are made anew
  // once at the end of the frame, however many trees went.
  relist(p) { this.map.changed = true; this.bodies.trunk(p); }
  // Brings a tree down as soon as there is time for it: one each frame, so that
  // a blow that takes a whole grove runs through it like a wave.
  fell(p, dx, dz, power = 1) { if (p.gone || p.due || !p.picture) return false; if (!this.cutting) return this.cutting = this.snap(p, dx, dz, power); p.due = true; this.next.push([p, dx, dz, power]); return true; }

  // Breaks a trunk across; the crown falls toward (dx, dz).
  snap(p, dx, dz, power = 1) {
    if (p.gone || !p.picture) return false; const S = this.shape(p.t.kind), s = p.t.scale, many = this.map.V.layout.info[p.t.kind].winter, h = many || p.t.kind === 'maple' ? 0.5 + Math.random() * 0.55 : 0.95 + Math.random() * 0.4, stems = many ? S.stems(h) : [], [cx, cz, cr] = stems[0] ?? S.at(h), r = cr * 1.12, len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(p.matrix)), foot = new Vector3(cx, h, cz).applyMatrix4(p.matrix), log = this.part(p, [h, 1e4, cx, cz]); p.cut = [-40, h, cx, cz]; p.gone = true; const was = p.bare; p.bare = 1; log.bare = was; this.map.trees.mark(p); this.map.ground.uncover(p.x, p.z, 4.5 * Math.sqrt(s));
    // The body turns about its middle: trunk, and the boughs it will land on.
    const G = new Vector3((cx + S.mid[0]) / 2, (h + S.mid[1]) / 2, (cz + S.mid[2]) / 2), at = G.clone().applyMatrix4(p.matrix), T = new Vector3(...S.mid).sub(new Vector3(cx, h, cz)), long = T.length() * s, lay = new Quaternion().setFromUnitVectors(up, T.clone().normalize()); log.G = G; log.s = s;
    const R = many || p.t.kind === 'maple' ? 0.11 : 0.55, W = many && !p.t.kind.startsWith('fir') ? 0.42 : 0.8, shapes = [{ rod: [Math.max(0.1, long / 2 - r * s), Math.max(0.1, r * s * 0.8)], q: lay }, ...S.ends.map((e) => ({ ball: R * s * 1.6, at: [(e[0] * W + S.mid[0] * (1 - W) - G.x) * s, (e[1] * 0.8 + S.mid[1] * 0.2 - G.y) * s, (e[2] * W + S.mid[2] * (1 - W) - G.z) * s], dense: 0.25 }))];
    const t = log.body = this.bodies.add({ x: at.x + dx * 0.05, y: at.y + 0.06, z: at.z + dz * 0.05, turn, shapes, density: 620, vx: dx * power * 1.1, vy: 0.3 * power, vz: dz * power * 1.1, friction: 0.95, drag: 0.1, size: 0.3 * s, floats: true, keep: true, tree: log, stuff: 0, hit: (dv) => this.land(log, dv) }); if (t) { const w = 0.5 + power * 0.45; t.body.setAngvel({ x: dz * w, y: rnd(0.3), z: -dx * w }, true); }
    log.root = foot.clone(); log.still = 0; log.leaves = 1;
    // Torn ends on the stump and on the log.
    const stump = this.tear('snap'), end = this.tear('snap'), size = r * s, spin = Math.random() * 6.28; stump.put(new Matrix4().compose(foot, turn.clone().multiply(q.setFromAxisAngle(up, spin)), a.setScalar(size))); stump.local = null; log.stump = stump; p.stump = stump; stump.at = foot.clone(); stump.turn = turn.clone().multiply(q.setFromAxisAngle(up, spin)); stump.scale1 = size;
    end.local = new Matrix4().compose(new Vector3(cx, h, cz).sub(G).multiplyScalar(s), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI).multiply(q.setFromAxisAngle(up, spin + 1)), new Vector3().setScalar(size * 0.97)); log.end = end;
    for (const [x, z, q0] of stems.slice(1)) { const w = q0 * 1.12 * s, low = this.tear('snap'), high = this.tear('snap'), f = new Vector3(x, h, z).applyMatrix4(p.matrix); low.put(new Matrix4().compose(f, stump.turn, a.setScalar(w))); high.local = new Matrix4().compose(new Vector3(x, h, z).sub(G).multiplyScalar(s), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI).multiply(q.setFromAxisAngle(up, spin + x * 50)), new Vector3().setScalar(w * 0.97)); (log.ends ??= []).push(high); (log.stumps ??= []).push(low); } this.follow(log);
    const { bits } = this.map, { sound } = this.stage; bits.toss(KIND.splinter, 60, { x: foot.x, y: foot.y, z: foot.z, spread: 0.25 * s * 0.4 + 0.2, vx: dx * 2.5, vy: 2.6, vz: dz * 2.5, wild: 3.4, life: 16 }, true); bits.toss(KIND.cloud, 3, { x: foot.x, y: foot.y, z: foot.z, spread: 0.5, vx: dx, vy: 0.8, vz: dz, wild: 0.9, life: 2.4 }); bits.toss(KIND.dust, 14, { x: foot.x, y: foot.y, z: foot.z, spread: 0.4, vy: 0.5, wild: 1.2, life: 1.6 }); this.shed(p, 220, was); sound?.crackle('wood', 1.4, foot); sound?.play(['hit3', 'hit4'], { at: foot, gain: 0.9, rate: 0.7, reach: 26 }); sound?.play(['wood1', 'wood2'], { at: foot, gain: 0.8, rate: 0.6, reach: 26 }); this.falling.push(log); this.relist(p); p.log = log; return true;
  }
  follow(o) { const t = o.body; if (!t) return; o.matrix.compose(a.set(t.x, t.y, t.z), t.q, b.setScalar(o.s)).multiply(M.makeTranslation(-o.G.x, -o.G.y, -o.G.z)); o.x = t.x; o.z = t.z; o.y = t.y; o.foot = t.y - 7; o.ball.center.set(t.x, t.y, t.z); if (o.end) for (const e of o.ends ? [o.end, ...o.ends] : [o.end]) e.put(M.compose(a.set(t.x, t.y, t.z), t.q, one).multiply(e.local)); }
  // Leaves let go all at once.
  shed(p, n, bare = p.bare) { const I = this.map.V.layout.info[p.t.kind], c = b.set(0, I.height * 0.68, 0).applyMatrix4(p.matrix), k = clamp(1 - bare, 0.1, 1); this.map.bits.toss(KIND.leaf, Math.round(n * k), { x: c.x, y: c.y, z: c.z, spread: I.reach * p.t.scale * 0.55, vy: 0.4, wild: 1.6, life: 9 }, true); }
  land(log, dv) {
    const { stage, map } = this, d = Math.hypot(log.x - stage.camera.position.x, log.z - stage.camera.position.z), k = clamp((dv - 1) / 5); if (d > 90 || (this.quiet ?? 0) > 0) return; this.quiet = 0.14; const g = map.ground.height(log.x, log.z);
    stage.sound?.play(['slam1', 'slam2'], { at: log, gain: 0.35 + 0.65 * k, rate: 0.75, reach: 30 }); stage.sound?.crackle('wood', 0.6 + k, log); stage.sound?.crackle('leaf', 1, log); map.bits.toss(KIND.dust, Math.round(10 + 34 * k), { x: log.x, y: g + 0.3, z: log.z, spread: 1.6 * log.s * 0.5, vy: 0.6, wild: 1.8, life: 2.4 }); if (k > 0.25) map.bits.toss(KIND.cloud, Math.round(3 + 11 * k), { x: log.x, y: g + 0.6, z: log.z, spread: 1.4 * log.s * 0.5, vy: 0.5, wild: 2.6, life: 3.4 }); map.bits.toss(KIND.leaf, Math.round(260 * k * (1 - log.bare)), { x: log.x, y: log.y, z: log.z, spread: 1.9 * log.s, vy: 1.8, wild: 2.6, life: 9 }, true); log.bare = Math.max(log.bare, Math.min(0.8, log.bare + 0.35 * k)); map.powers?.shock(log.x, g, log.z, 0.7 * k * Math.min(1.6, log.s / 2), 24); map.folk?.alarm(log.x, log.z, 16, 0.9);
  }

  // Splits a tree from the crown to the foot; the halves lean apart and fall.
  cleave(p, power = 1) {
    if (p.gone || !p.picture) return false; const S = this.shape(p.t.kind), s = p.t.scale, [nx, nz, off] = S.lean, was = p.bare, turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(p.matrix)), foot = new Vector3(nx * off, 0, nz * off).applyMatrix4(p.matrix), side = new Vector3(nx, 0, nz).applyQuaternion(turn), r = S.at(0.6)[2]; p.gone = p.hidden = true; p.cut = [1e4, 1e4, 0, 0]; p.bare = 1; this.map.trees.mark(p); this.map.ground.uncover(p.x, p.z, 4.5 * Math.sqrt(s)); p.halves = [];
    for (const k of [1, -1]) {
      const h = this.part(p, [k > 0 ? -60 : -70, off, nx, nz]); h.bare = clamp(was + 0.25); h.fire = 0.01; h.s = s; h.base = p.matrix.clone(); h.root = foot.clone(); h.root.y += 0.05; h.axis = new Vector3(side.z * k, 0, -side.x * k); h.side = side.clone().multiplyScalar(k); h.angle = 0.02; h.spin = 0.12 * power; h.rest = 1.02 + Math.random() * 0.22; h.split = true;
      const face = h.end = this.tear('cleft'); face.local = new Matrix4().compose(new Vector3(nx * off, 0, nz * off).multiplyScalar(1), new Quaternion().setFromAxisAngle(up, Math.atan2(nx * k, nz * k)), new Vector3(r * 1.25, 1.95, r * 1.6)); face.char(0.55); this.lean(h); this.falling.push(h); p.halves.push(h); this.fires.add(h);
    }
    const { bits } = this.map, { sound } = this.stage; for (const y of [0.4, 1.2, 2]) { const c = a.set(nx * off, y, nz * off).applyMatrix4(p.matrix); bits.toss(KIND.splinter, 55, { x: c.x, y: c.y, z: c.z, spread: 0.35, vy: 2, wild: 5.5, life: 5 }, true); bits.toss(KIND.spark, 40, { x: c.x, y: c.y, z: c.z, spread: 0.3, vy: 2.5, wild: 5, life: 1.4 }); } bits.toss(KIND.smoke, 16, { x: foot.x, y: foot.y + 1.5, z: foot.z, spread: 1, vy: 1, wild: 0.8, life: 3 }); this.shed(p, 200, was); sound?.crackle('wood', 1.5, foot); this.relist(p); return true;
  }
  lean(h) { M.makeRotationAxis(h.axis, h.angle); h.matrix.copy(h.base); const e = h.matrix.elements; e[12] -= h.root.x; e[13] -= h.root.y; e[14] -= h.root.z; h.matrix.premultiply(M); e[12] += h.root.x + h.side.x * Math.min(0.12, h.angle) * h.s * 0.4; e[13] += h.root.y; e[14] += h.root.z + h.side.z * Math.min(0.12, h.angle) * h.s * 0.4; const I = this.map.V.layout.info[h.t.kind]; h.ball.center.set(0, I.height * 0.55, 0).applyMatrix4(h.matrix); h.x = h.ball.center.x; h.z = h.ball.center.z; h.foot = h.ball.center.y - 7; h.end.put(M.copy(h.matrix).multiply(h.end.local)); }

  // --- fire -------------------------------------------------------------------
  light(p) { if (p.hidden || p.fire > 0) return; p.fire = 0.01; p.ember = 0; this.fires.add(p); }
  douse(x, z, r) { for (const p of [...this.map.trees.all()]) if (Math.hypot(p.x - x, p.z - z) < r + 1.5) { p.wet = 1; if (this.fires.delete(p)) { this.map.bits.toss(KIND.mist, 14, { x: p.ball.center.x, y: p.ball.center.y, z: p.ball.center.z, spread: 1.4, vy: 1.4, wild: 0.6, life: 2.6 }); this.stage.sound?.play(['gust2'], { at: p, gain: 0.35, rate: 1.9 }); } } }
  burn(dt) {
    const { bits, wind } = this.map; let near = 60, at = null; for (const p of [...this.fires]) {
      const k = this.fields.pace(p.x, p.z); p.fire += dt * k * (wind.rain.value > 0.3 ? 0.03 : 0.085); const c = p.ball.center, R = p.ball.radius, hot = clamp(p.fire * 5) * clamp((1.15 - p.fire) * 3), d = Math.hypot(c.x - this.stage.camera.position.x, c.z - this.stage.camera.position.z); if (d < 70) for (let n = 0; n < 2; n++) if (Math.random() < dt * k * 30 * hot) { const s = this.bough(p); if (!s) continue; bits.toss(KIND.flame, 4, { x: s.x, y: s.y + 0.08, z: s.z, spread: 0.22, vy: 1.5, wild: 0.4, life: 0.7 }); if (Math.random() < 0.4) bits.toss(KIND.smoke, 2, { x: s.x, y: s.y + 0.9, z: s.z, spread: 0.5, vy: 1.6, wild: 0.4, life: 3.4 }); if (Math.random() < 0.3) bits.toss(KIND.spark, 5, { x: s.x, y: s.y, z: s.z, spread: 0.3, vy: 2.4, wild: 1.6, life: 1.6 }); }
      if (d < near && hot > 0.1) { near = d; at = { x: c.x, y: c.y, z: c.z, k: hot }; } if (p.fire > 0.3 && !p.spread) { p.spread = true; if (this.fires.size < 7 && wind.rain.value < 0.2) for (const o of this.map.trees.close) if (o !== p && !o.gone && o.fire === 0 && Math.hypot(o.x - p.x, o.z - p.z) < 4.6 && Math.random() < 0.3) this.light(o); } if (p.fire > 1.15) { p.fire = 1.15; p.bare = 1; this.fires.delete(p); if (!p.lies) this.map.trees.mark(p); this.map.trees.woods.stale = true; }
    }
    this.blaze = at; if (at && Math.random() < dt * 5) this.stage.sound?.crackle('fire', 0.4, at);
  }
  // A place on the wood that is still there.
  bough(p) { const P = this.map.V.array(`${p.t.kind}0.p`), c = p.cut; for (let i = 0; i < 6; i++) { const j = Math.floor(Math.random() * P.length / 9) * 9, x = P[j], y = P[j + 1], z = P[j + 2]; if (c && (c[0] <= -55 ? (x * c[2] + z * c[3] - c[1]) * (c[0] > -65 ? 1 : -1) < 0 : y < c[0] || y > c[1])) continue; return a.set(x, y, z).applyMatrix4(p.matrix); } return null; }
  // Time runs backward: logs rise, halves close, leaves and bark come back.
  mend(x, z, r) {
    let did = 0; for (const p of this.map.trees.plants) { if (Math.hypot(p.x - x, p.z - z) > r + 2 || p.mending || (!p.gone && !p.fire && !(p.bare > (p.dead ?? 0)))) continue; did++; p.mending = 1; this.fires.delete(p); for (const o of [p.log, ...(p.halves ?? [])]) if (o) { this.fires.delete(o); const i = this.falling.indexOf(o); if (i >= 0) this.falling.splice(i, 1); if (o.body) { this.bodies.remove(o.body); } } const log = p.log; if (log) { log.from = log.body ? { x: log.body.x, y: log.body.y, z: log.body.z, q: log.body.q.clone() } : null; log.goal = { at: log.G.clone().applyMatrix4(p.matrix), q: new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(p.matrix)) }; } this.mending.push({ p, t: -0.25 * Math.random(), fire: p.fire }); }
    return did;
  }
  heal(dt) {
    for (const m of [...this.mending]) {
      const { p } = m, log = p.log; m.t += dt / 1.5; const t = clamp(m.t), e = t * t * (3 - 2 * t); if (log?.from) { const f = log.from, g = log.goal; log.body = { x: f.x + (g.at.x - f.x) * e, y: f.y + (g.at.y - f.y) * e + Math.sin(e * Math.PI) * 0.7, z: f.z + (g.at.z - f.z) * e, q: f.q.clone().slerp(g.q, e) }; this.follow(log); log.bare = Math.max(p.dead ?? 0, Math.min(log.bare, 1 - e)); log.fire = Math.min(log.fire, m.fire * (1 - e)); } for (const h of p.halves ?? []) { h.angle0 ??= h.angle; h.angle = h.angle0 * (1 - e); h.fire = Math.min(h.fire, 1 - e); h.bare = Math.max(p.dead ?? 0, Math.min(h.bare, 1 - e)); this.lean(h); } if (!p.gone) { p.fire = m.fire * (1 - e); p.bare = Math.max(p.dead ?? 0, Math.min(p.bare, 1 - e)); }
      if (t < 1) continue; this.mending.splice(this.mending.indexOf(m), 1); const { extra } = this.map.trees; for (const o of [log, ...(p.halves ?? [])]) if (o) { extra.splice(extra.indexOf(o), 1); if (o.end) this.group.remove(o.end); for (const e of [...(o.ends ?? []), ...(o.stumps ?? [])]) this.group.remove(e); } if (p.stump) this.group.remove(p.stump); p.cut = null; p.gone = p.hidden = false; p.fire = 0; p.bare = p.dead ?? 0; p.log = p.halves = p.stump = null; p.spread = false; p.mending = 0; p.hurt = 0; this.map.trees.unmark(p); this.map.ground.uncover(p.x, p.z, 4.5 * Math.sqrt(p.t.scale), true); this.relist(p); this.stage.sound?.play('tap', { at: p, gain: 0.4, rate: 0.6 });
    }
  }

  update(dt) {
    this.quiet = (this.quiet ?? 0) - dt; const { map } = this; let moving = false; const due = this.cutting ? null : this.next.shift(); if (due) { due[0].due = false; this.snap(...due); } this.cutting = false;
    for (const o of [...this.falling]) {
      if (o.split) { const k = this.fields.pace(o.x, o.z), h = dt * k, L = 2.2 * o.s; o.spin += (9.81 / L * Math.sin(o.angle) * 0.9 + 0.05) * h; o.angle += o.spin * h; if (o.angle > o.rest) { o.angle = o.rest; if (Math.abs(o.spin) > 0.5) { this.quiet = 0; this.land(o, 2 + o.spin * 1.6); } o.spin *= -0.18; if (Math.abs(o.spin) < 0.12) this.falling.splice(this.falling.indexOf(o), 1); } this.lean(o); moving = true; continue; }
      const t = o.body; if (!t?.body) { this.falling.splice(this.falling.indexOf(o), 1); continue; } if (t.moved) { this.follow(o); moving = true; if (Math.hypot(t.vx, t.vy, t.vz) > 3) map.powers?.crash(t, o); }
    }
    this.burn(dt); if (this.mending.length) { this.heal(dt); moving = true; }
    // The big shadow map is drawn again now and then while a tree is on its way down.
    if (moving && (this.beat = (this.beat ?? 0) + 1) % 3 === 0) map.shade = true;
  }
  shift(dx, dz) { for (const g of this.group.children) for (const m of g.children) { m.matrix.elements[12] -= dx; m.matrix.elements[14] -= dz; m.matrixWorldNeedsUpdate = true; } for (const m of this.mending) if (m.p.log?.from) { m.p.log.from.x -= dx; m.p.log.from.z -= dz; m.p.log.goal.at.x -= dx; m.p.log.goal.at.z -= dz; } }
}
const M = new Matrix4();
