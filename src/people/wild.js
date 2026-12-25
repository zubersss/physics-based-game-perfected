// What animals do with their day. A herd feeds, wanders on, goes down to the
// water and lies up at noon with one of them keeping watch; fawns chase about,
// stags try each other's strength. Rabbits wash and play, hens scratch after
// corn with their chicks behind them, ravens squabble, preen and sit on roofs.
const rnd = (a, b) => a + Math.random() * (b - a), any = (l) => l[Math.floor(Math.random() * l.length)], turnTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z), away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const deer = (a) => a.kind === 'stag' || a.kind === 'doe';

// A place near by where a small body is not lost in the grass: trodden earth, or the leaves under a tree.
export function low(A, x, z, r, n = 7) { const { land, solids } = A.map; let best = [x, z], top = -9; for (let i = 0; i < n; i++) { const w = Math.random() * 6.283, q = r * Math.sqrt(Math.random()), X = x + Math.sin(w) * q, Z = z + Math.cos(w) * q, y = land.height(X, Z), s = land.worn(X, Z) * 1.6 + land.litter(X, Z) - land.meadow(X, Z) * 0.3 - (land.level(X, Z) > y - 0.05 ? 9 : 0) - (solids.hit(X, y + 0.2, Z, 0.15) ? 5 : 0) - (solids.hit(X, y + 0.3, Z, 0.8) ? 0.9 : 0); if (s > top) { top = s; best = [X, Z]; } } return best; }

// --- single things to do; what comes after is kept in a.plan -----------------
export function act(A, a, clip, long, face = null) { a.mode = 'calm'; A.set(a, clip); a.left = long; a.face = face; }
export function go(a, x, z, fast, ...then) { a.mode = 'go'; a.tx = x; a.tz = z; a.fast = fast; a.left = 6 + Math.hypot(x - a.x, z - a.z) / Math.max(0.2, fast) * 1.6; a.plan = then; a.face = null; }
const lie = (A, a, long, asleep) => { act(A, a, 'kneel', 1.65); a.plan = [() => act(A, a, asleep && Math.random() < 0.7 ? 'sleep' : 'lie', long), () => act(A, a, 'rise', 1.45)]; };
// Two who need each other: both walk up, and only when both stand there does it begin.
function pair(A, a, b, gap, fast, both) {
  const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, w = turnTo(a, b), D = { n: 0 }; [[a, -1], [b, 1]].forEach(([p, s]) => { const o = p === a ? b : a; go(p, x + Math.sin(w) * gap / 2 * s, z + Math.cos(w) * gap / 2 * s, fast, () => { if (++D.n > 1) { a.plan = []; b.plan = []; both(turnTo(a, b)); } else act(A, p, p.clips.look ? 'look' : 'stand', 5, turnTo(p, o)); }); });
}

