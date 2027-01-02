// The time of day: sun, sky, haze, and how surfaces answer to them.
import * as THREE from 'three/webgpu';
import {
  Fn, length, uniform, vec2, vec3, vec4, float, texture, positionWorld, cameraPosition, normalize, clamp, dot, max, mix, exp, smoothstep, equirectUV, fog, pow, log2, abs, texture3D, varying, uniformArray, select,
  diffuseColor, positionWorldDirection, dFdx, dFdy, cross, faceDirection, positionPrevious, cos, sin, fract, floor, step, min, shadow as shadowOf, lightShadowMatrix, If,
} from 'three/tsl';
import { bent } from './bend.js';
import { CELL } from '../cut/net.js';
import { SHADOW_LAYER } from './shadows.js';

// Things that move have a small shadow picture of their own, redrawn every
// frame, so that the big one of woods and houses can rest.
export const MOVING_LAYER = 4;
const movers = { node: null };

const lit = uniform(34);                          // half the width of the live shadow, in metres; see detail.js
const rgb = (r, g, b) => uniform(new THREE.Color(r, g, b));

// Painting 07: a clear autumn afternoon, sun high on the left.
export const day = {
  toSun: uniform(new THREE.Vector3(-0.80, 0.585, -0.13).normalize()),
  sun: rgb(8.2, 6.6, 4.4),
  skyLight: rgb(1.10, 1.16, 1.42),          // light from above, in shade
  bounce: rgb(0.95, 0.74, 0.46),            // light thrown back up by the ground
  hazeNear: rgb(0.37, 0.35, 0.45),          // violet, for woods and hills
  skyLow: rgb(0.86, 0.92, 0.98),            // the pale foot of the sky
  fill: uniform(1.55),                      // painters lift the shade; so does this
  haze: uniform(0.0056),
  floor: uniform(0),                        // the height of the valley floor hereabouts
  skyTurn: uniform(0.42),
  skyGain: uniform(0.92),
  skyTint: rgb(1, 1, 1),
  lamp: uniform(0.35),                      // how brightly windows glow
  openGround: rgb(1, 1, 1), openUp: rgb(1, 1, 1), openDown: rgb(1, 1, 1),      // where a country has a light of its own: what land and air get past the baked ground
};
const PEAK = 6, DEPTH = 85;                       // the haze is a third as thick 85 m higher

// Where the eye is, and how much of the ground around it is there in detail.
export const lens = {
  eye: uniform(new THREE.Vector3()), reach: uniform(1), origin: uniform(new THREE.Vector2()), size: uniform(10240),
  jump: uniform(new THREE.Vector3()),            // how far everything was moved back this frame, see window.js
  loops: [0, 1].map(() => uniform(new THREE.Vector4(0, 0, 0, 0))),     // where a small circle holds endless land: x, z, how wide
};
// Light the powers throw: a bolt, a fire, a rift. Two at a time, each with a
// place, a reach in metres and a colour. The other two belong to the houses at night, see hearths.js.
export const lamps = [0, 1, 2, 3].map(() => ({ at: uniform(new THREE.Vector4(0, -1e4, 0, 1)), colour: rgb(0, 0, 0) }));
const lampSum = (P, N) => lamps.reduce((sum, { at, colour }) => { const d = at.xyz.sub(P), q = dot(d, d), near = q.div(at.w.mul(at.w)); return sum.add(colour.mul(clamp(dot(N, d).mul(q.add(0.01).inverseSqrt()).mul(0.65).add(0.35))).div(near.mul(6).add(1).mul(near.add(1)))); }, vec3(0));
// Most of the time none of them is lit, and then nothing is worked out.
const anyLamp = uniform(0).onRenderUpdate(() => (lamps.some(({ colour: { value: c } }) => c.r + c.g + c.b > 0.001) ? 1 : 0));
const lampLight = Fn(([P, N]) => { const sum = vec3(0).toVar(); If(anyLamp.greaterThan(0.5), () => { sum.assign(lampSum(P, N)); }); return sum; });
// How finely pictures on things are read, against how the shader would have it:
// sharper while the view is at rest and the rebuild has time to gather every
// detail, softer while it swings by, when too fine a detail only sparkles.
// A map may hold a country with a light and a sky of its own (see winter.js). `here`
// is how far into it the eye has come; everything that asks for the sky or the haze
// is given both, blended by that.
let country = null;
export const useCountry = (c) => { country = c; };
export const keen = uniform(0), finer = (by) => keen.add(by);
export const lightCentre = uniform(new THREE.Vector3());

