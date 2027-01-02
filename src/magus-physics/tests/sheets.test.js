import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bodies } from '../../powers/bodies.js';
import { MagusPhysics } from '../engine.js';

const dt = 1 / 60, me = { x: 0, y: 0, z: 6 };
const total = a => a.reduce((s, x) => s + x, 0);
async function scene(context, winter = 1) {
  const land = { ox: 0, oz: 0, winter: () => winter, height: () => 0 };
  const sounds = [], splashes = [];
  const map = {
    land, ground: land, stream: { surface: () => null }, wind: { paint() {} },
    places: { homes: [], cliffs: [] }, trees: { plants: [] }, stones: { cells: new Map() },
    splash: (...args) => splashes.push(args),
  };
  const fields = { pace: () => 1, weight: () => 1 }, bodies = new Bodies(map, fields);
  const p = map.powers = {
    bodies, map, me: { pos: me }, stage: { sound: { play: s => sounds.push(s) } },
    flow: 1, pace: fields.pace, frozen: [], blazes: [], timber: { fires: new Set() },
  };
  await bodies.open();
  const physics = p.physics = new MagusPhysics(p), f = physics.wake();
  context.after(() => { physics.close(); bodies.close(); });
  function ball(opts = {}) {
    const r = opts.size ?? 0.15;
    return bodies.add({ x: 0, y: 1.2, z: 0, size: r, shapes: [{ ball: r }], drag: 0, bounce: 0, ...opts });
  }
  function run(n) {
    for (let k = 0; k < n; k++) {
      physics.update(dt);
      bodies.update(dt, me);
      bodies.impacts.update(dt);
    }
  }
  return { bodies, physics, f, p, map, ball, run, sounds, splashes };
}

test('a light prop rests on winter ice and slips quietly into the water after a cut', async ctx => {
  const { physics, bodies, ball, run, sounds, splashes } = await scene(ctx);
  physics.pour(0, 0, 3, 0.35);
  physics.chill(0, 0, 3);
  const light = ball({ density: 250 });
  run(70);
  assert.ok(Math.abs(light.y - 0.5) < 0.02, String(light.y));
  assert.equal(sounds.length, 0);
  assert.ok(bodies.sheets.live.size > 0);
  physics.cut({ land: [{ i: 0, p: { x: 0, z: 0 } }] });
  run(50);
  assert.ok(light.y < 0.2);
  // A resting body starts in contact with the surface, with no impact speed.
  assert.equal(splashes.length, 0);
  assert.equal(physics.frozen(0, 0), false);
});

test('a fast entry makes one splash and conserves water through the following frames', async ctx => {
  const { ball, run, f, splashes } = await scene(ctx, 0);
  f.water.fill(0.48);
  const before = total(f.water);
  ball({ vy: -3, stuff: 3 });
  run(45);
  assert.equal(splashes.length, 1);
  assert.ok(Math.abs(total(f.water) - before) < 0.00001);
});

test('the same falling rock punches through a thin sheet but rests on thick ice', async ctx => {
  for (const depth of [0.13, 0.49]) {
    const { physics, ball, run, f, sounds } = await scene(ctx);
    physics.pour(0, 0, 4, depth);
    physics.chill(0, 0, 4);
    const before = total(f.water) + total(f.ice);
    const rock = ball({ size: 0.22, density: 2100, stuff: 3, y: 1.3 });
    run(50);
    assert.equal(physics.frozen(0, 0), depth > 0.2);
    assert.equal(sounds.length, depth > 0.2 ? 0 : 1);
    assert.ok(Math.abs(rock.y - (depth > 0.2 ? depth + 0.22 : 0.22)) < 0.03, String(rock.y));
    assert.ok(Math.abs(total(f.water) + total(f.ice) - before) < 0.00001);
    assert.equal(physics.frozen(1, 0), true);
  }
});

test('buoyancy lifts wood while rock settles, without replacing native stream currents', async ctx => {
  const { ball, run, f, map } = await scene(ctx, 0);
  f.water.fill(0.55);
  const wood = ball({ x: -1, y: 0.2, floats: true }), rock = ball({ x: 1, y: 0.2, stuff: 3 });
  run(80);
  assert.ok(wood.y > 0.39 && wood.y < 0.71, String(wood.y));
  assert.ok(rock.y < 0.2, String(rock.y));
  map.stream.surface = () => 0.7;
  map.stream.current = () => [3, 0];
  run(3);
  assert.ok(wood.vx > 0.1);
});

