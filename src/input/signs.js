// Reads what a finger means from the way it moves: a tap, a slide up, down or
// aside, a wiggle, a circle, or staying still. A slide is told the moment it is
// clear, not when the finger lifts, and one touch can hold many signs: up,
// then down, then round and round.
//
//   on.tap()            let go at once, without moving
//   on.hold()           it stayed where it is
//   on.slide(way, x, y) 'up' 'down' 'left' 'right', and the exact direction
//   on.wiggle(n)        there and back, and again for every further turn
//   on.circle(turn)     going round: +1 as a clock does, -1 against it
//   on.lift(vx, vy)     it left the glass, this fast (pixels a second)
const STEP = 7, LONG = 38, BACK = 26, REST = 0.24, STILL = 9, ROUND = 5.0, QUICK = 0.62;
const turned = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Signs {
  constructor(on) { this.on = on; this.live = false; }
  down(x, y, t) { Object.assign(this, { live: true, x, y, t0: t, still: t, sx: x, sy: y, px: x, py: y, way: null, seen: 0, said: null, turns: [], bends: [], round: 0, spin: 0, near: { x, y }, trail: [[x, y, t]], far: 0 }); }
  move(x, y, t) {
    if (!this.live) return; this.x = x; this.y = y; this.trail.push([x, y, t]); while (this.trail.length > 2 && t - this.trail[0][2] > 0.12) this.trail.shift();
    this.far = Math.max(this.far, Math.hypot(x - this.sx, y - this.sy)); if (Math.hypot(x - this.near.x, y - this.near.y) > STILL) { this.near = { x, y }; this.still = t; }
    let dx = x - this.px, dy = y - this.py, l = Math.hypot(dx, dy); if (l < STEP) return; const a = Math.atan2(dy, dx); this.px = x; this.py = y;
    if (this.way === null) { this.way = a; this.line = { a, x: x - dx, y: y - dy, l }; }
    else {
      const bend = turned(a - this.way), { line } = this; this.way = a; this.bends.push([bend, t, l]); while (this.bends.length && t - this.bends[0][1] > 1.15) this.bends.shift();
      // Doubling back starts a new stroke. A stroke is judged from its own start, so a slow curve is not a turn.
      line.l += l; const off = Math.abs(turned(a - line.a)); if (off > 1.75) { line.back = (line.back ?? 0) + l; if (line.back > BACK * 0.5 || l > BACK) { this.turns.push(t); this.line = { a, x: x - dx, y: y - dy, l, again: true }; } } else { line.back = 0; line.a += turned(a - line.a) * Math.min(1, l / 40); }
    }
    this.read(t);
  }
  read(t) {
    const { line, on } = this; while (this.turns.length && t - this.turns[0] > QUICK * 1.6) this.turns.shift();
    // Round: it has bent the same way nearly all the way about, without sharp corners.
    let sum = 0, all = 0, sharp = 0; for (const [b] of this.bends) { if (Math.abs(b) > 1.9) { sharp++; continue; } sum += b; all += Math.abs(b); }
    if (Math.abs(sum) > ROUND && Math.abs(sum) > all * 0.72 && sharp < 2) { this.said = 'circle'; this.spin = Math.sign(sum); this.turns.length = 0; on.circle?.(this.spin); return; }
    if (this.said === 'circle' && Math.abs(sum) > 1.7 && sharp < 2) return;
    // There and back twice within a moment.
    if (this.turns.length >= 2 && this.turns.at(-1) !== this.told) { this.told = this.turns.at(-1); if (this.turns.at(-1) - this.turns.at(-2) < QUICK) { this.said = 'wiggle'; this.last = t; on.wiggle?.(this.turns.length); return; } }
    if (this.said === 'wiggle' && t - this.last < QUICK) return;
    // A straight stroke, long enough to be meant. While it is bending it may yet become a circle, so it has to go further.
    const dx = this.px - line.x, dy = this.py - line.y, d = Math.hypot(dx, dy), curl = Math.abs(sum) > 1.0 && Math.abs(sum) > all * 0.8 ? 1.9 : 1; if (line.told || d < (line.again ? BACK : LONG) * curl) return;
    line.told = true; this.said = 'slide'; this.at = t; const way = Math.abs(dy) > Math.abs(dx) * 0.9 ? (dy < 0 ? 'up' : 'down') : dx < 0 ? 'left' : 'right'; on.slide?.(way, dx / d, dy / d);
  }
  // Called every frame: a finger that keeps still says so once.
  tick(t) {
    if (!this.live) return; if (this.said === 'wiggle' && t - this.last > QUICK) { this.said = 'slide'; this.still = Math.max(this.still, this.last); }
    if (this.said !== null && this.said !== 'circle') return; if (this.said === 'circle') { if (t - this.still > 0.5) { this.said = 'slide'; this.bends.length = 0; } return; } if (t - this.still > REST && this.far < LONG) { this.said = 'hold'; this.on.hold?.(); }
  }
  up(x, y, t, lost = false) {
    if (!this.live) return; this.move(x, y, t); this.live = false; if (this.said === null) { if (lost) { this.on.lift?.(0, 0); return; } if (this.far < 14) { this.on.tap?.(); return; } if (this.line && this.far > 20) { const dx = x - this.sx, dy = y - this.sy, d = Math.hypot(dx, dy) || 1; this.on.slide?.(Math.abs(dy) > Math.abs(dx) * 0.9 ? (dy < 0 ? 'up' : 'down') : dx < 0 ? 'left' : 'right', dx / d, dy / d); } else { this.on.tap?.(); return; } }
    const [q] = this.trail, dt = Math.max(0.016, t - q[2]), quick = !lost && t - this.still < 0.12; this.on.lift?.(quick ? (x - q[0]) / dt : 0, quick ? (y - q[1]) / dt : 0);
  }
}
