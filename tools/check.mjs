// Opens the built page in Chromium with a software graphics chip and checks
// that it works. It proves the page runs; it says nothing about phone speed.
//   npm run build && node tools/check.mjs <scene|quick|heat|room|webgl|shot> [output folder]
//   views takes: [WxH] [script] [frames]
//   shot takes: [name] [WxH] [frames] [script to run first]
//   MAP=trial opens another map than the player's own
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
const { chromium } = createRequire('/')('playwright');

const mode = process.argv[2] ?? 'scene', out = process.argv[3] ?? '.cache/check';
await mkdir(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.ktx2': 'image/ktx2' };
const server = createServer(async (q, s) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  try { const f = await readFile(path.startsWith('/.cache/') ? path.slice(1) : join(process.env.DIST ?? 'dist', path === '/' ? 'index.html' : path)); s.writeHead(200, { 'content-type': types[extname(path || '.html')] ?? 'text/html' }); s.end(f); }
  catch { s.writeHead(404); s.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/${process.env.MAP ? `?map=${process.env.MAP}` : ''}${mode === 'webgl' ? '#webgl' : mode === 'eval' ? '#full' : ''}`;

const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface'] });
const small = mode === 'quick' || mode === 'heat' || mode === 'room' || mode === 'webgl';
const page = await browser.newPage({ viewport: ['shot', 'film', 'reel', 'views'].includes(mode) ? { width: +(process.argv[mode === 'views' ? 4 : 5] ?? '915x412').split('x')[0], height: +(process.argv[mode === 'views' ? 4 : 5] ?? '915x412').split('x')[1] } : { width: +(process.env.PAGE ?? '915x412').split('x')[0], height: +(process.env.PAGE ?? '915x412').split('x')[1] }, deviceScaleFactor: small ? 0.35 : +(process.env.DPR ?? 1), hasTouch: true });
page.setDefaultTimeout(40000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text().slice(0, 600)}`); });
page.on('console', (m) => { if (m.type() === 'debug') console.log(at(), m.text()); });
page.on('pageerror', (e) => problems.push(`crash: ${e.message}\n${(e.stack ?? '').slice(0, 500)}`));
await page.addInitScript((share) => { globalThis.__testTimes = { share, warmMs: 0, runMs: 50, probeMs: 50, heatMs: 9000, sampleMs: 1500, probeEveryMs: 3000, minFrames: 1 }; if (location.hash === '#full') globalThis.__testTimes = { share }; }, process.env.SHARE?.split('/').map(Number)); await page.addInitScript((a) => { globalThis.__args = a; }, (process.env.ARGS ?? '').split(',').filter(Boolean));   // SHARE=0/3 runs a third of the speed test

await page.route((u) => u.hostname !== 'localhost', (r) => r.abort());   // no outside sites
const t0 = Date.now(), at = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
await page.goto(url);
await page.waitForFunction(() => globalThis.__magus || /could not/.test(document.getElementById('start-note')?.textContent), null, { timeout: 100_000 }).catch(() => {});
console.log(at(), 'started:', await page.evaluate(() => globalThis.__magus ? { webgpu: __magus.stage.webgpu, gpu: __magus.stage.adapter?.info?.description, output: __magus.stage.outputSize } : document.getElementById('start-note')?.textContent));

if (!await page.evaluate(() => !!globalThis.__magus)) { console.log(problems.join('\n')); await browser.close(); process.exit(1); }