// The baked light. Blender worked it out for five hours of the day; boiled
// down, a point keeps four numbers, and each hour has a table that turns them
// into colour. Blending two tables blends the hours.
const five = () => uniformArray(Array.from({ length: 5 }, () => new THREE.Vector4()), 'vec4');
export const tables = { ground: five(), air: five() };
const air = {};
let sheetOfSky = null;
export function useGround(maps, sky = null, ground = null) { Object.assign(air, { peak: null, ridge: null }, maps); sheetOfSky = sky; flecks = ground; }
// What the weather and the powers have left on things hereabouts: wet, frost,
// swept bare, scorched. See sim/wind.js.
let marks = null;
export const useMarks = (field) => { marks = field; };
export const marksAt = (P) => (marks ? marks.at(P.xz) : vec4(0));
const decode = (t, table) => max(table.element(0).rgb.add(table.element(1).rgb.mul(t.x)).add(table.element(2).rgb.mul(t.y)).add(table.element(3).rgb.mul(t.z)).add(table.element(4).rgb.mul(t.w)), 0);
export const onWindow = (P) => P.xz.div(512);                                          // the fine ground, which wraps
export const onMap = (P) => P.xz.add(lens.origin).div(lens.size).add(0.5);             // the whole map, coarsely
export const inReach = (P) => { const d = abs(P.xz.sub(lens.eye.xz)); return smoothstep(lens.reach, lens.reach.sub(14), max(d.x, d.y)); };
// Mountains, on the maps that have any (see massif.js): how many, where each lies (west,
// north, east and south in the map's metres), and where it begins in their picture.
export const ranges = { count: 0, edge: uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4()), 'vec4'), row: uniformArray([0, 0, 0, 0], 'float'), size: uniform(new THREE.Vector2(1, 1)) };
// A place in that picture, whether there is a mountain at all, and how many metres inside its rim.
export const onPeak = (P) => Fn(() => {
  const w = P.xz.add(lens.origin).toVar(), out = vec4(0).toVar();
  for (let i = 0; i < ranges.count; i++) { const r = ranges.edge.element(i), q = w.sub(r.xy), e = r.zw.sub(w), deep = min(min(q.x, q.y), min(e.x, e.y)); If(deep.greaterThan(0), () => { out.assign(vec4(q.div(CELL).add(vec2(0.5, ranges.row.element(i).add(0.5))).div(ranges.size), 1, deep)); }); }
  return out;
})();
const whole = (t) => t.r.add(t.g);
const wideHeight = (P) => { const h = whole(texture(air.top, onMap(P)).level(0)); if (!air.peak) return h; const q = onPeak(P); return mix(h, whole(texture(air.peak, q.xy).level(0)), q.z); };
export const groundHeight = (P) => mix(wideHeight(P), whole(texture(air.high, onWindow(P)).level(0)), inReach(P));
export const groundLight = (P) => mix(country ? day.openGround : day.skyLight.mul(0.62).add(day.sun.mul(0.02)), decode(texture(air.glow, onWindow(P)), tables.ground), inReach(P));
export const airLight = (P) => {
  const h = max(P.y.sub(whole(texture(air.high, onWindow(P)).level(0))), 0), at = vec3(onWindow(P), log2(h.add(2)).sub(1.17).div(0.7075).add(0.5).div(5)), off = inReach(P).oneMinus();
  return { up: varying(mix(decode(texture3D(air.up, at).level(0), tables.air), country ? day.openUp : day.skyLight.mul(0.8), off)), down: varying(mix(decode(texture3D(air.down, at).level(0), tables.air), country ? day.openDown : day.bounce.mul(0.7), off)) };
};
// Past the edge of the live shadow a map of where the sun gets through takes
// over, and hills shade whatever lies behind them.
// That map only knows round patches half a metre fine. Leaves let the sun
// through in flecks, so its soft edges are broken up into them.
let flecks = null;
// It says for itself how fine to look: on a wall the chip would take a dozen samples.
const leafy = (b) => { if (!flecks) return b; const q = positionWorld.xz, k = texture(flecks, q.mul(0.117)).depth(1).level(log2(length(positionWorld.sub(cameraPosition)).mul(0.13)).add(0.6).max(0)).a; return smoothstep(0.34, 0.66, b.add(k.sub(0.5).mul(0.55))); };
const farShade = (corner = false) => {
  const L = day.toSun, r = normalize(cross(vec3(0, 1, 0), L)), u = cross(L, r), d = positionWorld.sub(lightCentre), m = max(abs(dot(d, r)), abs(dot(d, u)));
  const t = texture(air.slope, onWindow(positionWorld)), b = (corner ? t.level(0) : t).b, s = mix(1, corner ? b : leafy(b), smoothstep(lit.mul(0.86), lit.mul(0.98), m).mul(inReach(positionWorld)));
  return s;
};
// Worked out at the corners and passed on together, for a phone passes on no
// more than sixteen things: how far leaf shade has wandered, and whether a hill
// stands before the sun.
let drift = null;
const drifting = () => { const w = positionWorld.xz.mul(0.7); return vec2(sin(w.x.add(sway.x)).add(sin(w.y.mul(1.7).sub(sway.x.mul(1.3)))), sin(w.y.add(sway.x.mul(0.8))).add(sin(w.x.mul(1.9).add(sway.x.mul(1.6))))).mul(sway.y); };
const hillShade = () => texture(air.hills, onMap(positionWorld)).level(0).r;
// How much of the sun gets down to a place, for what does not stand in the live shadows: hills and woods only.
export const sunThrough = (P) => texture(air.hills, onMap(P)).level(0).r.mul(mix(float(1), texture(air.slope, onWindow(P)).level(0).b, inReach(P)));

