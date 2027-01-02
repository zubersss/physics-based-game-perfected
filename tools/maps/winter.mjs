// Brings over what the winter country needs from The Overlook, file for file and
// unchanged: its two skies, and its trees with their bark, needles, frost and pictures.
//   node tools/maps/winter.mjs <folder of snowworld> [public/winter]
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const [from, to = 'public/winter'] = process.argv.slice(2);
const FILES = [
  ...['sunset', 'night'].flatMap((n) => [`sky/${n}.bin`, `sky/${n}.json`]),
  ...['fir', 'fir2', 'ash', 'oak', 'maple'].map((n) => `mesh/${n}.glb`),
  ...['fir', 'ash', 'oak', 'maple'].flatMap((n) => [`tex/${n}_a.ktx2`, `tex/${n}_n.ktx2`]), ...['needles', 'needles_n', 'lace', 'pic_a', 'pic_n'].map((n) => `tex/${n}.ktx2`),
];
for (const f of FILES) { await mkdir(dirname(`${to}/${f}`), { recursive: true }); await copyFile(`${from}/public/assets/${f}`, `${to}/${f}`); }
console.log(FILES.length, 'files');
