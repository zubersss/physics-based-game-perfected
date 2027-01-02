// Records what the original Verdigris does when a summit is cut, so that the
// same strokes can be put to this game and the two compared number by number.
// The donor is only read: it is served from its own folder and nothing in it
// is written to. One file it asks for is handed over with a seed that can be
// set, so that a run can be repeated.
//   node tools/checks/donor-cut.mjs <folder of phsyicsbased> [out folder] [phone]
//   ONLY=tilt,level   only these strokes
//   PICS=0,3,15,45    a picture as well so many thirtieths of a second after the stroke, from where it was made
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire('/')('playwright');

const donor = resolve(process.argv[2] ?? '../zubersss/phsyicsbased'), out = process.argv[3] ?? '.cache/donor', phone = process.argv[4] === 'phone';
await mkdir(out, { recursive: true });
const { serve } = await import(pathToFileURL(join(donor, 'tools/serve.mjs'))), port = 5400 + (process.pid % 4000), server = await serve(port);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];

// The strokes. Each stands `off` metres from the pillar in z and looks straight at it.
const AT = [-844, -60];
const STROKES = {
  tilt: { off: 100, deg: -30, part: 0.45, k: 1, near: 5, run: 420 },
  level: { off: 80, deg: 0, part: 0.6, k: 1, near: 5, run: 120 },
  steep: { off: 90, deg: -62, part: 0.5, k: 1, near: 5, run: 300 },
  upright: { off: 90, deg: 90, part: 0.5, k: 1, near: 5, run: 300 },
  glance: { off: 90, deg: -20, part: 0.97, k: 1, near: 5, run: 120 },
  far: { off: 360, deg: -30, part: 0.45, k: 1, near: 5, run: 60 },
};

const open = async () => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  page.on('pageerror', (e) => problems.push('page error: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) problems.push('console: ' + m.text().slice(0, 300)); });
  await page.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  await page.route('**/src/core/util.js', async (r) => {
    const text = await readFile(join(donor, 'src/core/util.js'), 'utf8'), was = 'export const rand = rng((Math.random() * 1e9) | 0);';
    if (!text.includes(was)) throw new Error('the donor makes its numbers another way now');
    r.fulfill({ contentType: 'text/javascript', body: text.replace(was, 'let now = rng(1); export const rand = () => now(); for (const k of ["range", "int", "pick", "sign"]) rand[k] = (...a) => now[k](...a); globalThis.__seed = (n) => { now = rng(n); };') });
  });
  await page.addInitScript(() => { let seed = 712; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296); });
  await page.goto(`http://127.0.0.1:${port}/?test&still&q=${phone ? 'phone' : 'low'}`); await page.waitForFunction(() => window.READY || window.FAILED, null, { timeout: 300000 });
  const failed = await page.evaluate(() => window.FAILED || null); if (failed) throw new Error(failed); return page;
};

