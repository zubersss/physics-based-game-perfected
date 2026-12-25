import { Quaternion, Vector3 } from 'three/webgpu';
import { Stage, Pacer } from './engine/stage.js';
import { MAPS, START } from './maps.js';
import { buildValley } from './world/valley.js';
import { Thumbs } from './input/thumbs.js';
import { loadPeople } from './people/people.js';
import { Magus } from './people/magus.js';
import { Folk } from './people/folk.js';
import { Animals, loadAnimals } from './people/animals.js';
import { Settings, prefs, savePrefs } from './ui/settings.js';
import { Orb } from './ui/orb.js';
import { Powers } from './powers/powers.js';
import { Sound } from './engine/sound.js';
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
  let orb = null; const stage = await new Stage($('view')).init({ forceWebGL: location.hash === '#webgl' }), game = new Game(stage), thumbs = new Thumbs($('view'), $('stick'), $('orb'));
  await game.enter(prefs.map);
  const pacer = new Pacer(stage, (dt) => { game.step(dt, thumbs.read(dt)); point(); stage.drawFrame({ dt }); }), test = new SpeedTest(stage, game);
  const spot = new Vector3(), point = () => { const p = game.powers, f = p?.finger; if (!f || (p.on && !p.on.M.steer)) { orb?.point(null); return; } const a = p.on ? null : p.target, live = a?.what && !['house', 'tree'].includes(a.what.kind); if (live) { spot.set(a.what.of?.x ?? a.x, a.y, a.what.of?.z ?? a.z).project(stage.camera); orb.point([(spot.x + 1) / 2 * innerWidth, (1 - spot.y) / 2 * innerHeight], true); } else orb.point(p.spot, !!a?.what); };
  const go = () => { pacer.governor.reset(); game.valley.update(0, true); game.send(); pacer.start(); };
  const panel = new Panel({ test, pacer, keepAwake, resume: go });
  const change = async (id) => {
    const veil = $('veil'); veil.firstElementChild.textContent = `Travelling to ${MAPS.find((m) => m.id === id).name.toLowerCase()}`; veil.hidden = false; $('orb').hidden = true; pacer.stop(); await stage.gpuDone();
    game.leave(); prefs.map = id; savePrefs(); await game.enter(id); stage.drawFrame({ dt: 0 }); await stage.gpuDone(); go(); veil.hidden = true; $('orb').hidden = false;
  };
  const settings = new Settings({
    current: () => game.map.id, change, hourNow: () => game.valley.hours.time, hour: (t) => { prefs.hour = t; savePrefs(); game.valley.hours.set(t); }, sound: (v) => { game.sound.volume = v; }, buzz: (on) => { game.sound.buzz = on; }, pause: (on) => { thumbs.enabled = !on; $('orb').hidden = on; }, test: () => { thumbs.enabled = true; panel.open(); },
  });
  orb = thumbs.button = new Orb($('orb'), $('card'), $('help'), $('mark'), { choose: (id) => game.powers.choose(id), settings: () => settings.open() });
  thumbs.cast = Object.fromEntries(Object.entries({ tap: 'cast', touch: 'touch', sign: 'sign', steer: 'steer', leave: 'leave', also: 'also' }).map(([k, f]) => [k, (...a) => { if (!panel.busy) game.powers?.[f](...a); }]));

  stage.drawFrame({ dt: 0 });
  await stage.gpuDone();
  pacer.start();

  $('start-note').remove();
  $('gate').hidden = false; $('bars').hidden = !barred();
  $('enter').onclick = async () => { game.sound.start(); await goFullScreen(); entered = true; document.body.classList.add('entered'); $('start').remove(); $('orb').hidden = false; };
  globalThis.__magus = { game, point, get valley() { return game.valley; }, get walker() { return game.walker; }, stage, test, panel, pacer, settings, change, thumbs, orb, get powers() { return game.powers; } };
  globalThis.__magusReady?.();
}

boot().catch((e) => {
  console.error(e);
  $('start-note').textContent = `This browser could not start the picture: ${e?.message ?? e}`;
});
