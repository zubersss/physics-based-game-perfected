// Rebuilds the full picture from smaller ones, each drawn a fraction of a point
// off from the last. three.js brings the frame of this (when to shift the
// camera, which pictures to keep); how a point is put together is our own.
//
// Every point remembers how many pictures it was made from. One that has just
// come into view starts from a soft look at its neighbours and gains sharpness
// evenly with every picture that follows, so nothing raw or speckled ever shows
// round a running figure or flying leaves. What moves is followed with its own
// motion and read back with a sharp filter, so moving does not smear it.
import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, vec4, float, ivec2, mix, max, min, smoothstep, luminance, texture, context, floor, round, fract, abs, step, exp, dot, uniform, safeHalfFloat, perspectiveDepthToViewZ, getViewPosition, OnBeforeRenderPipeline, OnAfterRenderPipeline, convertToTexture } from 'three/tsl';
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';

// The picture is kept on a folded scale on which nothing is brighter than one,
// so that a single glint does not outweigh everything beside it.
export const fold = (c) => c.div(luminance(c).add(1));
export const unfold = (c) => { const q = c.max(0).toVar(); return q.div(luminance(q).oneMinus().max(0.012)); };
// Brightness and two hues: colours lie closer together that way.
const split = (c) => vec3(c.r.add(c.b).mul(0.25).add(c.g.mul(0.5)), c.r.sub(c.b).mul(0.5), c.g.mul(0.5).sub(c.r.add(c.b).mul(0.25)));
const joined = (c) => { const t = c.x.sub(c.z); return vec3(t.add(c.y), c.x.add(c.z), t.sub(c.y)); };

const RING = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

