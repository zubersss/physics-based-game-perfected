// The winter country: the evening and the night of The Overlook, its snow, its sky
// and the way its pictures are developed, taken over from that game and turned the
// way its scene lies on this map. How much of it there is depends on where the eye
// stands, so walking over the border changes the light the way it changes the land.
//
// Worked out in the scene's own axes ("its own metres"): `inward` turns a direction
// of this map into one of that scene, `outward` turns it back.
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, uniformArray, vec2, vec3, vec4, float, int, uv, texture, mix, max, min, abs, dot, pow, cross, normalize, smoothstep, clamp, sqrt, sin, cos, asin, acos, atan, exp, exp2, select, cameraPosition, dFdx, dFdy, sRGBTransferEOTF,
} from 'three/tsl';
import { lens, keen } from './light.js';
import { ripples, runOf } from './icewater.js';
import { unpack } from './load.js';

// The hours, as The Overlook has them: its evening and its night.
const DAY = { ambient: [0.79, 0.905, 1.09], fill: 0, tint: [0.40, 0.60, 0.92], glow: 0.45, haze: 0.00062, far: 2.2, veil: 0.045, shadow: [0.190, 0.172, 0.236], light: [1.0, 0.99, 0.97], sat: 1.18, contrast: 1.2, bloom: 0.07, calm: 0, mist: [0.72, 0.77, 0.84], vignette: 0.20, up: [0.388, 0.427, 0.491], down: [0.916, 0.773, 0.631] };
const NIGHT = { ambient: [0.88, 0.965, 1.02], fill: 0.046, tint: [0.80, 0.90, 0.98], glow: 0.35, haze: 0.00115, far: 1.2, veil: 0.06, shadow: [0.022, 0.027, 0.040], light: [0.90, 0.95, 0.98], sat: 1.0, contrast: 1.30, bloom: 0.16, calm: 0.85, mist: [0.80, 0.89, 0.95], vignette: 0.34, up: [0.210, 0.238, 0.267], down: [0.235, 0.256, 0.292] };
const FALL = 0.016, START = 14, MOON = 0.0165, EXPOSED = 1 / 0.19, DEEP = 1.6;
const blend = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);

// The sheets of ground: where The Overlook's own begin in them, and their mean colours.
const SNOW = 5, DRIFT = 11, MEANS = [[0.8548, 0.8621, 0.9130], [0.6170, 0.5713, 0.6039], [0.8225, 0.8395, 0.9046], [0.2541, 0.1274, 0.0976], [0.4341, 0.4125, 0.4564], [0.3050, 0.2346, 0.2270]];
const WIND = Math.atan2(0.78, 0.62);                       // which way the wind has laid the snow
export const RIME = vec3(0.74, 0.775, 0.84);

