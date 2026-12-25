// What the powers promise, checked by stepping the game by hand:
//   npm run build && node tools/check.mjs eval .cache/check tools/checks/powers.js
// SHARE=0/3 runs a third of the sections. The graphics chip's own sums are
// left out here: they cannot change any of these answers and are slow in software.
(async () => {
  const { stage, change } = __magus, idle = { x: 0, y: 0, look: { x: 0, y: 0 } }, out = {}, fails = []; let { walker: w, valley: v, powers: P } = __magus, g = __magus.game; const { share = [0, 1] } = globalThis.__testTimes ?? {}; let part = 0; const mine = (name) => { const yes = part++ % share[1] === share[0]; if (yes) console.debug(name); return yes; }; __magus.pacer.stop(); stage.renderer.compute = () => {};
  const ok = (name, pass, say = '') => { out[name] = (pass ? 'ok ' : 'FAILED ') + (typeof say === 'string' ? say : JSON.stringify(say)); if (!pass) fails.push(name); };
  const go = (n, f) => { for (let i = 0; i < n; i++) { f?.(i); g.step(1 / 30, idle); } }, at = (x, z, yaw = 0, pitch = -0.04) => { w.home({ x, z, yaw, pitch }); v.update(0, true); go(3); };
  const px = (x, y, z) => { const p = stage.camera.position.clone().set(x, y, z).project(stage.camera); return [(p.x + 1) / 2 * stage.canvas.clientWidth, (1 - p.y) / 2 * stage.canvas.clientHeight]; };
  const house = () => v.places.homes.filter((h) => h.plan !== 5).sort((a, b) => Math.hypot(a.lx - w.pos.x, a.lz - w.pos.z) - Math.hypot(b.lx - w.pos.x, b.lz - w.pos.z)); const tree = (far = 30) => v.trees.close.find((p) => p.picture && p.t.kind === 'maple' && !p.gone && !p.lies && Math.hypot(p.x - w.pos.x, p.z - w.pos.z) < far);
  const count = () => ({ things: P.bodies.things.length, small: P.ruin.light.length, open: [...P.ruin.live.values()].map((r) => `${r.count}/${r.n}`), parts: v.trees.extra.length, stones: P.boulders.list.length });

  // Gravity: a crushed house falls, and stays down.
  if (mine('breaking and mending')) {
  at(-31, -2); let h = house().find((q) => q.lz < w.pos.z - 8); P.choose('gravity'); P.cast(...px(h.lx, h.y + 2.2, h.lz)); go(3); const live = P.ruin.live.get(h); ok('crush shows within a tenth of a second', live?.count > 40, live?.count); go(75); ok('unsupported parts fall', live.count > 100, `${live.count} of ${live.n}`); const low = P.bodies.things.filter((t) => t.y < v.ground.height(t.x, t.z) - 0.6).length; ok('nothing sinks through the ground', low === 0, low);
  // Lightning and wind on trees.
  const t1 = tree(); P.strike({ x: t1.x, y: t1.y + 2, z: t1.z, what: { kind: 'tree', of: t1 } }); go(60); ok('lightning splits a tree', t1.hidden && t1.halves?.every((q) => q.angle > 0.7), t1.halves?.map((q) => +q.angle.toFixed(2))); const t2 = tree(); P.timber.snap(t2, 1, 0, 1); go(75); ok('a trunk snaps and lies down', t2.gone && t2.log && Math.abs(t2.log.body.y - v.ground.height(t2.log.body.x, t2.log.body.z)) < 3.5, t2.log && +(t2.log.body.y - v.ground.height(t2.log.body.x, t2.log.body.z)).toFixed(2));
  const s = P.boulders.find(w.pos.x, w.pos.z, 30); const lifted = s && P.boulders.lift(s); go(10); ok('a stone comes out of the ground', !!lifted);
  // Time puts back what is near.
  at(-31, -2); h = house().find((q) => q.lz < w.pos.z - 8); P.choose('time'); P.touch(...px(h.lx, h.y + 0.2, h.lz + 3)); P.sign('slide', { way: 'left', x: -1, y: 0 }); go(170); P.end(); go(30); ok('a house is whole again', !P.ruin.live.has(h) && !h.broken && !h.down, count()); P.timber.mend(w.pos.x, w.pos.z, 400); P.boulders.mend(w.pos.x, w.pos.z, 400); go(90); ok('trees and stones are back', v.trees.extra.length === 0 && !t1.hidden && !t2.gone && P.boulders.list.length === 0, count());
  }
  // Space: what falls in comes out.
  if (mine('space and time')) { at(-31, -2); const h = house().find((q) => q.lz < w.pos.z - 8);
  P.choose('space'); P.begin(...px(h.lx - 1, h.y + 0.4, h.lz + 4)); go(60); const inside = P.on.in.length; P.steer(...px(w.pos.x - 3, w.pos.y, w.pos.z - 9)); go(1); P.end(); go(130); ok('a rift gives back what it took', inside > 0 && !P.bodies.things.some((t) => t.gulped) && ![...v.folk.all, ...v.animals.all].some((p) => p.limbo), inside); const from = w.pos.clone(), way = [2, 5, -2, 8, -5, 0].map((x) => px(w.pos.x + x, w.pos.y, w.pos.z - 14)).find((q) => !P.aim(...q).what) ?? px(w.pos.x + 2, w.pos.y, w.pos.z - 14); P.cast(...way); go(2); ok('a tap steps there at once', from.distanceTo(w.pos) > 6, +from.distanceTo(w.pos).toFixed(1));
  // Slowed time.
  P.calmDown(); at(-31, -2); ok('calm again', P.bodies.things.length === 0 && P.ruin.live.size === 0, count()); P.choose('time'); P.cast(...px(w.pos.x, w.pos.y, w.pos.z - 10)); go(20); const S = P.slow; ok('time is slow inside, normal outside', P.pace(S.x, S.z) < 0.1 && P.pace(S.x + 12, S.z) === 1); const T = P.bodies.add({ x: S.x, y: S.y + 5, z: S.z, shapes: [{ ball: 0.3 }] }); go(20); ok('a thing falls slowly in it', T.y > S.y + 4.6, +(T.y - S.y).toFixed(2)); P.slow.left = 0; go(45); ok('and lands when it ends', T.y < S.y + 1, +(T.y - S.y).toFixed(2));
  }
  // Water: ice bears him.
  if (mine('water and storm')) {
  at(-4, 44, 0, -0.12); P.choose('water'); const r = v.water.reaches.map((q) => [q[0], q[2], Math.hypot(q[0] - w.pos.x, q[2] - w.pos.z)]).filter((q) => q[2] > 5 && P.wet(q[0], q[1]) !== null).sort((a, b) => a[2] - b[2])[0]; P.begin(...px(r[0], P.wet(r[0], r[1]), r[1])); go(50); P.end(); const f = P.frozen[0], ice = f && P.footing(r[0], r[1]); ok('the stream freezes and bears weight', ice !== null && w.ground(r[0], r[1]) >= P.wet(r[0], r[1]), ice);
  // Storm comes and goes.
  P.choose('storm'); P.touch(...px(w.pos.x + 3, w.pos.y + 1, w.pos.z - 20)); go(75, (i) => { if (i % 5 === 0) P.sign('circle', { turn: 1 }); }); P.end(); ok('the storm brings rain', v.wind.rain.value > 0.8 && P.storm > 0.9, P.storm); P.stormLeft = 0; go(420); ok('and passes', P.storm === 0 && v.wind.rain.value === 0 && Math.abs(v.wind.speed.value - 1.7) < 0.01, [P.storm, v.wind.speed.value]);
  // Everyone is still somewhere sensible.
  const lost = v.folk.all.filter((p) => !Number.isFinite(p.x + p.y + p.z) || Math.abs(p.y - v.ground.height(p.x, p.z)) > 4).length; ok('no villager is lost', lost === 0, lost);
  }
  // The map slides under the player, and everything loose slides with it.
  if (mine('the map sliding')) {
    await w.travel(348, 60, 0); go(4); const bits = [0, 1, 2].map((i) => P.bodies.add({ x: w.pos.x + 4 + i * 2, y: w.pos.y + 1.5, z: w.pos.z - 5, shapes: [{ box: [0.3, 0.3, 0.3] }], keep: true })), t = tree(40), s = P.boulders.find(w.pos.x, w.pos.z, 40); if (t) P.timber.snap(t, 1, 0, 1); if (s) P.boulders.lift(s); go(120); const where = (o) => v.where({ x: o.x, z: o.z }), all = [...bits, ...(t ? [t.log.body] : []), ...P.boulders.list], was = all.map(where), ox = v.ground.ox, me = where(w.pos); w.pos.x += 14; w.focus.x += 14; go(1); const now = all.map(where);
    ok('the map slid', v.ground.ox - ox === 512, v.ground.ox - ox); ok('he is where he was', Math.abs(where(w.pos).x - me.x - 14) < 0.5, +(where(w.pos).x - me.x).toFixed(2)); ok('loose things keep their place', all.length > 3 && all.every((o, i) => o.body && Math.hypot(now[i].x - was[i].x, now[i].z - was[i].z) < 0.2), [all.length, Math.max(...now.map((q, i) => Math.hypot(q.x - was[i].x, q.z - was[i].z))).toFixed(3)]); if (t) ok('the fallen tree is drawn there too', Math.abs(t.log.matrix.elements[12] - t.log.x) < 9 && Math.abs(t.stump.eye.matrix.elements[12] - t.x) < 3, [t.log.matrix.elements[12] - t.log.x, t.stump.eye.matrix.elements[12] - t.x].map((n) => +n.toFixed(2)));
    go(40); ok('and nothing falls through', all.every((o) => !o.body || o.y > v.ground.height(o.x, o.z) - 0.3));
  }
  // Another map can be loaded after all that.
  if (mine('loading a map again')) { at(-31, -2); P.crush({ x: house()[0].lx, y: 3, z: house()[0].lz, d: { x: 0, y: 0, z: -1 }, what: { kind: 'house', of: house()[0] } }); go(10); let h;
  await change('autumn'); ({ walker: w, valley: v, powers: P } = __magus); __magus.pacer.stop(); go(5); P.choose('gravity'); h = house()[0]; ok('the map loads again whole', !h.broken && P.bodies.things.length === 0); P.crush({ x: h.lx, y: h.y + 2, z: h.lz, d: { x: 0, y: 0, z: -1 }, what: { kind: 'house', of: h } }); go(10); ok('and breaks again', P.ruin.live.get(h)?.count > 40, P.ruin.live.get(h)?.count);
  }
  out.result = fails.length ? `${fails.length} failed: ${fails.join('; ')}` : 'all passed'; return out;
})()
