import { Quaternion, Vector3 } from 'three/webgpu';
import { Stage, Pacer } from './engine/stage.js';
import { detail, RUNGS } from './engine/detail.js';
import { MAPS, START } from './maps.js';
import { buildValley } from './world/valley.js';
import { Thumbs } from './input/thumbs.js';
import { loadPeople } from './people/people.js';
import { Magus } from './people/magus.js';
import { Folk } from './people/folk.js';
import { Animals, loadAnimals } from './people/animals.js';
import { Settings, prefs, savePrefs } from './ui/settings.js';
import { Controls } from './ui/controls.js';
import { Powers } from './powers/powers.js';
import { Sound } from './engine/sound.js';
import { Finer } from './world/finer.js';
import { SpeedTest } from './speedtest/tests.js';
import { Panel } from './speedtest/panel.js';

const $ = (id) => document.getElementById(id);

// Full screen from the first touch to the last: a browser only allows it during
// a touch, so whenever it has been lost the next one asks for it again.
let entered = false, asking = false;
async function goFullScreen() {
  if (asking || document.fullscreenElement) return; asking = true;
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* the page may be framed */ }
  try { await screen.orientation.lock('landscape'); } catch { /* the turn-your-phone note covers this */ }
  asking = false;
}
for (const kind of ['pointerup', 'click', 'keydown']) addEventListener(kind, (e) => { if (entered && e.key !== 'Escape') goFullScreen(); }, true);
// Inside an app's own window there is no full screen to be had.
const barred = () => !document.fullscreenEnabled || /; wv\)/.test(navigator.userAgent);
async function keepAwake() {
  try { return await navigator.wakeLock.request('screen'); } catch { return null; }
}

// Everything that belongs to one map: its land, and the magus standing on it.
// One is let go of completely before the next is loaded.
class Game {
  constructor(stage) { this.stage = stage; this.people = null; this.beasts = null; this.map = null; this.valley = null; this.walker = null; this.sound = stage.sound = new Sound(); this.sound.loud = prefs.sound; this.sound.buzz = prefs.buzz; }
  async enter(id) {
    const map = MAPS.find((m) => m.id === id && m.ready) ?? MAPS.find((m) => m.id === START), { stage } = this; this.map = map;
    const [valley, people, beasts] = await Promise.all([buildValley(stage, map.dir), this.people ?? loadPeople(stage), this.beasts ?? loadAnimals(stage)]); this.valley = valley; this.beasts = beasts; this.people = valley.people = people; people.enter(valley);
    this.walker = new Magus(stage, valley, people); const powers = this.powers = valley.powers = new Powers(stage, valley, this.walker); await powers.open(); powers.choose(prefs.power); const tools = { quat: () => new Quaternion(), tilt: new Quaternion(), axis: new Vector3(), pace: (x, z) => powers.pace(x, z), weight: (x, z, y) => powers.weight(x, z, y) }; this.folk = valley.folk = new Folk(stage, valley, people, tools); this.animals = valley.animals = new Animals(stage, valley, beasts, tools);
    valley.onShift.add((dx, dz) => { this.walker.shift(dx, dz); people.shift(dx, dz); this.folk.shift(dx, dz); this.animals.shift(dx, dz); powers.shift(dx, dz); }); valley.hours.set(prefs.hour); valley.update(0, true); this.live(1 / 30); this.send(); valley.simulate(1 / 30); valley.bits.settle();
  }
  // Everyone and everything that lives here.
  live(dt) { const { pos, vel } = this.walker, me = { x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vz: vel.z }; this.folk.update(dt, me); this.animals.update(dt, me); }
  send() { this.walker.send(); this.animals.send(this.stage.camera, this.valley.frustum); }
  leave() { this.powers.close(); this.folk.close(); this.animals.close(); this.people.leave(); this.valley.close(); this.valley = this.walker = this.powers = null; }
  step(dt, input) { const { pieces } = this.valley.places; pieces.keep(); this.walker.update(dt, input); this.powers.update(dt); this.valley.update(dt); this.live(dt); pieces.flush(); this.send(); this.valley.simulate(dt); this.valley.listen(this.sound, this.stage.camera, this.walker.yaw); }
}

