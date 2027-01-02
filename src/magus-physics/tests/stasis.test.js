import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bodies } from '../../powers/bodies.js';
import { Stasis } from '../stasis.js';

const tick = 1 / 60;
const near = (a, b, epsilon = 1e-4) => assert.ok(Math.abs(a - b) < epsilon, a + ' != ' + b);

async function scene(context, enabled = true) {
  const powers = { stopped: false, t: 0 };
  const map = {
    powers,
    ground: { height: () => 0, ox: 0, oz: 0 },
    places: { homes: [], cliffs: [] },
    trees: { plants: [] },
    stones: { cells: new Map() },
    stream: { surface: () => null },
  };
  const fields = { pace: () => 1, weight: () => 0 };
  const bodies = new Bodies(map, fields);
  if (enabled) bodies.stasis = new Stasis();
  await bodies.open();
  context.after(() => { if (bodies.world) bodies.close(); });
  const me = { x: 0, y: 0, z: 0 };
  const add = (opts = {}) => bodies.add({
    x: 3, y: 10, z: 0, shapes: [{ box: [0.3, 0.3, 0.3] }], drag: 0, ...opts,
  });
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      powers.t += tick;
      bodies.update(tick, me);
    }
  };
  return { bodies, fields, powers, add, step, me };
}

test('stopped debris stores kicks before and after its first step, then launches once', async t => {
  const { powers, bodies, add, step, me } = await scene(t);
  powers.stopped = true;
  const piece = add({ vx: 2, hit: () => assert.fail('false impact') });
  piece.age = 1;
  bodies.kick(piece, 6, 2, 0);
  step(20);
  bodies.kick(piece, -3, 0, 4);
  bodies.shift(25, -10);
  me.x -= 25;
  me.z += 10;
  step(50);
  assert.equal(piece.body.isFixed(), true);
  assert.equal(piece.moved, false);
  near(piece.body.translation().x, -22);
  near(piece.body.translation().z, 10);
  near(piece.body.translation().y, 10);
  powers.stopped = false;
  step(12);
  assert.equal(piece.body.isDynamic(), true);
  assert.equal(bodies.stasis.held.size, 0);
  near(piece.vx, 5);
  near(piece.vy, 2);
  near(piece.vz, 4);
  near(piece.x, -21);
  near(piece.z, 10.8);
});

test('frost and global stop overlap, thaw to local slow time without zero division', async t => {
  const { fields, powers, bodies, add, step } = await scene(t);
  const piece = add({ vx: 4 });
  piece.body.setAngvel({ x: 0, y: 2, z: 0 }, true);
  fields.pace = () => 0.25;
  step();
  near(piece.body.linvel().x, 1);
  const spin = piece.body.angvel().y;
  fields.pace = () => 0;
  step();
  const x = piece.x;
  powers.stopped = true;
  bodies.kick(piece, 2, 0, 0);
  step(10);
  powers.stopped = false;
  step(10);
  near(piece.x, x);
  fields.pace = () => 0.5;
  step();
  near(piece.vx, 6);
  near(piece.body.linvel().x, 3);
  near(piece.body.angvel().y, 2 * spin, 0.01);
  fields.pace = () => 1;
  step();
  near(piece.body.linvel().x, 6);
  for (let i = 0; i < 80; i++) {
    fields.pace = () => i % 2;
    step();
    for (const v of [piece.x, piece.y, piece.z, piece.vx, piece.vy, piece.vz]) assert.ok(Number.isFinite(v));
  }
  near(piece.vx, 6);
});

test('gravity can grab a suspended object and queue a throw in a new direction', async t => {
  const { powers, bodies, add, step } = await scene(t);
  const piece = add({ vx: 1 });
  powers.stopped = true;
  step();
  powers.held = { t: piece };
  piece.lift = 0;
  bodies.steer(piece, 0, 6, 0, 1);
  step(10);
  near(piece.y, 11);
  powers.held = null;
  piece.lift = 1;
  bodies.steer(piece, 0, 0, 32, 1);
  piece.hurled = powers.t + 3;
  bodies.steer(piece, 4, 0, 0, 0.25);
  step(200);
  near(piece.y, 11);
  near(piece.z, 0);
  powers.stopped = false;
  step();
  near(piece.vx, 1);
  near(piece.vz, 24);
  assert.ok(piece.hurled > powers.t + 2.9);
});

test('large opposing impulses cancel before launch limits are applied', async t => {
  const { powers, bodies, add, step } = await scene(t);
  const piece = add();
  powers.stopped = true;
  bodies.kick(piece, 10000, 0, 0);
  bodies.kick(piece, -10000, 60, 80);
  step(3);
  powers.stopped = false;
  step();
  near(piece.vx, 0);
  near(piece.vy, 25.2);
  near(piece.vz, 33.6);
});

test('remove, travel and scene teardown discard stored momentum', async t => {
  const { powers, bodies, add, step } = await scene(t);
  powers.stopped = true;
  const gone = add();
  const retained = add({ x: 5, vx: 8 });
  bodies.kick(gone, 3, 6, 9);
  bodies.kick(retained, 8, 0, 0);
  step();
  bodies.remove(gone);
  assert.equal(bodies.stasis.held.size, 1);
  bodies.stasis.reset();
  powers.stopped = false;
  step(6);
  near(retained.x, 5);
  assert.equal(retained.body.isDynamic(), true);
  powers.stopped = true;
  step();
  bodies.close();
  assert.equal(bodies.stasis.held.size, 0);
});

test('a full pool remains bounded and fixed against gravity, then falls on release', async t => {
  const { powers, fields, bodies, add, step } = await scene(t);
  powers.stopped = true;
  fields.weight = () => 1;
  for (let i = 0; i < 180; i++) add({ x: 1 + i % 18, z: Math.floor(i / 18) });
  step(120);
  assert.equal(bodies.stasis.held.size, 180);
  for (const p of bodies.things) near(p.body.translation().y, 10);
  powers.stopped = false;
  step(20);
  assert.equal(bodies.stasis.held.size, 0);
  for (const p of bodies.things) assert.ok(p.y < 10 && p.vy < 0);
});

test('without the optional engine, the original Rapier step remains active', async t => {
  const { powers, bodies, add, step } = await scene(t, false);
  powers.stopped = true;
  const piece = add({ vx: 3 });
  bodies.kick(piece, 3, 0, 0);
  step(10);
  near(piece.x, 4);
});

test('an ice-bound beam stays solid to an unfrozen projectile and can wake after thaw', async t => {
  const { fields, add, step, bodies } = await scene(t);
  fields.pace = x => x > 4.8 ? 0 : 1;
  const beam = add({ x: 5 });
  beam.body.sleep();
  beam.still = 5;
  const projectile = add({ x: 3, vx: 6 });
  step(25);
  near(beam.body.translation().x, 5);
  assert.ok(projectile.x < 4.5 && projectile.vx < 1);
  bodies.kick(beam, 6, 0, 0);
  assert.equal(beam.still, 0);
  fields.pace = () => 1;
  step(5);
  assert.ok(beam.x > 5.45);
});
