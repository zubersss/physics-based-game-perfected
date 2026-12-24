import * as THREE from 'three/webgpu';
import * as load from './loads.js';
import { saturate, timeProcessor, phoneFacts, battery, refreshMs, median, percentile, TIMES, Stopped } from './measure.js';
import { LIMITS } from '../engine/stage.js';

const SCALES = [1, 0.85, 0.7, 0.6, 0.5];

// How much slower this phone draws once hot, measured on an S23 Ultra on
// 24 December 2026: 23.6 ms cool, 35.7 ms from minute four on.
const HEAT_SLOWDOWN = 1.5;

// A frame with the finished valley's whole allowance in it, shadows included.
const FULL = { boulderTris: 262_000, boulderDraws: 86, blades: 56_000, leaves: 30_000, debris: 10_000, water: 256 };

export class SpeedTest {
  constructor(stage, walker) {
    this.stage = stage; this.walker = walker;
    this.origin = { x: 0, z: 60 };
  }

  async prepare() {
    if (!this.tex) this.tex = await load.loadTextures(this.stage);
    this.facts ??= { ...phoneFacts(this.stage), refreshMs: await refreshMs(), textures: { format: this.tex.format, ms: this.tex.ms, error: this.tex.error } };
  }

  mount(parts) {
    const m = { parts, computes: parts.flatMap((p) => p.computes ?? []) };
    for (const p of parts) this.stage.scene.add(p.object);
    const init = parts.flatMap((p) => p.init ?? []);
    if (init.length) { this.stage.renderer.updateFrame(0); this.stage.renderer.compute(init); }
    return m;
  }
  unmount(m) { for (const p of m.parts) { this.stage.scene.remove(p.object); p.dispose(); } }

  frameOf(m) {
    return (dt, show) => { load.tickWind(dt); return this.stage.drawFrame({ computes: m.computes, toScreen: show, dt }); };
  }

  fullLoad() {
    const o = this.origin, F = Object.fromEntries(Object.entries(FULL).map(([k, v]) => [k, k === 'water' ? v : Math.ceil(v * TIMES.load)]));
    const gpuSim = this.stage.webgpu;
    return this.mount([
      load.boulders({ triangles: F.boulderTris, draws: F.boulderDraws, tex: this.tex, shadows: true, origin: o }),
      load.leafCards({ count: F.leaves, origin: o }),
      ...(gpuSim ? [load.grass({ count: F.blades, origin: o }), load.debris({ count: F.debris, origin: o }), load.water({ n: F.water, origin: o })] : []),
    ]);
  }

  mountBoulders() { return this.mount([load.boulders({ triangles: 262_000, draws: 86, tex: this.tex, shadows: true, origin: this.origin })]); }

  // --- the two-minute test --------------------------------------------------

