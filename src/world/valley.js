// One map, brought together: the ground that slides along under you, what
// grows and stands on it, its water and its light.
import * as THREE from 'three/webgpu';
import { loadMap } from './load.js';
import { buildLight, useGround, useCountry, day, flicker, sway, lens, keen, onMap } from './light.js';
import { Ground } from './window.js';
import { buildLand, buildStones } from './land.js';
import { buildTrees } from './trees.js';
import { readWoodland, shelf } from './woodland.js';
import { readDressing, buildDressing } from './dressing.js';
import { readFarms, buildFarms } from './farms.js';
import { buildFrostAir } from './frostair.js';
import { buildPallAir } from './pallair.js';
import { buildTreeShadows } from './shadows.js';
import { buildGrass, buildFallen } from './grass.js';
import { sowing } from './scatter.js';
import { buildWater } from './water.js';
import { buildPlaces } from './places.js';
import { Hours } from './hours.js';
import { Winter } from './winter.js';
import { Pall, readBare } from './pall.js';
import { Hearths } from './hearths.js';
import { Solids } from './solids.js';
import { Earth } from '../cut/earth.js';
import { Wind } from '../sim/wind.js';
import { Stream } from '../sim/stream.js';
import { Bits, KIND } from '../sim/bits.js';
import { detail } from '../engine/detail.js';
import { bend } from './bend.js';

