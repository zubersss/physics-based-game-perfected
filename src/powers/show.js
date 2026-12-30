// What a spell looks like in the air: streaks of wind, lightning, thrown
// water, ice, the shell of a bubble, a tear in space, rain.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, uniformArray, positionGeometry, positionWorld, cameraPosition, instanceIndex, vec2, vec3, vec4, float, sin, cos, cross, dot, normalize, length, mix, smoothstep, fract, floor, max, min, abs, pow, clamp, select, step, hash, varying, exp, int, atan, texture,
} from 'three/tsl';
import { surface, placed, airLight, groundHeight, hazeNode, skyAt, day, lens, lamps, inReach } from '../world/light.js';

const RIBBONS = 320, LONG = 26, FORKS = 7200, ICE = 400, RAIN = 3000;
export const glass = (out, at, before = null) => { const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = false; m.lights = false; m.fog = false; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.colorNode = vec4(0, 0, 0, 1); m.outputNode = out; if (at) m.positionNode = placed(at, before); return m; };
export const daylight = () => day.sun.mul(0.09).add(day.skyLight.mul(0.55)); export const noise = (p) => sin(p.x.mul(1.7).add(sin(p.y.mul(2.3)).mul(1.4))).mul(sin(p.y.mul(1.9).add(sin(p.z.mul(1.6)).mul(1.7)))).mul(sin(p.z.mul(2.1).add(sin(p.x.mul(1.3)).mul(1.5))));

export class Show {
  constructor(stage, map) {
    this.stage = stage; this.map = map; this.group = new THREE.Group(); this.group.name = 'spells'; stage.scene.add(this.group); this.time = uniform(0); this.lamp = [{ left: 0 }, { left: 0 }]; this.bolts = []; this.veils = []; this.waves = []; this.balls = []; this.crystals = [];
    this.ribbon = this.buildRibbons(); this.fork = this.buildFork(); this.rain = this.buildRain(); this.ice = this.buildIce(); this.water = this.buildWater();
  }
  put(mesh, name, order = 9) { mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = name; mesh.renderOrder = order; mesh.visible = false; this.group.add(mesh); return mesh; }

