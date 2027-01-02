// Puts The Overlook's recorded movements on Green Magus's own bones: how its
// dead walk, strike, fall and rise, and how the magus is held, thrown down and
// drowned. Both games cut them from the same library (CMU, see docs/ASSETS.md)
// and both skeletons have the same twenty-two joints, so each movement is turned
// joint by joint from the one rest pose to the other, and nothing is invented.
//   node tools/maps/motion.mjs <folder of snowworld> [public/people/dead]
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Q } from '../../src/people/turns.js';

const [from, to = 'public/people/dead'] = process.argv.slice(2), A = `${from}/public/assets`, json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const KIND = { int16: Int16Array, float32: Float32Array, uint8: Uint8Array };
const load = (name) => { const m = json(`${A}/${name}.json`), b = readFileSync(`${A}/${name}.bin`), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), part = (k) => { const [at, n, t] = m.parts[k]; return new KIND[t](buf, at, n); }; return { m, turns: part('turns'), hip: part('hip'), path: part('path'), contact: part('contact') }; };
// Their joints, in the order ours are in: hips, spine, mid, chest, neck, head, and
// then each side's collar, arm, forearm, hand, thigh, shin, foot and toe.
const THEIRS = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', ...['l', 'r'].flatMap((s) => ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'].map((b) => `${b}_${s}`))];
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 0, 10, 11, 12, 3, 14, 15, 16, 0, 18, 19, 20];

// How each of their limbs, as built, lies from the straight rest pose ours are
// measured from: arms straight out, legs straight down, feet straight ahead.
const build = (file) => {
  const bones = json(`${A}/${file}.json`).skeleton.bones, I = (b) => bones.findIndex((q) => q.name === b), at = (b) => bones[I(b)].at, rest = new Float64Array(22 * 4); for (let i = 0; i < 22; i++) rest[i * 4 + 3] = 1;
  const line = (k, a, b, ...d) => { const p = at(a), q = at(b); Q.between(rest, k * 4, q[0] - p[0], q[1] - p[1], q[2] - p[2], ...d); };
  for (const [s, x, o] of [['l', 1, 6], ['r', -1, 14]]) {
    line(o + 1, `upperarm_${s}`, `lowerarm_${s}`, x, 0, 0); line(o + 2, `lowerarm_${s}`, `hand_${s}`, x, 0, 0); line(o + 3, `hand_${s}`, `middle_01_${s}`, x, 0, 0); line(o + 4, `thigh_${s}`, `calf_${s}`, 0, -1, 0); line(o + 5, `calf_${s}`, `foot_${s}`, 0, -1, 0);
    const p = at(`foot_${s}`), q = at(`ball_${s}`); Q.axis(rest, (o + 6) * 4, 0, 1, 0, -Math.atan2(q[0] - p[0], q[2] - p[2])); for (let k = 0; k < 4; k++) rest[(o + 7) * 4 + k] = rest[(o + 6) * 4 + k];
  }
  const far = (a, b) => Math.hypot(...at(a).map((v, k) => v - at(b)[k])), order = THEIRS.map(I); if (order.some((i) => i < 0 || i > 21)) throw new Error(`${file}: its joints are in another order`);
  return { rest, order, leg: far('thigh_l', 'calf_l') + far('calf_l', 'foot_l'), high: at('pelvis')[1] };
};

const clips = {}, q16 = [], h16 = [], feet = []; let frames = 0;
const take = (S, body, as = (n) => n) => {
  const { m } = S, { rest, order, leg, high } = body, L = new Float64Array(88), W = new Float64Array(88), t = new Float64Array(8);
  for (const [name, start, n, loop, pace] of m.clips) {
    clips[as(name)] = { at: frames, n, loop: !!loop, pace };
    for (let f = start; f < start + n; f++) {
      for (let j = 0; j < 22; j++) { const i = (f * m.bones + order[j]) * 3, x = S.turns[i] / 32767, y = S.turns[i + 1] / 32767, z = S.turns[i + 2] / 32767; L.set([x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))], j * 4); }
      for (let j = 0; j < 22; j++) if (PARENT[j] < 0) W.set(L.subarray(0, 4)); else Q.mul(W, j * 4, W, PARENT[j] * 4, L, j * 4);
      // The same attitude said of the rest pose, and then each joint from the one above.
      for (let j = 0; j < 22; j++) { const k = j * 4; t.set([-rest[k], -rest[k + 1], -rest[k + 2], rest[k + 3]]); Q.mul(L, k, W, k, t, 0); }
      for (let j = 0; j < 22; j++) { const k = j * 4; if (PARENT[j] < 0) t.set(L.subarray(k, k + 4), 4); else { const p = PARENT[j] * 4; t.set([-L[p], -L[p + 1], -L[p + 2], L[p + 3]]); Q.mul(t, 4, t, 0, L, k); } const s = t[7] < 0 ? -32767 : 32767; q16.push(Math.round(t[4] * s), Math.round(t[5] * s), Math.round(t[6] * s)); }
      h16.push(Math.round(S.hip[f * 3] / 16384 / leg * 16000), Math.round((S.hip[f * 3 + 1] / 16384 - high) / leg * 16000), Math.round(S.hip[f * 3 + 2] / 16384 / leg * 16000)); h16.push(Math.round(S.path[f * 2] / leg * 8000), Math.round(S.path[f * 2 + 1] / leg * 8000)); feet.push(S.contact[f]); frames++;
    }
  }
};
take(load('dead/motion'), build('dead/walker')); take(load('magus/acts'), build('magus/magus'), (n) => `my_${n}`);
if (Math.max(...h16.map(Math.abs)) > 32767) throw new Error('a hip or a step is out of range');
const body = Buffer.concat([Buffer.from(new Int16Array(q16).buffer), Buffer.from(new Int16Array(h16).buffer), Buffer.from(new Uint8Array(feet))]);
writeFileSync(`${to}.bin`, gzipSync(body, { level: 9 })); writeFileSync(`${to}.json`, JSON.stringify({ fps: 30, frames, clips }));
console.log(frames, 'frames,', Object.keys(clips).length, 'movements,', body.length, 'bytes');
