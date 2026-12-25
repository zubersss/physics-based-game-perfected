// How a frame is timed.
//
// A phone's screen hides the real cost of a frame: 9 ms and 30 ms of work can
// both show as "30 fps". So the test draws off-screen as fast as the graphics
// chip can take it, three frames queued at a time, and counts how many finish.
// Where the browser offers hardware timers they are read as a second opinion.
const QUEUE = 3;
export const TIMES = { warmMs: 700, runMs: 2200, probeMs: 1200, heatMs: 15 * 60_000, sampleMs: 10_000, probeEveryMs: 60_000, minFrames: 4 };
Object.assign(TIMES, globalThis.__testTimes);   // shortened by tools/check.mjs only

export const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
export const percentile = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const round = (x, d = 2) => (x == null ? null : +x.toFixed(d));

export class Stopped extends Error {}

export async function saturate(stage, frame, { warmMs = TIMES.warmMs, runMs = TIMES.runMs, signal, minFrames = TIMES.minFrames } = {}) {
  const queue = [], cpu = [], hw = [];
  let frames = 0, start = 0, lastShow = 0, timerBusy = false;
  const phaseStart = performance.now();
  // The first frames build shaders; wait for them outside the timing.
  // They also give the true draw count: replayed objects are only counted by
  // three.js in the frame that records them.
  let draws = 0, tris = 0;
  for (let i = 0; i < 2; i++) {
    const n = frame(1 / 60, i === 1);
    draws = Math.max(draws, n.drawCalls); tris = Math.max(tris, Math.round(n.triangles));
    await stage.gpuDone();
  }
  const warmFrom = performance.now();

  for (;;) {
    if (signal?.aborted) throw new Stopped();
    const now = performance.now();
    if (!start && now - warmFrom >= warmMs) { start = now; frames = 0; cpu.length = hw.length = 0; }
    if (start && now - start >= runMs && frames >= minFrames) break;

    const show = now - lastShow > 300;
    if (show) lastShow = now;
    const timed = stage.renderer.backend.hasTimestamp && !timerBusy;
    if (timed) stage.timer.begin();
    const t0 = performance.now();
    frame(1 / 60, show);
    cpu.push(performance.now() - t0);
    if (timed) {
      timerBusy = true;
      stage.timer.end().then((r) => { if (r?.delta > 0) hw.push(r.delta); }).catch(() => {}).finally(() => { timerBusy = false; });
    }
    queue.push(stage.gpuDone());
    if (queue.length >= QUEUE) await queue.shift();
    frames++;
  }
  const elapsed = performance.now() - start;
  await Promise.all(queue);
  return {
    ms: round(elapsed / frames), cpu: round(median(cpu)), hw: round(median(hw)),
    frames, draws, tris, pixels: stage.outputSize[0] * stage.outputSize[1], setup: Math.round(warmFrom - phaseStart),
  };
}

export async function timeProcessor(step, { runMs = TIMES.runMs, signal } = {}) {
  const t = [];
  const from = performance.now();
  while (performance.now() - from < runMs || t.length < 10) {
    if (signal?.aborted) throw new Stopped();
    const t0 = performance.now(); step(); t.push(performance.now() - t0);
    if (t.length % 4 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return { ms: round(median(t)), worst: round(percentile(t, 0.95)), frames: t.length };
}

export function phoneFacts(stage) {
  const a = stage.adapter, i = a?.info ?? {};
  let glName = null;
  if (stage.gl) {
    const ext = stage.gl.getExtension('WEBGL_debug_renderer_info');
    glName = stage.gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : stage.gl.RENDERER);
  }
  const L = a?.limits ?? {};
  return {
    browser: navigator.userAgent, webgpu: stage.webgpu, hasGpuApi: !!navigator.gpu, secure: isSecureContext, framed: self !== top,
    gpu: [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') || glName,
    fallbackAdapter: i.isFallbackAdapter ?? null, deviceNote: stage.deviceNote ?? null,
    features: a ? [...a.features].sort() : [],
    limits: { buffer: L.maxBufferSize, storage: L.maxStorageBufferBindingSize, vertexStorage: L.maxStorageBuffersInVertexStage, texture: L.maxTextureDimension2D, workgroup: L.maxComputeInvocationsPerWorkgroup },
    screen: { css: [innerWidth, innerHeight], full: [screen.width, screen.height], dpr: devicePixelRatio, output: stage.outputSize, whole: !!document.fullscreenElement, mayBe: !!document.fullscreenEnabled },
    cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory ?? null,
  };
}

export async function battery() {
  try { const b = await navigator.getBattery(); return { level: b.level, charging: b.charging }; } catch { return null; }
}

// Measures the screen's own refresh interval.
export function refreshMs(n = 40) {
  return new Promise((done) => {
    const t = [];
    const f = (now) => { t.push(now); if (t.length > n) done(round(median(t.slice(1).map((x, i) => x - t[i])))); else requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
}