class Steady extends TAAUNode {
  // Pictures a point is made of at most, at rest and moving fast; how far from
  // the mean of its neighbours a moving point may be, in spreads.
  long = uniform(22); short = uniform(9); room = uniform(1.15);
  setup(builder) {
    this.depthNode.build(builder); this.velocityNode.build(builder); this.beautyNode.build(builder);
    if (builder.renderPipeline && !builder.context.renderPipelineState.viewOffsetOwner) {
      builder.context.renderPipelineState.viewOffsetOwner = this;
      OnBeforeRenderPipeline(() => { const from = (this.beautyNode.isRTTNode ? this.beautyNode.renderTarget : this.beautyNode.passNode.renderTarget).texture; this.setViewOffset(from.width, from.height); });
      OnAfterRenderPipeline(() => this.clearViewOffset());
    }
    const kept = this._historyTextureNode, R = this._reprojection, away = (raw) => perspectiveDepthToViewZ(raw, this._cameraNearFar.x, this._cameraNearFar.y).negate();
    const resolve = Fn(() => {
      const at = uv(), size = this.beautyNode.size(), sizeF = vec2(size).toVar(), outF = vec2(kept.size()).toVar(), last = ivec2(size).sub(1).toVar(), here = at.mul(sizeF).toVar();
      const mid = here.sub(vec2(0.5).add(this._jitterOffset)).round().toVar(), tap = (x, y) => ivec2(mid.add(vec2(x, y))).clamp(ivec2(0), last);

      // What is nearest round here leads the way, so that edges move with what they are the edge of.
      const near = this.depthNode.load(tap(0, 0)).r.toVar(), far = near.toVar(), lead = vec2(0).toVar();
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const d = this.depthNode.load(tap(x, y)).r.toVar(), closer = d.lessThan(near); lead.assign(closer.select(vec2(x, y), lead)); near.assign(min(near, d)); far.assign(max(far, d)); }
      const went = this.velocityNode.load(ivec2(mid.add(lead)).clamp(ivec2(0), last)).xy.mul(vec2(0.5, -0.5)).toVar(), was = at.sub(went).toVar(), pace = went.mul(outF).length().toVar();

      // Is that the same thing there a picture ago, or was something else in front of it?
      const spot = (raw) => { const p = R.cameraWorldMatrix.mul(vec4(getViewPosition(at, raw, R.cameraProjectionMatrixInverse), 1)); return R.previousCameraViewMatrix.mul(vec4(p.xyz, 1)).z.negate(); };
      const q0 = ivec2(floor(was.mul(sizeF).sub(0.5))).toVar(), then = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => R.previousDepthNode.load(q0.add(ivec2(x, y)).clamp(ivec2(0), last)).r);
      const there = away(then.reduce((a, b) => min(a, b))).toVar(), beyond = away(then.reduce((a, b) => max(a, b))).toVar(), zNear = away(near), zFar = away(far), stood = min(spot(near), zNear);
      const hidden = there.lessThan(stood.mul(0.93).sub(0.03)), fresh = beyond.greaterThan(max(spot(far), zFar).mul(1.12).add(0.2)).and(pace.greaterThan(1.5)), outside = was.lessThan(0).any().or(was.greaterThan(1).any());

      // The old picture, read with a sharp filter in five looks.
      const p = was.mul(outF).toVar(), c = floor(p.sub(0.5)).add(0.5).toVar(), f = p.sub(c).toVar();
      const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)).toVar(), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar(), w12 = w1.add(w2).toVar();
      const px = vec2(1).div(outF).toVar(), t0 = c.sub(1).mul(px).toVar(), t12 = c.add(w2.div(w12)).mul(px).toVar(), t3 = c.add(2).mul(px).toVar(), old4 = kept.sample(t12).toVar();
      const parts = [[old4.rgb, w12.x.mul(w12.y)], [kept.sample(vec2(t12.x, t0.y)).rgb, w12.x.mul(w0.y)], [kept.sample(vec2(t0.x, t12.y)).rgb, w0.x.mul(w12.y)], [kept.sample(vec2(t3.x, t12.y)).rgb, w3.x.mul(w12.y)], [kept.sample(vec2(t12.x, t3.y)).rgb, w12.x.mul(w3.y)]];
      const old = split(safeHalfFloat(vec4(parts.reduce((s, [q, w]) => s.add(q.mul(w)), vec3(0)).div(parts.reduce((s, [, w]) => s.add(w), float(0))), 1)).rgb).toVar();
      const wasSoft = split(parts.reduce((s, [q], i) => s.add(q.mul(i ? 0.15 : 0.4)), vec3(0))).toVar();
      const swift = smoothstep(0.15, 5, pace).toVar(), count = hidden.or(fresh).or(outside).select(0, min(old4.a, mix(this.long, this.short, swift))).toVar();

      // What this picture says: the points round it, each by how near it lies.
      // The surer the point already is, the closer they have to be to count.
      const tight = mix(vec2(1), outF.div(sizeF).min(1.99), smoothstep(0.5, 4, count)).toVar(), sees = float(0).toVar(), soft = vec3(0).toVar(), weigh = (x, y, c) => { const e = here.sub(mid.add(vec2(x, y)).add(vec2(0.5).add(this._jitterOffset))), d = e.mul(tight), q = d.dot(d).toVar(), t = q.mul(0.25).oneMinus().max(0), g = exp(e.dot(e).mul(-1.3)).toVar(); soft.addAssign(c.mul(g)); sees.addAssign(g); return q.oneMinus().mul(t.mul(t)).mul(t); };
      const look = (x, y) => split(fold(safeHalfFloat(this.beautyNode.load(tap(x, y))).rgb)).toVar(), c0 = look(0, 0), k0 = weigh(0, 0, c0).toVar();
      const lo = c0.toVar(), hi = c0.toVar(), m1 = c0.toVar(), m2 = c0.mul(c0).toVar(), sum = c0.mul(k0).toVar(), all = k0.toVar();
      for (const [x, y] of RING) { const q = look(x, y), k = weigh(x, y, q).toVar(); lo.assign(min(lo, q)); hi.assign(max(hi, q)); m1.addAssign(q); m2.addAssign(q.mul(q)); sum.addAssign(q.mul(k)); all.addAssign(k); } soft.divAssign(sees);
      const now = all.greaterThan(0.04).select(sum.div(all.max(0.04)).clamp(lo, hi), c0).toVar(), says = all.mul(tight.x).mul(tight.y).clamp(0.02, 2).toVar();

      // The old picture may not claim what nothing round here bears out: at rest
      // anything between the darkest and brightest neighbour will do, in motion it is held closer.
      const mean = m1.div(9), spread = m2.div(9).sub(mean.mul(mean)).max(0).sqrt().mul(this.room), low = mix(lo, max(lo, min(mean.sub(spread), c0)), swift), high = mix(hi, min(hi, max(mean.add(spread), c0)), swift),       // Smoke, a shadow, a flash: what changes in place, with nothing that moved to
      // tell of it. The soft look of now against the soft look of before says by how
      // much, and every dot takes that step at once. Left to themselves they would
      // catch up each at its own pace, which looks like a sieve.
        change = soft.sub(wasSoft).toVar(), noise = spread.x.mul(0.3).add(0.018).toVar(), turned = abs(change.x).add(abs(change.y).add(abs(change.z)).mul(0.5)).sub(noise).div(noise).clamp(0, 1).toVar(), held = old.add(change.mul(turned)).clamp(low, high).toVar();
      count.mulAssign(turned.mul(0.5).oneMinus());
      count.mulAssign(smoothstep(0.02, 0.30, abs(old.add(change.mul(turned)).sub(held)).x.add(abs(old.add(change.mul(turned)).sub(held)).y.mul(0.5))).mul(0.75).oneMinus());

      const n = count.toVar(), first = n.lessThan(0.5), made = mix(held, now, says.div(n.add(says))).toVar();
      // Nothing known yet: the soft look.
      return vec4(joined(first.select(mix(soft, now, 0.35), made)), min(first.select(1, n.add(says)), this.long));
    });
    const shared = context(builder.getSharedContext());
    this._resolveMaterial.contextNode = shared; this._resolveMaterial.fragmentNode = resolve();
    this._seedMaterial.contextNode = shared; this._seedMaterial.fragmentNode = vec4(fold(this.beautyNode.sample(uv()).rgb), 0);
    return this._textureNode;
  }
}
export const steady = (beauty, depth, velocity, camera) => new Steady(convertToTexture(beauty), depth, velocity, camera);