export const skyStep = uniform(0);                    // a sharper sky has this many levels more than the first one
export const skyAt = (sheet, dir, level = null) => {
  const uv = equirectUV(dir), t = texture(sheet, vec2(uv.x.add(day.skyTurn), clamp(uv.y.oneMinus().mul(2), 0.004, 0.985)));
  const s = (level === null ? t : t.level(level ? skyStep.add(level) : 0)).rgb;
  const own = s.mul(s).mul(PEAK).mul(day.skyGain).mul(day.skyTint); return country ? mix(country.pall ? country.pall.sky(own) : own, country.sky(dir), country.here) : own;
};

// Four looks into the shadow map, always at the same four places round a point.
// Each blends four dots of the map by itself, so an edge comes out soft and
// smooth in every single picture and nothing in it ever crawls or sparkles.
export const flicker = uniform(0), sway = uniform(new THREE.Vector4());        // how far leaf shade has drifted: x, y, and its pace
const kept = (f) => { const all = new WeakMap(); return (shadow) => { let u = all.get(shadow); if (!u) all.set(shadow, u = uniform(0).onRenderUpdate(() => f(shadow))); return u; }; };
const breadth = kept((s) => s.camera.right), edge = kept((s) => (s.mapSize.x > 1024 && s.camera.right > 20 ? (s.mapSize.x > 2048 ? 0.030 : 0.042) / s.camera.right : 1.5 / s.mapSize.x));      // six to eight centimetres soft at any size
const wander = (shadow, by) => vec3(by.div(breadth(shadow).mul(2)), 0);
const within = (c) => max(abs(c.x.sub(0.5)), abs(c.y.sub(0.5))).lessThan(0.499).and(c.z.lessThanEqual(1));
const TAPS = [[0.38, 0.92], [-0.92, 0.38], [-0.38, -0.92], [0.92, -0.38]];
// On Android three.js does not let the chip blend what a shadow map says, and
// every edge comes out as a staircase of the map's own dots. So there the four
// dots round a place are fetched at once and blended here.
const BLOCKY = typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent), wideness = kept((s) => s.mapSize.x);
const reads = (depth, shadow, at, z, webgpu) => {
  if (!BLOCKY || !webgpu) return texture(depth, at).compare(z);
  const n = wideness(shadow), p = at.mul(n).sub(0.5).toVar(), f = fract(p), s = step(z, texture(depth, floor(p).add(1).div(n)).gather(0)).toVar();
  return mix(mix(s.w, s.z, f.x), mix(s.x, s.y, f.x), f.y);
};
let onChip = false;                                    // set in buildLight: whether this is WebGPU
const softShadow = Fn(({ depthTexture, shadowCoord, shadow }) => {
  const c = shadowCoord.add(wander(shadow, drift.xy)).toVar(), lit = float(1).toVar();
  If(within(c), () => { const e = edge(shadow); const taps = BLOCKY && onChip ? [TAPS[0], TAPS[2]] : TAPS; lit.assign(taps.reduce((sum, [x, y]) => sum.add(reads(depthTexture, shadow, c.xy.add(vec2(x, y).mul(e)), c.z, onChip)), float(0)).div(taps.length)); });      // two blended looks are as soft as four plain ones
  return lit;
});
// What is smaller than a hand takes a single look, and works out where to look
// at its corners. The shade of a blade needs no soft edge of its own.
const live = (light) => { const none = new THREE.DepthTexture(1, 1); none.compareFunction = THREE.LessEqualCompare; none.minFilter = none.magFilter = THREE.LinearFilter; const t = texture(none); Object.defineProperty(t, 'value', { get: () => light.shadow.map?.depthTexture ?? none, set() {} }); return t; };
const suns = { sun: null, small: null };
const placeIn = ({ light }) => lightShadowMatrix(light).mul(vec4(positionWorld.add(vec3(0, light.shadow.normalBias, 0)), 1)).xyz.mul(vec3(1, -1, 1)).add(vec3(0, 1, light.shadow.bias)).add(wander(light.shadow, drifting()));
const glance = ({ map, light }, c) => Fn(() => { const lit = float(1).toVar(); If(within(c), () => {
  if (!BLOCKY) lit.assign(map.sample(c.xy).compare(c.z));
  else { const n = wideness(light.shadow), p = c.xy.mul(n).sub(0.5).toVar(), f = fract(p), s = step(c.z, map.sample(floor(p).add(1).div(n)).gather(0)).toVar(); lit.assign(mix(mix(s.w, s.z, f.x), mix(s.x, s.y, f.x), f.y)); }
}); return lit; })();

