// Stage 2: one corner of the autumn valley, laid out from painting 07.
import * as THREE from 'three/webgpu';
import { loadValley } from './load.js';
import { buildLight, useBake, day } from './light.js';
import { buildLand, buildStones } from './land.js';
import { buildTrees } from './trees.js';
import { buildTreeShadows } from './shadows.js';
import { buildGrass, buildFallen } from './grass.js';
import { buildWater } from './water.js';

export async function buildValley(stage) {
  const V = await loadValley(stage);
  useBake(V);
  const light = buildLight(stage, V.tex.sky);
  const land = buildLand(stage, V), stones = buildStones(stage, V, land), trees = buildTrees(stage, V), grass = buildGrass(stage, V, land), fallen = buildFallen(stage, V, land), water = buildWater(stage, V, land);
  light.casts(buildTreeShadows(stage, V, trees.plants));
  const [ex, ez, ey] = V.layout.eye;
  const home = { x: ex, z: ez, y: ey + 1.62, yaw: 0, pitch: -Math.atan(112 / 1475) };
  let lx = 1e9, lz = 0;
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  return {
    light, land, stones, trees, grass, fallen, water, home, V, haze: day.haze, day,
    update(dt, force = false) {
      const { camera } = stage, { x, z } = camera.position;
      water.time.value += dt; trees.eye.value.copy(camera.position);
      if (force || Math.hypot(x - lx, z - lz) > 1.5) { lx = x; lz = z; trees.pick(x, z); stones.pick(x, z); }
      e.setFromQuaternion(camera.quaternion);
      grass.field.fill(camera, e.y, e.x); fallen.field.fill(camera, e.y, e.x);
      light.follow(camera, force);
    },
  };
}
