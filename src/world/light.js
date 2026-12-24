// The time of day: sun, sky, haze, and how surfaces answer to them.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, texture, positionWorld, cameraPosition, normalize, clamp, dot, max, mix, exp, smoothstep, equirectUV, fog, pow,
  diffuseColor, positionWorldDirection, dFdx, dFdy, cross, faceDirection,
} from 'three/tsl';

const rgb = (r, g, b) => uniform(new THREE.Color(r, g, b));

// Painting 07: a clear autumn afternoon, sun high on the left.
export const day = {
  toSun: uniform(new THREE.Vector3(-0.80, 0.585, -0.13).normalize()),
  sun: rgb(8.2, 6.6, 4.4),
  skyLight: rgb(1.10, 1.16, 1.42),          // light from above, in shade
  bounce: rgb(0.95, 0.74, 0.46),            // light thrown back up by the ground
  hazeNear: rgb(0.60, 0.47, 0.80),
  hazeFar: rgb(0.95, 1.02, 1.12),
  haze: uniform(0.0056),
  skyTurn: uniform(0.42),
  skyGain: uniform(0.92),
};
const PEAK = 6;

export const skyAt = (sheet, dir, level = null) => {
  const uv = equirectUV(dir), t = texture(sheet, vec2(uv.x.add(day.skyTurn), clamp(uv.y.oneMinus().mul(2), 0.004, 0.985)));
  const s = (level === null ? t : t.level(level)).rgb;
  return s.mul(s).mul(PEAK).mul(day.skyGain);
};

// Everything far away melts into the same violet air the painting has.
export const hazeColour = (dir) => {
  const toward = max(dot(normalize(vec3(dir.x, 0, dir.z)), normalize(vec3(day.toSun.x, 0, day.toSun.z))), 0);
  return mix(day.hazeNear, day.hazeFar, smoothstep(-0.02, 0.22, dir.y)).mul(mix(vec3(1), vec3(1.35, 1.2, 1.0), toward.mul(toward)));
};
export const hazeNode = Fn(() => {
  const ray = positionWorld.sub(cameraPosition), far = ray.length(), dir = ray.div(far);
  const thick = float(1).sub(exp(max(far.sub(24), 0).mul(day.haze).mul(-1)));
  return vec4(hazeColour(dir), thick.mul(0.93));
});

// One cheap surface answer for the whole valley: sun with soft shadow, light
// from the sky and the ground, light through leaves, and a wet gleam.
export class Surface extends THREE.LightingModel {
  constructor(o) { super(); this.o = o; }        // normal, ao, wrap, through, gloss, open, sky
  direct({ lightColor, reflectedLight }) {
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
    const light = mix(day.bounce, day.skyLight, up).mul(ao).mul(open);
    context.reflectedLight.indirectDiffuse.addAssign(light.mul(diffuseColor.rgb));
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
export const flip = (n) => n.mul(faceDirection);

const REACH = 34;                                 // half the width of the live shadow, in metres
export function buildLight(stage, sheet) {
  const { scene } = stage;
  scene.backgroundNode = Fn(() => {
    const d = normalize(positionWorldDirection), low = smoothstep(0.0, 0.30, d.y).oneMinus();
    return mix(skyAt(sheet, d, 0), hazeColour(d), low.mul(0.85));
  })();
  const h = hazeNode();
  scene.fogNode = fog(h.rgb, h.a);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.color = day.sun.value; sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -REACH; c.right = REACH; c.top = REACH; c.bottom = -REACH; c.near = 1; c.far = 260;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.2;
  sun.shadow.autoUpdate = false;                   // nothing moves the shadows yet, so they are drawn only when the box moves
  scene.add(sun, sun.target);
  stage.setSun(sun);

  const last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3();
  const follow = (camera, force) => {
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const texel = REACH * 2 / 2048 * 16, x = Math.round((camera.position.x + fwd.x * 22) / texel) * texel, z = Math.round((camera.position.z + fwd.z * 22) / texel) * texel;
    if (!force && Math.hypot(x - last.x, z - last.z) < 7) return false;
    last.set(x, 0, z);
    sun.target.position.copy(last); sun.position.copy(last).addScaledVector(day.toSun.value, 130);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    return sun.shadow.needsUpdate = true;
  };
  return { sun, follow };
}
