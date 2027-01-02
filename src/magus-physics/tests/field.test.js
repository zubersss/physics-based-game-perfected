import test from 'node:test';
import assert from 'node:assert/strict';
import { Field } from '../field.js';

function field() {
  return new Field({
    ox: 0, oz: 0,
    height(x, z) { return (x + this.ox) * 2 + z + this.oz; },
    winter(x, z) { return x + this.ox > z + this.oz ? 1 : 0; },
  });
}
const snowAt = (x, z) => x > z ? Math.fround(0.09) : 0;
const layers = ['water', 'ice', 'snow', 'warm', 'packing'];

test('overlap preserves the right rows and columns in all four directions', () => {
  for (const [dx, dz] of [[16, 24], [-24, -8], [8, -16], [-8, 24]]) {
    const f = field();
    assert.ok(f.center(0, 0));
    assert.equal(f.center(1, -1), false);
    const x0 = f.left, z0 = f.top;
    // Every cell has a unique value, so row wraps also fail this check.
    for (let n = 0; n < f.water.length; n++) f.water[n] = n + 1;
    f.center(dx, dz);
    for (let j = 0; j < f.height; j++) for (let i = 0; i < f.width; i++) {
      const n = i + f.width * j, x = f.left + i, z = f.top + j;
      const u = x - x0, v = z - z0;
      const inside = u >= 0 && u < f.width && v >= 0 && v < f.height;
      assert.equal(f.water[n], inside ? 1 + u + f.width * v : 0);
      assert.equal(f.ground[n], 2 * x + z);
      assert.equal(f.snow[n], snowAt(x, z));
      assert.equal(f.natural[n], f.snow[n]);
    }
  }
});

test('sparse tiles survive departure and return, including unmodified cells before the last cell', () => {
  const f = field();
  f.center(0, 0);
  const i = f.index(15, 7);
  for (const [k, layer] of layers.entries()) f[layer][i] = (k + 1) / 8;
  f.sealed[i] = 1;
  f.pressure[i] = 2;
  f.center(-320, 600);
  assert.equal(f.tiles.size, 1);
  assert.equal(f.index(15, 7), -1);
  f.center(16, -8);
  assert.equal(f.tiles.size, 0);
  const j = f.index(15, 7);
  for (const [k, layer] of layers.entries()) assert.equal(f[layer][j], (k + 1) / 8);
  assert.equal(f.snow[f.index(8, 0)], snowAt(8, 0));
  assert.equal(f.sealed[j], 0);
  assert.equal(f.pressure[j], 0);
});

test('offscreen disturbance cache is bounded and evicts oldest tiles first', () => {
  const f = field();
  f.center(0, 0);
  f.water.fill(1);
  f.center(240, 0);
  assert.equal(f.tiles.size, 128);
  f.center(0, 0);
  assert.equal(f.water[0], 0);
  assert.equal(f.water.at(-1), 1);
});

test('origin rebasing changes local coordinates without moving material', () => {
  const f = field();
  f.center(-80, 32);
  const n = f.index(-79, 35);
  f.water[n] = 1;
  f.land.ox = -128;
  f.land.oz = 96;
  assert.equal(f.center(48, -64), false);
  assert.equal(f.index(49, -61), n);
  assert.equal(f.water[n], 1);
  f.center(64, -80);
  assert.equal(f.water[f.index(49, -61)], 1);
  assert.equal(f.ground[f.index(64, -80)], 2 * -64 + 16);
});

test('disc clips at edges and reverse visits the same weighted points in reverse order', () => {
  const f = field();
  f.center(24, 16);
  const x = f.left, z = f.top;
  const seen = [];
  f.disc(x, z, 2, (i, w, X, Z) => seen.push([i, w, X - x, Z - z]));
  assert.deepEqual(seen, [
    [0, 1, 0, 0], [1, 0.75, 1, 0],
    [f.width, 0.75, 0, 1], [f.width + 1, 0.5, 1, 1],
  ]);
  const back = [];
  f.disc(x, z, 2, (i, w, X, Z) => back.push([i, w, X - x, Z - z]), true);
  assert.deepEqual(back, seen.reverse());
  f.disc(x - 10, z, 2, () => assert.fail('disc outside the field'));
});

test('local time rewind uses world cells across scrolling and skips terrain absent from the old window', () => {
  const f = field();
  f.center(0, 0);
  const x = f.left + f.width - 1;
  for (const [k, layer] of layers.entries()) f[layer][f.index(x, 1)] = (k + 1) / 8;
  f.record();
  f.center(16, -8);
  f.land.ox = 40;
  f.land.oz = -16;
  for (const layer of layers) f[layer].fill(3);
  const X = x - f.land.ox, Z = 1 - f.land.oz;
  assert.ok(f.rewind(X, Z, 2));
  for (const [k, layer] of layers.entries()) {
    assert.equal(f[layer][f.index(X, Z)], (k + 1) / 8);
    assert.equal(f[layer][f.index(X + 1, Z)], 3); // Newly arrived terrain.
    assert.equal(f[layer][f.index(X, Z + 3)], 3); // Outside radius.
  }
  assert.equal(f.rewind(X, Z, 2), false);
});

test('fractional origin never turns a snapshot index into a non-integer', () => {
  const f = field();
  f.center(0, 0);
  f.water.fill(1);
  f.record();
  f.water.fill(0);
  f.land.ox = 0.2;
  f.land.oz = -0.2;
  f.rewind(0, 0, 100);
  assert.ok(f.water.every(value => value === 1));
});

test('history wraps in chronological order and reset clears the session', () => {
  const f = field();
  f.center(0, 0);
  const i = f.index(0, 0);
  for (let t = 1; t <= 30; t++) {
    f.water[i] = t;
    f.record();
  }
  for (let t = 30; t > 6; t--) {
    assert.ok(f.rewind(0, 0, 1));
    assert.equal(f.water[i], t);
  }
  assert.equal(f.rewind(0, 0, 1), false);
  f.record();
  f.center(200, 0);
  f.sealed[0] = f.pressure[0] = 1;
  f.reset();
  assert.equal(f.ready, false);
  assert.equal(f.tiles.size, 0);
  assert.equal(f.index(0, 0), -1);
  assert.equal(f.rewind(0, 0, 1), false);
  for (const l of [...layers, 'sealed', 'pressure']) assert.ok(f[l].every(v => v === 0));
  f.center(0, 0);
  assert.equal(f.water[i], 0);
  assert.equal(f.snow[f.index(1, 0)], snowAt(1, 0));
});