// --- herds -------------------------------------------------------------------
export function herd(x, z) { return { x, z, mood: 'feed', left: rnd(12, 40), at: 0 }; }
export function think(A, h, hour, good) {
  const all = A.all.filter((a) => a.herd === h && !a.limbo); if (!all.length || all.some((a) => a.mode === 'run' || a.mode === 'fall')) return; const night = hour < 5 || hour > 21, noon = hour > 11 && hour < 15, r = Math.random(), old = h.mood; let mood = night ? 'rest' : r < (noon ? 0.55 : 0.18) ? 'rest' : r < 0.5 ? 'travel' : r < 0.68 ? 'water' : 'feed'; if (mood === old && mood !== 'feed') mood = 'feed';
  if (mood === 'water') { let to = null; for (let q = 10; q < 60 && !to; q += 5) for (let k = 0; k < 12 && !to; k++) { const w = k / 12 * 6.283 + h.x, x = h.x + Math.sin(w) * q, z = h.z + Math.cos(w) * q; if (A.map.land.level(x, z) > A.map.land.height(x, z) + 0.05) to = [x, z, w]; } if (!to) mood = 'travel'; else { h.mood = mood; h.left = rnd(28, 45); const [x, z, w] = to; let q = 0.5; while (q < 8 && A.map.land.level(x - Math.sin(w) * q, z - Math.cos(w) * q) > A.map.land.height(x - Math.sin(w) * q, z - Math.cos(w) * q) - 0.06) q += 0.4; h.x = x - Math.sin(w) * (q + 0.9); h.z = z - Math.cos(w) * (q + 0.9); all.forEach((a, i) => { const s = (i - (all.length - 1) / 2) * 1.5; go(a, h.x + Math.cos(w) * s, h.z - Math.sin(w) * s, 1.05, () => act(A, a, 'graze', rnd(9, 16), w)); a.wait = i * rnd(0.6, 1.4); }); return; } }
  if (mood === 'travel') { let to = null; for (let k = 0; k < 14 && !to; k++) { const w = Math.random() * 6.283, q = rnd(16, 42), x = h.x + Math.sin(w) * q, z = h.z + Math.cos(w) * q; if (good(x, z) && A.map.land.meadow(x, z) > 0.2 && !all.some((a) => a.ways && Math.hypot(A.me.x - x, A.me.z - z) < a.ways.shy * 1.5)) to = [x, z]; } if (!to) mood = 'feed'; else { h.x = to[0]; h.z = to[1]; h.mood = 'feed'; h.left = rnd(45, 80); all.sort((a, b) => (a.kind === 'stag') - (b.kind === 'stag')).forEach((a, i) => { const w = Math.random() * 6.283, q = Math.random() * 5; go(a, h.x + Math.sin(w) * q, h.z + Math.cos(w) * q, a.fawn ? 1.35 : 1.0); a.wait = i * rnd(0.8, 1.8); }); return; } }
  h.mood = mood; h.left = night ? rnd(90, 160) : rnd(35, 70); if (mood === 'rest') { h.guard = any(all.filter((a) => !a.fawn)) ?? all[0]; for (const a of all) if (a !== h.guard) { a.wait = 0; a.plan = []; a.mode = 'calm'; a.left = rnd(0, 6); a.lie = 0; a.down = true; } }
}
function herded(A, a) {
  const h = a.herd, d = Math.hypot(a.x - h.x, a.z - h.z), others = A.all.filter((o) => o !== a && o.herd === h && o.mode === 'calm' && !o.plan?.length && o.clip !== 'lie' && o.clip !== 'sleep' && away(a, o) < 12), r = Math.random(); if (h.mood === 'rest') { if (h.guard === a) return act(A, a, r < 0.7 ? 'look' : 'stand', rnd(4, 9), a.yaw + rnd(-0.7, 0.7)); const night = A.hour < 5 || A.hour > 21; return lie(A, a, Math.max(12, h.left), night); }
  if (d > 11) return go(a, h.x + rnd(-4, 4), h.z + rnd(-4, 4), 1.1);
  if (a.fawn && r < 0.30) { const n = 3 + Math.floor(Math.random() * 4), leg = (k) => () => { if (k > n) return act(A, a, 'look', 2); const w = Math.random() * 6.283, q = rnd(3, 7), dam = a.dam && !a.dam.gone ? a.dam : h; go(a, dam.x + Math.sin(w) * q, dam.z + Math.cos(w) * q, 4.6, leg(k + 1)); }; return leg(0)(); }          // round and round its mother
  if (a.fawn && a.dam && !a.dam.gone && r < 0.45 && a.dam.mode === 'calm' && a.dam.clip !== 'lie') return pair(A, a.dam, a, 1.35, 0.9, (w) => { act(A, a, 'nuzzle', 3.2, w + Math.PI); act(A, a.dam, 'nuzzle', 3.2, w); });
  if (a.kind === 'stag') { const rival = others.find((o) => o.kind === 'stag'); if (rival && r < 0.18) return pair(A, a, rival, 2.55, 1.1, (w) => { const t = rnd(5, 9); act(A, a, 'spar', t, w); act(A, rival, 'spar', t, w + Math.PI); a.clash = rival; a.plan = []; rival.plan = [() => go(rival, rival.x + Math.sin(w) * 6, rival.z + Math.cos(w) * 6, 2.6)]; }); const dam = others.find((o) => o.kind === 'doe' && !o.fawn); if (dam && r < 0.30) return pair(A, a, dam, 2.0, 0.9, (w) => { act(A, a, 'nuzzle', 3.3, w); act(A, dam, r < 0.25 ? 'nuzzle' : 'look', 3.3, w + Math.PI); }); if (r < ((A.hour > 5 && A.hour < 10) || A.hour > 16.5 ? 0.44 : 0.36)) return act(A, a, 'call', 2.95); }
  if (r < 0.60) { act(A, a, 'graze', a.clips.graze[1] / a.clips.graze[2] * rnd(1, 2.4)); return; } if (r < 0.72) return go(a, h.x + rnd(-7, 7), h.z + rnd(-7, 7), a.fawn ? 1.1 : 0.8); if (r < 0.80) return act(A, a, 'groom', 4.15); act(A, a, r < 0.93 ? 'look' : 'stand', rnd(3, 7), a.yaw + rnd(-0.5, 0.5));
}