// Everything far away melts into the same violet air the painting has.
export const hazeColour = (dir) => {
  const toward = max(dot(normalize(vec3(dir.x, 0, dir.z)), normalize(vec3(day.toSun.x, 0, day.toSun.z))), 0);
  return day.hazeNear.mul(mix(vec3(1), vec3(1.5, 1.3, 1.0), toward.mul(toward)));
};
const CLEAR = 0.36;                                // the air of a clear autumn day: things two hundred metres off keep their colour
export const hazeNode = Fn(() => {
  const spot = bent(positionWorld).toVar(), ray = spot.sub(cameraPosition), far = ray.length(), dir = ray.div(far);
  // The haze pools in the valleys and thins with height, so ridges stand clear.
  const low = cameraPosition.y.sub(day.floor).max(-14).div(DEPTH), rise = spot.y.sub(cameraPosition.y).div(DEPTH), k = select(abs(rise).lessThan(0.02), rise.mul(-0.5).add(1), exp(rise.mul(-1)).oneMinus().div(rise));
  const thick = float(1).sub(exp(max(far.sub(45), 0).mul(day.haze).mul(CLEAR).mul(exp(low.mul(-1)).mul(k)).mul(-1)));
  const own = vec4(hazeColour(dir), thick.mul(0.93)); return country ? mix(own, country.haze(spot), country.here) : own;
});

