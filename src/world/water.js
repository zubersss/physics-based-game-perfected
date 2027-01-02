// The streams: a true mirror of the trees and sky, broken by ripples, over a
// bed you can see through the shallows. Every pool lies level, so the one by
// your side is a real mirror; those farther off reflect the sky and the woods
// as a whole.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, reflector, texture, positionWorld, positionGeometry, cameraPosition, vec2, vec3, vec4, float, normalize, dot, clamp, pow, mix, exp, max, smoothstep, uniform, screenUV, length, abs, varying } from 'three/tsl';
import { hazeNode, groundHeight, skyAt, shaped, lens, day, marksAt, onMap } from './light.js';
import { coldWater } from './icewater.js';

const churnless = (n) => smoothstep(0.42, 0.72, n);          // only some ripples catch the light
const CLOSE = 120;                                          // metres of stream drawn with a real mirror

export function buildWater(stage, V, ground, wind, stream) {
  const { time } = wind, level = uniform(0), P = positionWorld, { country } = V;
  const mirror = reflector({ resolutionScale: 0.4, bounces: false });
  mirror.target.rotateX(-Math.PI / 2); stage.scene.add(mirror.target);
  mirror.reflector.getVirtualCamera(stage.camera).layers.set(2);          // the mirror sees only what is marked for it

  const material = (real) => {
    const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = true; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.lights = false; m.fog = false; m.colorNode = vec4(0, 0, 0, 1);
    const fall = varying(attribute('fall', 'float')), span = varying(attribute('span', 'vec2')), raised = varying(smoothstep(lens.reach.sub(30), lens.reach.add(10), length(positionGeometry.xz.sub(lens.eye.xz))));
    const warm = Fn(() => {
      // In the Pall it hardly stirs, and iron has stained it.
      const sad = country ? smoothstep(0.25, 0.65, texture(ground.maps.lie, onMap(P)).level(0).a).toVar() : null, less = (v, k) => (sad ? v.mul(sad.mul(k).oneMinus()) : v);
      // The live square of water around the player: waves, currents and foam.
      const off = P.xz.sub(lens.eye.xz).abs(), live = real ? smoothstep(29, 24, max(off.x, off.y)).toVar() : float(0);
      const drift = real ? mix(vec2(0.05, 0.22), stream.flowAt(P.xz).xy, live).toVar() : vec2(0.05, 0.22);
      // Small ripples ride the current. Two copies take turns, so none is ever
      // stretched far before it starts afresh.
      const t1 = time.mul(0.45).fract(), t2 = time.mul(0.45).add(0.5).fract(), w2 = abs(t1.mul(2).sub(1)), run = (scale, turned) => { const look = (t, k) => { const q = P.xz.sub(drift.mul(t.sub(0.5).mul(2.2))).mul(scale / 512).add(k); return texture(V.tex.ripples, turned ? q.yx : q); }; return mix(look(t1, 0), look(t2, 0.37), w2); };
      const c1 = run(169, false), c2 = run(435, true), r1 = c1.xy.mul(2).sub(1), r2 = c2.xy.mul(2).sub(1), pace = length(drift);
      const far = length(P.sub(cameraPosition)), calm = float(1).div(far.mul(0.05).add(1));
      const wave = real ? stream.waves.at(P.xz).toVar() : vec4(0), dx = stream.waves.cell, slope = real ? vec2(wave.x.sub(stream.waves.at(P.xz.add(vec2(dx, 0))).x), wave.x.sub(stream.waves.at(P.xz.add(vec2(0, dx))).x)).div(dx).clamp(-1.4, 1.4).mul(live) : vec2(0);
      const ice = real ? smoothstep(0.12, 0.5, marksAt(P).y).toVar() : float(0);
      const tilt = r1.mul(0.13).add(r2.mul(0.07)).mul(calm.mul(0.8).add(0.2)).mul(fall.mul(2.5).add(1)).mul(pace.mul(0.9).add(0.72)).mul(ice.mul(0.85).oneMinus()).mul(sad ? sad.mul(0.72).oneMinus() : 1).add(slope.mul(0.55)).toVar(), N = normalize(vec3(tilt.x, 1, tilt.y)), Vd = normalize(cameraPosition.sub(P));
      const fresnel = float(0.02).add(pow(clamp(dot(N, Vd)).oneMinus(), 5).mul(0.98)).toVar(); const above = smoothstep(0.30, 0.85, Vd.y); fresnel.assign(fresnel.mul(mix(0.72, 0.90, above)).add(mix(0.28, 0.10, above)));
      const R = Vd.negate().reflect(N), open = skyAt(V.tex.sky, normalize(vec3(R.x, max(R.y, 0.06), R.z)), 3), woods = day.skyLight.mul(vec3(0.19, 0.13, 0.06)).add(day.sun.mul(vec3(0.044, 0.023, 0.006)));
      const guess = mix(woods, open, smoothstep(0.10, 0.45, R.y)).toVar();
      let glass = guess;
      if (real) {
        const shift = vec2(tilt.x.mul(1.25), tilt.y.mul(2.4)).mul(mix(0.62, 0.5, smoothstep(5, 24, far)));
        glass = mix(guess, mirror.sample(screenUV.flipX().add(shift)).rgb, smoothstep(0.30, 0.05, abs(P.y.sub(level)))).toVar();
      }
      // As on a painter's palette: deep reflections lifted and kept rich, bright
      // sky held back, and the crests of ripples picking up open sky.
      const rich = max(mix(vec3(dot(glass, vec3(0.3, 0.5, 0.2))), glass, 1.6), 0).mul(vec3(1.10, 1.0, 0.88));
      const crest = smoothstep(0.012, 0.075, tilt.x.mul(0.6).add(tilt.y)).mul(0.68);
      const lifted = rich.mul(vec3(2.05, 1.95, 2.0)).div(rich.mul(1.3).add(1)).toVar(), gold = mix(vec3(1.62, 1.18, 0.50), vec3(0.76, 0.98, 1.26), smoothstep(0.12, 0.62, dot(lifted, vec3(0.3, 0.5, 0.2)).div(dot(day.skyLight, vec3(0.3, 0.5, 0.2)).max(0.02))));      // woods gold, sky blue
      const shine = mix(lifted.mul(gold), day.skyLight.mul(vec3(0.40, 0.57, 0.74)), crest).toVar();
      shine.mulAssign(mix(vec3(1), vec3(0.52, 0.60, 0.66), above));      // looked down into, a stream is dark and deep
      if (sad) shine.assign(mix(shine, country.pall.water(shine), sad));
      const bed = groundHeight(P).sub(P.y), depth = max(bed.negate(), 0).div(max(Vd.y, 0.25));
      const clear = exp(vec3(2.6, 1.55, 1.7).mul(depth).mul(sad ? sad.mul(-2.2).sub(1) : -1)), murk = day.skyLight.mul(sad ? mix(vec3(0.095, 0.09, 0.055), vec3(0.150, 0.047, 0.026), sad) : vec3(0.095, 0.09, 0.055)), T = clear.y.mul(smoothstep(0.0, 0.02, bed.negate()).mul(0.12).oneMinus());
      const body = murk.mul(T.oneMinus()).mul(fresnel.oneMinus());
      // White water where it falls.
      const churn = c1.z.mul(0.55).add(c2.z.mul(0.45)), foam = less(max(smoothstep(0.62, 0.30, churn.add(fall.oneMinus().mul(0.42))).mul(smoothstep(0.05, 0.5, fall)).mul(0.85), smoothstep(churn.mul(1.15).add(0.02), churn.mul(1.15).add(0.46), wave.z.mul(live)).mul(0.86)), 0.8);
      // The sun breaks into sparks on the ripples that happen to face it.
      const spark = normalize(vec3(tilt.x.mul(1.9), 1, tilt.y.mul(1.9))), glint = pow(clamp(dot(Vd.negate().reflect(spark), day.toSun)), 90).mul(churnless(c2.z)).mul(1.1).mul(ice.oneMinus()).mul(sad ? sad.oneMinus() : 1);
      const lit = day.skyLight.mul(0.55).add(day.sun.mul(0.10));
      const cracks = smoothstep(0.045, 0.0, abs(c1.z.sub(0.5))).mul(0.5), sheet = day.skyLight.mul(vec3(0.40, 0.50, 0.54)).add(day.sun.mul(0.045)).mul(cracks.add(c2.z.mul(0.35)).add(0.72)).add(shine.mul(0.35));
      const air = hazeNode(), cover = max(max(clamp(T.mul(fresnel.oneMinus()).oneMinus()), foam), ice.mul(0.94));
      // Far water lies over coarse ground that cannot hide its edge, so the bank is
      // drawn in here: ragged, and wet mud where it thins out.
      const rag = texture(V.tex.ripples, P.xz.mul(0.037)).z.mul(1.5).add(texture(V.tex.ripples, P.xz.mul(0.0093)).z.mul(2.2)), inside = span.y.sub(abs(span.x)).sub(rag.mul(0.9)).sub(0.4), shore = mix(smoothstep(0.05, -0.03, bed), smoothstep(0, 0.7, inside), raised), wet = shore.mul(mix(1, smoothstep(0.2, 1.7, inside).mul(0.45).add(0.55), raised));
      return vec4(mix(mix(mix(shine.mul(fresnel).add(body).mul(wet).add(day.sun.mul(glint)), lit.mul(churn.mul(churn).mul(1.2).add(0.55)), foam), sheet, ice), air.rgb.mul(cover), air.a).mul(shore), cover.mul(shore));
    });
    // In the winter country the water is The Overlook's own. Over the border the one goes over into the other.
    const cold = country && (() => {
      const off = P.xz.sub(lens.eye.xz).abs(), live = real ? smoothstep(29, 24, max(off.x, off.y)).toVar() : float(0), wave = real ? stream.waves.at(P.xz).toVar() : null, dx = stream.waves.cell;
      const slope = real ? vec2(wave.x.sub(stream.waves.at(P.xz.add(vec2(dx, 0))).x), wave.x.sub(stream.waves.at(P.xz.add(vec2(0, dx))).x)).div(dx).clamp(-1.4, 1.4).mul(live).toVar() : null, drift = real ? mix(vec2(0.05, 0.22), stream.flowAt(P.xz).xy, live).toVar() : vec2(0.05, 0.22);
      return coldWater(country, { time, real, span, fall: max(fall, 0), frozen: smoothstep(-0.3, -0.9, fall), drift, slope, foam: real ? wave.z.mul(live) : null, wind: wind.speed, raised, mirror: (at) => mirror.sample(at).rgb, holds: smoothstep(0.30, 0.05, abs(P.y.sub(level))) });
    });
    m.outputNode = !country ? warm() : Fn(() => {
      const w = smoothstep(0.30, 0.70, texture(ground.maps.lie, onMap(P)).level(0).b).toVar(), out = vec4(0).toVar();
      If(w.lessThan(0.995), () => { out.assign(warm()); }); If(w.greaterThan(0.005), () => { out.assign(mix(out, cold(), w)); }); return out;
    })();
    // Past the fine ground the coarse one stands a little higher, so the far
    // water is raised to stay in sight.
    const lift = smoothstep(lens.reach.sub(20), lens.reach.add(40), length(positionGeometry.xz.add(attribute('home', 'vec2')).sub(lens.eye.xz)));
    const rise = (field) => { const q = positionGeometry.xz.sub(lens.eye.xz).abs(); return field.x.mul(smoothstep(29, 24, max(q.x, q.y))); }, stand = positionGeometry.add(vec3(0, lift.mul(1.35), 0));
    m.positionNode = real ? shaped(stand.add(vec3(0, rise(stream.waves.at(positionGeometry.xz)), 0)), stand.add(vec3(0, rise(stream.waves.was(positionGeometry.xz)), 0))) : shaped(stand);
    return m;
  };
  const show = (mat, name) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 5; o.name = name; o.visible = false; stage.scene.add(o); return o; };
  const near = show(material(true), 'water'), far = show(material(false), 'far water');

  // Ribbons along the streams within sight of a place, drawn in the scene's own
  // metres. Close by they are fine enough to carry waves.
  const ribbon = (o, x, z, from, to, stride) => {
    const pos = [], fall = [], spans = [], idx = [], reaches = [], falls = []; let nearest = 1e9, at = 0; const fine = stride === 1, across = fine ? 10 : 1;
    for (const L of ground.atlas.rivers) {
      const n = L.length / 4; let last = -9;
      const line = (k, f) => { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), c = Math.min(n - 1, k + 1), d = Math.min(n - 1, k + 2), v = (i) => L[k * 4 + i] + (L[c * 4 + i] - L[k * 4 + i]) * f; let dx = (L[b * 4] - L[a * 4]) * (1 - f) + (L[d * 4] - L[k * 4]) * f, dz = (L[b * 4 + 1] - L[a * 4 + 1]) * (1 - f) + (L[d * 4 + 1] - L[k * 4 + 1]) * f; const l = Math.hypot(dx, dz) || 1; return [v(0) - ground.ox, v(1) - ground.oz, v(2) + 1.6, v(3), dx / l, dz / l]; };
      const row = ([px, pz, w, y, dx, dz], steep) => { const v = pos.length / 3; for (let i = 0; i <= across; i++) { const s = 1 - 2 * i / across; pos.push(px + dz * w * s, y + steep * 0.10, pz - dx * w * s); fall.push(steep); spans.push(w * s, w); } return v; };
      const tie = (u, v) => { for (let i = 0; i < across; i++) idx.push(u + i, v + i, u + i + 1, u + i + 1, v + i, v + i + 1); };
      for (let k = 0; k < n; k += 1) {
        const px = L[k * 4] - ground.ox, pz = L[k * 4 + 1] - ground.oz, d = Math.hypot(px - x, pz - z); if (d < nearest) { nearest = d; at = L[k * 4 + 3]; }
        const steep = L[Math.max(0, k - 1) * 4 + 3] - L[Math.min(n - 1, k + 1) * 4 + 3] > 0.08 ? 1 : 0; if (d < from || d > to || (stride > 1 && k % stride && k !== n - 1)) continue; if (steep && d < 60) falls.push([px, L[k * 4 + 3], pz, L[k * 4 + 2]]); if (d < 34) reaches.push([px, L[k * 4 + 3], pz, L[k * 4 + 2] * 0.8]);
        const v = row(line(k, 0), steep); if (last >= 0 && k - last <= stride && !(fine && k - last > 1)) { if (this_.end >= 0) tie(this_.end, v); } this_.end = v; last = k;
        if (fine && k + 1 < n) { const step = Math.hypot(L[k * 4 + 4] - L[k * 4], L[k * 4 + 5] - L[k * 4 + 1]), m = d < 38 ? Math.max(1, Math.round(step / 0.5)) : 1; for (let q = 1; q < m; q++) { const u = row(line(k, q / m), steep); tie(this_.end, u); this_.end = u; } }
      }
      this_.end = -1;
    }
    o.visible = idx.length > 0; o.geometry.dispose(); const g = o.geometry = new THREE.BufferGeometry(); if (!idx.length) return { nearest, at, reaches, falls };
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('fall', new THREE.Float32BufferAttribute(fall, 1)); g.setAttribute('span', new THREE.Float32BufferAttribute(spans, 2)); g.setAttribute('home', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
    return { nearest, at, reaches, falls };
  }, this_ = { end: -1 };
  let bx = 1e9, bz = 0, distance = 1e9, then = 0; const box = new THREE.Vector3();
  return {
    fit(now) { mirror.reflector.resolutionScale = now.mirror; },                // the reflection sharpens with the picture
    mesh: near, far, mirror, level, reaches: [], falls: [], get distance() { return distance; },
    pick(x, z, force) {
      if (!force && Math.hypot(x - bx, z - bz) < 14) return; bx = x; bz = z;
      const r = ribbon(near, x, z, 0, CLOSE + 24, 1); ribbon(far, x, z, CLOSE + 16, 2600, 2); distance = r.nearest; this.reaches = r.reaches; this.falls = r.falls; level.value = r.at; mirror.target.position.y = r.at; mirror.target.updateMatrixWorld();
      day.floor.value += (r.at - day.floor.value) * (force ? 1 : 0.15);
    },
    // The mirror is a second look at the scene, so it is drawn only when near water is in view.
    show(camera, frustum) {
      if (country) { const t = time.value, dt = Math.min(0.1, Math.max(0, t - then)), D = wind.dir.value, { blow } = country.water, v = wind.speed.value, [a, , b] = country.inTurn([D.x, 0, D.y]); then = t; blow.value.x += a * v * dt; blow.value.y += b * v * dt; }
      if (!near.geometry.index) { near.visible = false; return; } const p = near.geometry.getAttribute('position'); let seen = false;
      for (let i = 0; i < p.count && !seen; i += 11) { box.fromBufferAttribute(p, i); seen = frustum.containsPoint(box) || box.distanceToSquared(camera.position) < 100; }
      near.visible = seen;
    },
    shift(dx, dz) { bx = 1e9; for (const r of [...this.reaches, ...this.falls]) { r[0] -= dx; r[2] -= dz; } for (const o of [near, far]) { const p = o.geometry.getAttribute('position'); if (p) { for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - dx, p.getY(i), p.getZ(i) - dz); p.needsUpdate = true; } } },
  };
}
