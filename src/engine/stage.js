// The stage: renderer, camera, the picture pipeline and frame pacing.
// Everything the game draws, including the speed test, goes through here.
import * as THREE from 'three/webgpu';
import { pass, mrt, output, velocity, vec3, vec4, float, uv, uniform, mix, smoothstep, luminance, interleavedGradientNoise, screenCoordinate, screenSize, vec2, Fn, If, dot, length, min, max, exp, sign } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { detail, dotsAt, Governor, RUNGS, FIRST } from './detail.js';
import { Eye } from './eye.js';
import { Glow } from './glow.js';
import { steady, unfold } from './steady.js';

// The packed colour buffer has no alpha channel, so three.js would leave alpha
// out of every shader, and see-through surfaces need it to blend.
const outputType = THREE.NodeBuilder.prototype.getOutputType;
THREE.NodeBuilder.prototype.getOutputType = function (i) { const t = outputType.call(this, i); return t === 'vec3' ? 'vec4' : t; };

// The one limit left: a frame has to be ready when the next is due. How much is
// drawn in that time is for the phone to say, see detail.js.
export const LIMITS = { fps: 30, frameMs: 33 };

// The last touch: each point is set off against its four neighbours, as far as
// it can be without a halo. A point the rebuild is not yet sure of is left
// softer, so that nothing raw is ever made to stand out.
const CRISP = uniform(0.92);
const finish = (picture, at = uv()) => Fn(() => {
  const px = vec2(1).div(screenSize), here = picture.sample(at).toVar(), c = here.rgb.max(0).toVar(), side = (x, y) => picture.sample(at.add(vec2(x, y).mul(px))).rgb.max(0).toVar();
  const n = side(0, -1), s = side(0, 1), e = side(1, 0), w = side(-1, 0), lo = min(min(n, s), min(e, w)), hi = max(max(n, s), max(e, w));
  // What moves shows its edges in steps for the few pictures it takes to know
  // them. Until then such a point borrows from the two on either side of it
  // along the edge, which irons the steps out and leaves the edge where it is.
  const bright = vec3(0.3, 0.5, 0.2), unsure = smoothstep(8, 2, here.a), slant = vec2(dot(e.sub(w), bright), dot(s.sub(n), bright)).toVar(), steep = length(slant).toVar();
  If(unsure.mul(steep).greaterThan(0.015), () => {
    const along = vec2(slant.y.negate(), slant.x).div(steep).toVar(), look = (t) => picture.sample(at.add(along.mul(t).mul(px))).rgb.max(0);
    const near2 = look(0.9).add(look(-0.9)).mul(0.5), far2 = look(2.1).add(look(-2.1)).mul(0.5);
    c.assign(mix(c, c.mul(0.34).add(near2.mul(0.40)).add(far2.mul(0.26)), unsure.mul(smoothstep(0.015, 0.07, steep))));
  });
  const most = min(min(lo, c).div(max(hi, 1e-4).mul(4)), max(hi, c).oneMinus().max(0).div(max(lo.oneMinus(), 1e-3).mul(4))).toVar(), lobe = min(min(most.r, min(most.g, most.b)), 0.1875).mul(CRISP).mul(smoothstep(0, 7, here.a).mul(0.75).add(0.25)).toVar();
  return unfold(c.sub(n.add(s).add(e).add(w).mul(lobe)).div(float(1).sub(lobe.mul(4))).clamp(0, 0.985));
})();

// A stroke of the blade (powers/blade.js) goes through the picture as well: for a sixth
// of a second the two halves of the view stand a little apart along it, and it glows.
// `line`: its middle and its direction on the glass, `how`: half its length, how far
// the halves slip and how bright it is.
const slit = (line, how) => {
  const wide = vec2(screenSize.x.div(screenSize.y), 1), q = uv().sub(line.xy).mul(wide).toVar(), s = dot(q, vec2(line.w.negate(), line.z)).toVar(), t = dot(q, line.zw).abs().div(how.x).toVar();
  return { at: uv().add(line.zw.div(wide).mul(how.y).mul(sign(s)).mul(smoothstep(1.25, 0.9, t))), glow: exp(s.abs().mul(-900)).mul(2.2).add(exp(s.abs().mul(-130)).mul(0.5)).mul(smoothstep(1.02, 0.8, t)).mul(how.z).mul(vec3(1.5, 1.1, 2.3)) };
};

