// The cold water of The Overlook: how its river moves, what it shows, how it breaks white on
// the stones and freezes at its banks. Taken over from that game's own water (src/world/water.js
// there), line for line where it could be. What differs: it is drawn on this game's ribbons, over
// this game's ground and mirror, and the waves the powers make are this game's (sim/stream.js).
// All of it is worked out in that scene's own metres and axes (see winter.js).
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, Break, vec2, vec3, vec4, float, texture, mix, max, min, positionWorld, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, normalize, smoothstep, step, abs, clamp, dot, reflect, exp, length, fract, sqrt, log2, pow } from 'three/tsl';
import { hazeNode, groundHeight, airLight, sunThrough, day, marksAt } from './light.js';

const HALF = 176, M = 706;

// A square of small waves that repeats: slope x, slope z, height, and a finer grain for foam and frost.
export function ripples(n = 256) {
  let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647, W = [], F = [], H = new Float32Array(n * n), X = new Float32Array(n * n), Z = new Float32Array(n * n), G = new Float32Array(n * n);
  for (let i = 0; i < 46; i++) { const k = 2 + Math.floor(20 * r() ** 1.6), a = (r() - 0.5) * 2.5, x = Math.round(Math.cos(a) * k), z = Math.round(Math.sin(a) * k), l = Math.hypot(x, z) || 1; W.push([x, z, r() * 6.283, 1 / l ** 1.25]); }
  for (let i = 0; i < 40; i++) { const k = 5 + 40 * r(), a = r() * 6.283; F.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r() * 6.283, 1 / (4 + k)]); }
  const T = 6.283185 / n, lut = new Float32Array(4096); for (let i = 0; i < 4096; i++) lut[i] = Math.sin(i / 4096 * 6.283185); const sn = (v) => lut[(v / 6.283185 * 4096 & 4095)];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let h = 0, x = 0, z = 0, g = 0; for (const [a, b, p, w] of W) { const v = (a * i + b * j) * T + p + 62.83185, c = sn(v + 1.570796); h += w * sn(v); x += w * a * c; z += w * b * c; } for (const [a, b, p, w] of F) g += w * sn((a * i + b * j) * T + p + 628.3185); const o = j * n + i; H[o] = h; X[o] = x; Z[o] = z; G[o] = g; }
  const std = (A) => Math.sqrt(A.reduce((t, v) => t + v * v, 0) / A.length), d = new Uint8Array(n * n * 4), k = [X, Z, H, G].map((A) => 40 / std(A)), byte = (v) => Math.max(0, Math.min(255, 128 + v)); for (let i = 0; i < n * n; i++) { d[i * 4] = byte(X[i] * k[0]); d[i * 4 + 1] = byte(Z[i] * k[1]); d[i * 4 + 2] = byte(H[i] * k[2]); d[i * 4 + 3] = byte(G[i] * k[3]); }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// The river's run as its bed makes it: speed along x and z, white water, and how far out from the bank.
