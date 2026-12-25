// Light from the doorways. After dark the two nearest houses throw a warm pool
// of light out in front of them. As he walks on, one fades before the next is lit.
import { lamps } from './light.js';

export const DWELLING = new Set([0, 1, 2, 3, 4, 6, 7, 8, 9]);      // the house plans people live in
const FAR = 55, GLOW = [2.3, 1.12, 0.40];

export class Hearths {
  constructor(stage, places) { this.stage = stage; this.places = places; this.slots = lamps.slice(2).map((lamp, i) => ({ lamp, house: null, k: 0, beat: i * 2.1 })); this.next = 0; this.want = []; }
  update(dt, eye) {
    const dark = this.stage.moonlit.value, { slots } = this; if (dark < 0.02 && slots.every((s) => !s.k)) return;
    if ((this.next -= dt) < 0) { this.next = 0.4; this.want = this.near(eye, slots.length); }
    for (const s of slots) {
      const wanted = s.house && !s.house.down && this.want.includes(s.house); s.beat += dt;
      if (wanted) s.k = Math.min(1, s.k + dt * 1.4); else { s.k = Math.max(0, s.k - dt * 1.8); if (!s.k) s.house = this.want.find((h) => !slots.some((o) => o.house === h)) ?? null; }
      const h = s.house, a = s.k * dark * (0.94 + 0.04 * Math.sin(s.beat * 7.3) + 0.03 * Math.sin(s.beat * 12.7)); s.lamp.colour.value.setRGB(...GLOW.map((c) => c * a)); if (!h) continue;
      const out = (h.I.size?.[1] ?? 5.4) / 2 + 0.75; s.lamp.at.value.set(h.lx + Math.sin(h.yaw) * out, h.y + 2.1, h.lz + Math.cos(h.yaw) * out, 3.4);
    }
  }
  near(eye, n) { const got = []; for (const h of this.places.homes) { if (h.down || !DWELLING.has(h.plan)) continue; const d = Math.hypot(h.lx - eye.x, h.lz - eye.z); if (d < FAR) got.push([d, h]); } return got.sort((a, b) => a[0] - b[0]).slice(0, n).map((q) => q[1]); }
}