// One cheap surface answer for the whole valley: sun with soft shadow, light
// from the sky and the ground, light through leaves, and a wet gleam.
export class Surface extends THREE.LightingModel {
  constructor(o) { super(); this.o = o; }        // normal, ao, wrap, through, gloss, open, sky; `own` is how much sun its own leaves let through
  direct({ lightColor, reflectedLight }) {
    if (this.o.own) lightColor = lightColor.mul(this.o.own); if (this.o.sunny) lightColor = lightColor.mul(this.o.sunny);
    if (this.o.small && suns.sun) {
      const at = varying(vec4(placeIn(suns.sun), this.o.farShade ? hillShade().mul(farShade(true)) : hillShade())); lightColor = lightColor.mul(at.w).mul(glance(suns.sun, at.xyz));
      if (!this.o.far) lightColor = lightColor.mul(glance(suns.small, varying(placeIn(suns.small))));
    } else { lightColor = lightColor.mul(this.o.hill ? mix(drift.z, this.o.hill.x, this.o.hill.y) : drift.z); if (movers.node) lightColor = lightColor.mul(movers.node); if (this.o.farShade) lightColor = lightColor.mul(farShade(this.o.small)); }
    const { normal, wrap = 0, through, gloss, rough = float(0.5), smooth } = this.o, L = day.toSun, d = dot(normal, L);
    // Bumps on a slope that faces away from the sun lie in its shade too.
    const lit = clamp(d.add(wrap).div(1 + wrap)).mul(smooth ? clamp(dot(smooth, L).mul(5)) : 1);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(lit).mul(diffuseColor.rgb).mul(1 / Math.PI));
    const V = normalize(cameraPosition.sub(positionWorld));
    if (through) {
      const ahead = pow(clamp(dot(V.negate(), L)), 3).mul(0.9).add(0.35), back = clamp(d.negate().add(0.55).div(1.55));
      reflectedLight.directDiffuse.addAssign(lightColor.mul(back.mul(ahead)).mul(through).mul(1 / Math.PI));
    }
    if (gloss) {
      const H = normalize(L.add(V)), nh = clamp(dot(normal, H)), a = max(rough.mul(rough), 0.02), a2 = a.mul(a), q = nh.mul(nh).mul(a2.sub(1)).add(1);
      const f = float(0.04).add(pow(clamp(dot(V, H)).oneMinus(), 5).mul(0.96));
      reflectedLight.directSpecular.addAssign(lightColor.mul(clamp(d)).mul(a2.div(q.mul(q).mul(Math.PI)).mul(f).mul(gloss).mul(0.25)));
    }
  }
  indirect({ context }) {
    const { normal, ao = float(1), open = float(1), gloss, sky } = this.o, up = normal.y.mul(0.5).add(0.5);
    const beside = dot(normal, day.toSun).mul(0.5).add(0.5);   // sunlit ground and leaves all around, brighter toward the sun
    const { air: near, light: given } = this.o;
    const base = given ?? (near ? mix(near.down, near.up, up) : mix(day.bounce, day.skyLight, up));
    const light = base.mul(day.fill).mul(given ? 1 : mix(0.62, 1.32, beside)).mul(ao).mul(open);
    context.reflectedLight.indirectDiffuse.addAssign(light.add(this.o.small ? varying(lampLight(positionWorld, vec3(0, 1, 0))) : lampLight(positionWorld, normal)).mul(diffuseColor.rgb));
    if (this.o.glow) context.reflectedLight.indirectSpecular.addAssign(this.o.glow);
    if (gloss && sky) {
      const V = normalize(cameraPosition.sub(positionWorld)), R = V.negate().reflect(normal), f = float(0.04).add(pow(clamp(dot(V, normal)).oneMinus(), 5).mul(0.6));
      context.reflectedLight.indirectSpecular.addAssign(skyAt(sky, normalize(vec3(R.x, max(R.y, 0.05), R.z)), 4).mul(f).mul(gloss).mul(ao).mul(open));
    }
  }
}

