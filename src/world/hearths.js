// Light from the doorways. After dark the two nearest houses throw a warm pool
// of light out in front of them. As he walks on, one fades before the next is lit.
import { lamps } from './light.js';

export const DWELLING = new Set([0, 1, 2, 3, 4, 6, 7, 8, 9]);      // the house plans people live in
const FAR = 55, GLOW = [2.3, 1.12, 0.40];

export class Hearths {
  constructor(stage, places) { this.stage = stage; this.places = places; this.slots = lamps.slice(2).map((lamp, i) => ({ lamp, house: null, k: 0, beat: i * 2.1 })); this.next = 0; this.want = []; }
  // Lights a map has of its own, which burn by day as well: lanterns, a fire, lit windows (see tools/maps/dress.py).
  own(V, ground, country) { this.ground = ground; this.country = country; this.fires = (V.layout.fires ?? []).map(([x, z, y, r, g, b, far, restless, ax, az]) => ({ x: x + ax * 0.5, z: z + az * 0.5, y, rgb: [r, g, b], far, restless, fire: true })); }
  update(dt, eye) {
    const dark = this.stage.moonlit.value, { slots } = this, land = this.ground, lit = this.fires?.length && this.country?.here.value > 0.02 && this.fires.some((f) => Math.hypot(f.x - land.ox - eye.x, f.z - land.oz - eye.z) < 90); if (dark < 0.02 && !lit && slots.every((s) => !s.k)) return;
    if ((this.next -= dt) < 0) { this.next = 0.4; this.want = this.near(eye, slots.length); }
    for (const s of slots) {
      const wanted = s.house && !s.house.down && this.want.includes(s.house); s.beat += dt;
      if (wanted) s.k = Math.min(1, s.k + dt * 1.4); else { s.k = Math.max(0, s.k - dt * 1.8); if (!s.k) s.house = this.want.find((h) => !slots.some((o) => o.house === h)) ?? null; }
      const h = s.house, a = s.k * dark * (0.94 + 0.04 * Math.sin(s.beat * 7.3) + 0.03 * Math.sin(s.beat * 12.7)); s.lamp.colour.value.setRGB(...GLOW.map((c) => c * a)); if (!h) continue;
      if (h.fire) { const w = h.x, q = s.k * (1 + h.restless * (0.16 * Math.sin(s.beat * 11.3 + w) + 0.12 * Math.sin(s.beat * 17.9 + w * 1.7) + 0.10 * Math.sin(s.beat * 29 + w * 2.3) - 0.06)); s.lamp.colour.value.setRGB(...h.rgb.map((c) => c * q)); const X = h.x - land.ox, Z = h.z - land.oz; s.lamp.at.value.set(X, h.y < -900 ? land.height(X, Z) + h.y + 999 : h.y, Z, h.far * 0.3); continue; }
      const out = (h.I.size?.[1] ?? 5.4) / 2 + 0.75; s.lamp.at.value.set(h.lx + Math.sin(h.yaw) * out, h.y + 2.1, h.lz + Math.cos(h.yaw) * out, 3.4);
    }
  }
  near(eye, n) { const got = []; if (this.fires && this.country?.here.value > 0.02) for (const f of this.fires) { const d = Math.hypot(f.x - this.ground.ox - eye.x, f.z - this.ground.oz - eye.z); if (d < 90) got.push([d / Math.sqrt(f.rgb[0]) * 2.4, f]); } if (this.stage.moonlit.value >= 0.02 || !got.length) for (const h of this.places.homes) { if (h.down || !DWELLING.has(h.plan)) continue; const d = Math.hypot(h.lx - eye.x, h.lz - eye.z); if (d < FAR) got.push([d, h]); } return got.sort((a, b) => a[0] - b[0]).slice(0, n).map((q) => q[1]); }
}
