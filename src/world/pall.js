// The Pall: the country round Cinderwood, where the dying began. The land and everything on
// it are the same as elsewhere; what this file adds is what has become of them. The light is
// spent, the sky a bruised violet with a pale sun in it, the grass straw, the earth black and
// wet with rust in its puddles, and no tree has a leaf.
import * as THREE from 'three/webgpu';
import { texture, uniform, vec2, vec3, vec4, float, mix, smoothstep, sin, dot, normalize, acos, clamp, exp, max, int, sign, dFdx, dFdy } from 'three/tsl';
import { finer } from './light.js';

const TURN = Math.PI * 2 / 512, GREY = vec3(0.3, 0.59, 0.11), len = (v) => v.r * 0.3 + v.g * 0.59 + v.b * 0.11;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// Where the grass has died back to bare earth, 0 to 1. Once for the plants and once for the
// ground; all of it comes round again after 512 m, so that nothing jumps when the map slides.
export const bald = (x, z) => smooth(-0.10, 0.62, Math.sin(x * TURN * 9 + Math.sin(z * TURN * 6) * 1.7) * Math.sin(z * TURN * 8 + Math.sin(x * TURN * 5) * 1.9) + 0.55 * Math.sin(x * TURN * 27 + Math.sin(z * TURN * 19) * 1.3) * Math.sin(z * TURN * 24 + Math.sin(x * TURN * 15) * 1.6));
const baldAt = (p) => smoothstep(-0.10, 0.62, sin(p.x.mul(TURN * 9).add(sin(p.y.mul(TURN * 6)).mul(1.7))).mul(sin(p.y.mul(TURN * 8).add(sin(p.x.mul(TURN * 5)).mul(1.9)))).add(sin(p.x.mul(TURN * 27).add(sin(p.y.mul(TURN * 19)).mul(1.3))).mul(sin(p.y.mul(TURN * 24).add(sin(p.x.mul(TURN * 15)).mul(1.6)))).mul(0.55)));
const rustAt = (p) => smoothstep(0.12, 0.75, sin(p.x.mul(TURN * 11).add(sin(p.y.mul(TURN * 7)).mul(2.1))).mul(sin(p.y.mul(TURN * 13).add(sin(p.x.mul(TURN * 4)).mul(2.3)))));
// What dead grass looks like from dark to bright; then the colours of straw, earth and rusty clay.
const STRAW = [vec3(0.085, 0.058, 0.034), vec3(0.47, 0.355, 0.215)], HAY = vec3(0.235, 0.172, 0.100), EARTH = vec3(0.072, 0.053, 0.044), CLAY = vec3(0.150, 0.062, 0.034), between = ([a, b], t) => mix(a, b, t);

const lowAt = (p) => sin(p.x.mul(TURN * 22).add(sin(p.y.mul(TURN * 17)).mul(1.9))).mul(sin(p.y.mul(TURN * 25).add(sin(p.x.mul(TURN * 14)).mul(2.2)))).mul(0.26).add(sin(p.x.mul(TURN * 67).add(sin(p.y.mul(TURN * 53)).mul(1.5))).mul(sin(p.y.mul(TURN * 71).add(sin(p.x.mul(TURN * 39)).mul(1.3)))).mul(0.14)).add(0.5);

export class Pall {
  constructor() { this.here = uniform(0); this.toSun = uniform(new THREE.Vector3(0, 1, 0)); this.glow = uniform(1); this.maps = null; }
  // How deep in it a place lies, read at the corners of whatever asks. `onMap` is light.js's.
  use(maps, onMap) { this.maps = maps; this.onMap = onMap; }
  at(P) { return texture(this.maps.lie, this.onMap(P)).level(0).a; }