// --- the small ones -----------------------------------------------------------
function rabbit(A, a) {
  const r = Math.random(), near = A.all.find((o) => o !== a && o.kind === 'rabbit' && o.mode === 'calm' && !o.plan?.length && away(a, o) < 7); if (near && r < 0.22) { // tag, and a leap for joy at the end
    const n = 3 + Math.floor(Math.random() * 4), leg = (k) => () => { if (k > n) { a.leap = { t: 0, long: 0.5, high: 0.42, twist: any([-2.6, 2.6]) }; near.plan = []; return act(A, a, 'hop', 0.55); } const [x, z] = low(A, a.hx, a.hz, 5, 3); go(a, x, z, 3.6, leg(k + 1)); go(near, x + rnd(-0.5, 0.5), z + rnd(-0.5, 0.5), 3.3, () => act(A, near, 'stand', 1.2)); near.wait = 0.28; }; return leg(0)(); }
  if (r < 0.36) return go(a, ...low(A, a.hx, a.hz, 4.5), 1.5); if (r < 0.70) return act(A, a, 'graze', rnd(3, 8)); if (r < 0.82) return act(A, a, 'groom', 2.85); if (r < 0.90) return act(A, a, 'lie', rnd(7, 16)); act(A, a, 'look', rnd(2, 5));
}
function hen(A, a) {
  const r = Math.random(), corn = A.corn(a), night = A.hour < 5.5 || A.hour > 20.8, dam = a.dam; if (corn && !night) { const d = away(a, corn); if (d > 1.1) return go(a, corn.x + rnd(-0.7, 0.7), corn.z + rnd(-0.7, 0.7), 1.7 + Math.random() * 0.5); return act(A, a, 'graze', rnd(1.5, 3)); }
  if (dam && !dam.gone) { if (away(a, dam) > 0.9) return go(a, dam.x + rnd(-0.45, 0.45), dam.z + rnd(-0.45, 0.45), 1.0); if (dam.clip === 'roost') return act(A, a, 'roost', 3); } if (night) return Math.hypot(a.x - a.hx, a.z - a.hz) > 1.6 ? go(a, a.hx + rnd(-0.8, 0.8), a.hz + rnd(-0.8, 0.8), 0.6) : act(A, a, 'roost', rnd(20, 40));
  if (r < 0.34) return act(A, a, 'graze', rnd(2, 4.4)); if (r < 0.56 && !dam) return act(A, a, 'scratch', 3.25); if (r < 0.62 && !dam) { act(A, a, 'roost', rnd(6, 14)); a.bathe = A.hour > 10 && A.hour < 16; return; } if (r < 0.70) return act(A, a, 'look', 1.5); go(a, ...low(A, a.hx, a.hz, 3.4), 0.55);
}
function raven(A, a) {
  const r = Math.random(); if (r > 0.985 && !(A.hour < 5 || A.hour > 21)) { for (const o of A.all) if (o.kind === 'raven' && o.cell === a.cell && o.mode === 'calm') { A.bolt(o, a.x + rnd(-1, 1), a.z + rnd(-1, 1), 0); o.wait = rnd(0, 0.8); } return; }          // the whole company, up and round
  if (a.perch) return r < 0.5 ? act(A, a, 'look', 4.35, a.yaw + rnd(-0.6, 0.6)) : r < 0.75 ? act(A, a, 'preen', 3.3) : r < 0.9 ? act(A, a, 'caw', 1.7) : act(A, a, 'stand', rnd(2, 6)); if (r < 0.34) return act(A, a, 'peck', 2.45); if (r < 0.50) return act(A, a, 'look', 4.35); if (r < 0.60) return act(A, a, 'preen', 2.95); if (r < 0.68) return act(A, a, 'caw', 1.7);
  const w = Math.random() * 6.283, d = Math.hypot(a.x - a.hx, a.z - a.hz) > 5 ? turnTo(a, { x: a.hx, z: a.hz }) : w; a.leap = { t: 0, long: 0.3, high: 0.14, way: d, far: 0.38, more: Math.floor(Math.random() * 4) }; act(A, a, 'stand', 0.5 + a.leap.more * 0.42, d);
}
export function idle(A, a) { const next = a.plan?.shift(); a.bathe = false; a.clash = null; if (next) return next(); if (deer(a) && a.herd) return herded(A, a); if (a.kind === 'rabbit') return rabbit(A, a); if (a.kind === 'hen') return hen(A, a); if (a.kind === 'raven') return raven(A, a); act(A, a, 'look', 3); }