export function runOf(bytes) { const t = new THREE.DataTexture(bytes, M, M, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }

// What a point of such water looks like, with its own alpha already in the colour. `it` holds, for the
// point: `span` (how far across, half the width), `drift` (which way it runs, where the bed of The
// Overlook does not say), `slope` and `foam` (what the live water does there), `frozen` (0 to 1: a whole
// sheet of ice), `mirror` (the live picture of what stands above it, or null far away) and how far it holds.
export function coldWater(country, it) {
  const { wave, flow, blow } = country.water, { time, real } = it, P = positionWorld;
  return Fn(() => {
    const p = country.native(P).toVar(), eye = P.sub(cameraPosition), far = eye.length().toVar(), d = country.inward(eye.div(far)).toVar(), xz = p.xz, own = step(max(abs(p.x), abs(p.z)), 173.5).toVar();
    const f = mix(vec4(0.5, 0.5, 0, 0.5), texture(flow, xz.add(HALF + 0.5).div(353)).level(0), own).toVar(), run = country.inward(vec3(it.drift.x, 0, it.drift.y)).xz, vel = mix(run, f.xy.sub(0.5).mul(4), own).toVar();
    const rag = texture(wave, xz.div(17)).level(1).b.sub(0.5).mul(1.6), bank = mix(it.span.y.sub(abs(it.span.x)).sub(0.4).add(rag), f.w.sub(0.5).mul(-16), own).toVar(), bed = groundHeight(P).toVar(), deep = max(P.y.sub(bed), 0).toVar();

    // Slope of the surface: the wave picture carried along by the stream in two overlapping beats, so it never slides apart. The
    // beats start at different times in different places, but only over tens of metres: any finer and the stream tears the waves
    // into swirls. `lost` keeps how much slope is too small to be drawn from here, which the light needs to know.
    const sp = length(vel).toVar(), chop = it.wind.mul(0.045).mul(smoothstep(0.36, 0.62, texture(wave, xz.sub(blow.mul(0.2)).div(61)).level(0).b).mul(0.8).add(0.2)).add(0.006).toVar(), T = 2.2;
    const k = texture(wave, xz.div(260)).level(3).b.mul(1.7), a = fract(time.div(T).add(k)).toVar(), b = fract(a.add(0.5)).toVar(), wa = float(1).sub(abs(a.mul(2).sub(1))).toVar(), wb = float(1).sub(wa).toVar(), even = float(1).div(sqrt(wa.mul(wa).add(wb.mul(wb)))).toVar(), lod = far.div(9).max(0.02).log2().max(0).toVar();
    const at = (q, l) => texture(wave, q).level(l), go = (s, l, o1, o2, share = 1) => { const x = at(xz.sub(vel.mul(share).mul(a.sub(0.5)).mul(T)).div(s).add(o1), l), y = at(p.zx.mul(vec2(1, -1)).sub(vel.yx.mul(vec2(1, -1)).mul(share).mul(b.sub(0.5)).mul(T)).div(s).add(o2), l).sub(0.5); return x.sub(0.5).mul(wa).add(vec4(y.y.negate(), y.x, y.z, y.w).mul(wb)).mul(even); };
    const fine = smoothstep(30, 9, far).toVar(), big0 = go(6.1, lod, 0, 0.37).toVar(), small = vec4(0).toVar(), least = vec4(0).toVar(); If(fine.greaterThan(0.01), () => { small.assign(go(1.9, lod.add(0.9), 0.21, 0.64)); least.assign(go(0.62, lod.add(2.2), 0.47, 0.13, 0.8)); });
    const gust = at(xz.sub(blow.mul(0.5)).div(2.7), lod.add(0.6)).xy.sub(0.5), lost = float(1).sub(fine).mul(sp.mul(0.09).add(0.02)).add(chop.mul(0.03)).add(smoothstep(6, 60, far).mul(0.02)).toVar();
    const w = vec4(big0.xy.mul(sp.mul(0.26).add(0.045)).add(small.xy.mul(sp.mul(0.26).add(0.05).mul(fine))).add(least.xy.mul(sp.mul(0.16).add(0.045).mul(fine))).add(gust.mul(chop)), big0.z.mul(0.55).add(small.z.mul(0.45)).add(0.5), mix(big0.w, small.w.mul(0.6).add(least.w.mul(0.6)), 0.7).add(0.5)).toVar();

    const broken = max(f.z, it.fall.mul(0.62)).mul(1.15).toVar(), s = w.xy.mul(broken.mul(2.2).add(1)).mul(smoothstep(0, 0.35, deep)).mul(mix(float(1), float(0.22), smoothstep(16, 120, far))).toVar();
    if (real) { s.subAssign(country.inward(vec3(it.slope.x, 0, it.slope.y)).xz.mul(0.9).mul(smoothstep(0.05, 0.22, deep))); broken.addAssign(it.foam); }
    const nn = normalize(vec3(s.x.negate(), 1, s.y.negate())).toVar(), cosv = max(dot(d.negate(), nn), 0).toVar(), r = reflect(d, nn).toVar(); r.y.assign(max(r.y, 0.012));

    // --- what the surface shows
    const skyward = country.look(r).mul(mix(vec3(0.52, 0.69, 0.88), vec3(0.72, 0.87, 0.99), smoothstep(0, 0.5, r.y))).toVar(), refl = skyward.toVar(), air = hazeNode().toVar();
    if (real) {
      const q = P.add(country.outward(vec3(s.x, 0, s.y)).mul(min(far.mul(0.15).add(0.35), 4))), c = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(q.x, P.y, q.z, 1))), n = c.xy.div(c.w), e = vec2(n.x.mul(-0.5).add(0.5), n.y.mul(-0.5).add(0.5));
      // The mirror holds the sky as well, but one flat picture of it: where it shows nothing but sky, every wave looks its own piece of it up instead.
      const seen1 = it.mirror(clamp(e, vec2(0.002), vec2(0.998))).toVar(), flat = country.inward(normalize(q.sub(cameraPosition))).toVar(), bare = country.look(vec3(flat.x, flat.y.negate().max(0.002), flat.z)).toVar(), off = seen1.sub(bare).abs(), sky = smoothstep(0.16, 0.05, max(off.x, max(off.y, off.z)).div(dot(bare, vec3(0.333)).add(0.02)));
      refl.assign(mix(refl, mix(seen1.mul(vec3(0.66, 0.85, 1.0)), skyward, sky), it.holds));
    } else {
      // From far away a short march over the lie of the land is enough.
      const R = country.outward(r).toVar(), over = float(-1).toVar(), when = float(60).toVar(); Loop(7, ({ i }) => { const t = float(i).add(0.6).pow(1.8).mul(2.6), q = P.add(R.mul(t)), o = groundHeight(q).add(5).sub(q.y).div(t.mul(0.05).add(2)); If(o.greaterThan(over), () => { over.assign(o); when.assign(t); }); If(o.greaterThan(1), () => { Break(); }); });
      const lands = mix(vec3(0.10, 0.07, 0.075), air.rgb, float(1).sub(exp(when.add(far).mul(-0.004)))); refl.assign(mix(skyward, lands, smoothstep(-0.2, 1, over).mul(0.85)));
    }
    const fres = float(0.040).add(float(0.960).mul(pow(float(1).sub(cosv), 5))).toVar();

    // --- light on it
    const soft = airLight(P).up.toVar(), toSun = country.inward(day.toSun).toVar(), sun = vec3(day.sun).mul(1 / Math.PI).mul(sunThrough(P)).toVar(), nh = dot(nn, normalize(toSun.sub(d))).max(0), a2 = lost.mul(0.55).add(0.010).add(broken.mul(0.05)).toVar(), lobe = (q) => { const k = nh.mul(nh).mul(q.sub(1)).add(1); return q.div(k.mul(k)).mul(0.022); };
    const spark = lobe(a2.mul(0.35)).mul(smoothstep(0.52, 0.66, w.w)).mul(1.5), glint = lobe(a2).mul(0.42).add(spark).min(3.2).toVar();
    const seen = float(1).sub(exp(deep.mul(-3.4).div(max(cosv, 0.25)))), body = mix(vec3(0.013, 0.046, 0.050), vec3(0.0030, 0.0135, 0.0175), smoothstep(0.15, 1.3, deep)).mul(soft.add(sun.mul(0.35)));
    const col = mix(body, refl, fres).add(sun.mul(glint)).toVar(), alpha = max(max(seen, fres), glint.min(1)).mul(smoothstep(0, 0.045, deep)).toVar();

    // --- white water
    const lace = smoothstep(0.50, 0.20, abs(w.z.sub(0.5)).mul(2.0).add(abs(w.w.sub(0.5)).mul(1.1)).add(float(1).sub(broken).mul(0.52))), froth = lace.mul(smoothstep(0.10, 0.55, broken)).mul(smoothstep(60, 20, far).mul(0.5).add(0.5)).mul(smoothstep(0, 0.03, deep)).toVar();
    col.assign(mix(col, vec3(0.80, 0.83, 0.86).mul(soft.mul(1.05).add(sun.mul(0.62))), froth)); alpha.assign(max(alpha, froth));

    // --- ice at the banks: wide where the stream is slack, cut away where it is fast, gone where it has been burnt
    const big = texture(wave, xz.div(23)).level(0).toVar(), fin = texture(wave, xz.div(4.1)).level(far.div(12).max(1).log2()).toVar(), marks = marksAt(P).toVar(), shelf = big.z.sub(0.5).mul(3.2).add(0.95).add(fin.z.sub(0.5).mul(0.55)).mul(smoothstep(1.0, 0.30, sp)).add(it.frozen.mul(40)).sub(marks.w.mul(44)), cold = marks.y.mul(2.3).add(fin.z.sub(0.5).mul(0.5)).sub(1.05), e = max(shelf.sub(bank), min(cold, fin.w.mul(0.22).add(0.12))).toVar();
    const icy = smoothstep(-0.02, 0.03, e).mul(smoothstep(-0.4, 0.1, bank.add(0.4))).toVar();
    If(icy.greaterThan(0.002), () => {
      const cover = smoothstep(0.16, 0.62, e.min(1.4).add(fin.w.sub(0.5).mul(0.9)).sub(it.frozen.mul(big.z.sub(0.38).mul(2.6).add(fin.w.sub(0.5).mul(0.8))))), crack = smoothstep(0.035, 0, abs(fin.z.sub(0.52))).mul(float(1).sub(cover)), rim = smoothstep(0.14, 0, e), n2 = normalize(vec3(fin.x.sub(0.5).mul(-0.35), 1, fin.y.sub(0.5).mul(-0.35))), nl = max(dot(n2, toSun), 0);
      const clear = mix(vec3(0.10, 0.15, 0.18), vec3(0.42, 0.50, 0.56), smoothstep(0, 0.5, e).mul(0.55).add(crack.mul(0.5)).add(rim.mul(0.6))), al = mix(clear, vec3(0.80, 0.83, 0.89), cover), lit = al.mul(soft.mul(0.95).add(sun.mul(nl))).add(refl.mul(fres.mul(1.6).add(0.03)).mul(float(1).sub(cover)));
      col.assign(mix(col, lit, icy)); alpha.assign(max(alpha, icy.mul(mix(float(0.80), float(1), max(cover, rim)))));
    }).Else(() => { col.mulAssign(mix(float(1), float(0.42), smoothstep(-0.34, -0.01, e).mul(smoothstep(0, 0.3, bank)))); });      // the dark slot under the edge of the ice
    // Over coarse ground nothing hides where the water ends, so its edge is drawn in.
    alpha.mulAssign(mix(smoothstep(-0.02, 0.03, P.y.sub(bed)), smoothstep(-0.2, 0.5, bank), it.raised));
    return vec4(mix(col, air.rgb, air.a).mul(alpha), alpha);
  })();
}