  // --- the sky -------------------------------------------------------------------------
  // The same clouds, with the blue gone out of them.
  sky(c) { const l = dot(c, GREY); return mix(c, vec3(1.02, 0.94, 1.10).mul(l.mul(l).mul(0.55).div(l.add(0.45)).add(l.mul(0.62)).add(0.05)), this.here); }
  // A small pale sun, which can be looked at.
  disc(d) { const a = acos(clamp(dot(d, this.toSun), -1, 1)); return vec3(1.25, 1.16, 0.92).mul(smoothstep(0.0172, 0.0150, a).mul(1.5).add(exp(a.div(-0.05)).mul(0.34)).add(exp(a.div(-0.26)).mul(0.20))).mul(this.here.mul(this.glow)); }
  // `day`: the light everything is drawn by. Called with this hour's own in it.
  apply(day, stage, night, to) {
    const g = this.here.value; this.toSun.value.set(...to); this.glow.value = Math.max(0, 1 - night * 2.4); if (g <= 0) return [1, 1, 1];
    const s = Math.min(1, len(day.sun.value) / 5 + 0.04), mixed = (u, c) => { u.value.r += (c[0] * s - u.value.r) * g; u.value.g += (c[1] * s - u.value.g) * g; u.value.b += (c[2] * s - u.value.b) * g; };
    const sun = len(day.sun.value); day.sun.value.lerp(new THREE.Color(0.40 * sun, 0.36 * sun, 0.34 * sun), g); mixed(day.skyLight, [0.98, 0.92, 1.05]); mixed(day.bounce, [0.40, 0.345, 0.37]); mixed(day.hazeNear, [0.405, 0.365, 0.460]); mixed(day.skyLow, [0.78, 0.70, 0.86]);
    day.haze.value += (0.0150 - day.haze.value) * g; day.skyGain.value *= 1 - 0.22 * g; stage.exposure.value *= 1 + 0.04 * g; if (stage.eye) stage.eye.key.value *= 1 - 0.12 * g;
    return [1 - 0.34 * g, 1 - 0.36 * g, 1 - 0.20 * g];
  }

