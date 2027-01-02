import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three/webgpu';
import { Bodies } from '../../powers/bodies.js';
import { Ruin } from '../../powers/ruin.js';
import { Powers } from '../../powers/powers.js';
import { Impacts } from '../impacts.js';
import { Stasis } from '../stasis.js';
import { Field } from '../field.js';

const me = { x: -9, y: 0, z: -9 };

async function scene(context) {
  const falls = [], trees = [], homes = [];
  const fields = { pace: () => 1, weight: () => 0 };
  const map = {
    // A tiny house plan can be measured from its boxes without its visual mesh.
    V: { array: () => new Float32Array() },
    bits: { toss() {} },
    ground: { height: () => 0, ox: 0, oz: 0, uncover() {} },
    places: { homes, plans: [], cliffs: [], pieces: { take: () => 0, put() {} }, pick() {} },
    trees: { plants: trees },
    stones: { cells: new Map() },
    stream: { surface: () => null },
  };
  const bodies = new Bodies(map, fields);
  const stage = { camera: { position: me } };
  const powers = map.powers = {
    bodies, stopped: false, hurt: Powers.prototype.hurt, shock() {}, frighten() {},
    pace: fields.pace,
    timber: { fell(p, x, z) { falls.push([p, x, z]); p.gone = true; } },
    ruin: new Ruin(stage, map, bodies, fields)
  };
  bodies.impacts = new Impacts(powers);
  bodies.stasis = new Stasis();
  await bodies.open();
  context.after(() => bodies.close());

  function tree(opts = {}) {
    const p = { x: 0, z: 0, y: 0, t: { kind: 'maple', scale: 1 }, vx: 0, vz: 0, picture: true, ...opts };
    trees.push(p);
    return p;
  }
  function house(stuff = 0) {
    // A beam rests on a single pillar. Prying out #0 should release #1 via Ruin.weigh.
    const I = {
      size: [2, 2, 4],
      stuff: new Uint8Array([stuff, 0]),
      mid: new Float32Array([-0.85, 1.3, 0, -0.85, 2.7, 0]),
      half: new Float32Array([0.12, 1.3, 0.22, 0.12, 0.1, 1]),
    };
    const plan = map.places.plans.push(I) - 1;
    const h = { lx: 0, lz: 0, y: 0, I, plan, q: new Quaternion(), cos: 1, sin: 0, data: {} };
    homes.push(h);
    return h;
  }
  function throwBody(opts = {}) {
    return bodies.add({
      x: -1.8, y: 2, z: 0, vx: 9, drag: 0, bounce: 0,
      density: 620, stuff: 0, shapes: [{ ball: 0.35 }], ...opts,
    });
  }
  function step(n = 1, dt = 1 / 60) {
    for (let i = 0; i < n; i++) {
      bodies.update(dt, me);
      bodies.impacts.update(dt);
      powers.ruin.update(dt);
    }
  }
  return { powers, bodies, homes, tree, house, falls, throwBody, step };
}

test('a trunk transfers momentum to the correct tree, including multi-substep frames', async ctx => {
  const { falls, tree, throwBody, step } = await scene(ctx);
  const right = tree(), left = tree({ z: 3 });
  throwBody({ tree: {}, x: -0.51 });
  throwBody({ tree: {}, x: 0.51, vx: -9, z: 3 });
  step(6, 1 / 30);
  assert.equal(falls.length, 2);
  assert.ok(falls.some(([p, dx]) => p === right && dx > 0.99));
  assert.ok(falls.some(([p, dx]) => p === left && dx < -0.99));
});

test('misses, pressed contacts, held objects and same-tree collisions do not accumulate damage', async ctx => {
  const { powers, tree, throwBody, step, falls } = await scene(ctx);
  const targets = [0, 4, 8, 12].map(z => tree({ z }));
  throwBody({ z: 0.55 });
  throwBody({ z: 4, vx: 0.8, density: 2400 });
  powers.held = { t: throwBody({ z: 8 }) };
  throwBody({ tree: { of: targets[3] }, z: 12 });
  step(240);
  assert.equal(falls.length, 0);
  for (const target of targets) assert.equal(target.hurt, undefined);
});

test('source material, mass, lever arm, char and moisture change the outcome', async ctx => {
  const { tree, throwBody, step } = await scene(ctx);
  const targets = [{}, {}, {}, {}, { fire: 0.8 }, { wet: 1 }].map((opt, i) => tree({ ...opt, z: i * 3 }));
  for (const [i, opts] of [{}, { stuff: 2 }, { density: 1000 }, { y: 1 }, {}, {}].entries()) {
    throwBody({ z: i * 3, vx: 4.5, ...opts });
  }
  step(40);
  const [normal, straw, heavy, low, charred, soaked] = targets.map(target => target.hurt ?? 0);
  assert.ok(normal > straw && normal > low && normal > soaked);
  assert.ok(heavy > normal && charred > normal);
});

test('successive blows break a support and propagate into the existing collapse solver', async ctx => {
  const { powers, bodies, house, throwBody, step } = await scene(ctx);
  const h = house();
  function hit() {
    const ball = throwBody({ vx: 5, y: 1.3 });
    step(18);
    bodies.remove(ball);
  }
  hit();
  assert.ok(!h.broken);
  bodies.impacts.reset(); // rewind clears stored partial damage, preserves collider bindings
  hit();
  assert.ok(!h.broken);
  hit();
  const r = powers.ruin.live.get(h);
  assert.equal(r.gone[0], 1);
  assert.ok(r.things[0].vx > 0);
  step(45);
  assert.equal(r.gone[1], 1);
  assert.ok(h.down);
});

