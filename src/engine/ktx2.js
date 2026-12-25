// The loader for packed pictures. three.js leaves one road out: sheets in the
// small colour format (ETC1S, a quarter of the size) are never turned into
// ASTC, the format a phone's chip reads best and the one our other sheets end
// up in. The decoder itself can do it, so the loader's worker is told to.
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

const worker = KTX2Loader.BasisWorker.toString()
  .replace(/basisFormat:\s*\[\s*(\w+)\.UASTC\s*\]/, 'basisFormat: [ $1.ETC1S, $1.UASTC ]')
  .replace(/priorityETC1S:\s*(?:Infinity|1\s*\/\s*0)/, 'priorityETC1S: 0');
KTX2Loader.BasisWorker = { toString: () => worker };

export { KTX2Loader };
