import test from 'node:test';
import assert from 'node:assert/strict';
import { Surface } from '../surface.js';

function volume(s) {
  let sum = 0;
  for (const layer of [s.water, s.snow, s.ice]) {
    for (const d of layer) {
      assert.ok(Number.isFinite(d) && d >= 0);
      sum += d;
    }
  }
  return sum * s.cellSize ** 2;
}

function near(value, expected, tol = 1e-6) {
  assert.ok(Math.abs(value - expected) < tol, `${value} differs from ${expected}`);
}

test('centred splash has equal flow on all four sides without diagonal teleportation', () => {
  const s = new Surface(5, 5);
  s.water[12] = 1;
  s.step(0.1);
  assert.ok(s.water[7] > 0);
  for (const i of [11, 13, 17]) assert.equal(s.water[i], s.water[7]);
  for (const i of [6, 8, 16, 18]) assert.equal(s.water[i], 0);
  near(volume(s), 1);
});

test('liquid pools at a level surface below a ridge and cannot cross a row boundary', () => {
  const s = new Surface(3, 2, 0.5);
  s.bed.set([0, 0.25, 1, 0, 1, 0]);
  s.ice[3] = 0.25;
  s.water[0] = 0.75;
  for (let i = 0; i < 100; i++) s.step(0.1);
  near(s.water[0], 0.5);
  near(s.water[1], 0.25);
  for (const i of [2, 3, 4, 5]) assert.equal(s.water[i], 0);
  near(volume(s), 0.25);
  // Both sides of a row seam are now dry slopes except the single source.
  s.ice.fill(0);
  s.water.fill(0);
  s.water[2] = 0.1;
  s.step(0.1);
  assert.equal(s.water[3], 0);
});

test('an ice dam traps a pool until the last ice melts, then permits flow', () => {
  const s = new Surface(1, 3);
  s.water.set([1, 0.5, 0]);
  near(s.freeze(1, 0.25), 0.25);
  near(s.melt(1, 0.125), 0.125);
  for (let i = 0; i < 60; i++) s.step(0.1);
  assert.deepEqual([...s.water], [1, 0.375, 0]);
  near(s.melt(1, 5), 0.125);
  for (let i = 0; i < 150; i++) s.step(0.1);
  for (const d of s.water) near(d, 0.5);
  near(volume(s), 1.5);
});

test('heat acts on ice before snow, and no event can create water', () => {
  const s = new Surface(1, 1);
  s.ice[0] = 0.5;
  s.snow[0] = 0.5;
  near(s.melt(0, 0.75), 0.75);
  assert.deepEqual([s.ice[0], s.snow[0], s.water[0]], [0, 0.25, 0.75]);
  near(s.freeze(0, 1), 0.75);
  near(s.freeze(0, -1), 0);
  near(s.melt(-1, 5), 0);
  near(s.melt(0, 3), 1);
  s.step(0.1);
  near(volume(s), 1);
});

test('a gust transports only loose snow and cannot wrap around a row', () => {
  const s = new Surface(2, 2);
  s.snow[1] = 0.5;
  s.ice[1] = 0.25;
  for (const [x, z] of [[1, 0], [0, -1], [-1, 1], [0, 0]]) assert.equal(s.drift(1, x, z, 1), 0);
  near(s.drift(1, 0, 1, 1), 0.5);
  assert.equal(s.ice[1], 0.25);
  near(s.snow[3], 0.5);
  near(volume(s), 0.75);
});

test('steep terrain with repeated spells stays conservative and repeatable', () => {
  function run() {
    const s = new Surface(31, 17, 0.75);
    for (let i = 0; i < s.water.length; i++) {
      s.bed[i] = 360 + 20 * Math.sin(i * 1.4);
      s.water[i] = (i % 7) * 0.03;
      s.snow[i] = (i % 11) * 0.01;
    }
    const v = volume(s);
    for (let t = 0; t < 1600; t++) {
      s.melt((37 * t) % s.water.length, 0.05);
      s.freeze((59 * t) % s.water.length, 0.02);
      s.drift((71 * t) % s.water.length, 1, 0, 0.01);
      s.step(0.1);
      if (t % 200 === 0) near(volume(s), v, v * 1e-5);
    }
    near(volume(s), v, v * 1e-5);
    return s.water;
  }
  assert.deepEqual(run(), run());
});
