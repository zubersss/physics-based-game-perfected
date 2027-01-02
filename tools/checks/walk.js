// The whole way on foot, from where he first stands on The Overlook's ridge, past the
// chapel, through Bellwick, over the snow line and in at Rookhold's south gate to the
// market. He is given nothing but a thumb pushed forward and turned; the dead, the
// travellers and the guards are all about as in the game (only harm is switched off).
//   npm run build && ARGS=ridge MAP=kingdom node tools/check.mjs eval .cache/walk tools/checks/walk.js ridge
// Parts: ridge (to Bellwick), line (on to the gate), town (gate to market). One at a time.
(async () => {
  const { game, walker, valley } = __magus, { ground, land } = valley, { horde, road } = game.folk, { fate } = game, len = Math.hypot, X = (x) => (x - 500) * 8.04672 - 29.85376, Z = (y) => (y - 500) * 8.04672 + 63.69984, P = (l) => l.map(([x, y]) => [X(x), Z(y)]), round = (v, n = 1) => +v.toFixed(n), breathe = () => new Promise((r) => setTimeout(r, 0)), bad = [], say = {};
  const K = road.routes[0], parts = {
    ridge: [null, [...P([[455.7, 735], [458, 727], [462.2, 718.5], [466.9, 708.7], [473.5, 695.9]]), K.line[0]], 670],
    line: [K.line[0], Array.from({ length: Math.ceil(K.gate / 12) }, (_, i) => { const o = K.place(Math.min(K.gate - 2, (i + 1) * 12)); return [o.x, o.z]; }), 1020],
    town: [[K.place(K.gate - 14).x, K.place(K.gate - 14).z], Array.from({ length: Math.ceil((K.long - K.gate) / 6) + 1 }, (_, i) => { const o = K.place(Math.min(K.long - 1, K.gate + i * 6)); return [o.x, o.z]; }), 540],
  };
  for (const name of (globalThis.__args?.length ? globalThis.__args : Object.keys(parts))) {
    const [from, way, far] = parts[name], R = say[name] = { held: [] }; if (from) await walker.travel(...from, 0, 0); else await game.home?.(); fate.safe = true; horde.on = true; const log = []; let t = 0, went = 0, at = 0, worst = 0, still = 0, x = walker.pos.x + ground.ox, z = walker.pos.z + ground.oz, side = 0, sideT = 0, dead = 0, met = new Set(), low = 1e9, high = -1e9, wall = performance.now();
    R.from = [round(x), round(z)]; while (at < way.length && t < far / 2.2) {
      const px = walker.pos.x + ground.ox, pz = walker.pos.z + ground.oz, [gx, gz] = way[at], d = len(gx - px, gz - pz); if (d < (at === way.length - 1 ? 2 : 3.5)) { at++; continue; }
      const yaw = Math.atan2(-(gx - px), -(gz - pz)) + side; walker.yaw = walker.tYaw = yaw; game.step(1 / 30, { x: 0, y: -1, look: { x: 0, y: 0 } }); t += 1 / 30; const go = len(walker.pos.x + ground.ox - px, walker.pos.z + ground.oz - pz); went += go; if (go * 30 < 3.6) { const k = Math.floor(went / 40) * 40; (R.slow ??= {})[k] ??= [round(go * 30), round(walker.slow ?? 1, 2), round(walker.hurtPace ?? 1, 2), round(land.winter(walker.pos.x, walker.pos.z)), round(land.level(walker.pos.x, walker.pos.z) - land.height(walker.pos.x, walker.pos.z))].join(' '); } worst = Math.max(worst, go); low = Math.min(low, walker.pos.y); high = Math.max(high, walker.pos.y); still = go < 0.06 ? still + 1 : Math.max(0, still - 1);
      // Where he is held up, he steps aside as anybody would.
      if (still > 20) { R.held.push([round(px), round(pz), round(t)]); side = (side > 0 ? -1 : 1) * 1.1; sideT = 1.2; still = 0; if (R.held.length > 25) break; } if (sideT > 0 && (sideT -= 1 / 30) <= 0) side = 0; dead = Math.max(dead, horde.all.length); for (const p of road.folk) if (p.near < 25) met.add(p.guard ? 'guard' : p.party.kind);
      if (Math.abs(walker.pos.y - land.height(walker.pos.x, walker.pos.z)) > 2.5 && !log.some((l) => l.startsWith('off'))) log.push(`off the ground by ${round(walker.pos.y - land.height(walker.pos.x, walker.pos.z))} at ${round(px)}, ${round(pz)}`); if (Math.round(t * 30) % 20 === 0) await breathe(); if (performance.now() - wall > 75000) { log.push('out of time'); break; }
    }
    Object.assign(R, { seconds: round(t), metres: round(went), pace: round(went / t, 2), points: `${at} of ${way.length}`, longest: round(worst, 2), heights: [round(low), round(high)], dead, met: [...met].join(' '), log, held: R.held.slice(0, 8), times: R.held.length }); if (at < way.length) bad.push(`${name}: he does not get there`); if (worst > 0.6) bad.push(`${name}: a jump of ${round(worst, 2)} m`); if (log.length) bad.push(`${name}: ${log[0]}`);
  }
  return { ok: !bad.length, bad, say };
})()