export function surface(o, props = {}) {
  const m = new THREE.NodeMaterial();
  if (marks && !o.dry) {
    // Small things read their marks at the corners. Wet darkens and shines;
    // frost settles on what faces up; scorch blackens.
    const at = o.foot ?? positionWorld, k = o.small || o.foot ? varying(marksAt(at)) : marksAt(at).toVar(), up = o.normal.y.mul(0.5).add(0.5), wet = k.x.mul(o.drinks ?? 1), ice = smoothstep(0.08, 0.7, k.y.mul(up.mul(0.75).add(0.4))).mul(o.warm ?? 1);
    const c = o.colour.rgb.mul(wet.mul(0.42).oneMinus()).mul(k.w.mul(0.86).oneMinus()), grain = fract(at.x.mul(7.31).add(at.z.mul(5.17)).add(at.y.mul(3.3))).mul(0.2).add(0.72);
    // Frost grows over a thing in ferns and plates: first along fine ridges, then
    // everywhere, blue where it is glassy, white where it stands up in needles.
    const frosted = () => Fn(() => { const all = vec3(c).toVar(); If(ice.greaterThan(0.004), () => {
      const q = vec2(at.x.add(at.y.mul(0.6)), at.z.sub(at.y.mul(0.5))), warp = vec2(sin(q.y.mul(3.1).add(sin(q.x.mul(2.3)))), sin(q.x.mul(2.7).sub(sin(q.y.mul(3.7))))).mul(0.35), u = q.add(warp), ridge = (k, s) => abs(sin(u.x.mul(k).add(sin(u.y.mul(k * 1.3).add(s)).mul(1.7))).add(sin(u.y.mul(k * 0.9).sub(sin(u.x.mul(k * 1.1).add(s)).mul(1.9))))).mul(0.5).oneMinus();
      const fern = pow(ridge(6.1, 0), 3).mul(0.55).add(pow(ridge(17, 2), 4).mul(0.45)).toVar(), cover = smoothstep(fern.mul(-0.55).add(0.50), fern.mul(-0.55).add(0.80), ice.add(0.05)), glassy = vec3(0.070, 0.160, 0.230), white = vec3(0.36, 0.43, 0.50), glint = step(0.972, fract(sin(dot(floor(at.xz.mul(46)), vec2(12.9, 78.2))).mul(43758.5))).mul(0.5);
      all.assign(mix(c, mix(glassy, white, clamp(fern.mul(1.25).add(0.22))).mul(grain).add(glint.mul(0.6)), cover.mul(0.92)));
    }); return all; })();
    o.colour = vec4(o.small ? mix(c, vec3(0.27, 0.34, 0.41), ice.mul(0.88)) : frosted(), o.colour.a);
    if (!o.small) { o.gloss = max(o.gloss ?? float(0), max(wet.mul(0.75), ice.mul(0.5))); o.rough = mix(o.rough ?? float(0.5), float(0.2), wet.mul(0.8)); o.sky ??= sheetOfSky; }
  }
  m.lights = true;
  m.colorNode = o.colour;
  m.normalNode = vec3(0, 0, 1);                  // the real normal goes straight to Surface
  m.setupLightingModel = () => new Surface(o);
  // Things smaller than a hand need their haze at the corners only.
  if (o.small) m.setupFog = (builder, out) => { const h = varying(hazeNode()); return vec4(mix(out.rgb, h.rgb, h.a), out.a); };
  Object.assign(m, props);
  return m;
}

// Tilts a normal by a scanned normal map, with no stored tangents.
export const bump = Fn(([N, uv, map, amount]) => {
  const P = positionWorld, px = dFdx(P), py = dFdy(P), ux = dFdx(uv), uy = dFdy(uv);
  const a = cross(py, N), b = cross(N, px);
  const T = a.mul(ux.x).add(b.mul(uy.x)), B = a.mul(ux.y).add(b.mul(uy.y));
  const s = max(dot(T, T), dot(B, B)).max(1e-12).inverseSqrt(), q = map.mul(2).sub(1).mul(amount);
  return normalize(N.add(T.mul(s).mul(q.x)).sub(B.mul(s).mul(q.y)));
});
// Placing a vertex by hand hides its motion from the picture rebuild, which
// would then distrust it and never settle. This tells it where the vertex was.
export const placed = (now, before = null) => Fn(() => { const p = vec3(now).toVar(); positionPrevious.assign(vec3(before ?? p).add(lens.jump)); return p; })();
// The same for a shape that has its own place in the scene, which three.js follows by itself.
export const shaped = (now, before = null) => Fn(() => { const p = vec3(now).toVar(); positionPrevious.assign(before ?? p); return p; })();
export const flip = (n) => n.mul(faceDirection);

