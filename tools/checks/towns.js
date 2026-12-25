// One of every kind of town building, struck hard and put right again: it must
// give way, nothing may fall through the ground, and it must come back whole.
//   npm run build && node tools/check.mjs eval .cache/check tools/checks/towns.js
// SHARE=0/3 tries a third of them.
(async () => {
  const { walker: w, valley: v, stage, game: g, powers: P } = __magus, out = {}, { share = [0, 1] } = globalThis.__testTimes ?? {}, idle = { x: 0, y: 0, look: { x: 0, y: 0 } }, go = (n) => { for (let i = 0; i < n; i++) g.step(1 / 30, idle); }; let failed = 0; __magus.pacer.stop(); stage.renderer.compute = () => {};
  const city = v.V.layout.hamlets.find((q) => q.kind === 'city'), b = city.gates[0][2] + 0.25, x0 = Math.sin(b) * 66, z0 = Math.cos(b) * 66; await w.travel(city.x + x0, city.z + z0, b + Math.PI, -0.02); v.update(0, true); v.folk.update = () => {}; go(3);
  const KINDS = { gabled: [6, 0], broad: [7, 0], narrow: [8, 0], inn: [9, 0], church: [10, 4.4], stall: [12, 0], well: [13, 0], wall: [15, 1.2], gate: [17, 0], tower: [18, 7.6] };   // plan, and how far out its face is
  for (const [i, [name, [plan, face]]] of Object.entries(KINDS).entries()) {
    if (i % share[1] !== share[0]) continue; const near = (q) => Math.hypot(q.x - city.x - x0, q.z - city.z - z0), h = v.places.homes.filter((q) => q.plan === plan).sort((p, q) => near(p) - near(q))[0], stone = plan >= 15, back = stone ? -14 : 16; await w.travel(h.x + Math.sin(h.yaw) * back, h.z + Math.cos(h.yaw) * back, 0, 0); v.update(0, true); go(2);
    const k = stone ? -face : face, at = plan === 10 ? [h.lx + h.cos * k, h.lz - h.sin * k] : [h.lx + h.sin * k, h.lz + h.cos * k]; P.crush({ x: at[0], y: h.y + 2, z: at[1], d: { x: 0, y: 0, z: -1 }, what: { kind: 'house', of: h } }); go(3); const r = P.ruin.live.get(h), first = r?.count ?? 0; go(90); const fell = r?.count ?? 0, lost = P.bodies.things.filter((t) => !(t.y > v.ground.height(t.x, t.z) - 1.2)).length;
    P.ruin.mend(h.lx, h.lz, 60); go(200); const whole = !P.ruin.live.has(h) && !h.broken, pass = first > 3 && lost === 0 && whole; if (!pass) failed++; out[name] = `${pass ? 'ok' : 'FAILED'}: ${first} of ${r?.n} pieces at once, ${fell} in all, ${lost} lost, ${whole ? 'whole again' : 'NOT mended'}`;
  }
  out.result = failed ? `${failed} failed` : 'all passed'; return out;
})()