// Software drawing is far too slow for live play at full size, so pictures are
// made by stopping the clock and stepping the frames by hand.
const still = async (name, frames = 14, live = false) => {
  const took = await page.evaluate(async ([n, live]) => {
    const { stage, pacer, game } = __magus; pacer.stop(); if (!live) { __magus.game.send(); __magus.game.send(); }       // standing still, so nothing is on the move
    const t = performance.now();
    stage.pipeline(); stage.cut(); 
    for (let i = 0; i < n; i++) { if (live) { globalThis.__act?.(__clock.t += 1 / 30); game.step(1 / 30, __clock.input); } else game.valley.flicker.value = (game.valley.flicker.value + 1) % 64; stage.drawFrame({ dt: live ? 1 / 30 : 0 }); await stage.gpuDone(); }
    // Screenshots cannot see a WebGPU canvas in this setup, so the finished
    // picture is read back and laid over the canvas as a plain 2D one.
    stage.drawFrame({ dt: 0, toScreen: false });
    const rt = stage.getOffscreen(), w = rt.width, h = rt.height;
    const px = await stage.renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h);
    const flip = !stage.webgpu, rows = px.length / h, img = new ImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray(y * rows, y * rows + w * 4), (flip ? h - 1 - y : y) * w * 4);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    const c = document.getElementById('still') ?? stage.canvas.insertAdjacentElement('afterend', Object.assign(document.createElement('canvas'), { id: 'still' }));
    c.width = w; c.height = h; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
    c.getContext('2d').putImageData(img, 0, 0);
    return Math.round((performance.now() - t) / n);
  }, [frames, live]);
  await page.screenshot({ path: join(out, name + '.png'), timeout: 20_000 });
  console.log(at(), name, took, 'ms a frame here (software)');
};
if (mode === 'shot') {
  await page.evaluate(() => { __magus.pacer.stop(); document.getElementById('start').remove(); document.getElementById('turn')?.remove(); });
  if (process.argv[7]) console.log(JSON.stringify(await page.evaluate(await readFile(process.argv[7], 'utf8'))));
  await still(process.argv[4] ?? 'shot', +(process.argv[6] ?? 10));
  console.log(JSON.stringify(await page.evaluate(() => { const i = __magus.stage.renderer.info.render; return { draws: i.drawCalls, triangles: i.triangles, grass: __magus.valley.grass.mesh.geometry.instanceCount }; })));
} else if (mode === 'views') {
  // views <out> <WxH> <script> <frames>: the script fills __views with named
  // functions; each sets up a view, and a picture is taken of every one.
  await page.evaluate(() => { __magus.pacer.stop(); document.getElementById('start').remove(); document.getElementById('turn')?.remove(); });
  await page.evaluate(await readFile(process.argv[5], 'utf8'));
  for (const name of await page.evaluate(() => Object.keys(__views))) { console.log(name, JSON.stringify(await page.evaluate((n) => __views[n](), name))); await still(name, +(process.argv[6] ?? 8)); }
} else if (mode === 'reel') {
  // reel <out> <name> <WxH> <script> <frames>: like film, but every frame is
  // drawn, one after the other and with nothing smoothed over, as on a phone.
  // The numbered ones are kept. POINTS: million points drawn. STEP: how rich.
  await page.evaluate(([points, step]) => { const { stage, pacer, detail, valley } = __magus; pacer.stop(); document.getElementById('start').remove(); document.getElementById('turn')?.remove(); detail.set(step); valley.update(0, true); stage.draws(points); globalThis.__clock = { t: 0, input: { x: 0, y: 0, look: { x: 0, y: 0 } } }; }, [+(process.env.POINTS ?? 1), +(process.env.STEP ?? 1)]);
  console.log(JSON.stringify(await page.evaluate(await readFile(process.argv[6], 'utf8'))));
  const keep = process.argv[7].split(',').map(Number), last = Math.max(...keep), t0 = Date.now();
  for (let i = 0; i <= last; i++) {
    const px = await page.evaluate(async ([i, keep]) => {
      const { stage, game } = __magus, c = __clock; globalThis.__act?.(c.t += 1 / 30, i); game.step(1 / 30, c.input);
      stage.drawFrame({ dt: 1 / 30, toScreen: !keep }); await stage.gpuDone(); if (!keep) return null;
      const rt = stage.getOffscreen(), { width: w, height: h } = rt, px = await stage.renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h), rows = px.length / h, img = new ImageData(w, h);
      for (let y = 0; y < h; y++) img.data.set(px.subarray(y * rows, y * rows + w * 4), (stage.webgpu ? y : h - 1 - y) * w * 4); for (let k = 3; k < img.data.length; k += 4) img.data[k] = 255;
      const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }); cv.getContext('2d').putImageData(img, 0, 0); return cv.toDataURL('image/png').split(',')[1];
    }, [i, keep.includes(i)]);
    if (px) await writeFile(join(out, `${process.argv[4]}_${i}.png`), Buffer.from(px, 'base64'));
  }
  console.log(at(), Math.round((Date.now() - t0) / (last + 1)), 'ms a frame here (software)'); if (process.env.SAY) console.log(JSON.stringify(await page.evaluate(process.env.SAY)));
} else if (mode === 'film') {
  // film <out> <name> <WxH> <script> <times>: plays the game at 30 steps a
  // second and takes a picture at each of the given moments. The script may set
  // __act(t), called before every step.
  await page.evaluate(() => { __magus.pacer.stop(); document.getElementById('start').remove(); document.getElementById('turn')?.remove(); globalThis.__clock = { t: 0, input: { x: 0, y: 0, look: { x: 0, y: 0 } } }; });
  if (process.argv[6]) console.log(JSON.stringify(await page.evaluate(await readFile(process.argv[6], 'utf8'))));
  for (const t of process.argv[7].split(',').map(Number)) {
    const n = +(process.env.LIVE ?? 7);
    await page.evaluate(([to, n]) => { const c = __clock; while (c.t < to - n / 30 - 1e-4) { globalThis.__act?.(c.t += 1 / 30); __magus.game.step(1 / 30, c.input); } }, [t, n]);
    await still(`${process.argv[4]}_${t}`, n, true);
  }
  if (process.env.SAY) console.log(JSON.stringify(await page.evaluate(process.env.SAY)));
} else if (mode === 'eval') {
  await page.evaluate(() => __magus.pacer.stop());
  const said = await page.evaluate(await readFile(process.argv[4], 'utf8')); console.log(JSON.stringify(said, null, 1)); if (said?.result && said.result !== 'all passed') problems.push(`error: ${said.result}`);
  await page.screenshot({ path: join(out, (process.argv[5] ?? 'eval') + '.png'), timeout: 20_000, fullPage: true });
} else if (mode === 'scene') {
  await page.evaluate(() => __magus.pacer.stop());
  await still('start', 3);
  await page.evaluate(() => { document.getElementById('start').remove(); document.getElementById('hands').hidden = false; });
  await still('scene', 5);
  // Left thumb forward and right thumb across, for two simulated seconds.
  const moved = await page.evaluate(() => {
    const { walker, pacer } = __magus, v = document.getElementById('view');
    const f = (t, id, x, y) => (t === 'pointerdown' ? v : window).dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    const from = walker.camera.position.clone(), yaw = walker.yaw;
    f('pointerdown', 1, 150, 300); f('pointermove', 1, 150, 244);
    f('pointerdown', 2, 700, 200); f('pointermove', 2, 640, 196);
    const draw = __magus.stage.drawFrame; __magus.stage.drawFrame = () => {};
    for (let i = 0; i < 60; i++) pacer.step(1 / 30);
    __magus.stage.drawFrame = draw;
    return { metres: walker.camera.position.distanceTo(from).toFixed(2), turned: (walker.yaw - yaw).toFixed(2) };
  });
  console.log('two thumbs for 2 s:', JSON.stringify(moved));
  await still('moving', 5);
  await page.evaluate(() => { for (const id of [1, 2]) window.dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: 'touch' })); __magus.settings.open(); });
  await page.screenshot({ path: join(out, 'panel.png') });
} else {
  const kind = mode === 'heat' || mode === 'room' ? mode : 'quick';
  await page.evaluate((n) => { document.getElementById('enter').click(); __magus.settings.open(); document.querySelector('#settings-body .plain').click(); document.querySelector(`.pick:nth-child(${n})`).click(); }, ['quick', 'heat', 'room'].indexOf(kind) + 1);
  await page.waitForSelector('#panel:not([hidden])', { timeout: 400_000 }).catch(async () => console.log('timed out at:', await page.textContent('#run-name').catch((e) => e.message.split('\n')[0])));
  const run = await page.evaluate(() => __magus.panel.results.at(-1) ?? { failed: __magus.panel.failed });
  if (run.phone) { run.phone.features = run.phone.features?.length; }
  console.log(at(), JSON.stringify(run)); if (run.failed) problems.push(`error: the test stopped: ${run.failed}`);
  await page.screenshot({ path: join(out, `${mode}.png`) });
}
console.log(problems.length ? [...new Set(problems)].slice(0, 12).join('\n') : 'no errors or warnings');
await browser.close(); server.close();
// Anything that went wrong shows in the exit code too, but for the outside sites it may not reach.
if (problems.some((p) => /^(crash|error)/.test(p) && !/ERR_FAILED/.test(p))) process.exit(1);
