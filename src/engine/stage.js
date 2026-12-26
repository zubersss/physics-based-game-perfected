// The stage: renderer, camera, the picture pipeline and frame pacing.
// Everything the game draws, including the speed test, goes through here.
import * as THREE from 'three/webgpu';
import { pass, mrt, output, velocity, vec3, vec4, float, uv, uniform, mix, smoothstep, luminance, hash, screenCoordinate, screenSize, vec2, Fn, If, min, max, exp, perspectiveDepthToViewZ, cameraNear, cameraFar, projectionDepth, getViewPosition } from 'three/tsl';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { detail, Governor, RUNGS, FIRST } from './detail.js';
import { installRowUploads } from './rows.js';
import { Eye } from './eye.js';

// The packed colour buffer has no alpha channel, so three.js would leave alpha
// out of every shader, and see-through surfaces need it to blend.
const outputType = THREE.NodeBuilder.prototype.getOutputType;
THREE.NodeBuilder.prototype.getOutputType = function (i) { const t = outputType.call(this, i); return t === 'vec3' ? 'vec4' : t; };

// The one limit left: a frame has to be ready when the next is due. How much is
// drawn in that time is for the phone to say, see detail.js.
export const LIMITS = { fps: 30, frameMs: 33 };

// The finished picture has as many dots as the screen, except on the plainest
// step: there it has this many, and the phone's own scaler does the rest.
const PLAIN_PIXELS = 2_500_000;

// The painter's hand, and his eye. What is near is drawn crisp: each point is
// set off against its four neighbours, as far as it can be without a halo.
// Further off a point looks a few pixels along four lines and takes its colour
// mostly from the lines along which least changes, so tone gathers into short
// strokes that follow branches and banks, and edges stay clean. The strokes are
// part of the picture, not laid over it, and move with the world.
const LINES = [[0.98, 0.2], [0.55, 0.83], [-0.2, 0.98], [-0.83, 0.55]];
const tone = (c) => luminance(c).add(0.02).log2();
const finish = (picture, depth) => Fn(() => {
  const at = uv(), px = vec2(1).div(screenSize), here = picture.sample(at).rgb.max(0).toVar(), size = screenSize.y.div(880);
  const away = perspectiveDepthToViewZ(depth.sample(at).r, cameraNear, cameraFar).negate().toVar();
  // Crisp: worked out on a folded scale, where nothing is brighter than one.
  const fold = (c) => c.div(luminance(c).add(1)), side = (x, y) => fold(picture.sample(at.add(vec2(x, y).mul(px))).rgb.max(0)).toVar();
  const n = side(0, -1), s = side(0, 1), e = side(1, 0), w = side(-1, 0), c = fold(here).toVar(), lo = min(min(n, s), min(e, w)), hi = max(max(n, s), max(e, w));
  const most = min(min(lo, c).div(max(hi, 1e-4).mul(4)), max(hi, c).oneMinus().max(0).div(max(lo.oneMinus(), 1e-3).mul(4))).toVar(), lobe = min(min(most.r, min(most.g, most.b)), 0.1875).mul(CRISP).mul(mix(1, 0.62, smoothstep(40, 160, away))).toVar();
  const sharp = c.sub(n.add(s).add(e).add(w).mul(lobe)).div(float(1).sub(lobe.mul(4))).clamp(0, 0.985), crisp = sharp.div(luminance(sharp).oneMinus().max(0.015)).toVar();
  // Strokes, for the distance.
  const far = smoothstep(FROM, FROM.mul(5), away).mul(MOST).toVar(), painted = crisp.toVar();
  If(far.greaterThan(0.02), () => {
  const t0 = tone(here).toVar(), sum = here.mul(0.06).toVar(), all = float(0.06).toVar(), reach = size.mul(STROKE);
  for (const [x, y] of LINES) for (const way of [1, -1]) {
    const step1 = vec2(x, y).mul(px).mul(reach).mul(way), a = picture.sample(at.add(step1)).level(0).rgb.max(0).toVar(), b = picture.sample(at.add(step1.mul(2.3))).level(0).rgb.max(0).toVar();
    const ta = tone(a), tb = tone(b), mean = ta.add(tb).add(t0).div(3), spread = ta.sub(mean).pow(2).add(tb.sub(mean).pow(2)).add(t0.sub(mean).pow(2));
    const k = float(1).div(spread.mul(26).add(0.09).pow(2)).mul(0.01);
    sum.addAssign(a.add(b).add(here.mul(0.5)).div(2.5).mul(k)); all.addAssign(k);
  }
  const relief = tone(e.add(n)).sub(tone(w.add(s))).clamp(-1, 1).mul(0.05).mul(far);
  painted.assign(mix(crisp, sum.div(all), far).mul(float(1).sub(relief)));
  });
  return painted;
})();
const CRISP = uniform(0.85), FROM = uniform(16), MOST = uniform(0.55);
const STROKE = uniform(1.5);

