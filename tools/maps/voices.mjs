// The voices of the dead, and the magus's own when he is hurt: cut out of The
// Overlook's one long recording into a short one of their own.
//
//   node tools/maps/voices.mjs /path/to/snowworld [public/sounds/dead]
//
// Every one of them was made from nothing by The Overlook's tools/sound/make.py,
// but for the boots in snow (crunch), which are CC0 clips (see docs/ASSETS.md).
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , from, to = 'public/sounds/dead'] = process.argv, RATE = 32000, GAP = 0.06, A = `${from}/public/assets/sound`;
const WANT = ['moan', 'rasp', 'lunge', 'rattle', 'screech', 'whisper', 'howl', 'hiss', 'pant', 'shriek', 'bite', 'hit', 'thud', 'swish', 'dig', 'break', 'grunt', 'strain', 'dying', 'heart', 'inhale', 'exhale', 'gasp', 'huff', 'crunch', 'drag'];
const { spots } = JSON.parse(readFileSync(`${A}/sound.json`)), dir = mkdtempSync(join(tmpdir(), 'voices-'));
try {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', `${A}/all.bin`, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { maxBuffer: 1 << 30 }), all = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1), out = [], list = {}; let at = 0;
  for (const name of WANT) list[name] = spots[name].map(([t, l]) => { const a = Math.round(t * RATE), cut = all.slice(a, a + Math.round(l * RATE)), here = at / RATE; out.push(cut, new Int16Array(Math.round(GAP * RATE))); at += cut.length + Math.round(GAP * RATE); return [+here.toFixed(4), +l.toFixed(4)]; });
  const whole = new Int16Array(at); let o = 0; for (const c of out) { whole.set(c, o); o += c.length; } const wav = join(dir, 'a.raw'); writeFileSync(wav, Buffer.from(whole.buffer));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', wav, '-c:a', 'libopus', '-b:a', '40k', '-ar', '48000', `${to}.ogg`]); writeFileSync(`${to}.json`, JSON.stringify(list)); console.log(Object.keys(list).length, 'voices,', (at / RATE).toFixed(1), 's,', readFileSync(`${to}.ogg`).length, 'bytes');
} finally { rmSync(dir, { recursive: true }); }
