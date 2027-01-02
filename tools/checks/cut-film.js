// One recorded stroke, seen from the very place and through the very lens the original
// was photographed with (PICS in donor-cut.mjs), to lay the two pictures side by side.
//   MAP=trial ARGS=tilt LIVE=2 node tools/check.mjs film .cache/trial tilt 960x540 tools/checks/cut-film.js 0.1,0.37,1.03,2.03,4.03
(async () => {
  const { game, walker, powers, valley, stage } = __magus, { camera } = stage, D = await (await fetch(`/.cache/donor-pics/${__args[0] ?? 'tilt'}.json`)).json(), s = D.stroke, [x, y, z] = D.eye, [sx, sz] = D.summit, r = s.deg * Math.PI / 180, a = D.aspect, W = stage.canvas.clientWidth, H = stage.canvas.clientHeight;
  await walker.travel(x, z, Math.atan2(x - sx, z - sz), 0); const real = game.step, hold = () => { const q = valley.ground; walker.pos.set(x - q.ox, y - 2, z - q.oz); walker.vel.set(0, 0, 0); walker.feet.reset(); camera.position.set(x - q.ox, y, z - q.oz); camera.fov = D.fov; camera.aspect = a; camera.updateProjectionMatrix(); camera.lookAt(sx - q.ox, y - 2, sz - q.oz); camera.updateMatrixWorld(true); };
  game.step = (...k) => { hold(); real.apply(game, k); hold(); walker.me.group && (walker.me.group.visible = false); }; for (let i = 0; i < 4; i++) game.step(1 / 30, { x: 0, y: 0, look: { x: 0, y: 0 } }); powers.choose('space'); powers.press('cut'); for (let i = 0; i < 47; i++) game.step(1 / 30, { x: 0, y: 0, look: { x: 0, y: 0 } });
  powers.draw((0.5 - Math.cos(r) * 0.42) * W, (0.5 + Math.sin(r) * 0.42 * a) * H, (0.5 + Math.cos(r) * 0.42) * W, (0.5 - Math.sin(r) * 0.42 * a) * H, true); powers.unpress(); document.getElementById('hands').hidden = true; globalThis.__act = () => {}; return { eye: [x, y, z], fov: D.fov };
})()