// The upscaler judges whether a point is still the one it knew as if nothing
// in the world but the camera moved. Somebody the camera follows then loses his
// history every frame, and runs about in raw jagged pixels. And it holds on to
// old specks of colour, to keep twigs sharp, which leaves dots behind on moving
// hands and hems. So whatever moves by itself is compared with how far off it
// was a frame ago, and nothing old is held on to there.
function keepsPace(taau) {
  const R = taau._reprojection, uvOf = R.getHistoryUV, depthOf = R.getPreviousDepth, near = taau.depthThreshold; let at = null, was = null;
  R.getHistoryUV = function (uvNode, texel) { at = texel; return was = uvOf.call(this, uvNode, texel).toVar(); };
  R.getPreviousDepth = function (uvNode, range) {
    const now = projectionDepth(this.depthNode.load(at).r, range.x, range.y).toVar(), then = projectionDepth(this.previousDepthNode.sample(uvNode).r, range.x, range.y).toVar(), here = this.cameraWorldMatrix.mul(vec4(getViewPosition(uv(), now, this.cameraProjectionMatrixInverse), 1));
    const old = this.previousCameraProjectionMatrix.mul(this.previousCameraViewMatrix.mul(vec4(here.xyz, 1))).toVar(), still = old.xy.div(old.w).mul(vec2(0.5, -0.5)).add(0.5), goes = still.sub(was).mul(screenSize).length().greaterThan(1.2);
    // Close by, nothing is too thin to draw: there it need not hold on either, and a passing shadow leaves no specks.
    const world = depthOf.call(this, uvNode, range).toVar(), before = goes.select(then, world), thin = goes.not().and(now.greaterThan(range.x.div(10).oneMinus()));
    return thin.select(world, now.sub(before).greaterThan(near).select(before, now.add(near * 4)));
  };
}

