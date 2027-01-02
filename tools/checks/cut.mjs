// Puts the strokes that were recorded in the original Verdigris to this game's own
// cut, on the same rock, and compares the two number by number. Runs in plain Node
// in a few seconds; nothing is drawn.
//   node tools/checks/donor-cut.mjs <folder of phsyicsbased>   (records, once)
//   node tools/maps/trial.mjs                                  (makes the rock, once)
//   node tools/checks/cut.mjs [stroke ...]
import { readFile } from 'node:fs/promises';
import { readLand, world } from './paper.mjs';
import { seed } from '../../src/cut/util.js';

const V = await readLand(), names = process.argv.slice(2).length ? process.argv.slice(2) : ['tilt', 'level', 'steep', 'upright', 'glance', 'far'], far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), pct = (a, b) => `${((a / b - 1) * 100).toFixed(2)} %`, bad = [];
// Where a piece ends up depends on chance, and on how busy the machine was, in both
// games. So each stroke is made a few more times here, and theirs has to fall among them.
const AGAIN = 5, replay = (D, n, look = null) => {
  const S = world(V), { earth: E, blade } = S, P = blade.peaks, vec = (a) => S.eye.clone().fromArray(a), matched = new Map(), adopt = P.adopt.bind(P); seed(99 + n * 17); S.eye.fromArray(D.eye); S.focus.set(D.eye[0], D.eye[1] - 2, D.eye[2]); S.ground.stand(D.eye[0], D.eye[2]); E.centre = () => { E.A0 = E.at(D.stage.x0); E.B0 = E.at(D.stage.z0); };      // their square of land moves only now and then, this one goes with the player
  // Where a piece can touch the ground is picked by chance as well. The first time it gets the very same places.
  P.adopt = (b, o) => { const g = adopt(b, o), q = D.pieces.find((q) => !matched.has(q) && Math.abs(q.mass / g.m - 1) < 0.02 && far(q.p, b.p.toArray()) < 0.5); if (q) { matched.set(q, b); b.was = q; if (!n) { g.pts = Float32Array.from(q.pts); g.R = q.R; } } return g; };
  const q = blade.strike(vec(D.eye), vec(D.a), vec(D.b), D.stroke.k, D.stroke.near), path = []; for (let i = 0; i < D.stroke.run; i++) { S.update(1 / 30); for (const b of P.list) if (b.was) b.step ??= i; path.push(D.pieces.map((p) => { const b = matched.get(p); return b && b.step !== undefined ? [...b.p.toArray(), ...b.q.toArray(), b.giant.v.length(), b.giant.live ? 1 : 0, b.giant.slick] : null; })); } return { S, E, P, blade, q, path, matched };
};
const must = (name, what, ok) => { if (!ok) bad.push(`${name}: ${what}`); return ok ? 'same' : 'DIFFERS'; };
for (const name of names) {
  const D = JSON.parse(await readFile(`.cache/donor/${name}.json`)), { stroke: s } = D, { S, E, blade, q, path, matched } = replay(D, 0), more = Array.from({ length: D.pieces.length ? AGAIN : 0 }, (_, n) => replay(D, n + 1)), H0 = V.atlas.peaks[0].H;
  console.log(`\n${name}: ${s.off} m away, line at ${s.deg} degrees`);
  console.log(`  plane ${must(name, 'plane', far([...q.n.toArray(), q.d], [...D.n, D.d]) < 1e-6)}; rays on land ${q.land.length} / ${D.land.length}, farthest apart ${Math.max(0, ...D.land.map(([i, t]) => { const r = q.land.find((r) => r.i === i); return r ? Math.abs(r.t - t) : 99; })).toFixed(3)} m`);
  const tops = q.tops.map((t) => ({ n: t.on.size, vol: t.vol, on: t.on })), T = D.tops; console.log(`  tops ${tops.length} / ${T.length} ${must(name, 'number of tops', tops.length === T.length)}`);
  T.forEach((t, i) => { const m = tops[i]; if (!m) return; const on = new Set(t.on), miss = t.on.filter((k) => !m.on.has(k)).length, more = [...m.on.keys()].filter((k) => !on.has(k)).length; console.log(`    ${m.n} / ${t.points} points (${miss} missing, ${more} extra) ${must(name, `points of top ${i}`, miss + more <= t.points * 0.005)}; volume ${m.vol.toFixed(1)} / ${t.vol.toFixed(1)} m3`); });
  console.log(`  hillside ${q.hill() ? 'yes' : 'no'} / ${D.hill ? 'yes' : 'no'} ${must(name, 'hillside', !!q.hill() === D.hill)}`);
  D.pieces.forEach((p, i) => {
    const b = matched.get(p); if (!b) { console.log(`    piece ${i}: ${Math.round(p.vol ?? 0)} m3 has no match here`); bad.push(`${name}: piece ${i} has no match`); return; } const g = b.giant, col = path.map((r) => r[i]), mine = (k) => col[k], his = (k) => D.path[k]?.[i], first = (f, v) => { for (let k = 0; k < s.run; k++) { const r = f(k); if (r && r[v] > 0.05) return (k + 1) / 30; } return null; };
    let apart = 0, at = 0, turned = 0, rode = 0; for (let k = 0; k < s.run; k++) { const a = mine(k), h = his(k); if (!a || !h) continue; const e = far(a.slice(0, 3), h.slice(0, 3)); if (h[9] > 0) rode = Math.max(rode, e); if (e > apart) { apart = e; at = k / 30; } turned = Math.max(turned, 2 * Math.acos(Math.min(1, Math.abs(a[3] * h[3] + a[4] * h[4] + a[5] * h[5] + a[6] * h[6]))) * 57.3); }
    const end = mine(s.run - 1), he = his(s.run - 1), gone = (r, o) => far(r.slice(0, 3), o), m0 = first(mine, 7), h0 = first(his, 7), v = (f) => Math.max(...Array.from({ length: s.run }, (_, k) => f(k)?.[7] ?? 0)), rest = (f) => { let t = null; for (let k = s.run - 1; k >= 0 && f(k) && !f(k)[8]; k--) t = (k + 1) / 30; return t; };
    console.log(`    piece ${i}: made at step ${Math.round(b.step)} / ${p.step}; mass ${pct(g.m, p.mass)}; middle ${(far(g.c.toArray(), p.c) * 1000).toFixed(0)} mm off; inertia ${pct(g.J[4], p.J[4])}; solids ${b.solids.length} / ${p.solids.length}; corners ${b.geom.attributes.position.count} / ${p.verts}`);
    console.log(`      sets off ${m0?.toFixed(2)} / ${h0?.toFixed(2)} s; fastest ${v(mine).toFixed(1)} / ${v(his).toFixed(1)} m/s; gone ${gone(end, p.p).toFixed(1)} / ${gone(he, p.p).toFixed(1)} m; at rest ${rest(mine)?.toFixed(1)} / ${rest(his)?.toFixed(1)} s; on its own cut ${rode.toFixed(2)} m apart at most, later ${apart.toFixed(1)} m (at ${at.toFixed(1)} s), ${turned.toFixed(0)} degrees`);
    if (h0 !== null) { const all = [{ path, matched }, ...more].map((r) => { const e = r.path.at(-1)[i]; return e ? gone(e, p.p) : 0; }).sort((a, b) => a - b), g = gone(he, p.p), way = (e) => Math.atan2(e[0] - p.p[0], e[2] - p.p[2]) * 57.3, turns = [{ path, matched }, ...more].map((r) => r.path.at(-1)[i]).filter(Boolean).map((e) => ((way(e) - way(he) + 540) % 360) - 180); if (g > 2) console.log(`      the way it goes, next to theirs: ${turns.map((v) => v.toFixed(1)).join(', ')} degrees`); console.log(`      made ${all.length} times: gone ${all.map((v) => v.toFixed(1)).join(', ')} m; theirs ${g.toFixed(1)} m ${must(name, `how far piece ${i} goes`, g > all[0] * 0.85 && g < all.at(-1) * 1.15)}`); }
    must(name, `mass of piece ${i}`, Math.abs(g.m / p.mass - 1) < 0.005); const due = (t, made) => (t === null ? 0 : t - Math.max(0.34, (made + 1) / 30 + 0.12)); must(name, `start of piece ${i}`, (m0 === null) === (h0 === null) && Math.abs(due(m0, b.step) - due(h0, p.step)) < 0.07);      // how soon it is made depends on how busy the machine is
  });
  // The piece of hillside. There it is moved by the body engine, here by the law of the large ones.
  if (D.slab && q.hill()) { const h = q.hill(), L = D.slab, p0 = h.home.elements.slice(12, 15), end = D.hillPath.at(-1), mine = far(h.p.toArray(), p0), his = far(end.slice(0, 3), L.p); console.log(`  hillside piece: ${h.vol.toFixed(1)} / ${L.vol.toFixed(1)} m3 ${must(name, 'size of the hillside piece', Math.abs(h.vol / L.vol - 1) < 0.01)}; ${far(p0, L.p).toFixed(3)} m apart when made; gone ${mine.toFixed(1)} / ${his.toFixed(1)} m; ${h.fixed ? 'at rest' : 'moving'} / ${end[8] ? 'moving' : 'at rest'}`); }
  // The land under it: which points were lowered, and how far.
  const Q = E.peaks[0], { N } = E, lowHis = new Map(); for (let i = 0; i < D.low.length; i += 3) lowHis.set(D.low[i], [D.low[i + 1], D.low[i + 2]]); let both = 0, mineOnly = 0, deep = 0, off = 0; for (let k = 0; k < Q.H.length; k++) if (Q.H[k] !== H0[k]) { const key = (Q.j + Math.floor(k / Q.w)) * N + Q.i + k % Q.w, h = lowHis.get(key); deep++; if (!h) { mineOnly++; continue; } both++; off = Math.max(off, Math.abs(h[1] - Q.H[k])); }
  console.log(`  land lowered at ${deep} / ${lowHis.size} points, ${both} of them the same ones, at most ${(off * 1000).toFixed(0)} mm apart ${must(name, 'lowered land', Math.abs(deep - lowHis.size) <= lowHis.size * 0.005 && off < 0.02)}; slowest step ${S.log.slowest.toFixed(0)} ms (theirs ${D.slow.toFixed(0)} ms, drawing not counted here)`);
  // And all of it back again.
  for (const c of [...blade.cuts].reverse()) blade.undo(c); let left = 0; for (let k = 0; k < Q.H.length; k++) if (Q.H[k] !== H0[k]) left++; console.log(`  taken back: ${left} points still changed, ${blade.blocks.length} pieces left ${must(name, 'taking it back', !left && !blade.blocks.length)}`);
}
console.log(bad.length ? `\n${bad.length} differences:\n  ${bad.join('\n  ')}` : '\nall the same'); process.exitCode = bad.length ? 1 : 0;
