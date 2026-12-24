// The speed tests. Both draw the real valley, never a stand-in.
import { saturate, timeProcessor, phoneFacts, battery, refreshMs, median, percentile, TIMES, Stopped } from './measure.js';
import { LIMITS, FULL_SCALE, LOW_SCALE } from '../engine/stage.js';
import { POWERS } from '../powers/powers.js';

const SCALES = [1, 0.85, FULL_SCALE, 0.6, LOW_SCALE];

// Leaving one thing out at a time shows what each part of the picture costs.
const WITHOUT = [
  ['grass', 'Without grass', (v) => [v.grass.mesh]],
  ['fallen', 'Without fallen leaves', (v) => [v.fallen.mesh]],
  ['trees', 'Without near trees', (v) => v.trees.near],
  ['far', 'Without far woods', (v) => [v.trees.pictures]],
  ['stones', 'Without stones', (v) => [v.stones.group]],
  ['people', 'Without people and animals', (v) => [v.people.group, v.animals.group]],
  ['bits', 'Without flying leaves', (v) => v.bits.meshes],
  ['water', 'Without the stream and its mirror', (v) => [v.water.mesh]],
];

export class SpeedTest {
  constructor(stage, game) { this.stage = stage; this.game = game; }
  get walker() { return this.game.walker; }
  get valley() { return this.game.valley; }

  async prepare() {
    this.facts ??= { ...phoneFacts(this.stage), refreshMs: await refreshMs(), textures: { format: this.valley.V.format } };
    this.facts.screen.output = this.stage.outputSize;
  }

  // A walk that sees everything: down the bank, round the green, and back;
  // with `spells`, throwing one power after another on the way.
  stroll(spells = false) {
    const { home, here } = this.valley, ring = [[home.x - 4, home.z - 24], [-9, -4], [-26, -18], [-44, -8], [-30, 16], [-12, 26], [home.x, home.z]], me = this.walker; let i = 0, t = 0, near = 1e9, stuck = 0, next = 3, turn = 0;
    return (dt) => {
      t += dt; const p = here(...ring[i]), d = Math.hypot(p.x - me.pos.x, p.z - me.pos.z); stuck = d > near - 0.02 ? stuck + dt : 0; near = Math.min(near, d); if (d < 2.5 || stuck > 3) { i = (i + 1) % ring.length; near = 1e9; stuck = 0; }
      const want = Math.atan2(-(p.x - me.pos.x), -(p.z - me.pos.z)) + Math.sin(t * 0.7) * 0.35, by = Math.atan2(Math.sin(want - me.tYaw), Math.cos(want - me.tYaw)); me.tYaw += by * Math.min(1, dt * 1.2);
      if (spells && t > next) { next = t + 5; const { powers } = this.game, w = this.stage.canvas.clientWidth, h = this.stage.canvas.clientHeight; powers.choose(POWERS[[0, 4, 1, 5, 2, 0, 1][turn++ % 7]].id); powers.cast(w * (0.35 + Math.random() * 0.3), h * (0.42 + Math.random() * 0.16)); powers.release(); }
      this.game.step(dt, { x: 0, y: i % 3 === 2 ? -1 : -0.6, look: { x: 0, y: 0 } });
    };
  }

  // --- the two-minute test --------------------------------------------------