  async quick({ onStep, signal }) {
    const { stage, origin } = this;
    await this.prepare();
    this.walker.home();
    const N = (x) => Math.ceil(x * TIMES.load);
    const b = (triangles, draws, shadows = false) => () => [load.boulders({ triangles: N(triangles), draws: N(draws), tex: this.tex, shadows, origin })];
    const cases = [
      { id: 'empty', name: 'Empty valley', parts: () => [] },
      { id: 'tri250', name: '250,000 triangles', parts: b(250_000, 50) },
      { id: 'tri1000', name: '1 million triangles', parts: b(1_000_000, 100) },
      { id: 'tri2000', name: '2 million triangles', parts: b(2_000_000, 100) },
      { id: 'draw200', name: '200 draw calls', parts: b(250_000, 200) },
      { id: 'draw400', name: '400 draw calls', parts: b(250_000, 400) },
      { id: 'shadow', name: 'Soft sun shadows', parts: b(250_000, 50, true) },
      { id: 'leaf20', name: '20,000 leaf cards', parts: () => [load.leafCards({ count: N(20_000), origin })] },
      { id: 'leaf60', name: '60,000 leaf cards', parts: () => [load.leafCards({ count: N(60_000), origin })] },
      { id: 'shafts', name: 'Light shafts through leaves', shafts: true, parts: () => [load.leafCards({ count: N(20_000), origin })] },
      { id: 'grass50', name: '50,000 grass blades', gpu: true, parts: () => [load.grass({ count: N(50_000), origin })] },
      { id: 'grass150', name: '150,000 grass blades', gpu: true, parts: () => [load.grass({ count: N(150_000), origin })] },
      { id: 'debris', name: '50,000 loose leaves', gpu: true, parts: () => [load.debris({ count: N(50_000), origin })] },
      { id: 'water256', name: 'Water, 256 × 256 cells', gpu: true, parts: () => [load.water({ n: 256, origin })] },
      { id: 'water512', name: 'Water, 512 × 512 cells', gpu: true, parts: () => [load.water({ n: 512, origin })] },
    ].filter((c) => !c.gpu || stage.webgpu);

    const bodies = [60, 150, 300];
    const total = cases.length + SCALES.length + bodies.length + 1;
    const out = { kind: 'quick', at: new Date().toISOString(), phone: this.facts, batteryStart: await battery(), cases: {}, full: [], bodies: [], limits: LIMITS };
    let done = 0;
    const say = (name) => { console.debug('test:', name); onStep?.(name, done++ / total); };

    try {
      stage.renderScale = 0.7;
      for (const c of cases) {
        say(c.name);
        stage.shafts = !!c.shafts;
        const m = this.mount(c.parts());
        try { out.cases[c.id] = { name: c.name, ...await saturate(stage, this.frameOf(m), { signal }) }; }
        catch (e) { if (e instanceof Stopped) throw e; out.cases[c.id] = { name: c.name, error: String(e?.message ?? e) }; }
        finally { this.unmount(m); }
      }
      stage.shafts = true;
      const m = this.fullLoad();
      try {
        for (const scale of SCALES) {
          say(`Everything at once, ${Math.round(stage.outputSize[1] * scale)} lines`);
          stage.renderScale = scale;
          const r = { scale, lines: Math.round(stage.outputSize[1] * scale), ...await saturate(stage, this.frameOf(m), { signal }) };
          r.draws = Math.max(r.draws, out.full[0]?.draws ?? 0); r.tris = Math.max(r.tris, out.full[0]?.tris ?? 0);
          out.full.push(r);
        }
      } finally { this.unmount(m); }
      for (const n of bodies) {
        say(`${n} rigid pieces`);
        const w = await load.rigidBodies(n);
        try { out.bodies.push({ count: n, ...await timeProcessor(() => w.step(), { signal }) }); } finally { w.dispose(); }
      }
      say('Checking for heat slowdown');
      stage.renderScale = 0.7; stage.shafts = false;
      const e = this.mount([]);
      try { out.emptyAgain = await saturate(stage, this.frameOf(e), { signal }); } finally { this.unmount(e); }
      out.batteryEnd = await battery();
      return out;
    } finally { this.restore(); }
  }

  // --- the fifteen-minute test ----------------------------------------------

