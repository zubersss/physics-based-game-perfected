// One map, brought together: the ground that slides along under you, what
// grows and stands on it, its water and its light.
import * as THREE from 'three/webgpu';
import { loadMap } from './load.js';
import { buildLight, useGround, day, flicker, lens } from './light.js';
import { Ground } from './window.js';
import { buildLand, buildStones } from './land.js';
import { buildTrees } from './trees.js';
import { buildTreeShadows } from './shadows.js';
import { buildGrass, buildFallen } from './grass.js';
import { buildWater } from './water.js';
import { buildPlaces } from './places.js';
import { Hours } from './hours.js';
import { Solids } from './solids.js';

const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ');

export async function buildValley(stage, dir = 'maps/autumn/') {
  const V = await loadMap(stage, dir), before = new Set(stage.scene.children);
  const ground = new Ground(stage, V); useGround(ground.maps);
  const hours = new Hours(stage, V, ground), light = buildLight(stage, V.tex.sky); hours.light = light; hours.set('day');
  const land = buildLand(stage, V, ground), stones = buildStones(stage, V, ground), trees = buildTrees(stage, V, ground), grass = buildGrass(stage, V, land), fallen = buildFallen(stage, V, land), water = buildWater(stage, V, ground), places = buildPlaces(stage, V, ground);
  light.casts(buildTreeShadows(stage, V, trees));
  const [ex, ez, ey] = V.layout.eye, home = { x: ex, z: ez, y: ey + 1.62, yaw: 0, pitch: -Math.atan(112 / 1475) };
  ground.on('shift', (dx, dz) => { grass.field.shift(dx, dz); fallen.field.shift(dx, dz); water.shift(dx, dz); light.shift(dx, dz); places.shift(); it.solids.shift(dx, dz); for (const f of it.onShift) f(dx, dz); });
  ground.on('tile', (t) => { const { x, z } = stage.camera.position; if (Math.abs(t.x + 64 - x) < 150 && Math.abs(t.z + 64 - z) < 150) { grass.field.forget(); fallen.field.forget(); } });
  let lx = 1e9, lz = 0;
  const it = {
    light, frustum: fr, land, stones, trees, grass, fallen, water, places, home, V, ground, hours, day, haze: day.haze, onShift: new Set(),
    // A place on the map, in the scene's metres, and back.
    here: (wx, wz) => ({ x: wx - ground.ox, z: wz - ground.oz }), where: (p) => ({ x: p.x + ground.ox, z: p.z + ground.oz }),
    update(dt, force = false) {
      const { camera } = stage, fresh = ground.update(camera, dt), { x, z } = camera.position, moved = force || fresh || stones.stale || Math.hypot(x - lx, z - lz) > 1.5;
      water.time.value += dt; flicker.value = (flicker.value + 1) % 64;
      if (moved) { lx = x; lz = z; trees.pick(x, z); stones.pick(x, z); places.pick(x, z); water.pick(x, z, force); it.solids.gather(x, z); }
      camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); e.setFromQuaternion(camera.quaternion);
      land.show(camera); water.show(camera, fr); trees.show(camera, fr, e.y, e.x); places.show(camera, fr);
      grass.field.fill(camera, e.y, e.x); fallen.field.fill(camera, e.y, e.x);
      hours.update(dt); light.follow(camera, force || fresh || hours.moved); hours.moved = false;
    },
    // Resolves when the ground and the stones around the player are all there.
    async ready() { const { x, z } = stage.camera.position; ground.want(x, z); for (let i = 0; i < 900; i++) { it.update(0, i === 0); if (!ground.asked.size && !ground.arrived.length && !stones.busy) break; await new Promise((r) => setTimeout(r, 12)); } ground.settle(stage.camera.position.x, stage.camera.position.z, 1); it.update(0, true); },
    // Puts the player somewhere else on the map.
    async travel(wx, wz, yaw = null) { const p = it.here(wx, wz), c = stage.camera; c.position.x = p.x; c.position.z = p.z; if (yaw !== null) c.rotation.set(0, yaw, 0, 'YXZ'); ground.update(c, 0); await it.ready(); c.position.y = land.height(c.position.x, c.position.z) + 1.62; it.update(0, true); },
    // Lets go of everything this map holds, so another can be loaded in its place.
    close() {
      ground.close(); light.close(); for (const t of [places.pieces.mids, places.pieces.now, places.pieces.before]) t.dispose(); water.mirror.dispose?.();
      for (const o of [...stage.scene.children]) if (!before.has(o)) { o.traverse((q) => { q.geometry?.dispose(); for (const m of [q.material ?? []].flat()) m.dispose(); }); stage.scene.remove(o); }
      stage.scene.backgroundNode = stage.scene.fogNode = null; V.dispose(); stage.dropPipelines();
    },
  };
  it.solids = new Solids(it); lens.origin.value.set(0, 0); await ground.open(ex, ez);
  return it;
}