const seen = new THREE.Sphere(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ');
// What is in view when the land is bent is judged by where it appears.
fr.intersectsSphere = function (ball) { if (!bend.on) return THREE.Frustum.prototype.intersectsSphere.call(this, ball); bend.warp(seen.center.copy(ball.center)); seen.radius = ball.radius * 1.25; return THREE.Frustum.prototype.intersectsSphere.call(this, seen); };

export async function buildValley(stage, { dir = 'maps/autumn/', kit, sheets } = {}) {
  const V = await loadMap(stage, dir, { kit, sheets }), before = new Set(stage.scene.children);
  const cold = V.layout.inset ? V.winter = shelf(stage) : null, country = cold ? (await Promise.all([Winter.open(stage, V), readWoodland(stage, V, cold), readDressing(stage, V, cold), readFarms(V, cold)]))[0] : null; cold?.done(); useCountry(country); stage.country = V.country = country; stage.dropPipelines();
  if (country && V.layout.biomes) { country.pall = new Pall(); V.tex.bare = await readBare(`${dir}bare.webp`); }
  const ground = new Ground(stage, V); country?.pall?.use(ground.maps, onMap); useGround(ground.maps, V.tex.sky, V.tex.ground_c);
  const wind = new Wind(stage, ground), stream = new Stream(stage, ground, wind);
  const hours = new Hours(stage, V, ground), light = buildLight(stage, V.tex.sky); hours.light = light; hours.country = country; hours.set('day');
  const land = buildLand(stage, V, ground), stones = buildStones(stage, V, ground), trees = buildTrees(stage, V, ground, wind), grass = buildGrass(stage, V, land, wind, ground), fallen = buildFallen(stage, V, land, wind, ground), water = buildWater(stage, V, ground, wind, stream), places = buildPlaces(stage, V, ground), bits = new Bits(stage, V, wind, stream), hearths = new Hearths(stage, places);
  light.casts(buildTreeShadows(stage, V, trees));
  const dressing = cold ? buildDressing(stage, V, ground, wind, trees.woodland.pixel) : null, frostAir = cold ? buildFrostAir(stage, V, ground, wind) : null, pallAir = country?.pall ? buildPallAir(stage, V, ground, wind) : null, farms = V.winter?.farms ? buildFarms(stage, V, ground) : null; hearths.own(V, ground, country);
  const [ex, ez, ey] = V.layout.eye, home = { x: ex, z: ez, y: ey + 1.62, yaw: 0, pitch: -Math.atan(112 / 1475) };
  ground.on('shift', (dx, dz) => { bend.move(dx, dz); grass.field.shift(dx, dz); fallen.field.shift(dx, dz); water.shift(dx, dz); light.shift(dx, dz); places.shift(); it.solids.shift(dx, dz); wind.shift(dx, dz); stream.shift(dx, dz); bits.shift(dx, dz); for (const f of it.onShift) f(dx, dz); });
  ground.on('tile', (t) => { const { x, z } = stage.camera.position; if (Math.abs(t.x + 64 - x) < 200 && Math.abs(t.z + 64 - z) < 200) { grass.field.again(); fallen.field.again(); } });
  let lx = 1e9, lz = 0, tick = 0, calm = 0, swing = 0; const looked = new THREE.Quaternion(), from = new THREE.Vector3(); const air = [0, 0, 0], spot = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  const looks = {
    trees: (x, z) => trees.pick(x, z), places: (x, z) => places.pick(x, z), stones: (x, z) => stones.pick(x, z), solids: (x, z) => it.solids.gather(x, z), water: (x, z, all, force) => water.pick(x, z, force),
    ...(dressing ? { dressing: (x, z) => dressing.pick(x, z) } : {}),
    stream: (x, z, all) => stream.pick(x, z, stones, !!all), bits: (x, z, all) => { if (all || (tick++ & 3) === 0) bits.pick(trees.close, water.reaches); },
  }, todo = new Set(); let leapt = false, whole = false;
  const it = {
    light, frustum: fr, land, stones, dressing, farms, trees, grass, fallen, water, places, wind, stream, bits, home, V, ground, hours, day, flicker, haze: day.haze, onShift: new Set(),
    // A place on the map, in the scene's metres, and back.
    here: (wx, wz) => ({ x: wx - ground.ox, z: wz - ground.oz }), where: (p) => ({ x: p.x + ground.ox, z: p.z + ground.oz }),
    changed: false, shade: false,               // trees have broken; the shade is out of date
    flow: 1,                                    // how fast time runs for everything but you
    update(dt, force = false) {
      const { camera } = stage, fresh = ground.update(camera, dt), { x, z } = camera.position, moved = force || fresh || stones.stale || Math.hypot(x - lx, z - lz) > 1.5;
      flicker.value = (flicker.value + 1) % 64;
      // What has to be looked through again after a few steps, one thing a
      // frame. After a leap what the eye sees comes first; trees that broke
      // in this frame are listed at once, however many they were.
      if (moved) { lx = x; lz = z; for (const k in looks) todo.add(k); } whole ||= fresh;
      if (force) { for (const k in looks) looks[k](x, z, true, true); todo.clear(); whole = false; } else {
        if (it.changed) { looks.trees(x, z); todo.delete('trees'); todo.add('solids'); }
        if (leapt) for (const k of ['trees', 'places', 'solids']) { looks[k](x, z); todo.delete(k); } else for (const k of todo) { todo.delete(k); looks[k](x, z, whole); break; } if (!todo.size) whole = false;
        if (!moved && !todo.size && !leapt) places.ahead(x, z);
      }
      leapt = false; it.shade ||= it.changed; it.changed = false;
      camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); e.setFromQuaternion(camera.quaternion);
      it.sway = trees.blow(dt * it.flow); land.show(camera); water.show(camera, fr); trees.show(camera, fr, e.y, e.x); places.show(camera, fr); dressing?.show(fr); farms?.show(camera, fr, dt * it.flow); frostAir?.update(dt * it.flow, camera); pallAir?.update(dt * it.flow, camera);
      // While the screen is covered there is time for all of it, also behind the player.
      sowing.until = performance.now() + (force ? 2500 : 5); for (const f of [grass.field, fallen.field]) { if (force) f.again(); f.fill(camera, e.y, e.x); if (force) f.round(x, z); }
      const way = 2 * Math.acos(Math.min(1, Math.abs(camera.quaternion.dot(looked)))) + Math.hypot(x - from.x, z - from.z) * 0.06; looked.copy(camera.quaternion); from.set(x, 0, z);      // how fast the view goes by
      swing += (Math.min(1, Math.max(0, way * (1 / 30) / Math.max(dt, 1 / 120) - 0.002) / 0.03) - swing) * (1 - Math.exp(-dt * 12)); keen.value = Math.max(-0.5, Math.min(0.5, Math.log2(stage.renderScale / 0.65))) + swing * 0.7;
      if (country) { const w = land.winter(x, z); hours.enter(w, land.pall(x, z)); bits.frost.value = w; bits.cold = land.winter; } hours.update(dt); hearths.update(dt, camera.position); light.follow(camera, force || fresh || hours.moved || it.shade); it.shade = hours.moved = false;
    },
    // What bodies bump into has changed.
    set late(v) { if (v) todo.add('solids'); },
    // Runs the live air, grass, water and flying bits on the graphics chip.
    simulate(dt) {
      dt *= it.flow;
      wind.at(lens.eye.value.x, lens.eye.value.z, air); const v = Math.hypot(air[0], air[2]); sway.value.x += dt * (1.2 + v * 0.5); sway.value.y += (0.012 + v * 0.008 - sway.value.y) * Math.min(1, dt * 3);
      // Falling water throws up spray and mist.
      for (const f of water.falls) if (Math.random() < dt * 9) { const a = (Math.random() - 0.5) * 1.6 * f[3], b = (Math.random() - 0.5) * 1.6 * f[3]; bits.toss(KIND.mist, 2, { x: f[0] + a, y: f[1] - 0.1, z: f[2] + b, spread: 0.9, vy: 0.7, wild: 0.5, life: 2.6 }); bits.toss(KIND.spray, 9, { x: f[0] + b, y: f[1], z: f[2] + a, spread: 0.6, vy: 1.7, wild: 1.1, life: 0.7 }); }
      wind.update(dt); stream.update(); const wet = stream.wet && water.distance < 44, run = bits.update(dt), fields = wet ? [...wind.fields, stream.waves] : wind.fields;
      if (stage.webgpu) stage.renderer.compute([...fields.flatMap((f) => f.steps), ...run]); else { for (const f of fields) f.draw(); stage.renderer.compute(run); }
    },
    // What there is to hear around the ear.
    listen(sound, camera, yaw) {
      sound.hear(camera, yaw); const { x, z } = camera.position; wind.at(x, z, air); const v = Math.hypot(air[0], air[2]) + Math.abs(air[1]); calm += (Math.min(v, calm + 6) - calm) * 0.2; let b = 99, at = null, f = 99, fat = null;
      for (const r of water.reaches) { const d = Math.max(0, Math.hypot(r[0] - x, r[2] - z) - r[3]); if (d < b) { b = d; at = spot[0]; at.x = r[0]; at.y = r[1]; at.z = r[2]; } } for (const r of water.falls) { const d = Math.hypot(r[0] - x, r[2] - z); if (d < f) { f = d; fat = spot[1]; fat.x = r[0]; fat.y = r[1]; fat.z = r[2]; } }
      sound.air({ wind: calm, brook: b, brookAt: at, fall: f, fallAt: fat, rain: wind.rain.value });
    },
    // Resolves when the ground and the stones around the player are all there.
    async ready() { const { x, z } = stage.camera.position; ground.want(x, z); for (let i = 0; i < 900; i++) { it.update(0, i === 0); if (!ground.asked.size && !ground.arrived.length && !stones.busy && !grass.field.late && !fallen.field.late) break; await new Promise((r) => setTimeout(r, 12)); } ground.settle(stage.camera.position.x, stage.camera.position.z, 1); it.update(0, true); },
    // Puts the player somewhere else on the map.
    async travel(wx, wz, yaw = null) { const p = it.here(wx, wz), c = stage.camera; c.position.x = p.x; c.position.z = p.z; if (yaw !== null) c.rotation.set(0, yaw, 0, 'YXZ'); ground.update(c, 0); await it.ready(); c.position.y = land.height(c.position.x, c.position.z) + 1.62; it.update(0, true); },
    // The same between two pictures, onto ground made ready with `ground.ahead`.
    hop(wx, wz) {
      const p = it.here(wx, wz), c = stage.camera.position; c.x = p.x; c.z = p.z; ground.update(stage.camera, 0); ground.hopped = true; const { x, z } = c, far = (t) => Math.hypot((t.i + 0.5) * 128 - ground.ox - x, (t.j + 0.5) * 128 - ground.oz - z);
      ground.arrived.sort((s, t) => far(s) - far(t)); let n = 0; while (ground.arrived.length && n++ < 5) ground.accept(ground.arrived.shift(), true); if (n) ground.box(); ground.settle(x, z, 1); lx = 1e9; leapt = true; grass.field.again(); fallen.field.again();
    },
    // Lets go of everything this map holds, so another can be loaded in its place.
    close() {
      it.unfit(); ground.close(); light.close(); for (const t of [places.pieces.mids, places.pieces.now, places.pieces.before]) t.dispose(); water.mirror.dispose?.(); wind.dispose(); stream.dispose(); bits.dispose();
      for (const o of [...stage.scene.children]) if (!before.has(o)) { o.traverse((q) => { q.geometry?.dispose(); for (const m of [q.material ?? []].flat()) m.dispose(); }); stage.scene.remove(o); }
      stage.scene.backgroundNode = stage.scene.fogNode = null; country?.close(); useCountry(null); stage.country = null; V.dispose(); stage.dropPipelines();
    },
  };
  const fit = (now) => { trees.fit(now); light.fit(now); water.fit(now); grass.field.fit(now.grass); fallen.field.fit(now.fallen); lx = 1e9; }; it.unfit = detail.on(fit); fit(detail.now);
  it.solids = new Solids(it); if (V.atlas.peaks) it.earth = new Earth(it, { mobile: matchMedia('(pointer: coarse)').matches });      // land that can be cut open
  lens.origin.value.set(0, 0); await ground.open(ex, ez);
  return it;
}
