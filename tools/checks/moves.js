// Every sign of every power, cast once as a finger would and stepped by hand:
// it must have a movement of its own, show within a tenth of a second and
// leave nothing running behind it.
//   npm run build && node tools/check.mjs eval .cache/check tools/checks/moves.js
(async () => {
  const { stage, walker: w, valley: v, powers: P, game: g } = __magus, idle = { x: 0, y: 0, look: { x: 0, y: 0 } }, out = {}, fails = []; __magus.pacer.stop(); stage.renderer.compute = () => {}; const { share = [0, 1] } = globalThis.__testTimes ?? {};
  const ok = (name, pass, say = '') => { if (!pass) { fails.push(name); out[name] = `FAILED ${typeof say === 'string' ? say : JSON.stringify(say)}`; } return pass; }, go = (n, f) => { for (let i = 0; i < n; i++) { f?.(i); g.step(1 / 30, idle); } };
  const signs = { tap: ['tap'], up: ['slide', { way: 'up', x: 0, y: -1 }], down: ['slide', { way: 'down', x: 0, y: 1 }], left: ['slide', { way: 'left', x: -1, y: 0 }], right: ['slide', { way: 'right', x: 1, y: 0 }], circle: ['circle', { turn: 1 }], wiggle: ['wiggle', { n: 1 }], hold: ['hold'] }, W = stage.canvas.clientWidth, H = stage.canvas.clientHeight, seen = {}, clips = new Map(); let k = 0;
  // What an onlooker would notice: streaks, bolts, shells, thrown water, light, gusts, or the hour.
  const show = () => { const s = P.show; return s.strokes.length + s.bolts.length * 5 + s.veils.filter((o) => o.used && o.want).length * 5 + Object.values(s.water).flat().filter((o) => o.busy).length * 5 + (s.lamp[0].left > 0 ? 3 : 0); };
  for (const power of ['wind', 'storm', 'time', 'space', 'gravity', 'water']) for (const [name, [kind, data]] of Object.entries(signs)) {
    if (k++ % share[1] !== share[0]) continue; const id = `${power} ${name}`; console.debug(id); P.calmDown(); w.home({ x: -31, z: -2, yaw: 0, pitch: -0.06 }); v.update(0, true); P.choose(power); go(6);
    try {
      P.touch(W / 2, H * 0.52, true); go(2); const at = w.pos.clone(), hour = v.hours.time, quiet = show(); P.sign(kind, data); go(3); const act = w.me.pose.act?.name, soon = show(); ok(`${id} moves him`, !!act, act); clips.set(id, act); ok(`${id} shows at once`, soon > quiet || at.distanceTo(w.pos) > 3 || Math.abs(v.hours.time - hour) > 0.02, [quiet, soon]);
      let most = soon; go(kind === 'tap' ? 2 : 34, (i) => { if (i % 4 === 0 && (kind === 'wiggle' || kind === 'circle')) P.sign(kind, { ...data, n: i }); most = Math.max(most, show()); }); P.leave(0, 0); go(200); const { pose } = w.me; ok(`${id} ends`, !P.on && !w.casting && !pose.act && !P.held === !(power === 'gravity' && (name === 'tap' || name === 'up') && P.held), [!!P.on, w.casting, pose.act?.name]); seen[id] = [act, soon, most, P.jobs.length, P.bodies.things.length]; ok(`${id} stands where he should`, Math.abs(w.pos.y - v.ground.height(w.pos.x, w.pos.z)) < 1.2, +(w.pos.y - v.ground.height(w.pos.x, w.pos.z)).toFixed(2));
    } catch (e) { ok(id, false, `${e.message} ${e.stack?.split('\n')[1] ?? ''}`); P.on = P.finger = null; }
  }
  const names = [...clips.values()].filter(Boolean).map((n) => n.replace('*', '')), twice = names.filter((n, i) => names.indexOf(n) !== i); out.moves = new Set(names).size; out.shared = [...new Set(twice)].join(' '); out.seen = seen; out.result = fails.length ? `${fails.length} failed: ${fails.join('; ')}` : 'all passed'; return out;
})()
