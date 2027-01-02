import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three/webgpu';
import { Powers } from '../../powers/powers.js';
import { Horde } from '../../people/horde.js';
import { enabled, MagusPhysics } from '../engine.js';

// Real spell methods, with a small deterministic patch of ground instead of
// streaming a kingdom and creating a renderer in the test runner.
const noop = () => {};
function scene(snow = 0) {
  const paint = [];
  const land = {
    height: () => 0, winter: () => snow, ox: 0, oz: 0,
    atlas: { water(x, z, w) { w.d = 10000; return w; } },
  };
  const map = {
    land, ground: land, stream: { surface: () => null, drop: noop },
    places: { homes: [], cliffs: [] }, trees: { plants: [], close: [] },
    stones: { cells: new Map() }, wind: { paint: (...a) => paint.push(a), gust: noop },
    bits: { toss: noop },
  };
  const p = map.powers = Object.assign(Object.create(Powers.prototype), {
    show: { shine: noop, bolt: noop, crystal: noop }, stage: {},
    me: { pos: new Vector3(0, 0, 6), jolt: noop }, map, flash: 0, flow: 1,
    frozen: [], blazes: [], timber: { fires: new Set(), douse: noop },
    ruin: { strike: noop }, t: 0, bodies: { things: [] }, roll: noop,
  });
  const physics = p.physics = new MagusPhysics(p);
  return { p, physics, f: physics.field, map, paint };
}
const steps = (physics, n) => { for (let i = 0; i < n; i++) physics.update(0.1); };
const total = a => a.reduce((s, x) => s + x, 0);

test('explicit kingdom opt-in and zero terrain reads on idle frames', () => {
  const kingdom = { V: { atlas: { biomes: {} } } };
  assert.equal(enabled(kingdom, '?map=kingdom'), false);
  assert.equal(enabled({}, '?physics=magus'), false);
  assert.equal(enabled(kingdom, '?map=kingdom&physics=magus'), true);
  const { physics, map, f } = scene();
  map.land.height = () => assert.fail('sampled idle terrain');
  steps(physics, 20);
  assert.equal(f.ready, false);
});

test('water burst, frost, lightning, a fresh freeze and reset use the same ground', () => {
  const { p, physics, f, map } = scene();
  p.burst(0, 0, 0, 1, 0, {});
  assert.ok(p.wet(0, 0) > 0.18);
  assert.equal(p.footing(0, 0), null);
  const o = { x: 0, z: 0 };
  p.chill(o);
  o.f.r = 4;
  physics.update(0.1);
  const iced = () => Horde.prototype.iced.call({ map }, o);
  assert.ok(p.footing(0, 0) > 0.19);
  assert.equal(p.pace(0, 0), 0);
  assert.equal(iced(), true);
  assert.equal(p.course(0, 0), false);
  p.strike({ x: 0, y: 0, z: 0 });
  assert.equal(physics.charge.active, true);
  assert.equal(p.footing(0, 0), null);
  assert.equal(p.pace(0, 0), 1);
  assert.equal(iced(), false);
  physics.update(0.1);
  assert.ok(f.water[f.index(0, 0)] > 0);
  p.chill(o);
  assert.equal(iced(), true);
  assert.equal(physics.conductor(0, 0), null);
  p.frozen.length = 0;
  physics.reset();
  assert.equal(p.wet(0, 0), null);
  assert.equal(physics.charge.active, false);
  assert.equal(f.count, 0);
});

test('a 9 mm winter film freezes completely and deep ice in autumn finishes thawing', () => {
  const cold = scene(1), mild = scene();
  cold.physics.pour(0, 0, 0.9, 0.009);
  steps(cold.physics, 10);
  assert.ok(cold.p.footing(0, 0) > 0);
  assert.equal(cold.f.water[cold.f.index(0, 0)], 0);
  mild.physics.pour(0, 0, 0.9, 0.55);
  mild.physics.chill(0, 0, 1);
  steps(mild.physics, 360);
  assert.equal(total(mild.f.ice), 0);
  assert.ok(Math.abs(total(mild.f.water) - 0.55) < 0.00001);
  assert.equal(mild.physics.active, 0);
});

test('river thaw marks the ice and stale atlas levels cannot create a new stream', () => {
  const { physics, map, p, paint } = scene();
  map.land.atlas.water = (x, z, w) => {
    if (x === 0) Object.assign(w, { d: 0, half: 3, level: 0.8 });
    else w.d = 10000;
    return w;
  };
  p.frozen.push({ x: 0, z: 0, r: 4, live: true });
  assert.ok(p.footing(0, 0) > 0.8);
  assert.equal(p.wet(5, 0), null);
  physics.strike(0, 0, 1);
  assert.equal(p.footing(0, 0), null);
  assert.equal(physics.conductor(0, 0), 0.8);
  assert.ok(paint.some(a => a[3].frost === -1));
  assert.equal(total(physics.field.water), 0);
});

test('wind, compression and a fire redistribute the same snow mass', () => {
  const { physics, f, p } = scene(1);
  physics.wake();
  const before = total(f.snow);
  physics.wind(0, 0, 1, 0, 1);
  assert.ok(f.snow[f.index(2, 0)] > f.snow[f.index(-2, 0)]);
  p.light = { x: 0, z: 0, level: 1, r: 4 };
  p.blazes.push({ x: 0, y: 1, z: 0 });
  steps(physics, 4);
  assert.ok(f.packing[f.index(0, 0)] > 0);
  assert.ok(total(f.water) > 0);
  assert.ok(Math.abs(total(f.water) + total(f.snow) + total(f.ice) - before) < 0.0001);
});

test('a ground cut follows kingdom coordinates and cannot bridge missing rays', () => {
  const { physics, f } = scene(1);
  f.land.ox = 128.25;
  f.land.oz = -64.5;
  physics.pour(0, 0, 6, 0.25);
  physics.chill(0, 0, 6);
  const ray = (i, x) => ({ i, p: { x: x + f.land.ox, z: f.land.oz } });
  physics.cut({ land: [ray(0, -3), ray(1, -1), ray(4, 2)] });
  assert.ok(physics.conductor(-2, 0) > 0);
  assert.ok(physics.conductor(2, 0) > 0);
  assert.equal(physics.conductor(0, 0), null);
  assert.equal(physics.conductor(-2, 2), null);
});

test('Stop freezes the surface clock and Rewind restores only its own disc', () => {
  const { physics, f, p } = scene();
  physics.pour(0, 0, 1, 0.2);
  physics.pour(8, 0, 1, 0.2);
  physics.charge.strike(0, 0);
  p.stopped = true;
  const before = f.water.slice();
  steps(physics, 8);
  assert.deepEqual(f.water, before);
  assert.equal(physics.charge.frame, 0);
  p.stopped = false;
  p.reeling = {};
  p.rolled = { x: 0, z: 0, r: 3 };
  physics.update(0.1);
  assert.equal(physics.charge.active, false);
  assert.equal(p.wet(0, 0), null);
  assert.ok(p.wet(8, 0) > 0.19);
});
