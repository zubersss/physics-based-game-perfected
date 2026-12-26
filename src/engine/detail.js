// How much the phone is asked to draw. There are no fixed limits: the game
// starts on the rung it held last time and climbs for as long as the graphics
// chip and the processor have time to spare. When they run short, or the phone
// gets hot, it steps down again.

// `reach`: how much farther fine shapes go than on the first step, for trees,
// houses, stones and people alike. Grass and fallen leaves: how far, how many
// at most, and up to where none are left out. `dots`: how many the finished picture
// has at most; from three million on the eye can hardly tell. Shadows: dots across the live map, and half its width in metres.
// `rays` and `mirror`: the size of the light shafts and of what the water
// reflects, against the picture. `crowd`: how many of a town's people are out.
const STEPS = [
  { reach: 1, dots: 2.1e6, crowns: 0.68, grass: [78, 26000, 7], fallen: [46, 9000, 9], shade: 2048, lit: 34, near: 1024, shafts: false, rays: 0.33, mirror: 0.4, crowd: 0.65 },
  { reach: 1.35, dots: 3.0e6, crowns: 0.8, grass: [100, 46000, 9.5], fallen: [62, 16000, 12], shade: 4096, lit: 42, near: 2048, shafts: true, rays: 0.4, mirror: 0.6, crowd: 0.85 },
  { reach: 1.8, dots: 1e9, crowns: 1, grass: [128, 76000, 13], fallen: [84, 26000, 16], shade: 4096, lit: 50, near: 2048, shafts: true, rays: 0.5, mirror: 0.85, crowd: 1 },
];
export const RICHEST = STEPS[STEPS.length - 1], dotsAt = (step) => STEPS[step].dots;

// The rungs, from plainest to richest: which step, and how many million points
// are drawn for each picture. The picture rebuild fills in the rest.
export const RUNGS = [
  ...[0.5, 0.62, 0.75, 0.9, 1.05, 1.25, 1.45].map((p) => [0, p]), ...[1.3, 1.5, 1.75, 2.0, 2.3].map((p) => [1, p]), ...[2.0, 2.3, 2.7, 3.2, 3.8, 4.5].map((p) => [2, p]),
];
export const FIRST = 5;                                     // where a phone nothing is known about begins

class Detail {
  step = 0; now = STEPS[0]; ears = new Set();
  on(f) { this.ears.add(f); return () => this.ears.delete(f); }
  set(step) { if (step === this.step) return false; this.step = step; this.now = STEPS[step]; for (const f of this.ears) f(this.now); return true; }
}
export const detail = new Detail();

// Chooses the rung. It watches the chip's own working time, since frames that
// come late for other reasons would not come sooner for being drawn plainer.
const FULL = 0.87, AIM = 0.74, HANDS = 0.88, SPARE = 0.62;  // shares of a frame: too much work for the chip; as much as it is given on purpose; the same two for the processor
export class Governor {
  constructor(stage) { this.stage = stage; this.rung = FIRST; this.period = 1000 / 30; this.kept = null; this.reset(); }
  // Begin again on the rung that held last time, or the one below it.
  reset() { this.go(this.rung); this.patience = 5000; this.raised = false; }
  go(rung) {
    this.rung = Math.max(0, Math.min(RUNGS.length - 1, rung)); const [step, points] = RUNGS[this.rung];
    detail.set(step); this.stage.draws(points); this.busy = 0; this.hands = 0; this.since = 0; this.settle = 12;
  }
  sent(cpu) { this.hands = this.hands ? this.hands + (cpu - this.hands) * 0.03 : cpu; }
  finished(sent, now, alone) {
    if (!alone || now - sent > 250) return;                 // queued behind another frame, or a pause
    if (this.settle > 0) { this.settle--; this.since = now; this.busy = this.hands = 0; return; }      // the first frames on a rung build what it needs
    this.busy = this.busy ? this.busy + (now - sent - this.busy) * 0.05 : now - sent; const on = now - this.since, room = this.period;
    if ((this.busy > room * FULL && on > 1500) || (this.hands > room * HANDS && on > 4000 && RUNGS[this.rung][0] > 0)) {
      if (this.raised) this.patience = Math.min(120_000, this.patience * 2); this.raised = false;
      const down = this.hands > room * HANDS ? this.below() : this.rung - (this.busy > room * 1.3 ? 2 : 1); if (down >= 0 && this.rung > 0) { this.go(down); this.kept?.(this.rung); }
      return;
    }
    if (on > 20_000 && this.told !== this.rung) this.kept?.(this.told = this.rung);
    if (on < this.patience || this.rung === RUNGS.length - 1) return;
    // Most of a frame's cost goes with the points drawn; a richer step costs something by itself.
    const [step, points] = RUNGS[this.rung], up = this.stage.scaleFor(points) >= 1 ? this.above() : this.rung + 1; if (up < 0) return; const [step2, points2] = RUNGS[up];
    if (step2 > step && this.hands > room * SPARE) return;
    if (this.busy * (0.4 + 0.6 * this.stage.drawn(points2, step2) / this.stage.drawn(points, step)) * (step2 > step ? 1.18 : 1) < room * AIM) { this.kept?.(this.rung); this.go(up); this.raised = true; }
  }
  below() { const s = RUNGS[this.rung][0]; let r = this.rung; while (r >= 0 && RUNGS[r][0] === s) r--; return r; }
  above() { const s = RUNGS[this.rung][0]; return RUNGS.findIndex(([q]) => q > s); }
}
