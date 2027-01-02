// What a cut sounds like: a rip of air, one clear note, the groan of a mountain
// top as it lets go, and what follows when it lands. All of it is made on the spot
// out of shaped noise and falling tones, by the recipes of Verdigris (src/audio.js
// there), and goes out through the valley's own mixer.
import { clamp, rand } from './util.js';

const GAP = { stone: 0.05, thud: 0.05, splash: 0.07 };      // the same sound again no sooner than after so many seconds

export class Voice {
  // `place` turns a place on the map into [how far off, how much to the right].
  constructor(sound, place) { this.sound = sound; this.place = place; this.last = {}; this.live = 0; }
  // The sound of a room as wide as a valley, and softer noise. Made once there is something to hear.
  open() {
    const s = this.sound, c = s?.ctx; if (!c || c.state !== 'running' || !s.loud) return null; if (this.c === c) return c; this.c = c; this.white = s.white;
    const L = c.sampleRate * 3, d = s.white.getChannelData(0), pink = this.pink = c.createBuffer(1, L, c.sampleRate), p = pink.getChannelData(0); let a = 0, b = 0, e = 0; for (let i = 0; i < L; i++) { const w = d[i]; a = 0.997 * a + w * 0.03; b = 0.96 * b + w * 0.11; e = 0.7 * e + w * 0.25; p[i] = (a * 2.2 + b + e * 0.5) * 0.6; } for (let i = 0; i < 4000; i++) { const k = i / 4000; p[L - 4000 + i] = p[L - 4000 + i] * (1 - k) + p[i] * k; }
    const far = c.createBuffer(2, c.sampleRate * 2.2, c.sampleRate); for (let k = 0; k < 2; k++) { const q = far.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; } const room = c.createConvolver(); room.buffer = far; this.dry = c.createGain(); this.dry.connect(s.out); this.wet = c.createGain(); this.wet.gain.value = 0.22; this.wet.connect(room).connect(s.out); return c;
  }
  // Sends a sound out from where it is. False if that is too far off to be heard.
  send(node, p, wet) {
    const c = this.c; let g = 1, pan = 0; if (p) { const [d, side] = this.place(p); g = 1 / (1 + (d / 9) ** 1.35); pan = clamp(side * 0.8, -0.9, 0.9); if (g < 0.008) return false; }
    const k = c.createGain(), s = c.createStereoPanner(); k.gain.value = g; s.pan.value = pan; node.connect(k).connect(s); s.connect(this.dry); if (wet) { const w = c.createGain(); w.gain.value = wet; s.connect(w).connect(this.wet); } return true;
  }
  swell(v, a, d, t) { const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0003, t + a + d); return g; }
  run(s, t, end, ...from) { this.live++; s.onended = () => { this.live--; }; s.start(t, ...from); s.stop(end); }
  // Shaped noise, and a tone that falls.
  noise(p, { v = 0.3, a = 0.005, d = 0.2, type = 'bandpass', f = 1000, f1 = f, q = 1, delay = 0, wet = 0.4, soft = false }) {
    const c = this.c, k = this.sound.speed || 1, t = c.currentTime + delay, s = c.createBufferSource(), fl = c.createBiquadFilter(); s.buffer = soft ? this.pink : this.white; s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f * k, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * k), t + a + d); const g = this.swell(v, a, d, t); s.connect(fl).connect(g); if (this.send(g, p, wet)) this.run(s, t, t + a + d + 0.05, Math.random() * 2);
  }
  tone(p, { v = 0.2, a = 0.005, d = 0.25, f = 440, f1 = f, delay = 0, wet = 0.4, shiver = 0, rate = 6 }) {
    const c = this.c, k = this.sound.speed || 1, t = c.currentTime + delay, o = c.createOscillator(); o.frequency.setValueAtTime(f * k, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * k), t + a + d); if (shiver) { const l = c.createOscillator(), m = c.createGain(); l.frequency.value = rate; m.gain.value = shiver; l.connect(m).connect(o.frequency); l.start(t); l.stop(t + a + d + 0.1); } const g = this.swell(v, a, d, t); o.connect(g); if (this.send(g, p, wet)) this.run(o, t, t + a + d + 0.05);
  }
  // `k`: how loud; `x`: what else the sound goes by, mostly how long it lasts.
  play(name, p, k = 1, x) { if (this.live > 60 || !SOUNDS[name] || !this.open()) return; const now = this.c.currentTime; if (now - (this.last[name] ?? -9) < (GAP[name] ?? 0.03)) return; this.last[name] = now; SOUNDS[name](this, p, k, x); }
}

const SOUNDS = {
  // A blade nothing resists: a rip of air, one clear note, and under it the weight of what has just come apart.
  blade(A, p, k) { A.noise(p, { v: k * 0.5, a: 0.003, d: 0.1, type: 'highpass', f: 6800 }); A.noise(p, { v: k * 0.26, a: 0.02, d: 0.3, f: 3400, f1: 620, q: 1.6, delay: 0.02 }); A.tone(p, { v: k * 0.10, d: 1.7, f: 2637, f1: 2628, wet: 1 }); A.tone(p, { v: k * 0.055, d: 1.25, f: 3956, f1: 3948, wet: 1, delay: 0.012 }); A.tone(p, { v: k * 0.028, d: 0.9, f: 7122, wet: 1 }); A.tone(p, { v: k * 0.3, d: 0.26, f: 170, f1: 42 }); },
  // A hill comes down: felt first, then heard, then a long rattle of what follows it.
  quake(A, p, k, x = 0.5) { A.tone(p, { v: k, a: 0.004, d: 0.9 + x * 0.8, f: 74, f1: 22 }); A.tone(p, { v: k * 0.5, a: 0.002, d: 0.3, f: 160, f1: 40 }); A.noise(p, { v: k * 0.8, a: 0.004, d: 0.35, type: 'lowpass', f: 900, f1: 120 }); A.noise(p, { v: k * 0.9, a: 0.12, d: 1.8 + x * 2, type: 'lowpass', f: 210, f1: 46, soft: true, wet: 0.8 }); for (let i = 0; i < 9; i++) A.noise(p, { v: k * (0.4 - i * 0.035), a: 0.001, d: 0.07 + rand() * 0.08, f: 300 + rand() * 900, f1: 140, q: 1.2, delay: 0.12 + i * 0.12 + rand() * 0.12, wet: 0.6 }); },
  // Stone on stone, for as long as `x` seconds.
  slip(A, p, k, x = 1.4) { A.noise(p, { v: k * 0.75, a: x * 0.25, d: x, f: 240, f1: 130, q: 1.1, soft: true }); A.noise(p, { v: k * 0.2, a: x * 0.3, d: x * 0.8, f: 1500, f1: 700, q: 3.5 }); A.tone(p, { v: k * 0.16, a: 0.2, d: x, f: 72, f1: 46, shiver: 5, rate: 19 }); },
  stone(A, p, k) { A.noise(p, { v: k * 0.6, d: 0.14, f: 1400, f1: 300, q: 1.4 }); A.tone(p, { v: k * 0.4, d: 0.12, f: 180, f1: 70 }); },
  dig(A, p, k) { A.noise(p, { v: k * 0.8, d: 0.1, f: 420, f1: 180 }); },
  thud(A, p, k) { A.tone(p, { v: k * 0.8, d: 0.16, f: 120, f1: 45 }); A.noise(p, { v: k * 0.35, d: 0.08, f: 500, f1: 160 }); },
};