  // --- the ground ------------------------------------------------------------------------
  // `c`: what would lie there otherwise; its light and dark are kept. `g`: the fine ground's own four numbers,
  // of which the second says here how near the middle of a road it is. Gives a colour, how wet it is, and how it leans.
  skin(V, { uv, wide, far, g, P, near, worn, off }) {
    const { ground_c: A, ground_n: N } = V.tex, look = (i) => { const at = (q, lod = null) => { const t = texture(A, q).depth(int(i)); return dot((lod === null ? t.bias(finer(-0.5)) : t.level(lod)).rgb, GREY); }, mean = at(uv, 9).max(0.004); return mix(at(uv).div(mean), float(wide).mul(0.9).add(0.5), smoothstep(8, 50, off).mul(0.7)).mul(mix(float(1), float(far).mul(0.9).add(0.55), smoothstep(40, 200, off))); };      // light and dark of a scan, about its own middle
    const mud = look(2).toVar(), hay = look(1).toVar(), d = clamp(mud.mul(0.45)).toVar(), p = P.xz, bare = baldAt(p).toVar(), rust = rustAt(p).toVar();
    // Cart wheels have cut into the road, pair beside pair, wandering a little; water stands in the ruts where the ground is low.
    const wander = sin(p.x.mul(TURN * 41).add(sin(p.y.mul(TURN * 33)).mul(1.4))).mul(sin(p.y.mul(TURN * 47))).mul(0.10), away = g.g.oneMinus().mul(4).add(wander).toVar(), rut = (at, wide) => { const q = away.sub(at).div(wide); return exp(q.mul(q).negate()); }, ruts = max(rut(0.74, 0.20), max(rut(1.62, 0.17).mul(0.8), rut(2.40, 0.14).mul(0.55))).mul(smoothstep(0.10, 0.28, g.g)).mul(near).toVar();
    const low = lowAt(p).add(d.sub(0.5).mul(-0.35)).toVar(), pool = smoothstep(0.80, 0.92, low.add(ruts.mul(0.42)).add(worn.mul(0.06)).sub(smoothstep(0.1, 0.45, away.sub(2.9)).mul(0.10))).mul(near).toVar(), wet = pool, damp = smoothstep(0.55, 0.85, low.add(ruts.mul(0.45))).mul(near);
    const trod = smoothstep(0.15, 0.7, worn).mul(near), earth = max(smoothstep(0.35, 0.65, bare.add(d.sub(0.5).mul(0.9))), trod).toVar(), soil = mix(EARTH, CLAY, rust.mul(0.7).mul(smoothstep(0.30, 0.62, d.add(bare.mul(0.15))))).mul(mud.pow(1.35)).toVar();
    const all = mix(HAY.mul(hay), soil, mix(earth, earth.mul(0.55).add(0.28), smoothstep(40, 220, off))).toVar();
    // Water in the ruts: black where it is deep, and red with iron in places.
    all.assign(mix(all, mix(vec3(0.012, 0.010, 0.012), vec3(0.120, 0.022, 0.012), rust), wet.mul(0.94))); all.mulAssign(damp.mul(0.48).mul(wet.oneMinus()).oneMinus());
    const n = texture(N, uv).depth(int(2)).xy.mul(2).sub(1).mul(1.5).mul(near).mul(smoothstep(0.3, 0.6, earth));
    const h = ruts.mul(-0.085).add(mud.min(2).mul(0.006)), px = dFdx(P), py = dFdy(P), r1 = vec3(py.z, 0, py.x.negate()), r2 = vec3(px.z.negate(), 0, px.x), det = px.x.mul(r1.x).add(px.z.mul(r1.z)), steep = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).div(det.abs().max(1e-7)).mul(sign(det)).clamp(-0.9, 0.9);      // how the sides of the ruts lean
    return { colour: all, wet, lean: vec3(n.x, 0, n.y.negate()).sub(steep), earth: max(earth, ruts) };
  }
  // Grass and weeds: a colour for a plant that had another. `tone` 0 to 1, lighter towards the tip.
  straw(c, tone) { const l = dot(c, GREY); return between(STRAW, clamp(l.div(l.add(0.10)).mul(tone))).mul(1.35); }
  // Standing water: nothing stirs it, and iron has stained it.
  water(shine) { return mix(shine, vec3(dot(shine, GREY)).mul(vec3(1.0, 0.86, 0.86)), 0.8).mul(0.9); }
  // Wood with no life in it: black in the cracks, bleached where the bark has come off.
  wood(c) { const l = dot(c, GREY); return mix(vec3(0.030, 0.025, 0.026), vec3(0.235, 0.200, 0.190), smoothstep(0.02, 0.42, l)); }
}

// --- far trees, leafless -------------------------------------------------------------------
// Their picture is smaller for every step away, and a twig must not be lost in it: each
// smaller copy keeps as much wood against the sky as the first has.
export async function readBare(file) {
  const b = await createImageBitmap(await (await fetch(file)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), pen = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }).getContext('2d', { willReadFrequently: true }); pen.drawImage(b, 0, 0);
  let w = b.width, h = b.height, a = new Uint8Array(pen.getImageData(0, 0, w, h).data.buffer); const mips = [{ data: a, width: w, height: h }], CUT = 0.45 * 255, part = (d, by) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * by > CUT) n++; return n / (d.length / 4); }, goal = part(a, 1);
  while (w > 8) {
    const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = (y * W + x) * 4, k = [(y * 2 * w + x * 2) * 4, (y * 2 * w + x * 2 + 1) * 4, ((y * 2 + 1) * w + x * 2) * 4, ((y * 2 + 1) * w + x * 2 + 1) * 4], all = k.reduce((s, i) => s + a[i + 3], 0) || 1; for (let c = 0; c < 3; c++) o[q + c] = k.reduce((s, i) => s + a[i + c] * (all > 1 ? a[i + 3] / all : 0.25), 0); o[q + 3] = all / 4; }
    let lo = 1, hi = 8; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (part(o, m) < goal) lo = m; else hi = m; } const s = o.slice(); for (let i = 3; i < s.length; i += 4) s[i] = Math.min(255, s[i] * hi); mips.push({ data: s, width: W, height: H }); a = o; w = W; h = H;
  }
  const t = new THREE.DataTexture(mips[0].data, b.width, b.height, THREE.RGBAFormat); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