  async quick({ onStep, signal }) {
    const { stage, valley } = this;
    await this.prepare();
    this.walker.home(); valley.update(0, true); this.game.send();
    const total = WITHOUT.length + SCALES.length + 6;
    const out = { kind: 'quick', stage: 6, at: new Date().toISOString(), phone: this.facts, batteryStart: await battery(), cases: {}, full: [], limits: LIMITS };
    // A check here on a slow machine may take one share of the cases: [which, of how many].
    const [share, shares] = TIMES.share ?? [0, 1]; let done = 0, job = 0; const mine = () => job++ % shares === share;
    const say = (name) => { console.debug('test:', name); onStep?.(name, done++ / total); };
    const frame = (dt, show) => { valley.simulate(dt); return stage.drawFrame({ dt, toScreen: show }); };
    const time = async (id, name, f = frame) => { if (id !== 'all' && !mine()) return; say(name); out.cases[id] = { name, ...await saturate(stage, f, { signal }) }; };
    try {
      stage.renderScale = FULL_SCALE;
      await time('all', 'The whole view');
      for (const [id, name, parts] of WITHOUT) {
        const p = parts(valley), was = p.map((o) => o.visible);
        p.forEach((o) => { o.visible = false; });
        try { await time(id, name); } finally { p.forEach((o, i) => { o.visible = was[i]; }); }
      }
      await time('sim', 'Without wind and water moving', (dt, show) => stage.drawFrame({ dt, toScreen: show }));
      await time('shadow', 'Redrawing the shadows every frame', (dt, show) => { valley.light.sun.shadow.needsUpdate = true; return frame(dt, show); });
      for (const scale of SCALES) {
        if (!mine()) continue;
        say(`The whole view, ${Math.round(stage.outputSize[1] * scale)} lines`);
        stage.renderScale = scale;
        out.full.push({ scale, lines: Math.round(stage.outputSize[1] * scale), ...await saturate(stage, frame, { signal }) });
      }
      stage.renderScale = FULL_SCALE;
      say('Walking about');
      const go = this.stroll();
      out.walk = await timeProcessor(() => go(1 / 30), { signal });
      say('Bringing a house down');
      out.havoc = await this.havoc(signal);
      this.game.powers.calmDown(); this.walker.home(); valley.update(0, true); this.game.send();
      await time('again', 'The whole view again, warmer');
      out.batteryEnd = await battery();
      return out;
    } finally { this.restore(); }
  }

  // The heaviest moment there is: a house crushed, then torn at by a whirlwind.
  async havoc(signal) {
    const { valley, walker, game } = this, { powers } = game, p = valley.home; let h = null, near = 1e9; for (const q of valley.places.homes) { const at = valley.where({ x: q.lx, z: q.lz }), d = Math.hypot(at.x - p.x, at.z - p.z); if (q.plan !== 5 && d < near) { near = d; h = { ...at, y: q.y, q }; } }
    walker.home({ x: h.x + 4, z: h.z + 16, yaw: 0.2, pitch: -0.04 }); valley.update(0, true); const still = { x: 0, y: 0, look: { x: 0, y: 0 } }; for (let i = 0; i < 5; i++) game.step(1 / 30, still);
    const blow = { x: h.q.lx, y: h.q.y + 2.4, z: h.q.lz, d: { x: 0, y: 0, z: -1 }, what: { kind: 'house', of: h.q } }, t = performance.now(); powers.crush(blow); const first = performance.now() - t; powers.choose('wind'); powers.begin(this.stage.canvas.clientWidth * 0.5, this.stage.canvas.clientHeight * 0.55);
    const run = await timeProcessor(() => game.step(1 / 30, still), { signal }); powers.end(); return { ...run, blow: +first.toFixed(1), pieces: powers.bodies.things.length };
  }

  // --- the fifteen-minute test ----------------------------------------------