// What is done in the donor's page: stand off, draw the line, and write down every step.
const stroke = async ([x0, z0], s, pics) => {
  const g = window.game, P = g.player, T = g.terrain, B = g.blade, K = B.peaks, V = (x, y, z) => P.p.clone().set(x, y, z), step = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) g.update(dt); };
  const { ST } = await import('./src/world/stage.js'), { EN, EC } = await import('./src/world/earth.js'), { CELL, EDGE, N } = await import('./src/world/terrain.js');
  P.teleport(V(x0, 60, z0 + 100), 0); g.travel(true); step(10);
  let x = x0, z = z0, h = -99; for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) { const y = T.height(x0 + i * 1.5, z0 + j * 1.5); if (y > h) { h = y; x = x0 + i * 1.5; z = z0 + j * 1.5; } }
  const pz = z + s.off, foot = T.height(x, pz), y = foot + (h - foot) * s.part; P.soaring = true; P.teleport(V(x, y, pz), 0); P.cy = P.yaw = Math.PI; P.cp = 0; g.travel(true); step(16);
  const c = g.R.cam, o = V(x, y + 2, pz); c.position.copy(o); c.lookAt(x, y, z); c.updateMatrixWorld(true);
  const snap = (i) => { const fov = c.fov; c.position.copy(o); c.up.set(0, 1, 0); c.fov = R.fov; c.lookAt(x, y, z); c.updateProjectionMatrix(); c.updateMatrixWorld(true); g.render(); R.pics.push([i, g.R.gl.domElement.toDataURL('image/png')]); c.fov = fov; c.updateProjectionMatrix(); };
  const a = c.aspect, r = s.deg * Math.PI / 180, at = (u, v) => V(u * 2 - 1, 1 - v * 2, 0.5).unproject(c).sub(o).normalize(), e0 = at(0.5 - Math.cos(r) * 0.42, 0.5 + Math.sin(r) * 0.42 * a), e1 = at(0.5 + Math.cos(r) * 0.42, 0.5 - Math.sin(r) * 0.42 * a), n = K.list.length, before = T.h.slice();
  // the stroke, and then each thirtieth of a second of what follows
  globalThis.__seed(99); const t0 = g.clock.t, q = B.strike(o, e0, e1, s.k, s.near), R = { stroke: s, eye: o.toArray(), a: e0.toArray(), b: e1.toArray(), summit: [x, z, h], foot, n: q.n.toArray(), d: q.d, land: q.land.map((r) => [r.i, r.t, r.p.x, r.p.y, r.p.z]), sky: q.sky.length, mobile: !!g.mobile, pieces: [], path: [], hillPath: [], slow: 0, pics: [], fov: c.fov, aspect: a }; if (pics.length) { R.pics = []; for (let i = 0; i < 3; i++) snap(-1); R.pics = R.pics.slice(-1); }
  let seen = 0; for (let i = 0; i < s.run; i++) {
    const t = performance.now(); g.update(1 / 30); R.slow = Math.max(R.slow, performance.now() - t); if (pics.includes(i)) snap(i);
    for (; seen < K.list.length - n; seen++) { const b = K.list[n + seen], G = b.giant; R.pieces.push({ step: i, vol: b.vol, mass: G.m, R: G.R, c: G.c.toArray(), J: G.J, p: b.p.toArray(), q: b.q.toArray(), pts: [...G.pts], solids: b.cols.map((k) => k.shape.vertices?.length / 3), verts: b.geom.attributes.position.count, box: (b.geom.computeBoundingBox(), [b.geom.boundingBox.min.toArray(), b.geom.boundingBox.max.toArray()]) }); }
    const H = q.hill(); if (H) { R.slab ??= { step: i, vol: H.vol, mass: H.rb.mass(), L: H.L, p: H.p.toArray(), verts: H.geom.attributes.position.count, solids: H.cols.length, home: H.home.elements.slice(12, 15), box: (H.geom.computeBoundingBox(), [...H.geom.boundingBox.min.toArray(), ...H.geom.boundingBox.max.toArray()]) }; R.hillPath.push([H.p.x, H.p.y, H.p.z, H.q.x, H.q.y, H.q.z, H.q.w, H.v.length(), H.fixed ? 0 : 1].map((v) => +v.toFixed(5))); }
    R.path.push(K.list.slice(n).map((b) => [b.p.x, b.p.y, b.p.z, b.q.x, b.q.y, b.q.z, b.q.w, b.giant.v.length(), b.giant.live ? 1 : 0, b.giant.slick, b.enabled ? 1 : 0].map((v) => +v.toFixed(5))));
  }
  R.tops = q.tops.map((p) => ({ points: p.on.size, vol: p.vol, most: p.most, wide: p.wide, top: p.top, foot: p.foot, far: p.far, steep: p.steep, low: p.low, base: p.base && { up: p.base.up, s: p.base.s, hx: p.base.hx, hz: p.base.hz }, box: [p.x0, p.x1, p.z0, p.z1], on: [...p.on.keys()] })); R.hill = !!q.hill();
  // the land afterwards: which stored points are lower, and by how much; and the finer map
  const low = []; for (let i = 0; i < before.length; i++) if (before[i] !== T.h[i]) low.push(i, before[i], T.h[i]); R.low = low; const fine = []; for (let i = 0; i < EN * EN; i++) if (g.earth.d[i] || g.earth.f[i]) fine.push(i, +g.earth.d[i].toFixed(4), g.earth.f[i]); R.fine = fine; R.stage = { x0: ST.x0, z0: ST.z0, CELL, EDGE, N, EN, EC }; R.time = g.clock.t - t0;
  return R;
};

// The land round the pillar as the donor stores it, in centimetres, for the trial map.
const dump = async () => { const T = window.game.terrain, h = new Uint16Array(T.h.length); for (let i = 0; i < h.length; i++) h[i] = Math.round((T.h[i] + 50) * 100); let s = ''; const b = new Uint8Array(h.buffer); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };

const only = (process.env.ONLY ?? '').split(',').filter(Boolean), todo = Object.entries(STROKES).filter(([name]) => !only.length || only.includes(name));
// A few pages side by side: each has a world of its own.
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let next; (next = todo.shift());) {
    const [name, s] = next, page = await open(); if (name === 'tilt') await writeFile(join(out, 'land.u16'), Buffer.from(await page.evaluate(dump), 'base64'));
    const r = await page.evaluate(([src, at, s, pics]) => (0, eval)(`(${src})`)(at, s, pics), [stroke.toString(), AT, s, (process.env.PICS ?? '').split(',').filter(Boolean).map(Number)]); for (const [i, url] of r.pics) await writeFile(join(out, `${name}_${i < 0 ? 'before' : i}.png`), Buffer.from(url.split(',')[1], 'base64')); delete r.pics; await writeFile(join(out, `${name}${phone ? '-phone' : ''}.json`), JSON.stringify(r)); await page.close();
    const last = r.path.at(-1) ?? [], b = r.pieces[0]; console.log(name.padEnd(8), `tops ${r.tops.length}`, r.tops.map((t) => `${t.points} points, ${Math.round(t.vol)} m3`).join('; '), `| pieces ${r.pieces.length}`, b ? `mass ${(b.mass / 1e6).toFixed(1)} kt, ${b.solids.length} solids, ${b.verts} corners, moved ${Math.hypot(...[0, 1, 2].map((k) => last[0][k] - b.p[k])).toFixed(1)} m, live ${last[0][8]}` : '', `| land points lowered ${r.low.length / 3} | hill ${r.hill} | slowest step ${r.slow.toFixed(0)} ms`);
  }
}));
await browser.close(); server.close(); if (problems.length) { console.log([...new Set(problems)].join('\n')); process.exitCode = 1; }
