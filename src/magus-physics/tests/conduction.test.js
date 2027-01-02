import test from 'node:test';
import assert from 'node:assert/strict';
import { Conduction } from '../conduction.js';
import { Surface } from '../surface.js';

function fixture(sample, actors = [], things = []) {
  const jolts = [], kicks = [], arcs = [], sounds = [];
  const powers = {
    stage: { sound: { crackle: (...args) => sounds.push(args) } },
    map: { stream: { drop() {} } },
    show: { shine() {}, bolt: (a, b) => arcs.push([a, b]) },
    living(x, z, r, receive) {
      for (const actor of actors) {
        const d = Math.hypot(x - actor.x, z - actor.z);
        if (d < r) receive(actor, d, (...v) => jolts.push([actor, ...v]));
      }
    },
    bodies: { things, kick: (...args) => kicks.push(args) },
  };
  return { pulse: new Conduction(powers, sample), jolts, kicks, arcs, sounds };
}

test('a melted channel connects two pools and refreezing breaks it', () => {
  const s = new Surface(13, 3);
  for (let i = 0; i < s.water.length; i++) s.water[i] = Math.abs(i % 13 - 6) > 1 ? 0.2 : 0;
  s.snow.fill(0.2, 18, 21);
  const wet = (x, z) => {
    x = Math.round(x); z = Math.round(z);
    if (x < 0 || x >= 13 || z < 0 || z >= 3) return null;
    const i = x + 13 * z;
    return !s.ice[i] && s.water[i] > 0.01 ? s.water[i] : null;
  };
  const actor = { x: 11, y: 0.2, z: 1 };
  const { pulse, jolts } = fixture(wet, [actor]);
  const cast = () => { assert.ok(pulse.strike(1, 1)); pulse.update(0.5); };
  cast();
  assert.equal(jolts.length, 0);
  for (let i = 18; i <= 20; i++) s.melt(i, 1);
  cast();
  assert.equal(jolts.length, 1);
  s.freeze(19, 1);
  cast();
  assert.equal(jolts.length, 1);
  s.melt(19, 1);
  cast();
  assert.equal(jolts.length, 2);
});

test('mid-pulse ice interrupts current even after the front passed the bridge', () => {
  let frozen = false;
  const wet = (x, z) => z !== 0 || (frozen && x === 1) ? null : 0;
  const { pulse, jolts } = fixture(wet, [{ x: 9, y: 0, z: 0 }]);
  pulse.strike(0, 0);
  pulse.update(0.15);
  frozen = true;
  pulse.update(0.30);
  assert.equal(jolts.length, 0);
});

test('no jumping diagonal corners, narrow dry gaps or cliffs', () => {
  for (const wet of [
    (x, z) => Math.abs(x - z) < 0.4 ? 0 : null,
    x => x === 0.5 ? null : 0,
    x => x < 0.5 ? 0 : 12,
  ]) {
    const { pulse, jolts } = fixture(wet, [{ x: 1, y: 0, z: 1 }]);
    pulse.strike(0, 0);
    pulse.update(0.5);
    assert.equal(jolts.length, 0);
  }
});

test('a winding channel uses path length and the arcs stay on wet edges', () => {
  const wet = (x, z) => (x === 0 || x === 3 || z === 5) ? 0 : null;
  const { pulse, jolts, arcs } = fixture(wet, [{ x: 3, y: 0, z: 0 }]);
  pulse.strike(0, 0);
  pulse.update(0.30);
  assert.equal(jolts.length, 0);
  pulse.update(0.10);
  assert.equal(jolts.length, 1);
  assert.ok(arcs.length);
  for (const [a, b] of arcs) {
    assert.equal(wet((a.x + b.x) / 2, (a.z + b.z) / 2), 0);
    assert.ok(Math.abs(a.x - b.x) + Math.abs(a.z - b.z) <= 1);
  }
});

test('pause, rebase, cooldown, vertical clearance and per-pulse hit limits', () => {
  let ox = 0, oz = 0;
  const live = { x: 1, z: 0, y: 0.1 }, bridge = { x: 1, z: 0, y: 1 };
  const wet = (x, z) => z + oz === 0 && x + ox >= 0 ? 0 : null;
  const beam = { x: 10, z: 0, y: 0.6, size: 0.5 }, high = { ...beam, y: 1 };
  const { pulse, jolts, kicks, sounds } = fixture(wet, [live, live, bridge], [beam, high]);
  assert.equal(pulse.strike(0, 1), false);
  assert.ok(pulse.strike(0, 0));
  pulse.update(0);
  assert.equal(jolts.length, 0);
  pulse.update(0.15);
  assert.equal(jolts.length, 1);
  assert.equal(jolts[0][0], live);
  assert.equal(kicks.length, 0);
  ox = 128; oz = -128;
  for (const p of [live, bridge, beam, high]) { p.x -= ox; p.z -= oz; }
  pulse.shift(ox, oz);
  for (let k = 0; k < 18; k++) pulse.update(1 / 60);
  assert.equal(pulse.strike(-ox, -oz), false);
  assert.equal(sounds.length, 1);
  assert.equal(jolts.length, 1);
  assert.deepEqual(kicks.map(k => k[0]), [beam]);
  pulse.update(0.05);
  assert.ok(pulse.strike(-ox, -oz));
  pulse.reset();
  pulse.update(1);
  assert.equal(jolts.length, 1);
  assert.equal(kicks.length, 1);
});

test('one bounded flood per update, including stalls, and no idle queries', () => {
  let samples = 0;
  const { pulse } = fixture(() => { samples++; return 0; });
  pulse.strike(0, 0, 100);
  pulse.update(1);
  // Diamond of 1+2r(r+1) cells, one edge per new cell, one cast check.
  assert.equal(samples, 2 * (1 + 2 * 25 * 26));
  const used = samples;
  pulse.update(1);
  assert.equal(samples, used);
});
