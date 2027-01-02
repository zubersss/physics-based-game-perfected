// Brings over what the winter country needs from The Overlook, file for file and
// unchanged: its two skies, its baked light, and the pictures of its own ground.
//   node tools/maps/winter.mjs <folder of snowworld> [public/winter]
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const [from, to = 'public/winter'] = process.argv.slice(2);
const FILES = [
  ...['sunset', 'night'].flatMap((n) => [`sky/${n}.bin`, `sky/${n}.json`]),
];
for (const f of FILES) { await mkdir(dirname(`${to}/${f}`), { recursive: true }); await copyFile(`${from}/public/assets/${f}`, `${to}/${f}`); }
console.log(FILES.length, 'files');
