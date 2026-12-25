// Draws strokes as a thumb would, with a little shake, and checks what is read from them.
//   node tools/tests/signs.mjs
import { Signs } from '../../src/input/signs.js';
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
const run = (path, time, { hz = 60, shake = 0.8, stay = 0, step = path } = {}) => { const said = [], S = new Signs({ tap: () => said.push('tap'), hold: () => said.push('hold'), slide: (w) => said.push(w), wiggle: () => said.push('wiggle'), circle: (s) => said.push(s > 0 ? 'clock' : 'anti'), lift: (vx, vy) => said.push(Math.hypot(vx, vy) > 420 ? 'flick' : 'lift') }); let t = 0; const at = (u) => { const [x, y] = step(u); return [600 + x + rnd() * shake, 200 + y + rnd() * shake]; }; S.down(...at(0), 0); for (; t < time; t += 1 / hz) { S.move(...at(t / time), t); S.tick(t); } for (const e = t + stay; t < e; t += 1 / hz) { S.move(...at(1), t); S.tick(t); } S.up(...at(1), t); return said.filter((s, i) => s !== said[i - 1]).join(' '); };
const line = (x, y) => (u) => [x * u, y * u], ease = (f) => (u) => f(u * u * (3 - 2 * u)), zig = (n, w, h = 0) => (u) => { const p = u * n, k = Math.floor(p), f = p - k, s = k % 2 ? 1 - f : f; return [w * (s * s * (3 - 2 * s)), h * u]; }, ring = (n, r, s = 1, a0 = -Math.PI / 2, flat = 1) => (u) => { const a = a0 + s * u * n * 2 * Math.PI; return [Math.cos(a) * r - Math.cos(a0) * r, (Math.sin(a) * r - Math.sin(a0) * r) * flat]; };
let bad = 0; const want = (name, got, ok) => { const pass = ok instanceof RegExp ? ok.test(got) : got === ok; if (!pass) bad++; console.log(pass ? 'ok    ' : 'FAILED', name, '->', got); };
for (const hz of [30, 60, 120]) {
  console.log(`-- ${hz} touches a second`); const o = { hz };
  want('a touch', run(line(0, 0), 0.09, o), 'tap'); want('a sloppy touch', run(line(9, 5), 0.12, o), 'tap'); want('staying', run(line(0, 0), 0.6, o), 'hold lift');
  for (const [w, x, y] of [['up', 0, -120], ['down', 8, 110], ['left', -130, 20], ['right', 130, -30]]) { want(`quick ${w}`, run(line(x, y), 0.14, o), `${w} flick`); want(`slow ${w}`, run(ease(line(x, y)), 0.5, { ...o, stay: 0.4 }), `${w} lift`); }
  want('a short quick one', run(line(0, -34), 0.07, o), /^up (flick|lift)$/); want('a bent one', run((u) => [40 * u * u, -120 * u], 0.2, o), 'up flick');
  want('up then down', run((u) => u < 0.4 ? [0, -120 * u / 0.4] : u < 0.6 ? [0, -120] : [4, -120 + 130 * (u - 0.6) / 0.4], 1.2, o), /^up down (lift|flick)$/);
  want('wiggle aside', run(zig(6, 70), 1.0, o), /^right( left)? wiggle/); want('wiggle up and down', run((u) => { const [a] = zig(6, 70)(u); return [0, -a]; }, 1.0, o), /^up( down)? wiggle/); want('a small fast wiggle', run(zig(8, 44, 20), 0.9, o), /wiggle/); want('a slide, then a wiggle', run((u) => u < 0.3 ? [0, -140 * u / 0.3] : [zig(6, 60)((u - 0.3) / 0.7)[0], -140], 1.4, o), /^up.* wiggle/);
  for (const r of [30, 45, 80]) { want(`clockwise, ${r} px`, run(ring(2.2, r), 1.5, o), /clock( lift| flick)?$/); want(`the other way, ${r} px`, run(ring(2.2, r, -1, 0), 1.6, o), /anti( lift| flick)?$/); } want('a flat ring', run(ring(2.5, 60, 1, 0, 0.55), 1.7, o), /clock/); want('a slow ring', run(ring(1.6, 70), 1.9, o), /clock/);
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
