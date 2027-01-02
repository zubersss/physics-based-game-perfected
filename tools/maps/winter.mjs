// Brings over what the winter country needs from The Overlook, file for file and
// unchanged: its two skies, its trees with their bark, needles, frost and pictures, its
// stones, bushes, dead grass, relics and lanterns, and the painted woods of its far hills.
//   node tools/maps/winter.mjs <folder of snowworld> [public/winter]
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { dirname } from 'node:path';

const [from, to = 'public/winter'] = process.argv.slice(2);
const FILES = [
  ...['sunset', 'night'].flatMap((n) => [`sky/${n}.bin`, `sky/${n}.json`]),
  ...['fir', 'fir2', 'ash', 'oak', 'maple', 'hero', 'stones', 'bush', 'grass', 'fern', 'litter', 'deadwood', 'relics', 'shrub', 'lamps', 'houses'].map((n) => `mesh/${n}.glb`),
  ...['fir', 'ash', 'oak', 'maple', 'hero', 'rockA', 'rockB', 'stick', 'root', 'stump', 'idol', 'lantern', 'pit'].flatMap((n) => [`tex/${n}_a.ktx2`, `tex/${n}_n.ktx2`]), ...['needles', 'needles_n', 'lace', 'pic_a', 'pic_n', 'leaf', 'fern_a', 'tussock_a', 'tuft_a', 'hills', 'hills_wide', 'house_a', 'd_plank', 'd_straw'].map((n) => `tex/${n}.ktx2`),
];
for (const f of FILES) { await mkdir(dirname(`${to}/${f}`), { recursive: true }); await copyFile(`${from}/public/assets/${f}`, `${to}/${f}`); }
// Its river's run, white water and banks: mostly dry land, so it packs to almost nothing.
await mkdir(`${to}/land`, { recursive: true }); await writeFile(`${to}/land/flow.bin`, gzipSync(await readFile(`${from}/public/assets/land/flow.bin`), { level: 9 }));
console.log(FILES.length + 1, 'files');
