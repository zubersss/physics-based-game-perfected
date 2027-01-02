// The hours of the day. Each hour has a sun, a sky and Blender's table of
// baked light; in between, everything is blended. `key` is how bright the
// painter's eye would have a part of the picture, see engine/eye.js.
import * as THREE from 'three/webgpu';
import { day, tables } from './light.js';

const HOURS = {
  morning: { at: 7, to: [0.80, 0.34, -0.50], sun: [7.4, 5.0, 3.0], sky: [0.84, 0.94, 1.32], bounce: [0.70, 0.56, 0.42], haze: [0.46, 0.40, 0.46], low: [0.98, 0.86, 0.80], fill: 1.5, thick: 0.0076, gain: 0.86, tint: [1.06, 0.98, 0.94], lamp: 0.5, expose: 0.58, key: 0.125 },
  noon: { at: 12, to: [-0.18, 0.86, -0.48], sun: [9.4, 8.3, 6.6], sky: [1.14, 1.28, 1.62], bounce: [1.05, 0.88, 0.58], haze: [0.40, 0.42, 0.52], low: [0.86, 0.95, 1.05], fill: 1.5, thick: 0.0048, gain: 1.0, tint: [0.96, 1.0, 1.06], lamp: 0.12, expose: 0.50, key: 0.14 },
  day: { at: 15.5, to: [-0.80, 0.585, -0.13], sun: [8.2, 6.6, 4.4], sky: [1.10, 1.16, 1.42], bounce: [0.95, 0.74, 0.46], haze: [0.37, 0.35, 0.45], low: [0.86, 0.92, 0.98], fill: 1.55, thick: 0.0056, gain: 0.92, tint: [1, 1, 1], lamp: 0.35, expose: 0.55, key: 0.125 },
  sunset: { at: 18.5, to: [-0.93, 0.17, -0.33], sun: [7.6, 3.2, 1.05], sky: [0.76, 0.64, 0.94], bounce: [0.62, 0.36, 0.26], haze: [0.50, 0.29, 0.34], low: [1.25, 0.62, 0.36], fill: 1.6, thick: 0.0066, gain: 0.62, tint: [1.30, 0.78, 0.72], lamp: 1.1, expose: 0.66, key: 0.115 },
  night: { at: 23, to: [-0.42, 0.62, -0.66], sun: [0.42, 0.58, 0.95], sky: [0.085, 0.125, 0.25], bounce: [0.045, 0.055, 0.085], haze: [0.030, 0.045, 0.095], low: [0.055, 0.085, 0.17], fill: 1.7, thick: 0.0063, gain: 0.085, tint: [0.62, 0.86, 1.5], lamp: 1.0, expose: 1.35, key: 0.026 },
};
const ORDER = ['morning', 'noon', 'day', 'sunset', 'night'];
const mix = (a, b, t) => a + (b - a) * t, lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

