// The time of day: sun, sky, haze, and how surfaces answer to them.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, texture, positionWorld, cameraPosition, normalize, clamp, dot, max, mix, exp, smoothstep, equirectUV, fog, pow, log2, abs, texture3D, varying,
  diffuseColor, positionWorldDirection, dFdx, dFdy, cross, faceDirection, positionPrevious, interleavedGradientNoise, screenCoordinate, cos, sin,
} from 'three/tsl';
import { SHADOW_LAYER } from './shadows.js';

const REACH = 34;                                 // half the width of the live shadow, in metres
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
  haze: uniform(0.0078),
  skyTurn: uniform(0.42),
  skyGain: uniform(0.92),
};
const PEAK = 6;

// What Blender baked: light on the ground, and light from above and below at
// five heights in the air, so that anything standing in the valley picks up
// the shade of the trees and the glow off the grass around it.
const air = { up: null, down: null, height: null, ground: null, sun: null };
export const lightCentre = uniform(new THREE.Vector3());
export function useBake(V, when = 'day') {
  const flat = (data, n, format, type = THREE.UnsignedByteType) => { const t = new THREE.DataTexture(data, n, n, format, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const a = V.array(`${when}.air`), half = a.length / 2;
  const box = (data) => { const t = new THREE.Data3DTexture(data, 64, 64, 5); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  air.up = box(a.slice(0, half)); air.down = box(a.slice(half));
  air.ground = flat(new Uint8Array(V.array(`${when}.ground`)), 512, THREE.RGBAFormat); air.sun = flat(new Uint8Array(V.array(`${when}.sun`)), 1024, THREE.RedFormat);
  air.height = flat(new Uint16Array(V.array('height')), 512, THREE.RedFormat, THREE.HalfFloatType);
  return air;
}
const decode = (t) => t.rgb.mul(t.rgb).mul(PEAK);
const onPlot = (P) => P.xz.div(256).add(0.5);
export const groundHeight = (P) => texture(air.height, onPlot(P)).r;
export const groundLight = (P) => decode(texture(air.ground, onPlot(P)));
export const airLight = (P) => {
  const h = max(P.y.sub(texture(air.height, onPlot(P)).level(0).r), 0), at = vec3(onPlot(P), log2(h.add(2)).sub(1.17).div(0.7075).add(0.5).div(5));
  const off = smoothstep(118, 128, max(abs(P.x), abs(P.z)));
  return { up: varying(mix(decode(texture3D(air.up, at).level(0)), day.skyLight.mul(0.8), off)), down: varying(mix(decode(texture3D(air.down, at).level(0)), day.bounce.mul(0.7), off)) };
};
// Past the edge of the live shadow the baked one takes over.
const farShade = (corner = false) => {
  const L = day.toSun, r = normalize(cross(vec3(0, 1, 0), L)), u = cross(L, r), d = positionWorld.sub(lightCentre), m = max(abs(dot(d, r)), abs(dot(d, u)));
  const baked = texture(air.sun, onPlot(positionWorld)), s = mix(1, (corner ? baked.level(0) : baked).r, smoothstep(REACH * 0.86, REACH * 0.98, m));
  return corner ? varying(s) : s;
};

export const skyAt = (sheet, dir, level = null) => {
  const uv = equirectUV(dir), t = texture(sheet, vec2(uv.x.add(day.skyTurn), clamp(uv.y.oneMinus().mul(2), 0.004, 0.985)));
  const s = (level === null ? t : t.level(level)).rgb;
  return s.mul(s).mul(PEAK).mul(day.skyGain);
};

// Two looks into the shadow map where three.js takes five. The pattern turns
// every frame, and the picture rebuild blends the frames into a soft edge.
export const flicker = uniform(0);
const softShadow = Fn(({ depthTexture, shadowCoord, shadow }) => {
  const turn = interleavedGradientNoise(screenCoordinate.xy.add(flicker.mul(5.588238))).mul(Math.PI * 2), d = vec2(cos(turn), sin(turn)).mul(2.1 / shadow.mapSize.x);
  const look = (o) => texture(depthTexture, shadowCoord.xy.add(o)).compare(shadowCoord.z);
  return look(d).add(look(d.mul(-0.62))).mul(0.5);
});

// Everything far away melts into the same violet air the painting has.
export const hazeColour = (dir) => {
  const toward = max(dot(normalize(vec3(dir.x, 0, dir.z)), normalize(vec3(day.toSun.x, 0, day.toSun.z))), 0);
  return day.hazeNear.mul(mix(vec3(1), vec3(1.5, 1.3, 1.0), toward.mul(toward)));
};
export const hazeNode = Fn(() => {
  const ray = positionWorld.sub(cameraPosition), far = ray.length(), dir = ray.div(far);
  const thick = float(1).sub(exp(max(far.sub(14), 0).mul(day.haze).mul(-1)));
  return vec4(hazeColour(dir), thick.mul(0.93));
});

// One cheap surface answer for the whole valley: sun with soft shadow, light
// from the sky and the ground, light through leaves, and a wet gleam.
export class Surface extends THREE.LightingModel {
  constructor(o) { super(); this.o = o; }        // normal, ao, wrap, through, gloss, open, sky
  direct({ lightColor, reflectedLight }) {
    if (this.o.farShade) lightColor = lightColor.mul(farShade(this.o.small));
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
    context.reflectedLight.indirectDiffuse.addAssign(light.mul(diffuseColor.rgb));
    if (this.o.glow) context.reflectedLight.indirectSpecular.addAssign(this.o.glow);
    if (gloss && sky) {
      const V = normalize(cameraPosition.sub(positionWorld)), R = V.negate().reflect(normal), f = float(0.04).add(pow(clamp(dot(V, normal)).oneMinus(), 5).mul(0.6));
      context.reflectedLight.indirectSpecular.addAssign(skyAt(sky, normalize(vec3(R.x, max(R.y, 0.05), R.z)), 4).mul(f).mul(gloss).mul(ao).mul(open));
    }
  }
}

export function surface(o, props = {}) {
  const m = new THREE.NodeMaterial();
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
export const placed = (now, before = null) => Fn(() => { const p = vec3(now).toVar(); positionPrevious.assign(before ?? p); return p; })();
export const flip = (n) => n.mul(faceDirection);

export function buildLight(stage, sheet) {
  let gather = null;                             // fills the shadow box, see shadows.js
  const { scene } = stage;
  scene.backgroundNode = Fn(() => {
    const d = normalize(positionWorldDirection), low = smoothstep(0.02, 0.55, d.y).oneMinus();
    return mix(skyAt(sheet, d, 0), day.skyLow, low.mul(0.75));
  })();
  const h = hazeNode();
  scene.fogNode = fog(h.rgb, h.a);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.color = day.sun.value; sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -REACH; c.right = REACH; c.top = REACH; c.bottom = -REACH; c.near = 1; c.far = 260;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.filterNode = softShadow;
  sun.shadow.autoUpdate = false;                   // nothing moves the shadows yet, so they are drawn only when the box moves
  sun.shadow.camera.layers.set(SHADOW_LAYER);
  scene.add(sun, sun.target);
  stage.setSun(sun);

  const last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3();
  const follow = (camera, force) => {
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const texel = REACH * 2 / 2048 * 16, x = Math.round((camera.position.x + fwd.x * 22) / texel) * texel, z = Math.round((camera.position.z + fwd.z * 22) / texel) * texel;
    if (!force && Math.hypot(x - last.x, z - last.z) < 7) return false;
    last.set(x, 0, z); lightCentre.value.copy(last);
    sun.target.position.copy(last); sun.position.copy(last).addScaledVector(day.toSun.value, 130);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    gather?.(camera, last, day.toSun.value, REACH);
    return sun.shadow.needsUpdate = true;
  };
  return { sun, follow, casts(f) { gather = f; } };
}
