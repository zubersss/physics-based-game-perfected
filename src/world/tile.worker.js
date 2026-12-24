import { server } from './tilework.js';
const serve = server();
onmessage = ({ data }) => { try { const [out, give = []] = serve(data.ask); postMessage({ id: data.id, out }, give); } catch (e) { postMessage({ id: data.id, failed: String(e?.stack ?? e) }); } };