test('a splash moves water without crossing a sealed edge or changing total volume', async ctx => {
  const { bodies, f } = await scene(ctx, 0);
  const i = f.index(0, 0);
  f.water[i] = 0.4;
  f.sealed[i + 1] = 1;
  f.ice[i - 1] = 0.2;
  bodies.sheets.displace(i, 0.08);
  assert.ok(f.water[i + f.width] > 0);
  assert.equal(f.water[i + 1], 0);
  assert.equal(f.water[i - 1], 0);
  assert.ok(Math.abs(total(f.water) - 0.4) < 1e-6);
});

test('the collider budget is bounded and resets on travel, removal and restart', async ctx => {
  const { physics, bodies, ball, f } = await scene(ctx);
  f.ice.fill(0.24);
  const { sheets } = bodies;
  for (let i = 0; i < 100; i++) ball({ x: (i % 10) * 3, z: Math.floor(i / 10) * 3 });
  sheets.prepare(dt);
  assert.equal(sheets.live.size, 128);
  const old = Array.from(sheets.live.values());
  f.center(120, 0);
  sheets.prepare(dt);
  assert.equal(sheets.live.size, 0);
  assert.ok(old.every(a => !a.collider.isValid()));
  f.center(0, 0);
  f.ice.fill(0.24);
  sheets.prepare(dt);
  assert.ok(sheets.live.size > 0);
  for (const t of [...bodies.things]) bodies.remove(t);
  sheets.prepare(dt);
  assert.equal(sheets.live.size, 0);
  ball();
  sheets.prepare(dt);
  assert.ok(sheets.live.size > 0);
  physics.reset();
  assert.equal(sheets.live.size, 0);
});

test('a resting prop cannot keep the ice under it frozen in warm country', async ctx => {
  const { ball, run, f, physics } = await scene(ctx, 0);
  physics.pour(0, 0, 2, 0.14);
  physics.chill(0, 0, 2);
  const t = ball({ y: 0.29, density: 450 });
  run(60 * 9);
  assert.equal(total(f.ice), 0);
  assert.ok(t.y < 0.2);
});

test('a fast gravity throw does not tunnel through a thin sheet', async ctx => {
  for (const y of [0.67, 0.8, 0.95, 1.1, 1.15, 1.45]) {
    const { ball, run, physics, sounds } = await scene(ctx);
    physics.pour(0, 0, 3, 0.18);
    physics.chill(0, 0, 3);
    ball({ size: 0.1, vy: -38, y, density: 2100, stuff: 3 });
    run(12);
    assert.equal(physics.frozen(0, 0), false);
    assert.equal(sounds.length, 1);
  }
});

test('a full debris pool survives repeated freeze, release, impact and reset cycles', async ctx => {
  const { physics, bodies, p, f, ball, run } = await scene(ctx);
  run(55);
  const base = bodies.world.colliders.len();
  for (let pass = 0; pass < 3; pass++) {
    physics.pour(0, 0, 12, 0.3);
    physics.chill(0, 0, 12);
    for (let i = 0; i < 180; i++) {
      ball({ x: i % 15 - 7, z: Math.floor(i / 15) - 6, y: 1.5 + i % 3, size: 0.18,
        density: i % 2 ? 200 : 2000, floats: !!(i % 2) });
    }
    p.stopped = true;
    run(4);
    for (const t of bodies.things) bodies.kick(t, 0.25, -3, 0);
    assert.equal(bodies.stasis.held.size, 180);
    p.stopped = false;
    run(55);
    assert.equal(bodies.stasis.held.size, 0);
    assert.ok(bodies.sheets.live.size <= 128);
    for (const t of [...bodies.things]) {
      assert.ok([t.x, t.y, t.z, t.vx, t.vy, t.vz].every(Number.isFinite));
      bodies.remove(t);
    }
    assert.ok(f.ice.every(x => x >= 0) && f.water.every(x => x >= 0));
    physics.reset();
    assert.equal(bodies.world.colliders.len(), base);
    assert.equal(bodies.impacts.pending.size, 0);
  }
});