export class Winter {
  here = uniform(0);                                        // how far into this country the eye has come
  even = uniform(new THREE.Vector2(1, 1));                 // on the border: how much light the film of either side is given (see hours.js)
  static async open(stage, V, dir = 'winter/') {
    const sky = async (n) => {                              // two sizes, then one point (colour and a shared exponent) to four bytes
      const [info, buf] = await Promise.all([fetch(`${dir}sky/${n}.json`).then((r) => r.json()), fetch(`${dir}sky/${n}.bin`).then((r) => r.arrayBuffer())]), [w, h] = new Uint32Array(buf, 0, 2), s = new Uint8Array(buf, 8), d = new Uint16Array(w * h * 4), one = THREE.DataUtils.toHalfFloat(1), size = Array.from({ length: 256 }, (_, k) => 2 ** (k - 128) / 255);
      const low = [0, 1, 2].map(() => [0, 0, 0]); let n0 = 0;      // the colour of the air low over the land, as one slow turn round the horizon
      for (let i = 0; i < d.length; i += 4) { const k = size[s[i + 3]]; for (let c = 0; c < 3; c++) d[i + c] = THREE.DataUtils.toHalfFloat(Math.min(s[i + c] * k, 65504)); d[i + 3] = one; }
      for (let j = Math.floor(h * 0.16); j < h * 0.46; j += 4) for (let i = 0; i < w; i += 8) { const o = (j * w + i) * 4, a = i / w * Math.PI * 2, x = Math.sin(a), z = -Math.cos(a), k = size[s[o + 3]]; n0++; for (let c = 0; c < 3; c++) { const v = Math.min(s[o + c] * k, 0.5); low[0][c] += v; low[1][c] += v * x * 2; low[2][c] += v * z * 2; } }
      const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { info, t, low: low.map((v) => v.map((x) => x / n0)) };
    };
    const [skies, run] = await Promise.all([Promise.all(['sunset', 'night'].map(sky)), unpack(`${dir}land/flow.bin`)]), it = new Winter(stage, V, skies); it.water = { wave: ripples(), flow: runOf(new Uint8Array(run)), blow: uniform(new THREE.Vector2()) }; return it;
  }
  constructor(stage, V, skies) {
    this.stage = stage; this.V = V; this.skies = skies; const { at, turn: T, home, up } = V.layout.inset, [a] = skies, three = (v) => uniform(new THREE.Vector3(...v)), S = a.t.image;
    this.T = T; this.up = up; this.place = uniform(new THREE.Vector4(...at, ...home));
    this.u = { haze: uniform(0.001), veil: uniform(0.05), far: uniform(3.2), tint: three([0.62, 0.77, 0.98]), glow: uniform(0.5), calm: uniform(0), moon: uniform(0), toSun: three([0, 1, 0]), dusk: three([0, 1, 0]), late: uniform(1), frost: uniform(0.8), contrast: uniform(1.2), sat: uniform(1.18), shadow: three(DAY.shadow), light: three(DAY.light), vignette: uniform(0.2), bloom: uniform(0.07), low: a.low.map(three), ground: three([0.5, 0.5, 0.5]), above: three([0.5, 0.5, 0.5]), below: three([0.5, 0.5, 0.5]), mist: uniform(1), mistLight: three([0.5, 0.5, 0.5]) };
    this.suns = skies.map(({ info }) => { const az = info.az * Math.PI / 180, el = info.el * Math.PI / 180; return this.out([Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]); }); this.toMoon = this.inTurn(this.out([Math.sin(1.12) * Math.cos(0.36), Math.sin(0.36), -Math.cos(1.12) * Math.cos(0.36)]));
    // Both skies are mixed into one picture, so everything that reads the sky reads one.
    const rt = this.rt = new THREE.RenderTarget(S.width, S.height, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping }), t = this.t = uniform(0), m = new THREE.NodeMaterial();
    m.depthTest = m.depthWrite = false; m.fragmentNode = Fn(() => mix(texture(skies[0].t, uv()).level(0), texture(skies[1].t, uv()).level(0), t))(); this.quad = new THREE.QuadMesh(m); this.shown = -1; this.hour = 0;
  }
  // --- its axes and ours ------------------------------------------------------------
  out([x, y, z]) { const T = this.T; return [T[0] * x + T[1] * z, y, T[2] * x + T[3] * z]; }
  inTurn([x, y, z]) { const T = this.T; return [T[0] * x + T[2] * z, y, T[1] * x + T[3] * z]; }
  inward(d) { const T = this.T; return vec3(d.x.mul(T[0]).add(d.z.mul(T[2])), d.y, d.x.mul(T[1]).add(d.z.mul(T[3]))); }
  outward(d) { const T = this.T; return vec3(d.x.mul(T[0]).add(d.z.mul(T[1])), d.y, d.x.mul(T[2]).add(d.z.mul(T[3]))); }
  native(P) { const w = P.xz.add(lens.origin).sub(this.place.xy), q = this.inward(vec3(w.x, P.y, w.y)); return vec3(q.x.add(this.place.z), P.y.sub(this.up), q.z.add(this.place.w)); }

  // --- the sky ------------------------------------------------------------------------
  // Rows are packed towards the skyline: v = sqrt(height / 90 degrees).
  look(d) { const el = asin(clamp(d.y, 0, 1)).div(Math.PI / 2); return texture(this.rt.texture, vec2(atan(d.x, d.z.negate()).div(Math.PI * 2), sqrt(el).mul(399 / 400).add(0.5 / 400))).level(0).rgb; }
  sky(dir) { return this.look(this.inward(dir)); }
  dome(dir) {
    const { u } = this; return Fn(() => {      // the moon stands a little lower than its light falls, so it hangs in the branches; thin cloud wears a ring round it
      const d = this.inward(dir).toVar(), m = vec3(...this.toMoon), c = this.look(d).mul(mix(vec3(1), vec3(0.56, 0.80, 1.0), u.moon)).toVar();
      If(u.moon.greaterThan(0.001), () => {
        const a = acos(clamp(dot(d, m), -1, 1)).toVar(), side = normalize(cross(m, vec3(0, 1, 0))), q = vec2(dot(d, side), dot(d, cross(side, m))).div(MOON), blot = (x, y, r, k) => exp(q.sub(vec2(x, y)).dot(q.sub(vec2(x, y))).div(-r * r)).mul(k), face = float(1).sub(blot(-0.35, 0.3, 0.34, 0.34)).sub(blot(0.15, 0.42, 0.28, 0.28)).sub(blot(0.38, 0.05, 0.24, 0.26)).sub(blot(-0.1, -0.12, 0.30, 0.16)).sub(blot(0.1, -0.62, 0.16, 0.12));
        const cloud = this.look(normalize(d.add(vec3(0, 0.02, 0)))).g, disc = smoothstep(MOON * 1.03, MOON * 0.95, a), halo = exp(a.div(-0.030)).mul(0.95).add(exp(a.div(-0.11)).mul(0.34)).add(exp(a.div(-0.40)).mul(0.10));
        c.addAssign(vec3(0.90, 0.93, 0.86).mul(halo).mul(cloud.mul(1.5).add(0.45).min(1.4)).add(vec3(3.4, 3.2, 2.6).mul(disc).mul(face)).mul(u.moon));
      }); return c;
    })();
  }
  // Haze lies in the valley and thins upward; its colour is the sky just above the skyline behind each thing.
  haze(spot) {
    const { u } = this, v = spot.sub(cameraPosition), dist = v.length(), eye = cameraPosition.y.sub(this.up), dy = v.y.mul(FALL), base = exp(eye.mul(-FALL)).min(4), flat = abs(dy).lessThan(0.01), h = select(flat, float(1), float(1).sub(exp(dy.negate())).div(select(flat, float(1), dy)));
    const past = max(dist.sub(START), 0), much = float(1).sub(exp(past.mul(u.haze).mul(smoothstep(250, 1500, past).mul(u.far).add(1)).mul(base).mul(h).negate()).mul(float(1).sub(u.veil.mul(float(1).sub(exp(past.div(-34)))))));
    const d = normalize(this.inward(v)), L = u.low, soft = L[0].add(L[1].mul(d.x)).add(L[2].mul(d.z)), c = mix(this.look(normalize(vec3(d.x, 0.10, d.z))), soft, max(u.calm, smoothstep(600, 1500, dist)));      // that valley ends before a mile; past it single clouds would stand in the haze as posts
    return vec4(c.mul(u.tint).mul(mix(vec3(1), vec3(0.80, 0.92, 1.12), smoothstep(150, 1400, dist).mul(u.calm.oneMinus()))).mul(float(1).add(max(dot(d, this.inward(u.toSun)), 0).pow(5).mul(u.glow))), much);
  }

  // --- how the picture is developed -----------------------------------------------------
  // A film curve: darks end in lavender, lights in cream. Sunlit snow lies high on the
  // curve, where everything is pressed together, and is drawn apart again.
  develop(v, { tone, wash }) {
    const { u } = this; return Fn(() => { const curve = (t) => { const a = t.mul(t), b = a.mul(a); return t.sub(b.mul(b).mul(t.oneMinus()).mul(DEEP)); };
    const x = max(v.mul(EXPOSED), 1e-5).pow(u.contrast), t = curve(x.div(x.add(1))).toVar(), g = dot(t, vec3(0.3, 0.59, 0.11)).toVar(); t.assign(clamp(mix(vec3(g), t, u.sat), 0, 1)); t.assign(mix(vec3(dot(t, vec3(0.3, 0.59, 0.11))).mul(wash), t, tone));
    const q = uv().sub(0.5); return sRGBTransferEOTF(mix(u.shadow, u.light, t).mul(float(1).sub(dot(q, q).mul(u.vignette))).clamp(0, 1)); })();
  }

  // --- the mountains -------------
  // On the heights the last light lies lower than over the valley: level snow only gets
  // a breath of it, and whatever stands up and faces it burns.
  dusk([x, y, z]) { const k = Math.min(1, this.t.value * 2), flat = Math.hypot(x, z), l = Math.min(y, flat * 0.19), v = y * k + l * (1 - k), n = Math.hypot(flat, v); return [x / n, v / n, z / n]; }
  // What the portrait of a mountain says of this place: rock, ice, how far to believe it, and by
  // how much its light and colour differ from what this game would draw there. The picture was
  // painted in the evening, so at night only its finer lights and darks are kept.
  portrait(P, base, seen) {
    const q = this.V.layout.portrait, T = this.V.tex.portrait; if (!q || !T) return null; const a = q.yaw * Math.PI / 180, [ex, ey, ez] = q.eye, v = vec3(P.x.add(lens.origin.x).sub(ex), P.y.sub(ey), P.z.add(lens.origin.y).sub(ez)).toVar(), d = v.x.mul(Math.sin(a)).sub(v.z.mul(Math.cos(a))).toVar(), r = v.x.mul(Math.cos(a)).add(v.z.mul(Math.sin(a))), far = d.max(1);
    const at = vec2(r.div(far).mul(q.f).add(q.at[0]).div(q.size[0]), v.y.div(far).mul(-q.f).add(q.at[1]).div(q.size[1])).toVar(), half = (k) => vec2(at.x, clamp(at.y, 0.004, 0.996).add(k).mul(0.5)), s = texture(T, half(0)).toVar(), like = texture(T, half(1)).rgb.sub(0.5).mul(4).toVar(), inside = at.sub(0.5).abs();
    return { last: mix(float(0.4), smoothstep(12, 46, v.y).mul(0.85).add(0.28), smoothstep(1100, 900, v.xz.length())), rock: s.r, ice: s.g, like: exp2(mix(vec3(dot(like, vec3(0.3, 0.59, 0.11))).mul(0.35), like, this.u.late)), trust: s.b.mul(seen).mul(smoothstep(60, 90, d)).mul(smoothstep(-0.12, 0.02, dot(base, normalize(v)).negate())).mul(select(inside.x.max(inside.y).lessThan(0.499), float(1), float(0))).toVar() };
  }

  // --- the ground ------------------------------------------------------------------------
  // What the snow looks like at a place. `P`: where; `base`: how it leans; `worn` how
  // trodden, `edge` how far from the water, `shade` how much bough hangs over it, `w` how
  // much winter there is, `cut` how much of it is rock that has been laid open.
  // Gives the colour in shade; `sun` is by how much sunlight warms it.
  skin(V, { P, base, worn, edge, shade, w, cut, natural, off, pick, known = null }) {
    const { ground_c: A, ground_n: N } = V.tex, { u } = this, fine = exp2(keen).mul(0.65), face = known ? this.portrait(P, base, known.w.mul(known.y).mul(cut.oneMinus())) : null, p = this.native(P).toVar(), b = this.inward(base).toVar(), gx = this.inward(dFdx(P)).toVar(), gy = this.inward(dFdy(P)).toVar(), means = uniformArray(MEANS.map((m) => new THREE.Vector3(...m)), 'vec3');
    // slow, wandering light and dark, as wind lays snow
    const drifts = (q) => sin(q.x.add(sin(q.y.mul(0.73).add(1.3)).mul(2.1))).mul(sin(q.y.mul(1.13).add(sin(q.x.mul(0.61)).mul(1.7)))).mul(0.5).add(0.5);
    const strokes = (p) => { const a = vec2(p.x.mul(0.020).add(p.z.mul(0.012)), p.z.mul(0.085).sub(p.x.mul(0.050))); return mix(vec3(0.60, 0.68, 0.87), vec3(1.0, 0.98, 0.95), smoothstep(0.22, 0.70, drifts(a).mul(0.6).add(drifts(a.yx.mul(vec2(2.3, 2.9)).add(5.1)).mul(0.4)))); };
    const at = (T, q, i, d) => texture(T, q).depth(i).grad(d[0].mul(fine), d[1].mul(fine)), n1 = drifts(p.xz.div(3.1)).toVar(), n2 = drifts(p.zx.div(1.13).add(3.7)).toVar();
    // --- rock: wherever it is steep or has been cut. Walls are split from top to foot, so the scan is
    // read once as it is and twice drawn out upright, from whichever side shows it best.
    const nx = abs(b.x), nz = abs(b.z), fromX = nx.greaterThan(nz), along = select(fromX, p.z, p.x), da = [gx, gy].map((d) => vec2(select(fromX, d.z, d.x), d.y.negate())), wall = (T, a, c, i) => at(T, vec2(along.add(sin(p.y.mul(0.11).add(along.mul(0.05))).mul(1.6)).div(a), p.y.negate().div(c)), i, da.map((d) => d.div(vec2(a, c))));
    const tall = wall(N, 17, 71, int(SNOW + 5)).toVar(), mid = wall(N, 7.3, 19, int(SNOW + 5)).toVar(), lump = tall.a.mul(0.5).add(mid.a.mul(0.5)), sheer = smoothstep(0.72, 0.56, b.y.add(mid.y.sub(0.5).mul(0.24)).add(n1.sub(0.5).mul(0.05))), steep = (known ? mix(sheer, max(sheer, smoothstep(0.40, 0.62, known.x.add(lump.sub(0.5).mul(0.45)).add(n2.sub(0.5).mul(0.12)))), known.y) : sheer).mul(natural), rock = max(face ? mix(steep, face.rock, face.trust) : steep, cut).toVar(); if (face) face.ice = face.ice.mul(face.trust).toVar();
    // --- the other five grounds
    // On the roads outside its own valley carts have gone: two lanes of earth and slush show through.
    const carted = smoothstep(0.58, 0.95, worn.add(n2.sub(0.5).mul(0.35)).add(n1.sub(0.5).mul(0.25))).mul(smoothstep(170, 200, p.xz.length())).mul(smoothstep(0.22, 0.60, n2.mul(0.30).add(n1.mul(0.40)).add(drifts(p.xz.div(7.5)).mul(0.35)))).toVar();
    const trodden = smoothstep(0.10, 0.60, worn).mul(carted.mul(0.8).oneMinus()), wet = smoothstep(0.35, -0.10, edge).toVar(), thin = smoothstep(0.92, 0.45, w.add(n1.sub(0.5).mul(0.25))), patchy = max(smoothstep(0.35, 0.9, shade.add(n1.sub(0.5).mul(0.4))).mul(0.62), thin).mul(trodden.mul(0.6).oneMinus()).max(carted.mul(0.92)), pebbles = smoothstep(0.55, 0.05, edge.add(n2.sub(0.5).mul(0.5)));
    const weights = [max(float(1).sub(patchy).sub(trodden).sub(pebbles).sub(rock), 0), patchy, trodden, float(0), pebbles, rock.mul(1.5)].map((x) => float(x).toVar()), i1 = int(0).toVar(), w1 = weights[0].toVar(), i2 = int(0).toVar(), w2 = float(-1).toVar();
    for (let i = 1; i < 6; i++) { if (i === 3) continue; If(weights[i].greaterThan(w1), () => { i2.assign(i1); w2.assign(w1); i1.assign(int(i)); w1.assign(weights[i]); }).ElseIf(weights[i].greaterThan(w2), () => { i2.assign(int(i)); w2.assign(weights[i]); }); }
    const big = vec3(0).toVar(); { const all = weights.reduce((s, x) => s.add(x), float(0)).max(0.01); big.assign(weights.reduce((s, x, i) => s.add(vec3(...MEANS[i]).mul(x)), vec3(0)).div(all)); }
    const near = float(1).sub(smoothstep(19, 42, off)).toVar(), col = big.toVar(), nn = b.toVar(), ao = float(1).toVar(), rough = float(0.92).toVar(), high = float(0.5).toVar(), flat = p.xz.div(2.1), side = vec2(along, p.y.negate()).div(5), wallish = rock.greaterThan(0.4);
    If(near.greaterThan(0), () => {
      const q1 = select(wallish, side, flat).toVar(), q2 = flat.yx.mul(0.87).add(0.31).toVar(), g1 = [0, 1].map((k) => select(wallish, da[k].div(5), [gx, gy][k].xz.div(2.1))), g2 = [gx, gy].map((d) => d.zx.div(2.1).mul(0.87)), L = (i) => i.add(SNOW);
      const a1 = at(A, q1, L(i1), g1).toVar(), a2 = a1.toVar(), n2s = vec4(0.5, 0.5, 0.5, 1).toVar(), t = float(0).toVar(), h1 = a1.a.mul(0.55).add(w1.mul(1.3)).toVar(), snows = (i) => i.equal(int(0)).or(i.equal(int(2))), soft = select(snows(i1).and(snows(i2)), float(0.75), float(0.11)).toVar();      // the second kind is only looked up where it could show
      If(w2.mul(1.3).add(0.55).sub(h1).greaterThan(soft.negate()), () => { a2.assign(at(A, q2, L(i2), g2)); n2s.assign(at(N, q2, L(i2), g2)); t.assign(smoothstep(soft.negate(), soft, a2.a.mul(0.55).add(w2.mul(1.3)).sub(h1))); });
      const n1s = at(N, q1, L(i1), g1).toVar(), s1 = n1s.xy.mul(2).sub(1), s2 = n2s.yx.mul(2).sub(1).mul(vec2(-1, -1)), s = mix(s1, s2, t).mul(near).mul(1.15).toVar(), c = mix(a1.rgb.div(means.element(i1)), a2.rgb.div(means.element(i2)), t);
      col.assign(big.mul(mix(vec3(1), mix(c, max(c, vec3(0.86)), smoothstep(0.45, 0.70, big.b)), near.mul(0.72)))); high.assign(mix(float(0.5), mix(a1.a, a2.a, t), near)); ao.assign(mix(float(1), mix(n1s.a, n2s.a, t), near)); rough.assign(mix(float(0.92), mix(n1s.b, n2s.b, t), near));
      nn.assign(normalize(b.add(select(wallish, vec3(s.x.mul(0.7), s.y.mul(0.7), s.x.mul(0.7)), vec3(s.x, 0, s.y.negate())))));
    });
    If(carted.greaterThan(0.01), () => { const m = at(A, flat.mul(0.8), int(2), [gx, gy].map((d) => d.xz.div(2.1 / 0.8))).toVar(), t = carted.mul(smoothstep(0.15, 0.65, m.a.oneMinus().mul(0.5).add(carted.mul(0.75)))).mul(0.86).toVar(); col.assign(mix(col, m.rgb.mul(vec3(0.50, 0.42, 0.40)).add(vec3(0.012, 0.012, 0.016)), t)); rough.mulAssign(t.mul(0.35).oneMinus()); });
    If(rock.greaterThan(0.01), () => {      // what makes a wall read from across the valley: pillars, clefts and ledges
      const f = wall(A, 29, 47, int(SNOW + 5)).toVar(), t = dot(f.rgb, vec3(0.3, 0.5, 0.2)).div(0.254), lean = tall.xy.mul(2).sub(1).mul(1.25).add(mid.xy.mul(2).sub(1).mul(0.9)).mul(rock).toVar(); nn.assign(normalize(nn.add(select(fromX, vec3(0, lean.y.mul(0.7), lean.x), vec3(lean.x, lean.y.mul(0.7), 0)))));
      col.mulAssign(mix(vec3(1), mix(vec3(0.66, 0.70, 0.80), vec3(1.22, 1.10, 1.0), smoothstep(0.55, 1.35, t)).mul(mix(float(0.55), float(1.12), smoothstep(0.35, 0.95, lump))), rock)); ao.mulAssign(mix(float(1), smoothstep(0.1, 0.9, lump).mul(0.5).add(0.5), rock));
    });
    // what is not snow keeps a dusting on whatever stands up
    const bare = smoothstep(0.62, 0.30, col.b), f = bare.mul(smoothstep(0.45, 0.95, high.add(n1.mul(0.2).add(0.15)).add(b.y.sub(0.8).mul(0.6)).add(rock.mul(nn.y.sub(b.y)).mul(1.1)))).mul(0.55).mul(u.frost).mul(cut.oneMinus()).mul(carted.mul(0.85).oneMinus()).toVar(); col.assign(mix(col, RIME, f));
    const white = smoothstep(0.45, 0.70, col.b).toVar(), calm = white.mul(0.62), lies = float(0.5).toVar(); rough.assign(mix(rough, float(0.62), white)); nn.assign(normalize(mix(nn, b, calm))); ao.assign(mix(ao, float(1), calm.mul(0.8)));
    If(white.greaterThan(0.02), () => {      // the relief the wind has laid, at three sizes: long backs seen from far, ridges and noses, crust at his feet
      const wave = (size, a) => { const c = Math.cos(a), s = Math.sin(a), q = (v) => vec2(v.x.mul(c).add(v.z.mul(s)), v.z.mul(c).sub(v.x.mul(s))).div(size), t = at(N, q(p), int(DRIFT), [q(gx), q(gy)]).toVar(), k = t.xy.sub(0.5).mul(1.25); return { s: vec2(k.x.mul(c).sub(k.y.mul(s)), k.x.mul(s).add(k.y.mul(c))), h: t.b }; };
      const far = wave(47, WIND + 0.5), mid2 = wave(9.4, WIND), slope = far.s.mul(0.55).add(mid2.s.mul(trodden.mul(-0.5).add(1))).toVar(); lies.assign(far.h.mul(0.42).add(mid2.h.mul(0.58)));
      If(off.lessThan(20), () => { const a = wave(2.6, WIND - 0.35); slope.addAssign(a.s.mul(0.6).mul(smoothstep(20, 7, off))); }); slope.mulAssign(smoothstep(0.72, 0.97, b.y).mul(0.84).add(0.16)); if (known) slope.mulAssign(known.y.mul(smoothstep(30, 120, off)).mul(-0.85).add(1));
      nn.assign(normalize(nn.sub(vec3(slope.x, 0, slope.y).mul(white)))); ao.mulAssign(mix(float(1), lies.mul(0.42).add(0.74).min(1), white)); col.mulAssign(mix(vec3(1), mix(vec3(0.86, 0.95, 1.04), vec3(1.05, 1.02, 0.97), smoothstep(0.28, 0.70, lies)), known ? white.mul(known.y.mul(smoothstep(40, 150, off)).mul(-0.8).add(1)) : white));
    });
    // cream in the sun, blue in the shade, a breath of turquoise close by
    const cool = mix(vec3(1.10, 1.12, 1.17), vec3(0.98, 1.20, 1.24), smoothstep(0.3, 0.8, n1).mul(smoothstep(30, 8, off))); col.mulAssign(mix(vec3(1), mix(vec3(0.93, 0.97, 1.03), vec3(1.02, 1.0, 0.985), n1.mul(0.6).add(n2.mul(0.4))).mul(cool), white)); col.mulAssign(mix(vec3(1), strokes(p), white.mul(smoothstep(45, 130, off)).mul(known ? known.y.mul(-0.42).add(0.62) : 0.62)));
    col.mulAssign(mix(vec3(1), mix(vec3(0.64, 0.72, 0.92), vec3(1.05, 1.03, 1.0), smoothstep(0.22, 0.70, lies)), white.mul(smoothstep(75, 30, off)).mul(0.33)));
    col.mulAssign(mix(float(1), float(0.45), wet.mul(white.oneMinus()))); rough.assign(mix(rough, float(0.35), wet));
    if (face) {      // the cracks and ledges of the portrait, and its icefalls
      col.assign(mix(col, vec3(0.34, 0.56, 0.70), face.ice.mul(0.85))); rough.assign(mix(rough, float(0.22), face.ice));
    }
    if (known) { col.assign(mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), rock.mul(known.y).mul(0.5))); col.mulAssign(mix(vec3(1), mix(vec3(1.56, 1.30, 1.11), vec3(1.20, 1.18, 1.00), rock), known.y)); }      // greyer stone than down in the valley, and a warmer evening
    if (face) col.mulAssign(mix(vec3(1), face.like, face.trust));
    // High up the last light is redder and lies lower, and a gully sees less of the sky than a field.
    const turnTo = known ? dot(nn, this.inward(u.dusk)).max(0).div(dot(nn, this.inward(u.toSun)).max(0.06)).min(1.5) : float(1), glow = known ? mix(vec3(1), vec3(1.02, 0.86, 0.74).mul(turnTo), known.y) : vec3(1), sees = known ? mix(float(1), pow(known.z, 1.5), known.y) : float(1);
    const L = this.inward(u.toSun); pick.sun.assign(mix(mix(vec3(1), mix(vec3(0.42, 0.29, 0.22), mix(vec3(0.34, 0.33, 0.33), vec3(0.056, 0.046, 0.040).mul(face ? face.last : 0.8), u.late), known ? known.y : 0), rock), vec3(1.08, 1.04, 0.95).div(cool).mul(known ? mix(float(1), face ? face.last : float(0.4), known.y.mul(u.late)) : 1), white).mul(glow));      // rock is all clefts: low sun only catches its edges
    if (face) pick.sun.mulAssign(face.trust.mul(u.late).mul(-0.7).add(1));      // the light is in the picture already
    pick.open.assign(float(0.72).add(nn.y.mul(0.28)).add(dot(nn.xz.sub(b.xz.mul(0.5)), L.xz).mul(0.45)).max(0.2).mul(ao).mul(sees));
    return { colour: col, normal: this.outward(nn), rough, rock };
  }

  // --- the hour ----------------------------------------------------------------------------
  // Where the eye is, and which part of the evening or the night it is there.
  // `day`, `tables`: what light.js draws by. They hold this map's own hour when this is called.
  apply({ day, tables, night, fit }) {
    const w = this.here.value, t = night, u = this.u, at = (k) => blend(DAY[k], NIGHT[k], t), set = (q, v) => q.value.set(...v), lerp = (c, v) => c.setRGB(...[c.r, c.g, c.b].map((x, i) => x + (v[i] - x) * w));
    if (Math.abs(t - this.shown) > 1 / 90 || (t !== this.shown && (t === 0 || t === 1))) { this.shown = t; this.t.value = t; const r = this.stage.renderer, was = r.getRenderTarget(); r.setRenderTarget(this.rt); this.quad.render(r); r.setRenderTarget(was); u.low.forEach((v, i) => set(v, blend(this.skies[0].low[i], this.skies[1].low[i], t))); u.moon.value = Math.max(0, t * 2 - 1) ** 2; }
    set(u.tint, at('tint')); set(u.shadow, at('shadow')); set(u.light, at('light')); for (const [k, n] of [['glow', 'glow'], ['haze', 'haze'], ['far', 'far'], ['veil', 'veil'], ['calm', 'calm'], ['sat', 'sat'], ['contrast', 'contrast'], ['vignette', 'vignette'], ['bloom', 'bloom']]) u[k].value = at(n);
    // The sun sinks to nothing before the moon takes over.
    const side = t < 0.5 ? 0 : 1, f = side ? Math.min(1, (t - 0.5) * 2.6) : Math.max(0, 1 - t * 2.6), e = f * f * (3 - 2 * f), ours = this.suns[side], sun = this.skies[side].info.sun.map((v) => v * e), amb = at('ambient'), fill = [0.86, 1, 1.12].map((v) => v * at('fill')), up = at('up').map((v, i) => v * amb[i] + fill[i]), down = at('down').map((v, i) => v * amb[i] + fill[i] * 0.62);
    set(u.toSun, ours); set(u.dusk, this.dusk(ours)); u.late.value = Math.max(0, 1 - t * 2); set(u.ground, up); set(u.above, up); set(u.below, down); this.to = ours;
    const fill0 = day.fill.value, lit = [day.skyLight, day.bounce, day.sun].map((q) => [q.value.r, q.value.g, q.value.b]); day.toSun.value.lerp(new THREE.Vector3(...ours), w).normalize(); lerp(day.sun.value, sun); day.fill.value = fill0 + (1 - fill0) * w; lerp(day.skyLight.value, up); lerp(day.bounce.value, down);
    // Past the baked ground: what the land, and the air above it, get here.
    const far = (q, a, b) => q.value.set(...a.map((x, i) => x + (b[i] - x) * w)); far(day.openGround, lit[0].map((x, i) => x * 0.62 + lit[2][i] * 0.02), up); far(day.openUp, lit[0].map((x) => x * 0.8), up); far(day.openDown, lit[1].map((x) => x * 0.7), down);
    // The baked light says how open a place is; here that openness is given this country's light.
    for (const [k, list] of [['ground', [up]], ['air', [up]]]) { const T = tables[k].array, lum = (v) => v.x * 0.3 + v.y * 0.59 + v.z * 0.11, L = T.map(lum), open = L[0] + L.slice(1).reduce((s, v, i) => s + v * fit[k][i], 0) || 1; T.forEach((v, i) => { const own = L[i] / open; v.set(...[v.x, v.y, v.z].map((x, c) => x + (own * list[0][c] - x) * w), 0); }); }
  }
  close() { this.rt.dispose(); this.water?.wave.dispose(); this.water?.flow.dispose(); for (const s of this.skies) s.t.dispose(); }
}
