// Every button of every power, pressed, held and let go as a thumb would, and
// stepped by hand: it must have a movement of its own, show within a tenth of
// a second and end cleanly; and all of it must be gone when he calms down.
//   npm run build && node tools/check.mjs eval .cache/check tools/checks/moves.js
// SHARE=0/3 runs a third of them.
(async () => {
  const { stage, walker: w, valley: v, powers: P, game: g, controls } = __magus, idle = { x: 0, y: 0, look: { x: 0, y: 0 } }, out = {}, fails = []; __magus.pacer.stop(); stage.renderer.compute = () => {}; const { share = [0, 1] } = globalThis.__testTimes ?? {};
  const ok = (name, pass, say = '') => { if (!pass) { fails.push(name); out[name] = `FAILED ${typeof say === 'string' ? say : JSON.stringify(say)}`; } return pass; }, go = (n, f) => { for (let i = 0; i < n; i++) { f?.(i); g.step(1 / 30, idle); } };
  const W = stage.canvas.clientWidth, H = stage.canvas.clientHeight, seen = {}, clips = new Map(); let k = 0;
  // What an onlooker would notice: streaks, bolts, shells, thrown water, light, broken or folded ground, or the hour.
  const show = () => { const s = P.show; return s.strokes.length + s.bolts.length * 5 + s.veils.filter((o) => o.used && o.want).length * 5 + Object.values(s.water).flat().filter((o) => o.busy).length * 5 + (s.lamp[0].left > 0 ? 3 : 0) + (__magus.bend.on ? 9 : 0); };
  const calm = () => { P.calmDown(); w.home({ x: -31, z: -2, yaw: 0, pitch: -0.06 }); v.update(0, true); }, decks = Object.fromEntries(['wind', 'storm', 'time', 'space', 'gravity', 'water'].map((id) => { controls.show(id); return [id, controls.deeds.filter((b) => !b.hidden).map((b) => b.textContent)]; }));
  const ids = { wind: ['gust', 'river', 'twister', 'fly', 'tap'], storm: ['lightning', 'strike', 'storm', 'ball', 'tap'], time: ['stop', 'back', 'fast', 'age', 'tap'], space: ['bend', 'jump', 'endless', 'tap'], gravity: ['lighter', 'heavier', 'throw', 'normal', 'tap'], water: ['serpent', 'wave', 'bubble', 'freeze', 'tap'] };
  for (const [power, names] of Object.entries(ids)) { ok(`${power} has its buttons`, decks[power].length === names.length - 1, decks[power]); for (const name of names) {
    if (k++ % share[1] !== share[0]) continue; const id = `${power} ${name}`; console.debug(id); calm(); P.choose(power); go(6);
    for (const held of name === 'tap' ? [0] : [2, 40]) try {
      const at = v.where(w.pos), hour = v.hours.time, quiet = show(), say = `${id} ${held ? (held > 9 ? 'held' : 'tapped') : ''}`.trim(); if (name === 'tap') P.tap(W / 2, H * 0.55); else P.press(name); const act = w.me.pose.act?.name; go(3); const soon = show(), to = v.where(w.pos); ok(`${say} moves him`, !!act, act); clips.set(id, act); ok(`${say} shows at once`, soon > quiet || Math.hypot(to.x - at.x, to.z - at.z) > 3 || Math.abs(v.hours.time - hour) > 0.02, [quiet, soon]);
      let most = soon; go(held, () => { most = Math.max(most, show()); }); if (name !== 'tap') P.unpress(); go(110); const { pose } = w.me; if (P.held) P.release(); ok(`${say} ends`, !P.on && !w.casting && !pose.act && !P.fold && !P.leap && (w.slow ?? 1) === 1, [P.on?.id, w.casting, pose.act?.name, w.slow]); ok(`${say} leaves him on his feet`, w.aloft > 0 || Math.abs(w.pos.y - w.ground(w.pos.x, w.pos.z)) < 0.3, w.pos.y - w.ground(w.pos.x, w.pos.z)); seen[say] = [act, soon, most, P.jobs.length, P.bodies.things.length];
    } catch (e) { ok(id, false, `${e.message} ${e.stack?.split('\n')[1] ?? ''}`); P.on = P.finger = null; }
    calm(); go(45); const left = P.show.veils.filter((o) => o.used && o.want).length + Object.values(P.show.water).flat().filter((o) => o.busy).length, loops = [...v.folk.all, ...v.animals.all].filter((p) => p.loop).length; ok(`${id} leaves nothing behind`, !left && !loops && !P.light && !P.river && !P.twister && !P.serpent && !P.bubble && !P.orbs.length && !P.loops.length && P.flow === 1 && !__magus.bend.on, [left, loops]);
  } }
  const names = [...clips.values()].filter(Boolean).map((n) => n.replace('*', '')), twice = names.filter((n, i) => names.indexOf(n) !== i); out.moves = new Set(names).size; out.shared = [...new Set(twice)].join(' '); out.seen = seen; out.result = fails.length ? `${fails.length} failed: ${fails.join('; ')}` : 'all passed'; return out;
})()