async function boot() {
  let controls = null; const stage = await new Stage($('view')).init({ forceWebGL: location.hash === '#webgl' }), game = new Game(stage), thumbs = new Thumbs($('view'), $('stick'));
  await game.enter(prefs.map);
  const pacer = new Pacer(stage, (dt) => { game.step(dt, thumbs.read(dt)); point(); controls?.sync(dt); stage.drawFrame({ dt }); }), test = new SpeedTest(stage, game, pacer), { governor } = pacer;
  // The rung this phone held last time, and the sharper surfaces it could hold.
  if (prefs.rung !== null) governor.rung = prefs.rung; governor.kept = (r) => { prefs.rung = r; savePrefs(); }; pacer.fps = prefs.fps;
  const finer = new Finer(stage, () => pacer.running && !document.hidden), refine = () => { const { V } = game.valley, p = game.people; finer.begin({ ...V.tex, people_c: p.c, people_n: p.n }, [game.map.dir, 'people/']); };
  // The ring: on the ground beneath what he leads, or where a finger on the world points.
  const spot = new Vector3(), glass = (x, y, z) => { spot.set(x, y, z).project(stage.camera); return [(spot.x + 1) / 2 * innerWidth, (1 - spot.y) / 2 * innerHeight]; }, point = () => {
    const p = game.powers, f = p?.finger, c = p?.charge; if (c && p.gripped && c.power !== 'time' && c.h > 1.2) { controls?.point(glass(c.x, c.g + 0.05, c.z)); return; }
    if (!f || f.led || p.on?.button || (p.on && !p.on.M.steer)) { controls?.point(null); return; } const a = p.on ? null : p.target, live = a?.what && !['house', 'tree'].includes(a.what.kind); if (live) controls.point(glass(a.what.of?.x ?? a.x, a.y, a.what.of?.z ?? a.z), true); else controls?.point(p.spot, !!a?.what);
  };
  const go = () => { pacer.governor.reset();  game.valley.update(0, true); game.send(); pacer.start(); };
  const panel = new Panel({ test, pacer, keepAwake, resume: go });
  const change = async (id) => {
    const veil = $('veil'); veil.firstElementChild.textContent = `Travelling to ${MAPS.find((m) => m.id === id).name.toLowerCase()}`; veil.hidden = false; $('hands').hidden = true; pacer.stop(); finer.end(); await stage.gpuDone();
    game.leave(); prefs.map = id; savePrefs(); await game.enter(id); stage.drawFrame({ dt: 0 }); await stage.gpuDone(); go(); refine(); veil.hidden = true; $('hands').hidden = false;
  };
  // Somewhere else on this map: before the gate of a town, or home.
  const travel = async (q) => { const veil = $('veil'), w = game.walker, g = q.gates?.[0]; veil.firstElementChild.textContent = `Travelling to ${q.name}`; veil.hidden = false; $('hands').hidden = true; pacer.stop(); game.powers.calmDown(); await stage.gpuDone(); if (g) { const far = q.r + 40, x = q.x + Math.sin(g[2]) * far, z = q.z + Math.cos(g[2]) * far; await w.travel(x, z, g[2]); } else { const h = game.valley.home; await w.travel(h.x, h.z, h.yaw ?? 0); } stage.cut(); stage.drawFrame({ dt: 0 }); await stage.gpuDone(); go(); veil.hidden = true; $('hands').hidden = false; };
  const settings = new Settings({
    finer, refine, fps: (n) => { pacer.fps = n; },
    places: () => game.valley.V.layout.hamlets.filter((q) => q.kind), travel,
    current: () => game.map.id, change, hourNow: () => game.valley.hours.time, hour: (t) => { prefs.hour = t; savePrefs(); game.valley.hours.set(t); }, sound: (v) => { game.sound.volume = v; }, buzz: (on) => { game.sound.buzz = on; }, pause: (on) => { thumbs.enabled = !on; $('hands').hidden = on; }, test: () => { thumbs.enabled = true; panel.open(); },
  });
  controls = thumbs.controls = new Controls($('hands'), $('card'), $('mark'), { powers: () => (panel.busy ? null : game.powers), settings: () => settings.open(), buzz: (ms) => game.sound.shake(ms) });
  thumbs.cast = Object.fromEntries(Object.entries({ tap: 'cast', touch: 'touch', sign: 'sign', steer: 'steer', leave: 'leave', also: 'also' }).map(([k, f]) => [k, (...a) => { if (!panel.busy) game.powers?.[f](...a); }]));

  // Out of picture memory, or the chip was taken away: start over with less.
  stage.device?.lost.then(({ reason }) => {
    if (reason === 'destroyed') return; pacer.stop(); finer.spilled(); prefs.rung = Math.max(0, (prefs.rung ?? governor.rung) - 3); savePrefs(); const veil = $('veil'); veil.hidden = false; let times = 0; try { times = +sessionStorage.getItem('magus-spills') || 0; sessionStorage.setItem('magus-spills', times + 1); } catch { /* storage may be off */ }
    veil.firstElementChild.textContent = times < 3 ? 'Too much for the phone at once. Starting again with a little less.' : 'The phone keeps running out of picture memory. Close other apps and open this page again.'; if (times < 3) setTimeout(() => location.reload(), 1800);
  });

  stage.drawFrame({ dt: 0 });
  await stage.gpuDone();
  pacer.start(); if (!globalThis.__testTimes?.plain) refine();

  $('start-note').remove();
  $('gate').hidden = false; $('bars').hidden = !barred();
  $('enter').onclick = async () => { game.sound.start(); await goFullScreen(); entered = true; document.body.classList.add('entered'); $('start').remove(); $('hands').hidden = false; };
  globalThis.__magus = { game, point, get valley() { return game.valley; }, get walker() { return game.walker; }, stage, test, panel, pacer, finer, refine, detail, RUNGS, settings, change, thumbs, controls, get powers() { return game.powers; } };
  globalThis.__magusReady?.();
}

boot().catch((e) => {
  console.error(e);
  $('start-note').textContent = `This browser could not start the picture: ${e?.message ?? e}`;
});
