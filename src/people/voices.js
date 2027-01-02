// What the dead are heard with, and the magus when they have hurt him. They come
// from The Overlook (tools/maps/voices.mjs), and so does who says what and when:
// one breath is shared among them all, so that they never talk over each other.
const R = Math.random, range = (a, b) => a + R() * (b - a);
// For each moment: the recording, how loud, how high.
const SAY = {
  walker: { notice: ['moan', 0.8, 1.15], rise: ['rasp', 0.8, 0.9], rasp: ['rasp', 0.75, 1], moan: ['moan', 0.7, 1], attack: ['lunge', 1, 1], hit: ['rasp', 0.7, 1.2] },
  husk: { notice: ['rattle', 1, 1.2], rise: ['rattle', 1, 0.85], rasp: ['rattle', 0.9, 1.05], moan: ['rattle', 0.7, 0.8], attack: ['screech', 0.95, 1], hit: ['screech', 0.5, 1.25] },
  wraith: { notice: ['whisper', 1.2, 1.1], rise: ['whisper', 1, 1], whisper: ['whisper', 1.3, 1], attack: ['hiss', 1.2, 1], howl: ['howl', 1.35, 1], hit: ['hiss', 1, 1.3] },
  runner: { notice: ['shriek', 1, 1], rise: ['pant', 0.8, 1], rasp: ['pant', 1, 1], moan: ['pant', 0.45, 0.8], attack: ['shriek', 0.9, 1.1], hit: ['screech', 0.6, 0.8] },
};
const BODY = { thud: ['thud', 0.8, 1], break: ['break', 0.9, 1], miss: ['swish', 0.7, 1], dig: ['dig', 0.9, 1], leap: ['swish', 1, 0.8] };

export class Voices {
  constructor(sound) { this.sound = sound; this.talk = this.cry = this.beat = this.puff = 0; this.inn = false; sound?.bank('dead'); }
  play(name, gain, rate = 1, at = null, reach = 9) { return this.sound?.play(`dead/${name}`, { at, gain: gain * 1.25, rate, reach }); }
  update(dt) { this.talk -= dt; this.cry -= dt; }
  // One of the dead, `d` metres away.
  dead(b, what, d, seen, night) {
    if (d > 60) return; const at = { x: b.x, y: b.y + 1.4, z: b.z }; if (what === 'step') { if (d < 8 && b.kind !== 'wraith') this.play(b.kind !== 'runner' && R() < 0.16 ? 'drag' : 'crunch', 0.12, 0.82, at); return; }
    if (BODY[what]) { const [n, v, r] = BODY[what]; this.play(n, v, r, at); return; } if (what === 'bite') { this.play('bite', 0.8, 1, at); if (R() < 0.3) this.play(SAY[b.kind].attack[0], 0.3, 1, at); return; } if (what === 'hit') this.play('hit', 0.8, 1, at);
    const q = SAY[b.kind][what] ?? SAY[b.kind].notice, idle = what === 'moan' || what === 'rasp' || what === 'whisper'; let v = 0.58;
    if (idle) { if (this.talk > 0) return; if (!night && !seen) { this.talk = range(14, 30); v = 0.3; } else { if (d > 16 && R() < 0.3) return; this.talk = d < 16 ? range(2.8, 5.6) : range(5, 11); } } else { if (this.cry > 0) return; this.cry = what === 'attack' ? 1.7 : 1.1; this.talk = Math.max(this.talk, 2.5); } this.play(q[0], q[1] * v, q[2] * (0.9 + 0.2 * b.seed), at, what === 'howl' ? 40 : 12);
  }
  // And he.
  hurt(how, life) { this.play('hit', 0.9); if (how !== 'bite' || R() < 0.6) this.play('grunt', 0.8 + 0.3 * (1 - life)); }
  strain() { if (R() < 0.55) this.play('strain', 0.75); }
  die() { this.play('dying', 1); }
  heart(k, dt) { if (k < 0.06) { this.beat = 0; return; } this.beat -= dt * (1 + 0.9 * k); if (this.beat < 0) { this.beat = 1.05; this.play('heart', 0.14 + 0.36 * k, 0.95); } }
  breath(k, dt) { if (k < 0.1) { this.puff = 0; return; } this.puff -= dt * (0.7 + 1.1 * k); if (this.puff < 0) { this.inn = !this.inn; const hard = k > 0.5; this.puff = this.inn ? (hard ? 0.5 : 0.95) : hard ? 0.62 : 1.3; this.play(this.inn ? (hard ? 'gasp' : 'inhale') : hard ? 'huff' : 'exhale', 0.12 + 0.42 * k); } }
}