export function buildLight(stage, sheet) {
  let gather = null; onChip = stage.webgpu; drift = varying(vec3(drifting(), hillShade()));      // gather: fills the shadow box, see shadows.js
  const { scene } = stage;
  scene.backgroundNode = Fn(() => {
    const d = normalize(positionWorldDirection), low = smoothstep(0.02, 0.55, d.y).oneMinus();
    if (!country) return mix(skyAt(sheet, d, 0), day.skyLow, low.mul(0.75));
    const both = vec3(0).toVar(); If(country.here.lessThan(0.999), () => { const c = country; country = null; both.assign(skyAt(sheet, d, 0)); if (c.pall) both.assign(c.pall.sky(both)); both.assign(mix(both, day.skyLow, low.mul(0.75))); if (c.pall) both.addAssign(c.pall.disc(d)); country = c; }); If(country.here.greaterThan(0.001), () => { both.assign(mix(both, country.dome(d), country.here)); }); return both;
  })();
  const h = hazeNode();
  scene.fogNode = fog(h.rgb, h.a);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.color = day.sun.value; sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  const R = lit.value; c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 1; c.far = 260;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.filterNode = softShadow;
  sun.shadow.autoUpdate = false;                   // nothing moves the shadows yet, so they are drawn only when the box moves
  sun.shadow.camera.layers.set(SHADOW_LAYER);
  scene.add(sun, sun.target);
  stage.setSun(sun);

  const small = new THREE.DirectionalLight(0xffffff, 1), sc = small.shadow.camera; small.castShadow = true; small.shadow.mapSize.set(1024, 1024); sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 120; small.shadow.bias = -0.0022; small.shadow.normalBias = 0.06; small.shadow.filterNode = softShadow; sc.layers.set(MOVING_LAYER); movers.node = shadowOf(small); if (stage.webgpu) { suns.sun = { light: sun, map: live(sun) }; suns.small = { light: small, map: live(small) }; }
  const mid = new THREE.Vector3(), track = (x, y, z) => { const t = 26 / 1024 * 4; mid.set(Math.round(x / t) * t, y, Math.round(z / t) * t); small.target.position.copy(mid); small.position.copy(mid).addScaledVector(day.toSun.value, 60); small.target.updateMatrixWorld(); small.updateMatrixWorld(); };

  const last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3();
  const follow = (camera, force) => {
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const R = lit.value, ahead = R - 12, texel = R / 64, x = Math.round((camera.position.x + fwd.x * ahead) / texel) * texel, z = Math.round((camera.position.z + fwd.z * ahead) / texel) * texel;
    if (!force && Math.hypot(x - last.x, z - last.z) < 7) return false;
    last.set(x, 0, z); lightCentre.value.copy(last);
    last.y = camera.position.y - 1.6; lightCentre.value.y = last.y; sun.target.position.copy(last); sun.position.copy(last).addScaledVector(day.toSun.value, 130);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    gather?.(camera, last, day.toSun.value, R);
    return sun.shadow.needsUpdate = true;
  };
  const fit = ({ shade, near, lit: R }) => { sun.shadow.mapSize.set(shade, shade); small.shadow.mapSize.set(near, near); lit.value = R; c.left = c.bottom = -R; c.right = c.top = R; c.updateProjectionMatrix(); last.x = 1e9; };
  return { sun, small, follow, fit, track, casts(f) { gather = f; }, shift(dx, dz) { last.x -= dx; last.z -= dz; }, close() { sun.shadow.dispose(); small.shadow.dispose(); movers.node = suns.sun = suns.small = null; scene.remove(sun, sun.target); } };
}