  // Plays the full load at 30 fps like a real session. Once a minute it lets
  // the chip run flat out for a second to see how much speed heat has taken.
  async heat({ onStep, onSample, signal, pacer }) {
    const { stage, walker } = this;
    await this.prepare();
    walker.home();
    const out = { kind: 'heat', at: new Date().toISOString(), phone: this.facts, batteryStart: await battery(), probes: [], samples: [], hidden: 0, limits: LIMITS, planned: TIMES.heatMs / 60_000 };
    stage.shafts = true;
    const m = this.fullLoad();
    const pile = await load.rigidBodies(120);
    const frame = this.frameOf(m);
    const onHide = () => { if (document.hidden) out.hidden++; };
    document.addEventListener('visibilitychange', onHide);
    const wasStep = pacer.step;
    try {
      onStep?.('Finding a resolution your phone can hold', 0);
      for (const scale of SCALES) {
        stage.renderScale = scale;
        const r = await saturate(stage, frame, { runMs: TIMES.probeMs, signal });
        out.scale = scale; out.lines = Math.round(stage.outputSize[1] * scale);
        out.draws = Math.max(out.draws ?? 0, r.draws); out.tris = Math.max(out.tris ?? 0, r.tris);   // recorded once, on the first try
        out.cool = r.ms;
        if (r.ms <= LIMITS.gpuMs / HEAT_SLOWDOWN) break;
      }
      const t0 = performance.now();
      out.probes.push({ min: 0, ms: out.cool });
      let nextProbe = TIMES.probeEveryMs, yaw = 0;

      while (performance.now() - t0 < TIMES.heatMs) {
        // Play for one sample period. Speed is counted from frames the
        // graphics chip has finished, not from frames it was sent.
        const cpus = [], done = [];
        await new Promise((resolve, reject) => {
          const from = performance.now() + 300;     // settle after a probe
          pacer.onSent = (cpu) => {
            if (signal?.aborted) { reject(new Stopped()); return; }
            const now = performance.now();
            if (now >= from) cpus.push(cpu);
            onStep?.(null, Math.min(1, (now - t0) / TIMES.heatMs), Math.max(0, TIMES.heatMs - (now - t0)));
            if (now >= from + TIMES.sampleMs && done.length > 2) resolve();
          };
          pacer.onFinished = (now) => { if (now >= from) done.push(now); };
          pacer.step = (dt) => {
            yaw += dt * 0.12;
            walker.camera.rotation.set(0.02, Math.sin(yaw) * 0.35, 0);
            walker.camera.updateMatrixWorld();
            pile.step();
            frame(dt, true);
          };
          pacer.start();
        }).finally(() => { pacer.stop(); pacer.onSent = pacer.onFinished = null; });
        const min = (performance.now() - t0) / 60_000;
        const gaps = done.slice(1).map((t, i) => t - done[i]);
        const s = {
          min: +min.toFixed(2),
          fps: +(gaps.length / (done.at(-1) - done[0]) * 1000).toFixed(1),
          late: +(gaps.filter((g) => g > 1000 / LIMITS.fps * 1.5).length / gaps.length * 100).toFixed(1),
          worst: Math.round(percentile(gaps, 0.99)), cpu: +median(cpus).toFixed(1), cpu95: +percentile(cpus, 0.95).toFixed(1),
        };
        out.samples.push(s);
        if (performance.now() - t0 >= nextProbe) {
          nextProbe += TIMES.probeEveryMs;
          const r = await saturate(stage, frame, { warmMs: 150, runMs: TIMES.probeMs, signal });
          out.probes.push({ min: +min.toFixed(2), ms: r.ms, hw: r.hw, pixels: r.pixels });
          onSample?.(out);
        }
      }
      const r = await saturate(stage, frame, { warmMs: 150, runMs: TIMES.probeMs, signal });
      out.probes.push({ min: +((performance.now() - t0) / 60_000).toFixed(2), ms: r.ms, hw: r.hw });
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
      this.unmount(m); pile.dispose(); this.restore();
    }
  }

  restore() { this.stage.renderScale = 0.7; this.stage.shafts = false; this.walker.home(); }
}

export function heatVerdict(out) {
  const tail = out.samples.slice(-Math.max(3, Math.round(out.samples.length / 5)));
  const hot = Math.max(...out.probes.slice(-3).map((p) => p.ms));
  const slowdown = hot / out.cool;
  return {
    fps: +(tail.reduce((a, s) => a + s.fps, 0) / Math.max(1, tail.length)).toFixed(1),
    late: +(tail.reduce((a, s) => a + s.late, 0) / Math.max(1, tail.length)).toFixed(1),
    hot, slowdown: +slowdown.toFixed(2),
    // What a frame may cost on a cool phone so that it still fits when hot.
    coolBudget: +(LIMITS.gpuMs / Math.max(1, slowdown)).toFixed(1),
    holds: tail.length > 0 && tail.every((s) => s.fps >= LIMITS.fps - 0.7 && s.late <= 2) && hot <= LIMITS.gpuMs,
  };
}

export { Stopped };