  // Strolls through the valley at 30 fps like a real session, with the game's
  // own governor choosing how finely to draw. Once a minute it lets the chip
  // run flat out for a second to see how much speed heat has taken.
  async heat({ onStep, onSample, signal, pacer }) {
    const { stage, valley } = this;
    await this.prepare();
    this.walker.home(); valley.update(0, true); this.game.send();
    const out = { kind: 'heat', stage: 6, at: new Date().toISOString(), phone: this.facts, batteryStart: await battery(), probes: [], samples: [], hidden: 0, limits: LIMITS, planned: TIMES.heatMs / 60_000 };
    const onHide = () => { if (document.hidden) out.hidden++; };
    document.addEventListener('visibilitychange', onHide);
    const wasStep = pacer.step, go = this.stroll(true), gov = pacer.governor;
    // Probes always stand in the same place and draw equally finely.
    const probe = async (ms = TIMES.probeMs) => {
      const now = stage.renderScale;
      this.game.powers.calmDown(); this.walker.home(); valley.update(0, true); this.game.send(); stage.renderScale = FULL_SCALE;
      const r = await saturate(stage, (dt, show) => stage.drawFrame({ dt, toScreen: show }), { warmMs: 150, runMs: ms, signal });
      stage.renderScale = now;
      return r;
    };
    try {
      onStep?.('Measuring your phone while it is cool', 0);
      gov.reset();
      const first = await probe();
      Object.assign(out, { cool: first.ms, scale: FULL_SCALE, lines: Math.round(stage.outputSize[1] * FULL_SCALE), draws: first.draws, tris: first.tris });
      const t0 = performance.now(), since = () => (performance.now() - t0) / 60_000;
      out.probes.push({ min: 0, ms: out.cool });
      let nextProbe = TIMES.probeEveryMs;

      while (performance.now() - t0 < TIMES.heatMs) {
        // Speed is counted from frames the graphics chip has finished, not
        // from frames it was sent.
        const cpus = [], done = []; let scales = 0;
        await new Promise((resolve, reject) => {
          const from = performance.now() + 300;     // settle after a probe
          pacer.onSent = (cpu) => {
            if (signal?.aborted) { reject(new Stopped()); return; }
            const now = performance.now();
            if (now >= from) { cpus.push(cpu); scales += stage.renderScale; }
            onStep?.(null, Math.min(1, (now - t0) / TIMES.heatMs), Math.max(0, TIMES.heatMs - (now - t0)));
            if (now >= from + TIMES.sampleMs && done.length > 2) resolve();
          };
          pacer.onFinished = (now) => { if (now >= from) done.push(now); };
          pacer.step = (dt) => { go(dt); stage.drawFrame({ dt }); };
          pacer.start();
        }).finally(() => { pacer.stop(); pacer.onSent = pacer.onFinished = null; });
        const gaps = done.slice(1).map((t, i) => t - done[i]);
        out.samples.push({
          min: +since().toFixed(2),
          fps: +(gaps.length / (done.at(-1) - done[0]) * 1000).toFixed(1),
          late: +(gaps.filter((g) => g > 1000 / LIMITS.fps * 1.5).length / gaps.length * 100).toFixed(1),
          worst: Math.round(percentile(gaps, 0.99)), cpu: +median(cpus).toFixed(1), cpu95: +percentile(cpus, 0.95).toFixed(1), scale: +(scales / Math.max(1, cpus.length)).toFixed(3),
        });
        if (performance.now() - t0 >= nextProbe) {
          nextProbe += TIMES.probeEveryMs;
          const r = await probe();
          out.probes.push({ min: +since().toFixed(2), ms: r.ms, hw: r.hw });
          onSample?.(out);
        }
      }
      const r = await probe();
      out.probes.push({ min: +since().toFixed(2), ms: r.ms, hw: r.hw });
      out.finished = true;
      return out;
    } catch (e) {
      if (e instanceof Stopped && out.samples.length >= 3) { out.finished = false; return out; }
      throw e;
    } finally {
      pacer.stop(); pacer.step = wasStep;
      document.removeEventListener('visibilitychange', onHide);
      out.batteryEnd = await battery();
      out.verdict = out.probes.length ? heatVerdict(out) : null;
      this.restore();
    }
  }

  restore() { this.game.powers.calmDown(); this.stage.renderScale = FULL_SCALE; this.walker.home(); this.valley.update(0, true); }
}

export function heatVerdict(out) {
  const tail = out.samples.slice(-Math.max(3, Math.round(out.samples.length / 5))), mean = (k) => tail.reduce((a, s) => a + s[k], 0) / Math.max(1, tail.length);
  const hot = Math.max(...out.probes.slice(-3).map((p) => p.ms)), slowdown = hot / out.cool;
  return {
    fps: +mean('fps').toFixed(1), late: +mean('late').toFixed(1), cpu: +mean('cpu').toFixed(1), hot, slowdown: +slowdown.toFixed(2),
    lines: Math.round(out.lines / out.scale * mean('scale')),
    holds: tail.length > 0 && tail.every((s) => s.fps >= LIMITS.fps - 0.7 && s.late <= 2),
  };
}

export { Stopped };
