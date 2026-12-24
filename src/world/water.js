// The streams: a true mirror of the trees and sky, broken by ripples, over a
// bed you can see through the shallows. Every pool lies level, so the one by
// your side is a real mirror; those farther off reflect the sky and the woods
// as a whole.
import * as THREE from 'three/webgpu';
import { Fn, attribute, reflector, texture, positionWorld, positionGeometry, cameraPosition, vec2, vec3, vec4, float, normalize, dot, clamp, pow, mix, exp, max, smoothstep, uniform, screenUV, length, abs, varying } from 'three/tsl';
import { hazeNode, groundHeight, skyAt, shaped, lens, day } from './light.js';

const CLOSE = 120;                                          // metres of stream drawn with a real mirror

export function buildWater(stage, V, ground) {
  const time = uniform(0), level = uniform(0), P = positionWorld;
  const mirror = reflector({ resolutionScale: 0.4, bounces: false });
  mirror.target.rotateX(-Math.PI / 2); stage.scene.add(mirror.target);
  mirror.reflector.getVirtualCamera(stage.camera).layers.set(2);          // the mirror sees only what is marked for it

  const material = (real) => {
    const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = true; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.lights = false; m.fog = false; m.colorNode = vec4(0, 0, 0, 1);
    const fall = varying(attribute('fall', 'float'));
    m.outputNode = Fn(() => {
      const flow = vec2(0.05, 0.22).mul(time);
      const r1 = texture(V.tex.ripples, P.xz.mul(169 / 512).add(flow.mul(0.33))).xy.mul(2).sub(1), r2 = texture(V.tex.ripples, P.zx.mul(435 / 512).add(flow.mul(0.5))).xy.mul(2).sub(1);
      const far = length(P.sub(cameraPosition)), calm = float(1).div(far.mul(0.05).add(1));
      const tilt = r1.mul(0.13).add(r2.mul(0.07)).mul(calm.mul(0.8).add(0.2)).mul(fall.mul(2.5).add(1)), N = normalize(vec3(tilt.x, 1, tilt.y)), Vd = normalize(cameraPosition.sub(P));
      const fresnel = float(0.02).add(pow(clamp(dot(N, Vd)).oneMinus(), 5).mul(0.98)).mul(0.72).add(0.28).toVar();
      const R = Vd.negate().reflect(N), open = skyAt(V.tex.sky, normalize(vec3(R.x, max(R.y, 0.06), R.z)), 3), woods = day.skyLight.mul(vec3(0.16, 0.12, 0.07)).add(day.sun.mul(vec3(0.030, 0.017, 0.006)));
      const guess = mix(woods, open, smoothstep(0.10, 0.45, R.y)).toVar();
      let glass = guess;
      if (real) {
        const shift = vec2(tilt.x.mul(1.25), tilt.y.mul(2.4)).mul(mix(0.62, 0.5, smoothstep(5, 24, far)));
        glass = mix(guess, mirror.sample(screenUV.flipX().add(shift)).rgb, smoothstep(0.30, 0.05, abs(P.y.sub(level)))).toVar();
      }
      // As on a painter's palette: deep reflections lifted and kept rich, bright
      // sky held back, and the crests of ripples picking up open sky.
      const rich = max(mix(vec3(dot(glass, vec3(0.3, 0.5, 0.2))), glass, 1.35), 0);
      const crest = smoothstep(0.03, 0.10, tilt.x.mul(0.6).add(tilt.y)).mul(0.5);
      const shine = mix(rich.mul(vec3(2.05, 1.95, 2.0)).div(rich.mul(1.3).add(1)), day.skyLight.mul(vec3(0.47, 0.57, 0.61)), crest);
      const bed = groundHeight(P).sub(P.y), depth = max(bed.negate(), 0).div(max(Vd.y, 0.25));
      const clear = exp(vec3(2.6, 1.55, 1.7).mul(depth).mul(-1)), murk = day.skyLight.mul(vec3(0.095, 0.09, 0.055)), T = clear.y.mul(smoothstep(0.0, 0.02, bed.negate()).mul(0.12).oneMinus());
      const body = murk.mul(T.oneMinus()).mul(fresnel.oneMinus());
      // White water where it falls.
      const churn = texture(V.tex.ripples, P.xz.mul(vec2(0.9, 0.9)).add(vec2(0.1, 0.9).mul(time))).x.add(texture(V.tex.ripples, P.zx.mul(1.7).add(vec2(0.7, 0.2).mul(time))).y).mul(0.5), foam = smoothstep(0.62, 0.30, churn.add(fall.oneMinus().mul(0.42))).mul(smoothstep(0.05, 0.5, fall)).mul(0.85);
      const lit = day.skyLight.mul(0.55).add(day.sun.mul(0.10));
      const air = hazeNode(), cover = max(clamp(T.mul(fresnel.oneMinus()).oneMinus()), foam);
      return vec4(mix(mix(shine.mul(fresnel).add(body), lit, foam), air.rgb.mul(cover), air.a), cover);
    })();
    // Past the fine ground the coarse one stands a little higher, so the far
    // water is raised to stay in sight.
    const lift = smoothstep(lens.reach.sub(20), lens.reach.add(40), length(positionGeometry.xz.add(attribute('home', 'vec2')).sub(lens.eye.xz)));
    m.positionNode = shaped(positionGeometry.add(vec3(0, lift.mul(1.35), 0)));
    return m;
  };
  const show = (mat, name) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 5; o.name = name; o.visible = false; stage.scene.add(o); return o; };
  const near = show(material(true), 'water'), far = show(material(false), 'far water');

  // Ribbons along the streams within sight of a place, drawn in the scene's own metres.
  const ribbon = (o, x, z, from, to, stride) => {
    const pos = [], fall = [], idx = []; let nearest = 1e9, at = 0;
    for (const L of ground.atlas.rivers) {
      const n = L.length / 4; let last = -9;
      for (let k = 0; k < n; k += 1) {
        const px = L[k * 4] - ground.ox, pz = L[k * 4 + 1] - ground.oz, d = Math.hypot(px - x, pz - z); if (d < nearest) { nearest = d; at = L[k * 4 + 3]; }
        const steep = L[Math.max(0, k - 1) * 4 + 3] - L[Math.min(n - 1, k + 1) * 4 + 3] > 0.08; if (d < from || d > to || (stride > 1 && k % stride && k !== n - 1)) continue;
        const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), dx = L[b * 4] - L[a * 4], dz = L[b * 4 + 1] - L[a * 4 + 1], l = Math.hypot(dx, dz) || 1, w = L[k * 4 + 2] + 1.6, y = L[k * 4 + 3], v = pos.length / 3;
        pos.push(px + dz / l * w, y, pz - dx / l * w, px - dz / l * w, y, pz + dx / l * w); fall.push(steep ? 1 : 0, steep ? 1 : 0);
        if (k - last === stride || (last >= 0 && k - last <= stride)) idx.push(v - 2, v, v - 1, v - 1, v, v + 1); last = k;
      }
    }
    o.visible = idx.length > 0; o.geometry.dispose(); const g = o.geometry = new THREE.BufferGeometry(); if (!idx.length) return { nearest, at };
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('fall', new THREE.Float32BufferAttribute(fall, 1)); g.setAttribute('home', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
    return { nearest, at };
  };
  let bx = 1e9, bz = 0, distance = 1e9; const box = new THREE.Vector3();
  return {
    mesh: near, far, time, mirror, level, get distance() { return distance; },
    pick(x, z, force) {
      if (!force && Math.hypot(x - bx, z - bz) < 14) return; bx = x; bz = z;
      const r = ribbon(near, x, z, 0, CLOSE + 24, 1); ribbon(far, x, z, CLOSE + 16, 2600, 3); distance = r.nearest; level.value = r.at; mirror.target.position.y = r.at; mirror.target.updateMatrixWorld();
      day.floor.value += (r.at - day.floor.value) * (force ? 1 : 0.15);
    },
    // The mirror is a second look at the scene, so it is drawn only when near water is in view.
    show(camera, frustum) {
      if (!near.geometry.index) { near.visible = false; return; } const p = near.geometry.getAttribute('position'); let seen = false;
      for (let i = 0; i < p.count && !seen; i += 2) { box.fromBufferAttribute(p, i); seen = frustum.containsPoint(box) || box.distanceToSquared(camera.position) < 100; }
      near.visible = seen;
    },
    shift(dx, dz) { bx = 1e9; for (const o of [near, far]) { const p = o.geometry.getAttribute('position'); if (p) { for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - dx, p.getY(i), p.getZ(i) - dz); p.needsUpdate = true; } } },
  };
}