export class Stage {
  crisp = CRISP;                                            // how far each point is set off against its neighbours
  moonlit = uniform(0);                                     // 1 at night, when the eye loses colour
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38.3, 2, 0.12, 9000);
    this.points = RUNGS[FIRST][1]; this.renderScale = 0.65;
    this.shafts = false;
    this.pipelines = new Map();
    this.exposure = uniform(0.55);
    this.tone = uniform(1); this.hurt = uniform(0); this.flash = uniform(0); this.wash = uniform(new THREE.Vector3(1, 1, 1));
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
    this.webgpu = r.backend.isWebGPUBackend === true;
    // A shadow map has one size only. Said outright, it may be looked up anywhere,
    // also where only some points of a picture do so.
    if (this.webgpu) Object.getPrototypeOf(r.backend.createNodeBuilder(new THREE.Mesh(), r)).generateTextureCompare = (t, name, at, than, layer, offset) => `textureSampleCompareLevel( ${[name, `${name}_sampler`, at, layer, than, offset].filter(Boolean).join(', ')} )`;
    this.device = this.webgpu ? r.backend.device : null;
    this.gl = this.webgpu ? null : r.backend.gl;
    this.packed = this.webgpu && this.device.features.has('rg11b10ufloat-renderable');
    this.eye = this.webgpu ? new Eye() : null; this.glow = this.webgpu ? new Glow() : null;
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
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), ratio = this.ratio(detail.now.dots); this.shafts = detail.now.shafts; if (this.rays) this.rays.resolutionScale = detail.now.rays;
    if (ratio !== this.renderer.getPixelRatio() || w !== this.wide || h !== this.tall) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); } this.wide = w; this.tall = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.offscreen?.dispose();
    this.offscreen = null; this.draws(this.points);
  }
  ratio(dots) { const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight); return Math.min(devicePixelRatio, Math.sqrt(dots / (w * h))); }
  // Draw this many million points of the picture, or all of it if it has fewer.
  scaleFor(points) { const [w, h] = this.outputSize; return Math.min(1, Math.sqrt(points * 1e6 / (w * h))); }
  draws(points) { this.points = points; this.renderScale = +this.scaleFor(points).toFixed(3); }
  // How many points a rung really comes to on this screen.
  drawn(points, step) { const r = this.ratio(dotsAt(step)), all = this.canvas.clientWidth * this.canvas.clientHeight * r * r; return Math.min(points * 1e6, all); }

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
    const key = String(this.shafts) + (this.slit ? ' cut' : '');      // only where there is something to cut does the picture come apart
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

    const upscaled = this.upscaler = steady(scenePass.getTextureNode('output'), depth, scenePass.getTextureNode('velocity'), this.camera);
    const S = this.slit, parted = S ? slit(S.line ??= uniform(new THREE.Vector4(0.5, 0.5, 1, 0)), S.how ??= uniform(new THREE.Vector3(1, 0, 0))) : null;
    let rgb = finish(upscaled.getTextureNode(), parted?.at); if (parted) rgb = rgb.add(parted.glow);

    if (this.shafts) {
      const rays = godrays(depth, this.camera, this.sun);
      rays.resolutionScale = detail.now.rays; this.rays = rays;
      rays.raymarchSteps.value = 24;
      rays.density.value = 0.5;
      rays.maxDensity.value = 0.35;
      rgb = rgb.add(vec3(1.0, 0.72, 0.42).mul(rays.getTextureNode().r).mul(0.55));
    }
    const raw = this.country ? rgb.toVar() : null;

    let bright = null, halo = null;                             // the shine round what is bright: at night it is laid on last, so lamps keep their gold
    if (this.glow) { halo = this.glow.at(uv()).mul(0.12).toVar(); rgb = rgb.add(halo.mul(this.moonlit.oneMinus())); }
    else { bright = bloom(vec4(unfold(upscaled.getTextureNode().rgb), 1), 0.12, 0.65, 1.0); bright.setResolutionScale?.(0.25); rgb = rgb.add(bright.rgb); }

    if (raw) rgb = rgb.mul(this.country.even.x);
    // Film finish: cool shadows, warm lights, a curve that keeps strong autumn
    // colour strong (the stock ones bleach it), soft corner falloff.
    const open = this.eye ? this.exposure.mul(this.eye.at(uv(), this.exposure)).toVar() : this.exposure; rgb = rgb.mul(open);
    rgb = rgb.div(0.36).max(1e-4).pow(1.06).mul(0.36);            // contrast around middle grey
    const l = luminance(rgb).toVar();
    // By moonlight colour goes, but not by candlelight: what a window or a fire lights stays warm.
    const candle = smoothstep(1.5, 3.2, rgb.r.div(rgb.b.max(1e-3))).mul(smoothstep(0.06, 0.30, l));
    rgb = mix(rgb, vec3(l).mul(vec3(0.60, 0.88, 1.30)), this.moonlit.mul(smoothstep(1.3, 0.3, l)).mul(0.86).mul(candle.mul(0.85).oneMinus()));
    if (halo) rgb = rgb.add(halo.mul(open).mul(this.moonlit).mul(vec3(1.7, 1.0, 0.45)));
    rgb = mix(vec3(l).mul(this.wash), rgb, this.tone).max(0);           // the colour drains when time stands still
    rgb = mix(rgb.mul(vec3(0.93, 0.99, 1.08)), rgb.mul(vec3(1.06, 1.0, 0.92)), smoothstep(0.04, 1.4, l));
    // Painters never use black. The deepest shade is lifted and turns a little
    // to grey-brown, by as much as measured in the reference paintings.
    rgb = rgb.mul(exp(l.div(-0.022)).mul(1.6).mul(this.moonlit.mul(0.6).oneMinus()).add(1));
    const s = luminance(rgb).toVar(); rgb = mix(rgb, s.mul(vec3(1.0, 0.97, 0.90)), exp(s.div(-0.12)).mul(0.22).mul(this.moonlit.oneMinus()));
    rgb = rgb.mul(rgb.mul(2.51).add(0.03)).div(rgb.mul(rgb.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1);
    const d = uv().sub(0.5).length();
    rgb = rgb.mul(smoothstep(0.35, 0.95, d).mul(0.2).oneMinus());
    // A country of its own has its own film as well (see world/winter.js).
    if (raw) rgb = mix(rgb, this.country.develop(raw.mul(this.country.even.y).add((halo ?? vec3(0)).mul(1 / 0.12).mul(this.country.u.bloom)), this), this.country.here);
    // Wounded, he sees less colour, and the dark comes in from the edges.
    rgb = mix(rgb, vec3(luminance(rgb)), this.hurt.mul(0.82)).mul(mix(vec3(1), vec3(0.22, 0.10, 0.10), smoothstep(0.04, 0.42, d.mul(d).add(this.flash.mul(0.05))).mul(max(this.hurt.mul(0.92), this.flash.mul(0.75)))));
    // Less than one step of what the screen can show: skies come out without
    // bands, and nobody can see it.
    // On the scale the screen has, where a step in the dark is far smaller.
    rgb = rgb.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255).mul(rgb.max(0).pow(0.5833).mul(2.275).max(0.0774)));

    p = new THREE.RenderPipeline(this.renderer, vec4(rgb, 1));
    p.nodesToDispose = [scenePass, upscaled, ...(bright ? [bright] : [])]; p.scenePass = scenePass; p.scale = this.renderScale; p.look = this.eye && [...this.eye.look(scenePass.getTexture('output')), ...this.glow.steps(() => upscaled._resolveRenderTarget.texture)];
    this.pipelines.set(key, p);
    return p;
  }

  // A line on the glass, from (x0, y0) to (x1, y1), both from 0 to 1: the view is cut along it.
  shear({ x0, y0, x1, y1 }) { const { slit: S, camera } = this; if (!S?.line) return; const dx = (x1 - x0) * camera.aspect, dy = y1 - y0, l = Math.hypot(dx, dy) || 1; S.line.value.set((x0 + x1) / 2, (y0 + y1) / 2, dx / l, dy / l); S.how.value.x = l / 2; S.t = 0; }
  // The next frame owes nothing to the last: after a leap, no ghosts of the old view.
  cut() { this.upscaler?._historyRenderTarget.setSize(8, 8); if (this.eye) this.eye.fresh = 2; }
  dropPipelines() {
    for (const p of this.pipelines.values()) {
      p.dispose();
      for (const n of p.nodesToDispose) n.dispose?.();
    }
    this.pipelines.clear();
  }

  // Makes ready everything in the scene, whether it shows now or only later,
  // and draws it all once where nobody sees it.
  async prepare() {
    const shown = []; this.scene.traverse((o) => { if (o.isMesh && !o.visible && o.geometry.getAttribute('position')?.count) { shown.push(o); o.visible = true; } });
    const scale = this.renderScale; this.renderScale = 0.06;      // what it looks like does not matter, only that it was drawn
    try { if (this.webgpu) await this.pipeline().scenePass.compileAsync(this.renderer); this.drawFrame({ dt: 0, toScreen: false }); await this.gpuDone(); } catch (e) { console.warn('not all could be made ready:', e); }
    this.renderScale = scale; for (const o of shown) o.visible = false; this.offscreen?.dispose(); this.offscreen = null; this.cut();
  }

  // Draw one frame. `computes` run first. `toScreen: false` draws off-screen.
  drawFrame({ computes = null, toScreen = true, dt = 1 / 30 } = {}) {
    const r = this.renderer;
    r.updateFrame(dt); const S = this.slit; if (S?.how && S.t < 1) { S.t += dt; S.how.value.y = 0.011 * Math.max(0, 1 - S.t / 0.17) ** 2; S.how.value.z = Math.max(0, 1 - S.t / 0.3) ** 2; }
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
