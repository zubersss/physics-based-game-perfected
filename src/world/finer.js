// Sharper surfaces. The game starts with the small sheets, so that it starts
// soon. While you play, the finest level of each is fetched and laid on top,
// one sheet after another, those that show most first.
//
// Nobody can ask a phone how much picture memory it will give a page: past its
// limit it simply closes the page. So before each sheet its name is written
// down, and crossed out once the game has run on for a while. A name found
// there at the next start says where the limit is, and the game stays below it.
import { KTX2Loader } from '../engine/ktx2.js';
import { skyStep } from './light.js';

const KEEP = 'magus-finer', SETTLE = 12_000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const ORDER = ['ground_c', 'rock_c', 'build_c', 'wood_c', 'sky', 'cliff_c', 'people_c', 'ground_n', 'rock_n', 'build_n', 'wood_n', 'props_c', 'cliff_n', 'people_n', 'props_n'];
const read = () => { try { return { on: true, trying: null, stop: null, ...JSON.parse(localStorage.getItem(KEEP) ?? '{}') }; } catch { return { on: true, trying: null, stop: null }; } };
const write = (s) => { try { localStorage.setItem(KEEP, JSON.stringify(s)); } catch { /* storage may be off */ } };

// What is already on the graphics chip need not lie in the phone's memory a second time.
const lighten = (t) => { t.onUpdate = () => { t.onUpdate = null; t.mipmaps = t.mipmaps.map(({ width, height }) => ({ width, height, data: null })); }; };

// Puts finer levels on top of a sheet that is in use.
function lay(t, parts, levels) {
  const tops = Array.from({ length: levels }, (_, l) => {
    const q = parts.map((p) => p.mipmaps[l]); if (q.length === 1) return { data: q[0].data, width: q[0].width, height: q[0].height };
    const data = new Uint8Array(q.reduce((a, m) => a + m.data.byteLength, 0)); let at = 0; for (const m of q) { data.set(new Uint8Array(m.data.buffer, m.data.byteOffset, m.data.byteLength), at); at += m.data.byteLength; } return { data, width: q[0].width, height: q[0].height };
  });
  t.mipmaps = [...tops, ...t.mipmaps]; const { depth } = t.image; t.image = { width: tops[0].width, height: tops[0].height, ...(depth !== undefined && { depth }) };
  lighten(t); t.dispose(); t.needsUpdate = true;
}

export class Finer {
  // `calm()` says whether the game is running, and not in a test.
  constructor(stage, calm) {
    this.stage = stage; this.calm = calm; this.state = read(); this.laid = []; this.bytes = 0; this.all = 0; this.run = 0; this.done = new WeakSet();
    if (this.state.trying) { this.state.stop = this.state.trying; this.state.trying = null; write(this.state); }
    // Leaving the game is not the same as being thrown out of it.
    const safe = () => { if (this.state.trying) { this.state.trying = null; write(this.state); } }; addEventListener('pagehide', safe); document.addEventListener('visibilitychange', () => { if (document.hidden) safe(); });
  }
  get on() { return this.state.on; }
  // Turning it on again also tries once more what the phone would not hold before.
  set on(v) { Object.assign(this.state, { on: v, stop: null }); write(this.state); }
  get says() { const mb = (n) => Math.round(n / 1e6); return !this.on ? 'Off' : this.state.stop && this.laid.length ? `As sharp as this phone can hold (${mb(this.bytes)} MB more)` : this.all && this.bytes >= this.all ? `All ${mb(this.all)} MB in place` : this.all ? `${mb(this.bytes)} of ${mb(this.all)} MB so far` : 'Fetched while you play'; }

  // sheets: { name: texture }; folders: where each kind of sheet's finer levels lie.
  async begin(sheets, folders) {
    const run = ++this.run; this.laid = []; this.bytes = 0; const list = Object.assign({}, ...await Promise.all(folders.map((f) => fetch(`${f}fine/list.json`).then((r) => (r.ok ? r.json() : {})).then((j) => Object.fromEntries(Object.entries(j).map(([k, v]) => [k, { ...v, from: `${f}fine/` }]))).catch(() => ({})))));
    const order = ORDER.filter((n) => list[n] && sheets[n]), size = (n) => list[n].parts.reduce((a, [, b]) => a + b, 0); this.all = order.reduce((a, n) => a + size(n), 0); if (!this.on || !order.length || run !== this.run) return;
    const loader = new KTX2Loader().detectSupport(this.stage.renderer);
    try {
      for (const name of order) {
        const again = this.done.has(sheets[name]); if (again) { this.laid.push(name); this.bytes += size(name); continue; } if (name === this.state.stop) break; const { levels, parts, from } = list[name], got = [];
        for (let i = 0; i < parts.length; i++) { while (!this.calm()) await wait(500); got.push(await loader.loadAsync(`${from}${name}_${i}.ktx2`)); if (run !== this.run || !this.on) { got.forEach((g) => g.dispose()); return; } }
        while (!this.calm()) await wait(500); if (run !== this.run) return;
        if (got.some((g) => g.format !== sheets[name].format)) { console.warn(`${name} came in another format`); got.forEach((g) => g.dispose()); continue; }
        this.state.trying = name; write(this.state); lay(sheets[name], got, levels); this.done.add(sheets[name]); if (name === 'sky') skyStep.value = levels; got.length = 0; this.laid.push(name); this.bytes += size(name);
        await wait(globalThis.__testTimes?.settle ?? SETTLE); if (run !== this.run) return; if (this.state.trying === name) { this.state.trying = null; write(this.state); }
      }
    } catch (e) { console.warn('Sharper surfaces stopped:', e?.message ?? e); } finally { loader.dispose(); }
  }
  // The chip gave up with this much on it.
  spilled() { const { state, laid } = this; if (state.trying || laid.length) state.stop = state.trying ?? laid[laid.length - 1]; state.trying = null; write(state); }
  end() { this.run++; skyStep.value = 0; }
}
