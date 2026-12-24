// The stream: a true mirror of the trees and sky, broken by ripples, over a
// bed you can see through the shallows.
import * as THREE from 'three/webgpu';
import { Fn, reflector, texture, positionWorld, cameraPosition, vec2, vec3, vec4, float, normalize, dot, clamp, pow, mix, exp, max, smoothstep, uniform, screenUV, length } from 'three/tsl';
import { hazeNode, groundHeight } from './light.js';

export function buildWater(stage, V, land) {
  const river = V.array('river'), n = river.length / 3, pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = river[b * 3] - river[a * 3], dz = river[b * 3 + 1] - river[a * 3 + 1], l = Math.hypot(dx, dz) || 1, w = river[i * 3 + 2] + 1.6;
    pos.push(river[i * 3] + dz / l * w, 0, river[i * 3 + 1] - dx / l * w, river[i * 3] - dz / l * w, 0, river[i * 3 + 1] + dx / l * w);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const time = uniform(0), P = positionWorld;
  const mirror = reflector({ resolutionScale: 0.4, bounces: false });
  mirror.target.rotateX(-Math.PI / 2); stage.scene.add(mirror.target);
  mirror.reflector.getVirtualCamera(stage.camera).layers.set(2);          // the mirror sees only what is marked for it

  const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = true; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.lights = false; m.fog = false;
  m.colorNode = vec4(0, 0, 0, 1);
  m.outputNode = Fn(() => {
    const flow = vec2(0.05, 0.22).mul(time);
    const r1 = texture(V.tex.ripples, P.xz.mul(0.33).add(flow.mul(0.33))).xy.mul(2).sub(1), r2 = texture(V.tex.ripples, P.zx.mul(0.85).add(flow.mul(0.5))).xy.mul(2).sub(1);
    const far = length(P.sub(cameraPosition)), calm = float(1).div(far.mul(0.05).add(1));
    const tilt = r1.mul(0.13).add(r2.mul(0.07)).mul(calm.mul(0.8).add(0.2)), N = normalize(vec3(tilt.x, 1, tilt.y)), Vd = normalize(cameraPosition.sub(P));
    const fresnel = float(0.02).add(pow(clamp(dot(N, Vd)).oneMinus(), 5).mul(0.98)).mul(0.72).add(0.28).toVar();
    const shift = vec2(tilt.x.mul(1.25), tilt.y.mul(2.4)).mul(mix(0.62, 0.5, smoothstep(5, 24, far)));
    const glass = mirror.sample(screenUV.flipX().add(shift)).rgb.toVar();
    // As on a painter's palette: deep reflections lifted and kept rich, bright
    // sky held back, and the crests of ripples picking up open sky.
    const rich = max(mix(vec3(dot(glass, vec3(0.3, 0.5, 0.2))), glass, 1.35), 0);
    const crest = smoothstep(0.03, 0.10, tilt.x.mul(0.6).add(tilt.y)).mul(0.5);
    const shine = mix(rich.mul(vec3(2.05, 1.95, 2.0)).div(rich.mul(1.3).add(1)), vec3(0.52, 0.66, 0.86), crest);
    const bed = groundHeight(P), depth = max(bed.negate(), 0).div(max(Vd.y, 0.25));
    const clear = exp(vec3(2.6, 1.55, 1.7).mul(depth).mul(-1)), murk = vec3(0.105, 0.105, 0.078), T = clear.y.mul(smoothstep(0.0, 0.02, bed.negate()).mul(0.12).oneMinus());
    const body = murk.mul(T.oneMinus()).mul(fresnel.oneMinus());
    const air = hazeNode(), cover = clamp(T.mul(fresnel.oneMinus()).oneMinus());
    return vec4(mix(shine.mul(fresnel).add(body), air.rgb.mul(cover), air.a), cover);
  })();
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'water';
  stage.scene.add(mesh);
  return { mesh, time, mirror };
}