  // --- streaks --------------------------------------------------------------
  // A brush stroke of air that runs along a path: from `a`, by `b`, winding
  // round it at a distance that goes from r0 to r1.
  buildRibbons() {
    const g = new THREE.InstancedBufferGeometry(), pos = new Float32Array((LONG + 1) * 6), idx = []; for (let i = 0; i <= LONG; i++) { pos.set([i / LONG, -1, 0, i / LONG, 1, 0], i * 6); if (i < LONG) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); } g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const D = this.rows = new Float32Array(RIBBONS * 16), B = new THREE.InstancedInterleavedBuffer(D, 16); ['ra', 'rb', 'rc', 'rd'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(B, 4, i * 4))); g.instanceCount = 0; this.buffer = B; this.strokes = [];
    const ra = attribute('ra', 'vec4'), rb = attribute('rb', 'vec4'), rc = attribute('rc', 'vec4'), rd = attribute('rd', 'vec4'), s = positionGeometry.x, side = positionGeometry.y, age = ra.w, seed = fract(rd.w).mul(6.2832), head = age.mul(1.3), ax = normalize(rb.xyz.add(vec3(1e-4, 0, 0))), e1 = normalize(cross(ax, select(abs(ax.y).greaterThan(0.8), vec3(1, 0, 0), vec3(0, 1, 0)))), e2 = cross(ax, e1);
    const path = (t) => { const u = clamp(t, 0, 1), f = seed.add(u.mul(rc.z).mul(6.2832)), r = mix(rc.x, rc.y, u); return ra.xyz.add(rb.xyz.mul(u)).add(e1.mul(cos(f)).add(e2.mul(sin(f))).mul(r)); };
    const t = head.sub(float(1).sub(s).mul(0.42)), P = path(t), Q = path(t.add(0.02)).sub(path(t.sub(0.02))), see = cameraPosition.sub(P), wide = normalize(cross(Q.add(vec3(0, 1e-4, 0)), see)), taper = sin(s.mul(Math.PI)).max(0).pow(0.7), at = P.add(wide.mul(side.mul(rc.w).mul(taper)));
    const v = varying(vec4(s, side, smoothstep(0.12, 0.4, rc.w), fract(rd.w))), here = varying(smoothstep(-0.02, 0.05, t).mul(smoothstep(1.02, 0.9, t)).mul(smoothstep(0, 0.12, age)).mul(smoothstep(1, 0.7, age))), glow = varying(floor(rd.w)), hue = varying(rd.xyz), clear = varying(smoothstep(0.9, 3.6, length(see)));
    return this.put(new THREE.Mesh(g, glass(Fn(() => { const hair = mix(sin(v.y.mul(9).add(v.x.mul(5))).mul(0.25).add(0.75), smoothstep(-0.55, 0.75, noise(vec3(v.x.mul(7), v.y.mul(2.1), v.w.mul(40))).add(noise(vec3(v.x.mul(15), v.y.mul(6), v.w.mul(90))).mul(0.5))), v.z), a = smoothstep(1, mix(0.2, 0, v.z), abs(v.y)).mul(here).mul(hair).mul(mix(0.62, 0.42, v.z)).mul(clear).mul(mix(1, smoothstep(-0.55, 0.45, noise(vec3(v.x.mul(9), v.w.mul(60), v.w.mul(31))).add(noise(vec3(v.x.mul(23), v.w.mul(17), 4)).mul(0.6))).mul(0.85).add(0.10), min(glow, 1))).toVar(), lit = mix(hue.mul(daylight()), hue, min(glow, 1)); return vec4(lit.mul(a), a.mul(select(glow.greaterThan(0.5), 0.25, 1))); })(), at)), 'streaks');
  }
  streak(o) { if (this.strokes.length < RIBBONS) this.strokes.push({ x: 0, y: 0, z: 0, bx: 0, by: 0, bz: 0, r0: 0, r1: 0, turns: 0, wide: 0.08, hue: [0.9, 0.88, 0.8], glow: 0, life: 0.6, age: 0, seed: Math.random() * 0.98, ...o }); }

  // --- lightning --------------------------------------------------------------
  buildFork() {
    const g = new THREE.BufferGeometry(), A = this.forkAt = new Float32Array(FORKS * 3), T = this.forkTo = new Float32Array(FORKS * 4), W = this.forkHot = new Float32Array(FORKS), idx = []; for (let i = 0; i + 3 < FORKS; i += 4) idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); g.setAttribute('position', new THREE.BufferAttribute(A, 3)); g.setAttribute('along', new THREE.BufferAttribute(T, 4)); g.setAttribute('heat', new THREE.BufferAttribute(W, 1)); g.setIndex(idx); g.setDrawRange(0, 0); this.hot = uniform(new THREE.Color(0.75, 0.86, 1.25));
    // A thread of white heat inside a wide blue glow.
    const to = attribute('along', 'vec4'), P = positionGeometry, see = cameraPosition.sub(P), wide = abs(to.w), side = normalize(cross(to.xyz, see)), v = varying(select(to.w.lessThan(0), -1, 1)), heat = varying(attribute('heat', 'float')), w = max(wide, length(see).mul(0.0021));
    return this.put(new THREE.Mesh(g, glass(Fn(() => { const k = abs(v), end = smoothstep(1, 0.75, k), core = smoothstep(0.115, 0.045, k), near = exp(k.mul(-13)), glow = exp(k.mul(-4.2)).mul(end); return vec4(mix(this.hot, vec3(1, 1, 1.05), 0.7).mul(core.mul(42)).add(this.hot.mul(near.mul(8))).add(this.hot.mul(this.hot).mul(glow.mul(1.1))).mul(heat), 0); })(), P.add(side.mul(v.mul(w.mul(11))))) ), 'lightning', 10);
  }
  // Draws a jagged path with forks between two places, for a moment.
  bolt(from, to, { wide = 0.05, forks = 5, life = 0.34, jag = 0.16, hue = [0.55, 0.80, 1.5], live = false } = {}) { if (this.bolts.length > 15) this.bolts.shift(); this.bolts.push({ from: live ? from : { ...from }, to: { ...to }, live, wide, forks, jag, left: life, life }); this.hot.value.setRGB(...hue); }
  // One that is `live` leaves a hand, and goes on leaving it as the hand moves.
  trace() {
    const { forkAt: A, forkTo: T, forkHot: H } = this; let n = 0, heat = 1; const rnd = (r) => (Math.random() - 0.5) * r;
    const line = (pts, wide, end) => { const last = pts.length - 1, dir = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(last, i + 1)]; return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; }); for (let i = 0; i < last && n + 4 <= FORKS; i++) for (const [k, m] of [[i, -1], [i, 1], [i + 1, -1], [i + 1, 1]]) { A.set(pts[k], n * 3); T.set(dir[k], n * 4); T[n * 4 + 3] = m * (wide + (end - wide) * k / last); H[n++] = heat; } };
    const run = (a, b, wide, jag, forks, depth) => {
      const pts = [a, b], long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), flat = Math.abs(b[1] - a[1]) < long * 0.7; let r = long * jag; for (let s = 0; s < (depth ? (long > 5 ? 4 : 3) : long < 1 ? 3 : long < 16 ? 5 : long < 50 ? 6 : 7); s++) { for (let i = pts.length - 1; i > 0; i--) { const p = pts[i - 1], q = pts[i]; pts.splice(i, 0, [(p[0] + q[0]) / 2 + rnd(r), (p[1] + q[1]) / 2 + rnd(r * (flat ? 0.9 : 0.5)), (p[2] + q[2]) / 2 + rnd(r)]); } r *= long > 16 ? 0.62 : 0.54; } line(pts, wide, depth ? wide * 0.25 : wide);
      // Branches run on the way it was going, and spread.
      if (depth < 2) for (let i = 2; i < pts.length - 1; i++) if (Math.random() < forks / pts.length) { const p = pts[i], l = long * (0.10 + Math.random() * 0.16) * (depth ? 0.8 : 1), k = 1 / long; run(p, [0, 1, 2].map((c) => p[c] + ((b[c] - a[c]) * k * 0.9 + rnd(1.05)) * l), wide * 0.42, 0.2, depth ? 0 : 0.5, depth + 1); }
    };
    for (const b of this.bolts) { heat = Math.min(1, b.left / b.life * 1.3) * (0.55 + Math.random() * 0.6); run([b.from.x, b.from.y, b.from.z], [b.to.x, b.to.y, b.to.z], b.wide, b.jag, b.forks, 0); } const g = this.fork.geometry; g.setDrawRange(0, n / 4 * 6); for (const k of ['position', 'along', 'heat']) { const q = g.attributes[k]; q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; }
  }

  // --- shells: slowed time, no weight, a tear in space --------------------------
  veil(kind) {
    let o = this.veils.find((q) => q.kind === kind && !q.used); if (!o) {
      if (this.veils.filter((q) => q.kind === kind).length >= 5) return null;
      const at = uniform(new THREE.Vector4()), power = uniform(0), turn = uniform(0), hot = uniform(0), cold = uniform(0), { time } = this, sky = this.map.V.tex.sky; let mesh;
      if (kind === 'rift') {
        // A window that opens onto another sky, its edge torn and burning.
        const face = uniform(new THREE.Vector3(1, 0, 0)), q = positionGeometry.xy, a = varying(q), P = at.xyz.add(face.mul(q.x.mul(at.w).mul(0.72))).add(vec3(0, q.y.mul(at.w), 0));
        const out = Fn(() => {
          const r = length(a), f = atan(a.y, a.x), rag = noise(vec3(a.mul(3.1), time.mul(1.3))).mul(0.12).add(noise(vec3(a.mul(9).add(3), time.mul(2.4))).mul(0.05)), edge = r.add(rag).toVar(), open = float(0.80).mul(power), inside = smoothstep(open, open.sub(0.04), edge), swirl = f.add(float(1).div(r.add(0.25)).mul(1.4)).sub(time.mul(0.9));
          const dir = normalize(vec3(cos(swirl), r.mul(1.1).add(0.12), sin(swirl))), deep = skyAt(sky, dir, 1).mul(vec3(0.30, 0.16, 0.62)).add(vec3(0.02, 0.01, 0.06)), arm = pow(sin(swirl.mul(3).add(r.mul(9))).mul(0.5).add(0.5), 4).mul(smoothstep(0, 0.7, r)), star = step(0.985, hash(floor(vec2(swirl.mul(14), r.mul(22))).dot(vec2(17, 131)))).mul(smoothstep(0.1, 0.5, r));
          const c = deep.add(vec3(0.75, 0.42, 1.5).mul(arm).mul(0.75)).add(vec3(5, 4.4, 7).mul(star)), rim = exp(abs(edge.sub(open)).mul(-26)).mul(step(0.02, power)), burn = vec3(3.4, 1.5, 6.2).mul(rim), halo = exp(max(edge.sub(open), 0).mul(-7)).mul(0.16).mul(smoothstep(1.35, 0.9, r)).mul(power);
          return vec4(c.mul(inside).add(burn).add(vec3(1.0, 0.5, 2.1).mul(halo)), inside);
        })(); const m = glass(out, P); mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7, 1, 1), m); mesh.face = face;
      } else if (kind === 'whirl') {
        // The body of a whirlwind: dust drawn up in turning bands, thin at the
        // foot, wide and ragged at the top. `at.w` is its height.
        const n = positionGeometry, h = n.y.add(0.5), H = at.w, lean = vec3(sin(time.mul(1.7).add(h.mul(2.6))), 0, cos(time.mul(1.3).add(h.mul(3.1)))).mul(h.mul(h).mul(H).mul(0.09)), wide = pow(h, 1.3).mul(H).mul(0.34).add(0.42).mul(sin(h.mul(13).sub(time.mul(5))).mul(0.09).add(1));
        const P = at.xyz.add(vec3(n.x.mul(wide), h.mul(H).sub(0.05), n.z.mul(wide))).add(lean), a = varying(vec3(n.x, h, n.z)), wp = varying(P);
        const out = Fn(() => {
          const f = atan(a.z, a.x), up = a.y, turnBy = f.add(time.mul(float(4.4).div(up.add(0.45)))).add(up.mul(5)), ring = (k, tall, rush) => noise(vec3(cos(turnBy).mul(k), up.mul(tall).sub(time.mul(rush)), sin(turnBy).mul(k)));
          const roll = ring(1.3, 3.1, 1.5).mul(0.6).toVar(), cloud = ring(2.1, 5.5, 2.4).add(roll).mul(0.62).add(noise(vec3(cos(turnBy).mul(4.6).add(roll), up.mul(13).sub(time.mul(3.6)), sin(turnBy).mul(4.6).sub(roll))).mul(0.42)).add(noise(vec3(cos(turnBy).mul(11).add(roll.mul(2)), up.mul(29).sub(time.mul(5)), sin(turnBy).mul(11))).mul(0.24)), see = normalize(cameraPosition.sub(wp)), round = abs(dot(normalize(vec3(a.x, 0, a.z)), normalize(vec3(see.x, 0, see.z))));
          const k = smoothstep(-0.52, 0.40, cloud).mul(smoothstep(0.02, 0.62, round)).mul(smoothstep(0, 0.05, up)).mul(smoothstep(1, 0.55, up.add(cloud.mul(0.16)))).mul(mix(0.92, 0.66, up)).mul(power).toVar(), air = hazeNode();
          const c = mix(vec3(0.11, 0.075, 0.045), vec3(0.40, 0.31, 0.21), smoothstep(-0.3, 0.75, cloud)).mul(daylight()).toVar();
          // Carrying snow it is white; carrying fire it glows from inside, hottest at the foot.
          c.assign(mix(c, mix(vec3(0.42, 0.52, 0.62), vec3(0.95, 1.0, 1.05), smoothstep(-0.3, 0.7, cloud)).mul(daylight()), cold)); const heat = clamp(cloud.mul(0.9).add(0.75).sub(up.mul(0.75))).toVar();
          c.assign(mix(c, mix(vec3(0.05, 0.03, 0.025).mul(daylight()), vec3(2.7, 0.52, 0.04), heat.mul(heat)).add(vec3(2.6, 1.5, 0.35).mul(pow(heat, 6))), hot)); return vec4(mix(c, air.rgb, air.a.mul(hot.mul(0.7).oneMinus())).mul(k), k);
        })(); mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 16, true), glass(out, P));
      } else if (kind === 'spout' || kind === 'swirl') {
        // Water that stands up: a jet that falls back over its own edge, or a
        // twisting spout, wide at the top. `at.w` is its height.
        const n = positionGeometry, d0 = vec2(n.x, n.z), h0 = n.y.add(0.5), H = at.w, jet = kind === 'spout';
        const form = (d, h) => {
          if (jet) { const rise = clamp(h.div(0.70)), fall = clamp(h.sub(0.70).div(0.30)), y = rise.mul(float(2).sub(rise)).mul(0.35).add(rise.mul(0.65)).sub(fall.mul(fall).mul(0.42)), w = noise(vec3(d.x.mul(2.4), h.mul(H).mul(1.1).sub(time.mul(8)), d.y.mul(2.4))).mul(0.20).add(noise(vec3(d.x.mul(5), h.mul(H).mul(2.3).sub(time.mul(11)), d.y.mul(5))).mul(0.10)), r = mix(0.72, 0.40, smoothstep(0, 0.4, h)).add(pow(smoothstep(0.55, 1, h), 1.4).mul(H).mul(0.24)).mul(w.add(1)); return at.xyz.add(vec3(d.x.mul(r), y.mul(H), d.y.mul(r))); }
          const f = atan(d.y, d.x), r = pow(h, 1.35).mul(H).mul(0.26).add(0.50).mul(sin(f.mul(3).add(h.mul(15)).sub(time.mul(9))).mul(0.10).add(sin(f.mul(5).add(h.mul(31)).sub(time.mul(13))).mul(0.05)).add(1)), lean = vec3(sin(time.mul(1.7).add(h.mul(2.6))), 0, cos(time.mul(1.3).add(h.mul(3.1)))).mul(h.mul(h).mul(H).mul(0.07)); return at.xyz.add(vec3(d.x.mul(r), h.mul(H), d.y.mul(r))).add(lean);
        };
        const P = form(d0, h0), round = normalize(d0.add(vec2(d0.y.negate(), d0.x).mul(0.12))), N = varying(normalize(cross(form(d0, h0.add(0.02)).sub(P), form(round, h0).sub(P)))), wp = varying(P), h = varying(h0), turn_ = varying(d0);
        const foam = jet ? smoothstep(0.45, 0.95, h).mul(0.42).add(0.22).add(smoothstep(0.14, 0, h).mul(0.4)) : sin(atan(turn_.y, turn_.x).mul(3).add(h.mul(15)).sub(time.mul(9))).mul(0.24).add(0.30).add(smoothstep(0.16, 0, h).mul(0.4)), thick = smoothstep(0, 0.06, h).mul(smoothstep(1, jet ? 0.80 : 0.62, h)).mul(jet ? 0.80 : 0.66); const w = this.look(wp, N, foam, thick, varying(vec2(attribute('uv', 'vec2').x.mul(2).add(jet ? 0 : h0.mul(1.6)), h0.mul(H).mul(0.30))), vec3(turn_.y.negate(), 0, turn_.x), vec3(0, 1, 0), jet ? 1.1 : 0.7), ends = smoothstep(0, 0.04, h).mul(smoothstep(1, 0.72, h.add(noise(vec3(turn_.x.mul(4), h.mul(9).sub(time.mul(4)), turn_.y.mul(4))).mul(0.10)))).mul(power);
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 44, 30, true), glass(w.mul(ends), P));
      } else {
        const n = positionGeometry, P = at.xyz.add(n.mul(at.w).mul(noise(n.mul(2.2).add(vec3(0, time.mul(kind === 'time' ? 0.15 : 0.8), 0))).mul(0.035).add(1))), N = varying(n), wp = varying(P);
        const out = Fn(() => {
          const see = normalize(cameraPosition.sub(wp)), nn = normalize(N), rim = pow(abs(dot(nn, see)).oneMinus(), 3.2), low = smoothstep(0, 0.5, wp.y.sub(groundHeight(wp))), touch = smoothstep(0.35, 0, abs(wp.y.sub(groundHeight(wp))));
          if (kind === 'time') { const f = atan(nn.z, nn.x), tick = smoothstep(0.965, 1, cos(f.mul(12).add(time.mul(0.25)))).mul(smoothstep(0.10, 0.02, abs(nn.y.sub(0.31)))), band = smoothstep(0.012, 0.0, abs(nn.y.sub(0.25))).add(smoothstep(0.008, 0, abs(nn.y.sub(0.37)))), hand = pow(fract(f.sub(time.mul(0.5)).div(6.2832)), 9).mul(0.5).mul(smoothstep(0, 0.2, nn.y)).mul(noise(nn.mul(9).add(vec3(0, time.mul(0.2), 0))).mul(0.5).add(0.5)); const c = vec3(1.5, 1.02, 0.42).mul(rim.mul(0.9).add(band.mul(0.35)).add(tick.mul(0.5)).add(hand.mul(0.22)).add(touch.mul(0.55)).add(0.035)); return vec4(c.mul(power).mul(low.max(touch)), rim.mul(0.18).mul(power)); }
          // Air bent by weight, not a bubble: a torn, shimmering edge, threads that run up it or down, and a line of force where it meets the ground.
          const go = time.mul(mix(1.5, -2.6, hot)), thread = pow(noise(vec3(nn.x.mul(13), nn.y.mul(1.1).sub(go), nn.z.mul(13))).mul(0.5).add(0.5), 4).add(pow(noise(vec3(nn.x.mul(29).add(4), nn.y.mul(2.3).sub(go.mul(1.7)), nn.z.mul(29))).mul(0.5).add(0.5), 6).mul(0.8)), torn = smoothstep(-0.25, 0.75, noise(vec3(nn.x.mul(3.1), nn.y.mul(2.6).sub(go.mul(0.5)), nn.z.mul(3.1))).add(noise(nn.mul(8).sub(vec3(0, go.mul(0.8), 0))).mul(0.4))), foot = smoothstep(0.75, 0.05, nn.y), edge = pow(abs(dot(nn, see)).oneMinus(), 6);
          const c = vec3(0.50, 0.42, 0.86).mul(edge.mul(torn).mul(0.85).add(thread.mul(foot).mul(rim.mul(0.9).add(0.10))).add(touch.mul(torn.mul(0.6).add(0.15)).mul(0.55))); return vec4(c.mul(power).mul(low.max(touch)), edge.mul(torn).mul(0.34).add(rim.mul(0.10)).mul(power).mul(low.max(touch)));
        })(); mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 28), glass(out, P)); mesh.material.side = THREE.FrontSide;
      }
      this.put(mesh, kind, 11); o = { kind, mesh, at, power, turn, hot, cold, now: 0, want: 0 }; this.veils.push(o);
    }
    o.used = true; o.now = 0; o.want = 1; o.hot.value = o.cold.value = 0; o.mesh.visible = true; o.set = (x, y, z, r) => { o.at.value.set(x, y, z, r); return o; }; o.end = () => { o.want = 0; }; return o;
  }

  // --- water that has been thrown -------------------------------------------------
  // `uv` runs over it in ripple-picture widths, `side` and `down` are the ways that
  // go with it, `white` is how much of it is broken into foam.
  look(P, N, white, thick, uv, side, down, pace) {
    const { time } = this, { ripples, sky } = this.map.V.tex; return Fn(() => {
      const V = normalize(cameraPosition.sub(P)), n = normalize(N).toVar(), go = vec2(0, time.mul(pace)), near = texture(ripples, uv.sub(go)), fine = texture(ripples, uv.mul(vec2(3, 2.6)).add(0.37).sub(go.mul(2.3))), slope = near.xy.sub(0.5).mul(1.3).add(fine.xy.sub(0.5).mul(1.1)).toVar(), churn = near.z.mul(0.5).add(fine.z.mul(0.5)).toVar();
      n.assign(normalize(n.add(side.mul(slope.x)).add(down.mul(slope.y)))); n.assign(n.mul(select(dot(n, V).lessThan(0), -1, 1)));
      const lace = smoothstep(churn.mul(1.05).sub(0.04), churn.mul(1.05).add(0.30), white).toVar(), rim = clamp(dot(n, V)).oneMinus().toVar(), R = V.negate().reflect(n), shine = skyAt(sky, normalize(vec3(R.x, max(R.y, 0.08), R.z)), 2.5), f = float(0.08).add(pow(rim, 4).mul(0.80)), lit = daylight(), spark = pow(clamp(dot(n, normalize(day.toSun.add(V)))), 300).mul(6).mul(smoothstep(0.45, 0.75, fine.z)), back = clamp(dot(V.negate(), day.toSun).mul(0.6).add(0.55)), air = hazeNode();
      const body = vec3(0.030, 0.072, 0.060).mul(lit).mul(2.1).add(vec3(0.15, 0.40, 0.27).mul(day.sun).mul(0.030).mul(back).mul(rim.mul(0.7).add(0.5))).mul(slope.y.mul(1.4).add(slope.x.mul(1.1)).add(1).max(0.4)), c = mix(mix(body, shine, f).add(day.sun.mul(spark)), vec3(0.94, 0.98, 1).mul(lit).mul(churn.mul(churn).mul(1.1).add(0.50)), lace), a = max(thick.mul(rim.mul(0.35).add(0.65)), lace.mul(0.97).mul(min(thick.mul(1.4), 1)));
      return vec4(mix(c, air.rgb, air.a).mul(a), a); })();
  }
  buildWater() {
    const { time } = this, wave = () => {
      // A wall of water: up its back, over in a lip that is thrown forward, and
      // down the hollow under it. `v` runs along that line, `u` along the crest.
      const at = uniform(new THREE.Vector4()), dir = uniform(new THREE.Vector4()), q = positionGeometry, tall = at.w, form = (u, v) => {
        const R = vec3(dir.z.negate(), 0, dir.x), F = vec3(dir.x, 0, dir.z), a = clamp(v.div(0.52)), b = clamp(v.sub(0.52).div(0.20)), c = clamp(v.sub(0.72).div(0.28)), along = u.mul(dir.w), surge = sin(along.mul(1.15).add(time.mul(1.3))).mul(0.09).add(sin(along.mul(2.7).sub(time.mul(2.1))).mul(0.05)), sides = smoothstep(1.02, 0.30, abs(u).add(noise(vec3(along.mul(1.7), time.mul(0.9), 21)).mul(0.07))), env = sides.mul(surge.add(0.98)).toVar();
        const lip = noise(vec3(along.mul(2.2), time.mul(1.6), 3)).mul(0.16).add(noise(vec3(along.mul(5.4), time.mul(2.7), 8)).mul(0.11)).mul(smoothstep(0.40, 0.60, v)).mul(smoothstep(0.95, 0.74, v)), x = a.oneMinus().pow(1.4).mul(-1.05).add(sin(b.mul(1.5708)).mul(0.62)).sub(sin(c.mul(2.3)).mul(0.46)).add(c.mul(0.20)).add(lip.mul(0.9)), y = pow(a, 1.55).sub(b.mul(b).mul(0.20)).sub(c.mul(mix(c, 1, 0.45)).mul(0.80)).add(lip.mul(0.6));
        const p = at.xyz.add(R.mul(along)).add(F.mul(x.sub(u.mul(u).mul(0.55)).mul(tall).mul(sides.mul(0.7).add(0.3)))), g = groundHeight(p); return vec3(p.x, g.add(y.max(0).mul(env).mul(tall)).add(max(at.y.add(0.3).sub(g), 0).min(1.4).mul(y.max(0)).mul(env)).add(0.02), p.z);
      };
      const u = q.x, v = q.y, P = form(u, v), N = varying(normalize(cross(form(u, v.add(0.02)).sub(P), form(u.add(0.02), v).sub(P)))), wp = varying(P), k = varying(vec4(u.mul(dir.w), v, tall, smoothstep(1, 0.80, abs(u)).mul(smoothstep(0, 0.35, tall)))), ripples = this.map.V.tex.ripples, sky = this.map.V.tex.sky;
      const out = Fn(() => {
        const V = normalize(cameraPosition.sub(wp)), h = k.y, up = h.mul(k.z).mul(1.9), streak = noise(vec3(k.x.mul(6.5), up.mul(0.8).sub(time.mul(2.4)), 0)).mul(0.15).add(noise(vec3(k.x.mul(2.1), up.mul(1.6).sub(time.mul(1.9)), 11)).mul(0.34)).add(noise(vec3(k.x.mul(15), up.mul(3.0).sub(time.mul(4.1)), 5)).mul(0.13)).toVar(), roll = noise(vec3(k.x.mul(1.6), up.mul(3.4).sub(time.mul(2.6)), 17)).mul(0.42).add(noise(vec3(k.x.mul(5), up.mul(8).sub(time.mul(5)), 23)).mul(0.20)).toVar(), n = normalize(N).toVar();
        const near = texture(ripples, vec2(k.x.mul(0.21), up.mul(0.13).sub(time.mul(0.12)))), mid = texture(ripples, vec2(k.x.mul(0.47).add(0.3), up.mul(0.31).sub(time.mul(0.27)))), fine = texture(ripples, vec2(k.x.mul(1.13).add(0.7), up.mul(0.83).sub(time.mul(0.66)))), slope = near.xy.sub(0.5).mul(0.9).add(mid.xy.sub(0.5).mul(1.1)).add(fine.xy.sub(0.5).mul(0.9)).toVar();
        const churn = near.z.mul(0.30).add(mid.z.mul(0.40)).add(fine.z.mul(0.30)).toVar(), u0 = k.x.div(dir.w), veins = smoothstep(0.10, 0.75, noise(vec3(k.x.mul(1.3), up.mul(1.1).sub(time.mul(1.7)), time.mul(0.5))).add(noise(vec3(k.x.mul(3.7), up.mul(2.3).sub(time.mul(3.1)), 4)).mul(0.5))), finger = noise(vec3(k.x.mul(2.3), time.mul(0.7), 2)).mul(0.5).add(0.5).mul(0.6).add(noise(vec3(k.x.mul(6.7), time.mul(1.3), 9)).mul(0.5).add(0.5).mul(0.4));
        const R0 = vec3(dir.z.negate(), 0, dir.x); n.assign(normalize(n.add(R0.mul(streak.mul(0.6).add(slope.x))).add(vec3(0, roll.mul(0.5).add(slope.y), 0)))); n.assign(n.mul(select(dot(n, V).lessThan(0), -1, 1)));
        // White water: along the lip, running down from it in fingers, and boiling at the foot.
        const crest = smoothstep(float(0.44).sub(finger.mul(0.24)), 0.54, h).mul(smoothstep(0.86, 0.68, h)), foot = smoothstep(0.13, 0.0, h).add(smoothstep(0.88, 0.99, h)), white = clamp(crest.mul(0.95).add(foot.mul(0.85)).add(smoothstep(0.55, 0.98, abs(u0)).mul(0.62)).add(smoothstep(0.05, 0.45, h).mul(smoothstep(0.80, 0.5, h)).mul(veins).mul(0.62)).add(0.05)).toVar(), lace = smoothstep(churn.mul(1.05).sub(0.04), churn.mul(1.05).add(0.30), white).toVar();
        const f = float(0.09).add(pow(clamp(dot(n, V)).oneMinus(), 4).mul(0.80)), R = V.negate().reflect(n), shine = skyAt(sky, normalize(vec3(R.x, max(R.y, 0.08), R.z)), 2.5), spark = pow(clamp(dot(n, normalize(day.toSun.add(V)))), 420).mul(7).mul(smoothstep(0.5, 0.8, fine.z)), lit = daylight();
        // The thinner it stands, the more light comes through it, and the greener.
        const thin = smoothstep(0.10, 0.50, h).mul(smoothstep(0.78, 0.56, h)), back = clamp(dot(V.negate(), day.toSun).mul(0.6).add(0.55)), deep = vec3(0.022, 0.050, 0.044).mul(lit).mul(2.0), glow = vec3(0.15, 0.40, 0.27).mul(day.sun).mul(0.050).mul(thin.mul(back).add(0.12)).add(vec3(0.060, 0.135, 0.100).mul(lit).mul(thin)), body = deep.add(glow).mul(slope.y.mul(1.15).add(slope.x.mul(0.65)).add(roll.mul(0.7)).add(1).max(0.35)), air = hazeNode();
        const c = mix(mix(body, shine, f).add(day.sun.mul(spark)), vec3(0.94, 0.98, 1).mul(lit).mul(churn.mul(churn).mul(1.1).add(0.50)), lace), rim = clamp(dot(n, V)).oneMinus(), a = max(mix(0.86, 0.60, thin).add(rim.mul(0.25)).min(0.95), lace.mul(0.97)).mul(k.w).mul(smoothstep(0, 0.03, h)).mul(smoothstep(1, 0.97, h));
        return vec4(mix(c, air.rgb, air.a).mul(a), a);
      })();
      const g = new THREE.PlaneGeometry(2, 1, 96, 40); g.translate(0, 0.5, 0); { const t = g.index.array, turned = new t.constructor(t.length); for (let i = 0; i < t.length; i += 3) turned.set(t.subarray(i, i + 3), t.length - 3 - i); g.index.array.set(turned); } const m = glass(out, P); m.depthWrite = true; return { mesh: this.put(new THREE.Mesh(g, m), 'wave', 7), at, dir, busy: false };
    }, ball = () => {
      const at = uniform(new THREE.Vector4()), run = uniform(new THREE.Vector4()), q = positionGeometry, form = (n) => { const d = dot(n, run.xyz), tail = smoothstep(0.1, -1, d), w = noise(n.mul(2.1).add(vec3(time.mul(2.6), time.mul(1.9), 0))).mul(0.20).add(noise(n.mul(4.7).add(vec3(0, time.mul(3.4), time.mul(2.7)))).mul(0.09)).add(1); return at.xyz.add(n.mul(at.w).mul(w)).sub(run.xyz.mul(tail.mul(tail).mul(run.w).mul(at.w))); };
      const t1 = normalize(cross(q, vec3(0.31, 0.92, 0.2))), t2 = cross(q, t1), flat = varying(q), P = form(q), N = varying(normalize(cross(form(normalize(q.add(t1.mul(0.05)))).sub(P), form(normalize(q.add(t2.mul(0.05)))).sub(P)))), wp = varying(P), foam = varying(smoothstep(-0.2, -1, dot(q, run.xyz)).mul(0.6).mul(min(run.w, 1)).add(0.10)); const thin = uniform(0.8), m = glass(this.look(wp, N, foam, thin.mul(varying(float(1))), vec2(flat.x.add(flat.z), flat.y.add(flat.z.mul(0.4))).mul(0.30), vec3(1, 0, 0), vec3(0, 1, 0), 0.16), P); m.side = THREE.FrontSide; m.depthWrite = true; return { mesh: this.put(new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), m), 'thrown water', 7), at, run, thin, busy: false };
    }, stream = () => {
      // A body of water that winds through the air along a line of joints, thick behind the head and thin at the tail.
      const list = Array.from({ length: 30 }, () => new THREE.Vector4()), row = uniformArray(list, 'vec4'), power = uniform(0), q = positionGeometry, s = q.x.mul(27.999), i = int(floor(s)), f = fract(s), A = row.element(i), B = row.element(i.add(1)), C = row.element(i.add(2)), g = f.oneMinus(), mid = A.mul(g.mul(g).mul(0.5)).add(B.mul(f.mul(g).add(0.5))).add(C.mul(f.mul(f).mul(0.5))).toVar();
      const T = normalize(B.xyz.sub(A.xyz).mul(g).add(C.xyz.sub(B.xyz).mul(f)).add(vec3(1e-4, 0, 1e-4))).toVar(), X = normalize(cross(T, vec3(0.12, 1, 0.07))).toVar(), Y = cross(X, T), a = q.y.mul(Math.PI * 2), out = X.mul(cos(a)).add(Y.mul(sin(a))).toVar(), fat = noise(vec3(s.mul(0.9).sub(time.mul(7)), a.sin().mul(1.6), a.cos().mul(1.6))).mul(0.24).add(noise(vec3(s.mul(2.3).sub(time.mul(12)), a.cos().mul(3), time.mul(2))).mul(0.12)).add(1).toVar(), mane = pow(sin(a).max(0), 7).mul(smoothstep(0.8, 3, s)).mul(smoothstep(24, 7, s)).mul(noise(vec3(s.mul(2.1).sub(time.mul(9)), 3, time.mul(1.3))).mul(0.6).add(0.65)).toVar(), P = mid.xyz.add(out.mul(mid.w).mul(fat.add(mane.mul(0.75)))).sub(T.mul(mane.mul(mid.w).mul(0.8))).toVar();
      const wp = varying(P), N = varying(out), foam = varying(smoothstep(2.2, 0, s).mul(0.55).add(smoothstep(13, 28, s).mul(0.45)).add(mane.mul(0.62)).add(noise(vec3(s.mul(0.6).sub(time.mul(3)), a.cos(), a.sin())).mul(0.16)).add(0.16)), flat = varying(vec2(q.y.mul(2), s.mul(0.75).mul(0.32))), across = varying(X), onward = varying(T), thick = varying(power.mul(smoothstep(0.004, 0.05, mid.w)).mul(0.95)), m = glass(this.look(wp, N, foam, thick, flat, across, onward.negate(), -0.9), P); m.depthWrite = true; const geo = new THREE.PlaneGeometry(1, 1, 112, 14); geo.translate(0.5, 0.5, 0); return { mesh: this.put(new THREE.Mesh(geo, m), 'living water', 7), list, power, busy: false };
    }, road = () => {
      // Air that runs along a line of places: hardly there but for the threads in it, that race along and slowly turn.
      const list = Array.from({ length: 36 }, () => new THREE.Vector4()), row = uniformArray(list, 'vec4'), power = uniform(0), long = uniform(1), q = positionGeometry, s = q.x.mul(long), i = int(min(floor(s), long.sub(1))), f = s.sub(float(i)), A = row.element(i), B = row.element(i.add(1)), C = row.element(i.add(2)), g = f.oneMinus(), mid = A.mul(g.mul(g).mul(0.5)).add(B.mul(f.mul(g).add(0.5))).add(C.mul(f.mul(f).mul(0.5))).toVar();
      const T = normalize(B.xyz.sub(A.xyz).mul(g).add(C.xyz.sub(B.xyz).mul(f)).add(vec3(1e-4, 0, 1e-4))).toVar(), X = normalize(cross(T, vec3(0.03, 1, 0.02))).toVar(), Y = cross(X, T), a = q.y.mul(Math.PI * 2), out = X.mul(cos(a)).add(Y.mul(sin(a))).toVar(), fat = sin(s.mul(0.8).sub(time.mul(5))).mul(0.10).add(sin(a.mul(2).add(s.mul(0.5)).sub(time.mul(2.3))).mul(0.12)).add(1), P = mid.xyz.add(out.mul(mid.w).mul(fat)).toVar(), wp = varying(P), N = varying(out), v = varying(vec3(s, a, smoothstep(0, 1.6, s).mul(smoothstep(long, long.sub(2.2), s)).mul(smoothstep(1.2, 4.2, length(cameraPosition.sub(P))))));
      const m = glass(Fn(() => { const b = v.y.add(v.x.mul(0.22)).sub(time.mul(0.9)), ring = (k, l, t) => noise(vec3(cos(b).mul(k), sin(b).mul(k), v.x.mul(l).sub(time.mul(t)))), thread = smoothstep(0.10, 0.62, ring(3.4, 0.55, 5)).mul(0.55).add(smoothstep(0.16, 0.6, ring(8.2, 0.9, 8.5)).mul(0.7)), rim = abs(dot(normalize(N), normalize(cameraPosition.sub(wp)))).oneMinus(), body = pow(rim.oneMinus().max(0), 1.5), k = thread.mul(0.62).add(smoothstep(-0.3, 0.8, ring(1.4, 0.3, 3.2)).mul(0.16)).mul(body).mul(v.z).mul(power).toVar(); return vec4(vec3(0.80, 0.76, 0.66).mul(daylight()).mul(k), k.mul(0.85)); })(), P); const geo = new THREE.PlaneGeometry(1, 1, 150, 18); geo.translate(0.5, 0.5, 0); return { mesh: this.put(new THREE.Mesh(geo, m), 'road of air', 7), list, power, long, busy: false };
    }; return { waves: [wave(), wave()], balls: [ball(), ball(), ball()], streams: [stream(), stream()], roads: [road(), road()] };
  }
  // Hands out one of the few shapes; whoever takes it moves it and gives it back.
  take(kind) { const o = this.water[kind].find((q) => !q.busy); if (!o) return null; o.busy = true; o.mesh.visible = true; o.give = () => { o.busy = false; o.mesh.visible = false; }; return o; }

  // --- ice ------------------------------------------------------------------------
  // Crystals cut from the scanned rocks, drawn long and clear.
  buildIce() {
    const { V } = this.map, { p, n, i } = V.rocks[2][2], g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('norm', new THREE.BufferAttribute(n, 4, true)); g.setIndex(new THREE.BufferAttribute(i, 1)); let hi = 0, wide = 0; for (let k = 0; k < p.length; k += 3) { hi = Math.max(hi, p[k + 1]); wide = Math.max(wide, Math.hypot(p[k], p[k + 2])); }
    const D = this.iceRows = new Float32Array(ICE * 12), B = this.iceBuffer = new THREE.InstancedInterleavedBuffer(D, 12); ['ia', 'ib', 'ic'].forEach((k, j) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(B, 4, j * 4))); g.instanceCount = 0;
    const at = attribute('ia', 'vec4'), up = attribute('ib', 'vec4'), size = attribute('ic', 'vec4'), Y = up.xyz, X = normalize(cross(Y, vec3(cos(up.w), 0.1, sin(up.w)))), Z = cross(X, Y), q = positionGeometry.div(vec3(wide, hi, wide)), sharp = q.y.max(0).mul(0.72).oneMinus(), local = vec3(q.x.mul(sharp).mul(size.x), q.y.mul(size.y), q.z.mul(sharp).mul(size.x)).mul(at.w), P = at.xyz.add(X.mul(local.x)).add(Y.mul(local.y)).add(Z.mul(local.z)), n0 = attribute('norm', 'vec4').xyz, N = normalize(varying(X.mul(n0.x).add(Y.mul(n0.y.mul(0.35))).add(Z.mul(n0.z)))), h = varying(q.y), f = fract(positionWorld.x.mul(9).add(positionWorld.y.mul(7)).add(positionWorld.z.mul(8))), vein = smoothstep(0.35, 0.0, abs(noise(positionWorld.mul(4.2)))).mul(0.35);
    const base = mix(vec3(0.34, 0.44, 0.52), vec3(0.10, 0.27, 0.36), smoothstep(0, 0.9, h).mul(0.8)).add(vein.mul(0.3)).add(f.mul(0.02)), m = surface({ colour: vec4(base, 1), normal: N, wrap: 0.4, through: vec3(0.45, 0.80, 0.95).mul(1.1), gloss: float(1.4), rough: float(0.16), sky: V.tex.sky, air: airLight(positionWorld), dry: true }); m.positionNode = placed(P); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return this.put(mesh, 'ice', 0);
  }
  crystal(x, y, z, nx, ny, nz, wide, tall, wait = 0, life = 16) { if (this.crystals.length >= ICE) this.crystals.shift(); this.crystals.push({ x, y, z, nx, ny, nz, spin: Math.random() * 6.28, wide, tall, t: -wait, life }); this.grown = false; }

  // --- rain ------------------------------------------------------------------------
  buildRain() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = RAIN; const { wind } = this.map, q = positionGeometry, h = (k) => hash(instanceIndex.add(k * 7919)), W = 22, T = 13, fall = vec3(wind.dir.x.mul(wind.speed).mul(0.55), -13, wind.dir.y.mul(wind.speed).mul(0.55)), t = wind.time, far = h(9).greaterThan(0.45), box = select(far, 2.2, 1);
    const wrap = (a, e, s) => fract(a.sub(e.div(s))).sub(0.5).mul(s).add(e), sx = float(W).mul(box), drop = vec3(wrap(h(1).add(t.mul(fall.x).div(sx)), lens.eye.x, sx), wrap(h(2).add(t.mul(fall.y).div(T)), lens.eye.y.add(2), float(T)), wrap(h(3).add(t.mul(fall.z).div(sx)), lens.eye.z, sx)), splash = instanceIndex.greaterThan(RAIN * 0.8);
    // One in five is a drop that has just struck the ground.
    const beat = t.mul(3.1).add(h(4)), k = floor(beat), life = fract(beat), hx = hash(instanceIndex.add(int(k).mul(101))), hz = hash(instanceIndex.add(int(k).mul(211)).add(5)), sp = vec3(wrap(hx, lens.eye.x, float(16)), 0, wrap(hz, lens.eye.z, float(16))), ground = groundHeight(sp), hit = vec3(sp.x, ground.add(0.02), sp.z), see = cameraPosition.sub(drop), side = normalize(cross(fall, see)), w = max(float(0.0035), length(see).mul(0.0016)), streak = drop.add(side.mul(q.x.mul(w))).sub(fall.mul(q.y.mul(0.055))), crown = hit.add(normalize(cross(vec3(0, 1, 0), cameraPosition.sub(hit))).mul(q.x.mul(life.mul(0.11).add(0.03)))).add(vec3(0, q.y.mul(sin(life.mul(Math.PI)).mul(0.07)), 0));
    const there = select(splash, 1, step(groundHeight(drop), drop.y)), P = select(splash, crown, streak), v = varying(vec2(q.x.mul(2), q.y)), a0 = varying(select(splash, float(1).sub(life).mul(0.5), smoothstep(0.4, 1.6, length(see)).mul(0.46)).mul(there)), isCrown = varying(select(splash, 1, 0));
    return this.put(new THREE.Mesh(g, glass(Fn(() => { const line = smoothstep(1, 0.2, abs(v.x)).mul(smoothstep(0, 0.3, v.y)).mul(smoothstep(1, 0.6, v.y)), ring = smoothstep(0.35, 0.8, abs(v.x)).mul(smoothstep(1, 0.8, abs(v.x))).add(smoothstep(0.3, 0, abs(v.x)).mul(0.4)).mul(smoothstep(1, 0.2, v.y)), a = mix(line, ring, isCrown).mul(a0).mul(wind.rain).toVar(); return vec4(day.skyLight.mul(0.95).add(day.sun.mul(0.05)).mul(a), a.mul(0.6)); })(), P)), 'rain', 12);
  }

  // --- light ------------------------------------------------------------------------
  // Lights the scene from a place for a while. Slot 0 is for flashes, 1 for steady things.
  shine(slot, x, y, z, reach, colour, life = 0.2, fade = true) { const l = this.lamp[slot]; lamps[slot].at.value.set(x, y, z, reach); l.colour = colour; l.left = l.life = life; l.fade = fade; }

  update(dt) {
    this.time.value = (this.time.value + dt) % 512;
    this.lamp.forEach((l, i) => { if (l.left > 0) { l.left -= dt; const k = l.fade ? Math.max(0, l.left / l.life) ** 1.4 : 1; lamps[i].colour.value.setRGB(...l.colour.map((c) => c * k)); if (l.left <= 0) lamps[i].colour.value.setRGB(0, 0, 0); } });
    // streaks
    for (const s of this.strokes) s.age += dt / s.life; if (this.strokes.length) this.strokes = this.strokes.filter((s) => s.age < 1); const n = this.strokes.length; this.ribbon.visible = n > 0; this.ribbon.geometry.instanceCount = n; if (n) { this.strokes.forEach((s, i) => { const o = s.of; this.rows.set([s.x + (o?.x ?? 0), s.y + (o?.y ?? 0), s.z + (o?.z ?? 0), s.age, s.bx, s.by, s.bz, s.life, s.r0, s.r1, s.turns, s.wide, ...s.hue, s.glow + s.seed], i * 16); }); this.buffer.needsUpdate = true; }
    // lightning
    if (this.bolts.length) { for (const b of this.bolts) b.left -= dt; this.bolts = this.bolts.filter((b) => b.left > 0); this.trace(); } this.fork.visible = this.bolts.length > 0;
    for (const o of this.veils) if (o.used) { o.now += (o.want - o.now) * Math.min(1, dt * (o.want ? 14 : 7)); o.power.value = o.now; if (!o.want && o.now < 0.02) { o.used = false; o.mesh.visible = false; } }
    this.rain.visible = this.map.wind.rain.value > 0.02;
    // ice grows in a breath, stands, then sinks away
    if (this.crystals.length) { const D = this.iceRows; this.crystals = this.crystals.filter((c) => (c.t += dt) < c.life); this.crystals.forEach((c, i) => { const g = Math.min(1, Math.max(0, c.t / 0.22)), k = (1 - (1 - g) ** 3) * Math.min(1, (c.life - c.t) / 2.5); D.set([c.x, c.y - 0.05, c.z, Math.max(1e-4, k), c.nx, c.ny, c.nz, c.spin, c.wide, c.tall, 0, 0], i * 12); }); this.iceBuffer.needsUpdate = true; } this.ice.geometry.instanceCount = this.crystals.length; this.ice.visible = this.crystals.length > 0;
  }
  shift(dx, dz) { for (const s of [...this.strokes, ...this.crystals]) if (!s.of) { s.x -= dx; s.z -= dz; } for (const b of this.bolts) for (const e of b.live ? [b.to] : [b.from, b.to]) { e.x -= dx; e.z -= dz; } for (const o of [...this.veils, ...this.water.waves, ...this.water.balls]) { o.at.value.x -= dx; o.at.value.z -= dz; } for (const o of [...this.water.streams, ...this.water.roads]) for (const q of o.list) { q.x -= dx; q.z -= dz; } for (const l of lamps) { l.at.value.x -= dx; l.at.value.z -= dz; } }
  close() { for (const l of lamps) l.colour.value.setRGB(0, 0, 0); }
}
void texture; void uniformArray; void inReach;
