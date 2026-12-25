// Draw calls and triangles all over the map, at each step of detail:
//   npm run build && node tools/check.mjs eval .cache/check tools/checks/counts.js
// SHARE=0/3 looks at a third of the places.
(async () => {
  const { stage, walker: w, valley: v, game: g, detail } = __magus, c = stage.camera, Frustum = v.light.sun.shadow.getFrustum().constructor, rows = [], { share = [0, 1] } = globalThis.__testTimes ?? {}; __magus.pacer.stop(); stage.renderer.compute = () => {};
  const view = (cam) => new Frustum().setFromProjectionMatrix(cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse), cam.coordinateSystem);
  const measure = (name, yaw, step) => {
    detail.set(step);
    w.home({ x: w.pos.x + v.ground.ox, z: w.pos.z + v.ground.oz, yaw, pitch: -0.05 }); v.update(0, true); g.step(1 / 30, { x: 0, y: 0, look: { x: 0, y: 0 } }); stage.scene.updateMatrixWorld(); const t = { eye: [0, 0], mirror: [0, 0], still: [0, 0], moving: [0, 0] }, S = v.light.sun.shadow; S.camera.updateMatrixWorld?.();
    const eye = view(c), wet = v.water.mesh.visible;
    stage.scene.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry.index) return; const n = Math.min(o.geometry.index.count, o.geometry.drawRange.count) / 3 * (o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : 1); if (!n) return;
      for (const [k, l] of [['eye', 0], ['mirror', 2], ['still', 3], ['moving', 4]]) if (o.layers.mask & (1 << l) && (l < 3 || o.castShadow) && (l !== 2 || wet) && (l > 0 || !o.frustumCulled || eye.intersectsObject(o))) { t[k][0]++; t[k][1] += n; }
    });
    const add = (...k) => [0, 1].map((i) => k.reduce((a, q) => a + t[q][i], 0)), usual = add('eye', 'mirror', 'moving'), worst = add('eye', 'mirror', 'moving', 'still'); rows.push({ step, name, yaw: +yaw.toFixed(1), draws: usual[0] + 12, tris: usual[1], drawsR: worst[0] + 12, trisR: worst[1] });
  };
  const spots = []; for (let x = -90; x <= 90; x += 45) for (let z = -90; z <= 90; z += 45) spots.push([`${x},${z}`, x, z]); const seen = new Set(); for (const h of v.places.homes ?? []) void h; for (const q of v.ground.atlas.hamlets) if (!q.kind) spots.push([`hamlet ${q.name}`, q.x + 14, q.z + 14]); void seen;
  // Towns: before the gate, just inside it, half way in, in the square, and away from the main street.
  for (const q of v.ground.atlas.hamlets) if (q.kind) for (const [n, a, d] of [['gate', 0, q.r + 34], ['inside', 0, q.r * 0.76], ['halfway', 0.02, q.r * 0.5], ['square', 0.3, q.square[2] * 0.8], ['back street', q.kind === 'city' ? 0.5 : 0.1, q.kind === 'city' ? 50 : 30]]) { const b = q.gates[0][2] + a; spots.push([`${q.name} ${n}`, q.x + Math.sin(b) * d, q.z + Math.cos(b) * d]); }
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 14; i++) { const x = (r() - 0.5) * 9000, z = (r() - 0.5) * 9000; spots.push([`wild ${Math.round(x)},${Math.round(z)}`, x, z]); } const L = v.ground.atlas.rivers; for (let i = 0; i < 10; i++) { const R = L[Math.floor(r() * L.length)], k = Math.floor(r() * (R.length / 4 - 1)); spots.push([`river ${Math.round(R[k * 4])},${Math.round(R[k * 4 + 1])}`, R[k * 4], R[k * 4 + 1]]); }
  const t0 = performance.now(); let left = 0, most = 0; for (const [i, [name, x, z]] of spots.entries()) { if (i % share[1] !== share[0]) continue; if (performance.now() - t0 > 76_000) { left++; continue; } detail.set(2); await w.travel(x, z, 0); v.update(0, true); const F = v.folk, me = { x: w.pos.x, y: w.pos.y, z: w.pos.z, vx: 0, vz: 0 }; for (let i = 0; i < 900 && (i < 24 || [...F.towns.values()].some((t) => t.stage < 3)); i++) F.update(1 / 30, me); most = Math.max(most, F.all.length); for (let k = 0; k < 9; k++) measure(name, k * Math.PI * 2 / 9, k % 3); }
  const of = (step) => { const mine = rows.filter((q) => q.step === step), top = (k) => { const a = mine.reduce((p, q) => (q[k] > p[k] ? q : p)); return `${a[k]} at ${a.name} facing ${a.yaw}`; }; return { draws: top('draws'), triangles: top('tris'), 'draws while shadows redraw': top('drawsR'), 'triangles while shadows redraw': top('trisR'), 'middle triangles': mine.map((q) => q.tris).sort((a, b) => a - b)[mine.length >> 1] }; };
  return { views: rows.length, 'most people about': most, placesSkipped: left, plain: of(0), rich: of(1), richest: of(2) };
})()