test('a rock pillar resists a blow which would release a wooden one', async ctx => {
  const { house, throwBody, step } = await scene(ctx);
  const h = house(3);
  throwBody({ vx: 7, y: 1.3 });
  step(45);
  assert.ok(!h.broken);
});

test('stopped time stores a directional strike until release and delivers it once', async ctx => {
  const { powers, bodies, tree, throwBody, step, falls } = await scene(ctx);
  tree();
  powers.stopped = true;
  const log = throwBody({ vx: 0, tree: {} });
  bodies.kick(log, 5, 0, 0);
  bodies.kick(log, 4, 0, 0);
  step(20);
  assert.equal(falls.length, 0);
  powers.stopped = false;
  step(90);
  assert.equal(falls.length, 1);
  assert.ok(falls[0][1] > 0.99);
});

test('the rotating tip of a falling tree can transfer force with no forward centre velocity', async ctx => {
  const { tree, throwBody, step } = await scene(ctx);
  const target = tree();
  const log = throwBody({ x: -1.2, y: 2, vx: 0, tree: {}, shapes: [{ rod: [1.6, 0.12] }] });
  log.body.setAngvel({ x: 0, y: 0, z: -7 }, true);
  step(18);
  assert.ok(target.hurt > 0);
  assert.ok(target.vx > 0);
});

test('no impact survives a rewind, and a held-up beam does not destroy its support at rest', async ctx => {
  const { powers, bodies, tree, throwBody, step } = await scene(ctx);
  powers.reeling = {};
  const first = tree(), base = tree({ z: 4 });
  throwBody({ x: -0.51 });
  step(6);
  powers.reeling = null;
  bodies.fields.weight = () => 6;
  throwBody({ x: 0, y: 4.6, z: 4, vx: 0, density: 2400, shapes: [{ box: [1, 0.2, 1] }] });
  step(180, 1 / 30);
  assert.equal(first.hurt, undefined);
  assert.equal(base.hurt, undefined);
});

test('fragment storms have a hard per-frame budget and never queue the excess into travel', async ctx => {
  const { bodies, falls, tree, throwBody, step } = await scene(ctx);
  for (let i = 0; i < 12; i++) {
    const z = i * 2;
    tree({ z });
    throwBody({ z, x: -0.51 });
  }
  step(1, 1 / 30);
  assert.equal(falls.length, 4);
  assert.equal(bodies.impacts.pending.size, 0);
  bodies.impacts.reset();
  bodies.impacts.update(1 / 30);
  assert.equal(falls.length, 4);
});

function bed() {
  const field = new Field({ ox: 0, oz: 0, height: () => 0, winter: () => 0 });
  field.center(0, 0);
  return field;
}

test('horizontal logs block a local channel, then lifting the log releases conserved water', async ctx => {
  const { bodies, throwBody } = await scene(ctx);
  const f = bed();
  const lay = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2);
  const t = throwBody({ tree: {}, x: 0, y: 0.23, vx: 0, shapes: [{ rod: [3, 0.2], q: lay }] });
  t.still = 0.3;
  // One side of a narrow channel slopes towards the beam.
  f.bed.fill(2);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) f.bed[f.index(x, z)] = 0;
  const from = f.index(2, -1), to = f.index(2, 1);
  f.water[from] = 0.25;
  bodies.impacts.obstacles(f);
  for (let x = -3; x <= 3; x++) assert.equal(f.sealed[f.index(x, 0)], 1);
  assert.equal(f.sealed[f.index(0, 1)], 0);
  for (let i = 0; i < 20; i++) f.step(0.1);
  assert.equal(f.water[to], 0);
  bodies.move(t, 0, 6, 0);
  bodies.world.propagateModifiedBodyPositionsToColliders();
  f.sealed.fill(0);
  bodies.impacts.obstacles(f);
  assert.ok(!f.sealed.some(Boolean));
  for (let i = 0; i < 20; i++) f.step(0.1);
  assert.ok(f.water[to] > 0);
  assert.ok(Math.abs(f.water.reduce((sum, n) => sum + n, 0) - 0.25) < 1e-6);
});

test('beam dams use the collider rotation and offset, with gaps above hollows', async ctx => {
  const { bodies, throwBody, powers } = await scene(ctx);
  const f = bed();
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  const beam = throwBody({ x: 0, y: 0.2, vx: 0, turn: q, shapes: [{ box: [4, 0.2, 0.1], at: [0, 0, 2] }] });
  beam.still = 1;
  f.ground[f.index(2, 0)] = -0.7;
  bodies.impacts.obstacles(f);
  assert.equal(f.sealed[f.index(0, 0)], 0);
  assert.equal(f.sealed[f.index(2, 0)], 0);
  assert.equal(f.sealed[f.index(2, -4)], 1);
  assert.equal(f.sealed[f.index(2, 4)], 1);
  powers.held = { t: beam };
  f.sealed.fill(0);
  bodies.impacts.obstacles(f);
  assert.ok(!f.sealed.some(Boolean));
});

test('new contacts bypass only legacy house and tree proximity damage', () => {
  const me = { y: 1 }, t = { x: 0, y: 1, z: 0, vx: 12, vy: 0, vz: 0, size: 0.5, mass: 200 };
  let shoves = 0, treeQueries = 0;
  const p = {
    t: 1, bodies: { impacts: {} },
    map: { places: { homes: [] } },
    living(x, z, r, visit) { visit(me, 0, () => shoves++); },
    trees() { treeQueries++; },
  };
  Powers.prototype.crash.call(p, t);
  assert.equal(shoves, 1);
  assert.equal(treeQueries, 0);
  p.bodies.impacts = null;
  Powers.prototype.crash.call(p, t);
  assert.equal(treeQueries, 1);
});
