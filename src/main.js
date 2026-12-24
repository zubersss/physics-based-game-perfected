import { Stage, Pacer } from './engine/stage.js';
import { buildEmptyValley, followSun, PLOT } from './world/emptyValley.js';
import { Thumbs, Walker } from './input/thumbs.js';
import { SpeedTest } from './speedtest/tests.js';
import { Panel } from './speedtest/panel.js';

const $ = (id) => document.getElementById(id);

async function goFullScreen() {
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* the page may be framed */ }
  try { await screen.orientation.lock('landscape'); } catch { /* the turn-your-phone note covers this */ }
}
async function keepAwake() {
  try { return await navigator.wakeLock.request('screen'); } catch { return null; }
}

async function boot() {
  const stage = await new Stage($('view')).init({ forceWebGL: location.hash === '#webgl' });
  const { sun } = buildEmptyValley(stage);
  const walker = new Walker(stage.camera, PLOT / 2 - 1);
  const thumbs = new Thumbs($('view'), $('stick'));
  followSun(sun, stage.camera.position);

  const pacer = new Pacer(stage, (dt) => {
    walker.update(dt, thumbs.read());
    followSun(sun, stage.camera.position);
    stage.drawFrame({ dt });
  });
  const test = new SpeedTest(stage, walker);
  const panel = new Panel({ test, pacer, keepAwake, resume: () => { followSun(sun, stage.camera.position); pacer.start(); } });

  stage.drawFrame({ dt: 0 });
  await stage.gpuDone();
  pacer.start();

  $('start-note').remove();
  $('enter').hidden = false;
  $('enter').onclick = async () => { await goFullScreen(); document.body.classList.add('entered'); $('start').remove(); $('orb').hidden = false; };
  globalThis.__magus = { stage, walker, test, panel, pacer };
  globalThis.__magusReady?.();
}

boot().catch((e) => {
  console.error(e);
  $('start-note').textContent = `This browser could not start the picture: ${e?.message ?? e}`;
});