export class Stage {
  stroke = STROKE; crisp = CRISP; strokesFrom = FROM; strokes = MOST;   // the brush: length in pixels, how crisp near things are, where strokes begin (m) and how strong they get
  moonlit = uniform(0);                                     // 1 at night, when the eye loses colour
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38.3, 2, 0.12, 9000);
    this.points = RUNGS[FIRST][1]; this.renderScale = 0.65;
    this.shafts = false;
    this.pipelines = new Map();
    this.grain = uniform(0);
    this.exposure = uniform(0.55);
    this.tone = uniform(1); this.wash = uniform(new THREE.Vector3(1, 1, 1));
  }

  async init({ forceWebGL = false } = {}) {
    const adapter = !forceWebGL && navigator.gpu
      ? await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)
      : null;
    this.adapter = adapter;
    const device = adapter ? await this.openDevice(adapter) : null;
    const r = this.renderer = new THREE.WebGPURenderer({
      canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance',
      forceWebGL: !device, ...(device && { device }),
    });
    r.frameAutoUpdate = false;       // this file decides when a frame starts
    r.info.autoReset = true;
    r.toneMapping = THREE.NoToneMapping;      // the film curve is part of the finish, below
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    await r.init();
    installRowUploads(r.backend);
    this.webgpu = r.backend.isWebGPUBackend === true;
    this.device = this.webgpu ? r.backend.device : null;
    this.gl = this.webgpu ? null : r.backend.gl;
    this.packed = this.webgpu && this.device.features.has('rg11b10ufloat-renderable');
    this.eye = this.webgpu ? new Eye() : null;
    this.timer = new THREE.GPUTimer(r);
    this.resize();
    addEventListener('resize', () => this.resize()); detail.on(() => this.resize());
    return this;
  }

  // Ask for the phone's own buffer limits: the defaults are too small for the
  // grass and water buffers. If that is refused, take what it will give, and
  // keep the reason so the speed test can report it.
  async openDevice(adapter) {
    const requiredFeatures = [...adapter.features].filter((f) => !f.startsWith('chromium'));
    const requiredLimits = {};
    for (const k of ['maxStorageBufferBindingSize', 'maxBufferSize', 'maxStorageBuffersPerShaderStage']) {
      if (adapter.limits[k] !== undefined) requiredLimits[k] = adapter.limits[k];
    }
    for (const ask of [{ requiredFeatures, requiredLimits }, { requiredFeatures }, {}]) {
      try { return await adapter.requestDevice(ask); } catch (e) { this.deviceNote = String(e?.message ?? e); }
      adapter = this.adapter = await navigator.gpu.requestAdapter();   // an adapter opens one device only
      if (!adapter) break;
    }
    return null;
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), ratio = this.ratio(detail.now.panel); this.shafts = detail.now.shafts; if (this.rays) this.rays.resolutionScale = detail.now.rays;
    if (ratio !== this.renderer.getPixelRatio() || w !== this.wide || h !== this.tall) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); } this.wide = w; this.tall = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.offscreen?.dispose();
    this.offscreen = null; this.draws(this.points);
  }
  ratio(panel) { const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight); return panel ? devicePixelRatio : Math.min(devicePixelRatio, Math.sqrt(PLAIN_PIXELS / (w * h))); }
  // Draw this many million points of the picture, or all of it if it has fewer.
  scaleFor(points) { const [w, h] = this.outputSize; return Math.min(1, Math.sqrt(points * 1e6 / (w * h))); }
  draws(points) { this.points = points; this.renderScale = +this.scaleFor(points).toFixed(3); }
  // How many points a rung really comes to on this screen.
  drawn(points, step) { const r = this.ratio(step > 0), all = this.canvas.clientWidth * this.canvas.clientHeight * r * r; return Math.min(points * 1e6, all); }

  // An off-screen copy of the display buffer. The speed test draws into it so
  // that the screen's refresh rate cannot hide the true cost of a frame.
  getOffscreen() {
    if (!this.offscreen) {
      const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.offscreen = new THREE.RenderTarget(s.x, s.y, { depthBuffer: false });
    }
    return this.offscreen;
  }

  get outputSize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return [s.x, s.y];
  }

  setSun(light) { this.sun = light; }

  // Built when first used. The drawing scale can change from frame to frame.
  pipeline() {
    const key = String(this.shafts);
    let p = this.pipelines.get(key);
    if (p) { if (p.scale !== this.renderScale) p.scenePass.setResolutionScale(p.scale = this.renderScale); return p; }

    const scenePass = pass(this.scene, this.camera, this.packed ? { type: THREE.UnsignedInt101111Type } : {});
    scenePass.setMRT(mrt({ output, velocity }));
    scenePass.setResolutionScale(this.renderScale);
    // Phones pay for every byte written per pixel. Colour fits in 4 bytes and
    // motion in 4, instead of 8 each.
    if (this.packed) {
      const colour = scenePass.getTexture('output'), motion = scenePass.getTexture('velocity');
      colour.format = THREE.RGBFormat;
      motion.format = THREE.RGFormat; motion.type = THREE.HalfFloatType;
    }
    const depth = scenePass.getTextureNode('depth');

    const upscaled = taau(scenePass.getTextureNode('output'), depth, scenePass.getTextureNode('velocity'), this.camera);
    upscaled.currentFrameWeight = uniform(0.05);
    upscaled.depthThreshold = 0.0008; this.upscaler = upscaled; keepsPace(upscaled);
    let rgb = finish(upscaled.getTextureNode(), depth);

    if (this.shafts) {
      const rays = godrays(depth, this.camera, this.sun);
      rays.resolutionScale = detail.now.rays; this.rays = rays;
      rays.raymarchSteps.value = 24;
      rays.density.value = 0.5;
      rays.maxDensity.value = 0.35;
      rgb = rgb.add(vec3(1.0, 0.72, 0.42).mul(rays.getTextureNode().r).mul(0.55));
    }

    const glow = bloom(upscaled, 0.12, 0.65, 1.0);
    glow.setResolutionScale?.(0.25);
    rgb = rgb.add(glow.rgb);

    // Film finish: cool shadows, warm lights, a curve that keeps strong autumn
    // colour strong (the stock ones bleach it), soft corner falloff.
    rgb = rgb.mul(this.exposure); if (this.eye) rgb = rgb.mul(this.eye.at(uv(), this.exposure));
    rgb = rgb.div(0.36).max(1e-4).pow(1.06).mul(0.36);            // contrast around middle grey
    const l = luminance(rgb).toVar();
    rgb = mix(rgb, vec3(l).mul(vec3(0.60, 0.88, 1.30)), this.moonlit.mul(smoothstep(1.3, 0.3, l)).mul(0.86));
    rgb = mix(vec3(l).mul(this.wash), rgb, this.tone).max(0);           // the colour drains when time stands still
    rgb = mix(rgb.mul(vec3(0.93, 0.99, 1.08)), rgb.mul(vec3(1.06, 1.0, 0.92)), smoothstep(0.04, 1.4, l));
    // Painters never use black. The deepest shade is lifted and turns a little
    // to grey-brown, by as much as measured in the reference paintings.
    rgb = rgb.mul(exp(l.div(-0.022)).mul(1.6).mul(this.moonlit.mul(0.6).oneMinus()).add(1));
    const s = luminance(rgb).toVar(); rgb = mix(rgb, s.mul(vec3(1.0, 0.97, 0.90)), exp(s.div(-0.12)).mul(0.22).mul(this.moonlit.oneMinus()));
    rgb = rgb.mul(rgb.mul(2.51).add(0.03)).div(rgb.mul(rgb.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1);
    const d = uv().sub(0.5).length();
    rgb = rgb.mul(smoothstep(0.35, 0.95, d).mul(0.2).oneMinus());
    const n = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931)).add(this.grain)).sub(0.5);
    rgb = rgb.mul(float(1).add(n.mul(0.03)));

    p = new THREE.RenderPipeline(this.renderer, vec4(rgb, 1));
    p.nodesToDispose = [scenePass, upscaled, glow]; p.scenePass = scenePass; p.scale = this.renderScale; p.look = this.eye?.look(scenePass.getTexture('output'));
    this.pipelines.set(key, p);
    return p;
  }

  // The next frame owes nothing to the last: after a leap, no ghosts of the old view.
  cut() { this.upscaler?._historyRenderTarget.setSize(8, 8); if (this.eye) this.eye.fresh = 2; }
  dropPipelines() {
    for (const p of this.pipelines.values()) {
      p.dispose();
      for (const n of p.nodesToDispose) n.dispose?.();
    }
    this.pipelines.clear();
  }

  // Draw one frame. `computes` run first. `toScreen: false` draws off-screen.
  drawFrame({ computes = null, toScreen = true, dt = 1 / 30 } = {}) {
    const r = this.renderer;
    r.updateFrame(dt);
    this.grain.value = (this.grain.value + 17.3) % 4096;
    if (computes?.length) r.compute(computes);
    r.setRenderTarget(toScreen ? null : this.getOffscreen());
    const p = this.pipeline(); if (p.drawn && p.look) { this.eye.pass(dt); r.compute(p.look); }      // from the picture before
    p.render(); p.drawn = true;
    r.setRenderTarget(null);
    return r.info.render;
  }

  // Resolves once the graphics chip has finished everything sent so far.
  gpuDone() {
    if (this.webgpu) return this.device.queue.onSubmittedWorkDone();
    const gl = this.gl;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        const s = gl.clientWaitSync(sync, 0, 0);
        if (s === gl.TIMEOUT_EXPIRED) ch.port2.postMessage(0);
        else { gl.deleteSync(sync); ch.port1.close(); resolve(); }
      };
      ch.port2.postMessage(0);
    });
  }
}