export class Hours {
  constructor(stage, V, ground) { this.stage = stage; this.V = V; this.ground = ground; this.time = 15.5; this.speed = 0; this.moved = false; this.lamp = null; this.last = null; this.storm = 0; this.flash = 0; }
  // An hour by name, or by the clock.
  set(when) { this.time = typeof when === 'string' ? HOURS[when].at : ((when % 24) + 24) % 24; this.apply(); }
  apply() {
    const t = this.time; let i = ORDER.findIndex((k) => t < HOURS[k].at); if (i < 0) i = 0; const a = ORDER[(i + 4) % 5], b = ORDER[i], A = HOURS[a], B = HOURS[b], span = (B.at - A.at + 24) % 24, f0 = ((t - A.at + 24) % 24) / span;
    // Dawn and dusk come quickly; the night itself holds.
    const night = a === 'night' || b === 'night', f = night ? (b === 'night' ? Math.min(1, f0 / 0.42) : Math.max(0, (f0 - 0.66) / 0.34)) : f0, k = f * f * (3 - 2 * f), c = (q) => lerp(A[q], B[q], k), n = (q) => mix(A[q], B[q], k);
    // Between sun and moon the light fades out low, turns, and fades in again.
    let to, dim = 1; if (night) { const half = k < 0.5 ? (b === 'night' ? A : HOURS.night) : b === 'night' ? HOURS.night : B; to = [...half.to]; dim = Math.abs(k - 0.5) * 2; } else to = lerp(A.to, B.to, k);
    const l = Math.hypot(...to); to = to.map((v) => v / l); const sun = night ? (k < 0.5 ? A.sun : B.sun).map((v) => v * dim) : c('sun');
    day.toSun.value.set(...to); day.sun.value.setRGB(...sun); day.skyLight.value.setRGB(...c('sky')); day.bounce.value.setRGB(...c('bounce')); day.hazeNear.value.setRGB(...c('haze')); day.skyLow.value.setRGB(...c('low')); day.fill.value = n('fill'); day.haze.value = n('thick'); this.stage.moonlit.value = b === 'night' ? k : a === 'night' ? 1 - k : 0; day.skyGain.value = n('gain'); day.skyTint.value.setRGB(...c('tint')); this.stage.exposure.value = n('expose'); if (this.stage.eye) this.stage.eye.key.value = n('key') * (1 - 0.45 * this.storm); day.lamp.value = Math.max(n('lamp'), this.storm * 0.9);
    // A storm overhead: the sun goes, the sky sinks to slate. A flash lights it all for a moment.
    const g = this.storm, w = this.flash; if (g > 0 || w > 0) {
      const dull = (u, r, gg, b, f) => { u.value.r = mix(u.value.r, r, f); u.value.g = mix(u.value.g, gg, f); u.value.b = mix(u.value.b, b, f); }, day0 = Math.min(1, (sun[0] + sun[1]) / 9), s = 0.35 + 0.65 * day0;
      day.sun.value.multiplyScalar(1 - 0.94 * g); dull(day.skyLight, 0.36 * s, 0.45 * s, 0.62 * s, g * 0.92); dull(day.bounce, 0.17 * s, 0.18 * s, 0.21 * s, g * 0.92); dull(day.hazeNear, 0.085 * s, 0.105 * s, 0.14 * s, g * 0.95); dull(day.skyLow, 0.20 * s, 0.25 * s, 0.32 * s, g * 0.94); dull(day.skyTint, 0.78, 0.90, 1.08, g * 0.8); day.haze.value += 0.0045 * g; day.skyGain.value *= 1 - 0.76 * g; this.stage.exposure.value *= 1 + 0.16 * g;
      if (w > 0) { day.skyLight.value.r += 2.2 * w; day.skyLight.value.g += 2.6 * w; day.skyLight.value.b += 3.6 * w; day.skyGain.value += 1.5 * w; day.hazeNear.value.r += 0.5 * w; day.hazeNear.value.g += 0.6 * w; day.hazeNear.value.b += 0.85 * w; }
    }
    // In the Pall it is as if the day had been left out in the rain.
    const dim2 = this.country?.pall?.apply(day, this.stage, this.stage.moonlit.value, to) ?? [1, 1, 1];
    const L = this.V.layout.light, bright = Math.min(1, (sun[0] + sun[1]) / 9), gd = g * (0.3 + 0.7 * bright), T = [1 - 0.80 * gd + w * 1.1, 1 - 0.73 * gd + w * 1.3, 1 - 0.60 * gd + w * 1.8].map((v, q) => v * dim2[q]); for (const o of ['ground', 'air']) tables[o].array.forEach((v, q) => { const x = L[o][a][q], y = L[o][b][q]; v.set(mix(x[0], y[0], k) * T[0], mix(x[1], y[1], k) * T[1], mix(x[2], y[2], k) * T[2], 0); });
    // In a country with a light of its own, as much of that as the eye has come into it.
    // Halfway there the light is neither as strong as here nor as there, and each film is given the light it was made for.
    if (this.country) { const strong = () => { const q = (v) => v.r * 0.3 + v.g * 0.59 + v.b * 0.11; return q(day.sun.value) * 0.55 + q(day.skyLight.value) + 1e-3; }, was = strong(), { here, even } = this.country; this.country.apply({ day, tables, night: this.stage.moonlit.value, fit: this.fit ??= this.measure() }); const { x, y, z } = day.toSun.value, w = here.value, now = strong(), there = w > 0.01 ? Math.max(1e-3, was + (now - was) / w) : now; even.value.set(was / now, there / now); to = [x, y, z]; }
    // The far shade is worked out again only when the sun has moved a little way.
    if (!this.last || this.last[0] * to[0] + this.last[1] * to[1] + this.last[2] * to[2] < 0.9996) { this.last = to; this.ground.sun = to; this.moved = true; if (this.ground.tiles.size) this.ground.relight(); }
  }
  // What the baked light says of a place with nothing at all around it.
  measure() { const { ground, air } = this.V.atlas.fit, open = (w, at) => [0, 1, 2, 3].map((k) => Math.min(1, Math.max(0, w[at + k * 8]))); return { ground: open(ground, 0), air: open(air, 64) }; }
  // How far the eye has come into the other country.
  enter(w, p = 0) { const near = (v, { value: u }) => Math.abs(v - u) < 0.004 && (v === u || (v > 0 && v < 1)), { here, pall } = this.country; if (near(w, here) && (!pall || near(p, pall.here))) return; here.value = w; if (pall) pall.here.value = p; this.apply(); }
  update(dt) { if (this.speed) { this.time = (this.time + dt * this.speed) % 24; this.apply(); } }
}
