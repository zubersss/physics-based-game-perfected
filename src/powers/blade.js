// The blade: a line across the view, and whatever lies behind that line comes apart,
// mountains as well. What a cut does to the world is in src/cut; this is how it is
// drawn, by the rules of Verdigris. Hold the button and the blade is out: the line lies
// across the middle of the view, the thumb turns it by sliding, and it cuts when the
// thumb lifts. All the while another finger can draw lines of its own across the world,
// one cut each, or touch a place to cut right there. What is held longer cuts deeper.
import { Vector3 } from 'three/webgpu';
import { clamp, rnd } from './ways.js';

export const CUT = { id: 'cut', needs: 'cutter', own: true, grow: 2.4, say: 'Cut', how: 'Hold to take the blade out, slide the thumb to turn it, let go to cut all that the line crosses: rock, hillsides, whole mountain tops. Or draw lines across the world with another finger while you hold it.', do: 'spaceCut', lit: (P) => P.on?.id === 'cut' };
const LEAST = 24, AGAIN = 0.3, LARGE = 300, WAIT = 0.3, GROW = 2.1, LEVEL = 0.09, HALF = Math.PI / 2, SLASH = { clip: 'hew', hand: 'R', rate: 1.35, lead: 0.1 };

export const blade = {
  spaceCut(o) {
    const B = this.edge ??= { roll: -0.42, spot: null, drawn: null, drew: 0, next: 0, line: null, made: null, cuts: 0 }; B.drew = 0; B.spot = B.drawn = null; this.palm = 'R'; this.me.casting = true; this.calm = 1e9;
    o.step = () => { if (this.calm < 0.5) { this.calm = 0.5; this.me.casting = true; } B.line = B.drawn ?? (B.drew ? null : this.stroke()); };
    o.done = () => { const L = this.stroke(); B.line = B.drawn = B.spot = null; if (o.lifted && !B.drew) this.cleave(L, o.t); };
  },
  // Whether another finger on the world draws with the blade now.
  get inks() { return this.on?.id === 'cut'; },
  // How large the stroke has grown, in metres, after so many seconds: from 24 to 300.
  size(t) { return Math.min(LARGE, LEAST * (LARGE / LEAST) ** (clamp(t - WAIT, 0, GROW) / GROW)); },
  // Where the next cut will run, as two places in the view from 0 to 1: the line a finger
  // draws, or one through the middle or what was touched, lying the way the last one lay.
  stroke() {
    const B = this.edge; if (B.drawn) return B.drawn; const { canvas } = this.stage, W = canvas.clientWidth || 1, H = canvas.clientHeight || 1, [x, y] = B.spot ?? [0.5, 0.5], c = Math.cos(B.roll), s = Math.sin(B.roll);
    const run = (k) => { let t = W * 0.36; if (Math.abs(c) > 1e-3) t = Math.min(t, (c * k > 0 ? W * 0.985 - x * W : x * W - W * 0.015) / Math.abs(c)); if (Math.abs(s) > 1e-3) t = Math.min(t, (s * k > 0 ? H * 0.985 - y * H : y * H - H * 0.015) / Math.abs(s)); return [x + c * k * t / W, y + s * k * t / H]; }; const [x0, y0] = run(-1), [x1, y1] = run(1); return { x0, y0, x1, y1 };
  },
  // Turns the blade the way a finger went. Close to level it is level, close to upright it is upright.
  lay(dx, dy) { if (!this.edge) return; let a = Math.atan2(dy, dx); if (a > HALF) a -= Math.PI; if (a <= -HALF) a += Math.PI; if (Math.abs(a) < LEVEL) a = 0; if (Math.abs(a) > HALF - LEVEL) a = HALF; this.edge.roll = a; },
  // A finger draws from one place on the glass to another: it cuts as it lifts, and the blade stays out for the next.
  draw(x0, y0, x1, y1, end = false, brief = false) {
    const B = this.edge, o = this.on; if (!B || !this.inks) return; const { canvas } = this.stage, W = canvas.clientWidth || 1, H = canvas.clientHeight || 1; B.drawn = Math.hypot(x1 - x0, y1 - y0) > LEAST ? { x0: x0 / W, y0: y0 / H, x1: x1 / W, y1: y1 / H } : null;
    if (!B.drawn) { if (end && brief) { B.spot = [x1 / W, y1 / H]; const L = this.stroke(); B.spot = null; B.drew++; this.cleave(L, o.t); } return; } this.lay(x1 - x0, y1 - y0); if (!end) return; const L = B.drawn; B.drawn = null; B.drew++; this.cleave(L, o.t);
  },
  undrawn() { if (this.edge) this.edge.drawn = null; },
  // The cut itself, along a line in the view.
  cleave(L, held = 0) {
    const B = this.edge; if (!this.cutter || this.t < B.next) return null; B.next = this.t + AGAIN; B.made = L; B.cuts++; const was = this.on, { camera } = this.stage; this.act(SLASH); if (was) this.calm = Math.max(this.calm, 0.5); camera.updateMatrixWorld();
    const dir = (x, y) => new Vector3(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize(), hit = this.cutter.strike(dir(L.x0, L.y0), dir(L.x1, L.y1), clamp((this.size(held) - 20) / 90, 0, 3)); this.stage.shear?.(L); this.stage.sound?.shake(14);
    this.physics?.cut(hit);
    const { x, y, z } = this.palmAt, g = this.map.ground; for (let i = 0; i < 10; i++) this.cutter.threads.spark({ x: x + g.ox + rnd(0.3), y: y + rnd(0.3), z: z + g.oz + rnd(0.3) }, { x: rnd(1), y: Math.random() * 2, z: rnd(1) }, 0.7, 0.4); return hit;
  },
};