// Calls `step(dt)` at a steady 30 or 60 a second on any screen refresh rate.
//
// At most two frames may be waiting on the graphics chip. Without that cap a
// browser will happily accept 30 frames a second while the chip falls seconds
// behind, which feels like steering through treacle. Late frames are never
// "caught up", which would only make a stutter worse.
const MAX_WAITING = 2;

export class Pacer {
  constructor(stage, step) {
    this.stage = stage;
    this.step = step;
    this.period = 1000 / LIMITS.fps;
    this.running = false;
    this.waiting = 0;
    this.governor = new Governor(stage);
    this.onSent = null;       // (processor ms) after each frame is handed over
    this.onFinished = null;   // (time) when the graphics chip has finished it
  }
  // 30 pictures a second, or 60 if the player would rather have it smoother than richer.
  set fps(n) { this.period = this.governor.period = 1000 / n; this.governor.reset(); }
  start() {
    if (this.running) return;
    this.running = true;
    this.due = 0; this.last = 0; this.prevTick = 0; this.tickMs = 8;
    const tick = (now) => {
      if (!this.running) return;
      this.id = requestAnimationFrame(tick);
      if (this.prevTick) this.tickMs += (Math.min(now - this.prevTick, 40) - this.tickMs) * 0.05;
      this.prevTick = now;
      if (now < this.due - this.tickMs * 0.5 || this.waiting >= MAX_WAITING) return;
      this.due = now - this.due > this.period ? now + this.period : this.due + this.period;
      const gap = this.last ? now - this.last : this.period;
      this.last = now;
      const t0 = performance.now();
      this.step(Math.min(gap / 1000, 0.1));
      const alone = this.waiting++ === 0, sent = performance.now();
      this.stage.gpuDone().catch(() => {}).then(() => { const now = performance.now(); this.waiting--; this.governor.finished(sent, now, alone); this.onFinished?.(now); });
      const took = performance.now() - t0; this.governor.sent(took); this.onSent?.(took);
    };
    this.id = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this.id); }
}
