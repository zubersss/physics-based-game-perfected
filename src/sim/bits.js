// Everything small that flies: leaves off the trees and off the ground,
// splinters, straw and stone chips; and the soft stuff, dust, spray, mist,
// smoke, sparks and snow. All of it lives on the graphics chip. The processor
// only says where a new handful starts.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, instancedArray, instanceIndex, uniform, uniformArray, texture, positionGeometry, vec2, vec3, vec4, float, int, sin, cos, cross, dot, exp, max, min, mix, smoothstep, length, normalize, fract, floor, varying, select, step, hash, cameraPosition, clamp } from 'three/tsl';
import { surface, placed, airLight, groundHeight, hazeNode, day, lens, finer } from '../world/light.js';

export const KIND = { leaf: 0, splinter: 1, straw: 2, chip: 3, dust: 0, spray: 1, mist: 2, smoke: 3, spark: 4, snow: 5, flame: 6, glint: 7, cloud: 8 };
const TOSSES = 10, CROWNS = 24, FALLING = 1400, RIDING = 800, SOLID = 7168, SOFT = 4096;
const four = (n) => { const a = Array.from({ length: n }, () => new THREE.Vector4()); return { list: a, node: uniformArray(a, 'vec4') }; };

export class Bits {
  constructor(stage, V, wind, stream) {
    this.stage = stage; this.wind = wind; this.stream = stream; this.frame = uniform(0); this.fall = uniform(1); this.count = 0;
    this.crowns = four(CROWNS); this.nCrown = uniform(0, 'int'); this.reach = four(16); this.nReach = uniform(0, 'int');
    this.solid = this.pool(SOLID, FALLING + RIDING, true); this.soft = this.pool(SOFT, 0, false);
    this.meshes = [this.leaves(stage, V), this.puffs(stage)];
  }
  // One pool: what each bit is and where, a list of handfuls thrown this frame, and the rule all follow.
  pool(n, first, solid) {
    const P = instancedArray(n, 'vec4'), W = instancedArray(n, 'vec4'), t = [four(TOSSES), four(TOSSES), four(TOSSES)], nToss = uniform(0, 'int'), { wind, stream } = this, { time } = wind, pool = { n, first, next: first, P, W, t, nToss, queue: [], quiet: 0, lasts: 0 };
    const rnd = (k) => hash(instanceIndex.add(this.frame.mul(7919)).add(k * 31337));
    pool.rule = Fn(() => {
      // P: place, and seconds left to live. W: speed, and kind * 16 + picture.
      const i = int(instanceIndex), p = P.element(instanceIndex).toVar(), w = W.element(instanceIndex).toVar(), dt = wind.dt.mul(wind.slowAt(p.xz)).toVar(), kind = floor(w.w.div(16)).toVar(), me = hash(instanceIndex.add(77)).toVar();
      If(p.w.greaterThan(0), () => {
        const g = groundHeight(p.xyz).toVar(), f = stream.flowAt(p.xz).toVar(), water = f.z.greaterThan(0.5).and(stream.levelAt(p.xz).greaterThan(g)).toVar(), floor0 = select(water, stream.levelAt(p.xz), g).toVar(), over = max(p.y.sub(floor0), 0).toVar(), field = wind.air.at(p.xz);
        const blow = vec3(field.x, field.z, field.y).mul(exp(over.mul(-0.12))).toVar(); blow.xz.addAssign(wind.roam(p.xz).mul(smoothstep(0, 3, over).mul(0.75).add(0.25)));
        if (solid) {
          const leaf = kind.lessThan(0.5), straw = kind.equal(2), cling = select(leaf, 3.4, select(straw, 1.7, 0.22)), pull = select(leaf, 4.2, select(straw, 5.5, 9.8)), resting = over.lessThan(0.03).and(length(w.xyz).lessThan(0.05));
          If(resting, () => {
            const free = clamp(wind.heftAt(p.xz).oneMinus()), gale = length(blow.xz).add(blow.y.abs().mul(0.6)).add(free.mul(select(rnd(21).lessThan(dt.mul(0.9)), 9, 0))), up = select(leaf, 3.2, 6.5).add(me.mul(4));
            If(gale.greaterThan(up).and(water.not()).and(kind.notEqual(1)).and(kind.notEqual(3)), () => { w.xyz.assign(vec3(blow.x.mul(0.4), gale.mul(mix(0.28, 0.12, free)).add(me.mul(1.6)), blow.z.mul(0.4))); p.y.addAssign(0.05); p.w.assign(max(p.w, 5)); }).Else(() => { p.w.subAssign(dt); });
            // Leaves on the stream ride it, and bob with it.
            If(water, () => { p.xz.addAssign(f.xy.mul(dt).mul(0.9)); p.y.assign(floor0.add(stream.waves.at(p.xz).x).add(0.012)); });
          }).Else(() => {
            const s = time.mul(me.mul(2).add(3.6)).add(me.mul(40)), flap = select(leaf, 2.6, select(straw, 1.0, 0)); w.xyz.addAssign(blow.sub(w.xyz).mul(cling).add(vec3(sin(s), cos(s.mul(1.7)).mul(0.5), cos(s.mul(0.87)))
              .mul(flap)).sub(vec3(0, pull.mul(wind.heftAt(p.xz)), 0)).mul(dt)); p.xyz.addAssign(w.xyz.mul(dt)); p.w.subAssign(dt.mul(0.25));
            If(p.y.lessThanEqual(floor0.add(0.015)), () => { p.y.assign(floor0.add(0.015)); If(w.y.lessThan(-2.2).and(leaf.not()).and(water.not()), () => { w.y.assign(w.y.mul(-0.32)); w.xz.mulAssign(0.55); }).Else(() => { w.xyz.assign(vec3(0)); }); });
          });
          If(length(p.xz.sub(lens.eye.xz)).greaterThan(58), () => { p.w.assign(0); });
        } else {
          const cling = select(kind.equal(1), 0.35, select(kind.equal(4), 1.2, 2.2)), pull = select(kind.equal(1), 9.8, select(kind.equal(0), 0.35, select(kind.equal(3), -1.1, select(kind.equal(4), 2.5, select(kind.equal(5), 1.1, select(kind.equal(6), -3.4, select(kind.equal(7), -0.25, 0.05)))))));
          const s = p.xyz.mul(0.9).add(vec3(0, time.mul(-0.5), me.mul(9))), curl = vec3(sin(s.y.mul(2.1).add(s.z)).add(sin(s.z.mul(1.3))), sin(s.x.mul(1.7).add(s.z.mul(1.1))), sin(s.x.mul(2.3).add(s.y))).mul(select(kind.equal(1), 0, 0.9));
          w.xyz.addAssign(blow.add(curl).sub(w.xyz).mul(cling).sub(vec3(0, pull.mul(wind.heftAt(p.xz)), 0)).mul(dt)); p.xyz.addAssign(w.xyz.mul(dt)); p.w.subAssign(dt); If(p.y.lessThan(floor0), () => { p.y.assign(floor0); w.xyz.mulAssign(vec3(0.5, -0.2, 0.5)); If(kind.equal(1), () => { p.w.assign(min(p.w, 0.08)); }); });
        }
      });
      if (solid) If(p.w.lessThanEqual(0).and(i.lessThan(FALLING)), () => {
        // A leaf lets go of a tree nearby.
        If(rnd(1).lessThan(dt.mul(0.16).mul(this.fall)).and(this.nCrown.greaterThan(0)), () => {
          const c = this.crowns.node.element(int(rnd(2).mul(float(this.nCrown)))), a = rnd(3).mul(6.2832), r = rnd(4).sqrt().mul(c.w.mul(0.42)); p.assign(vec4(c.x.add(cos(a).mul(r)), c.y.add(c.w.mul(rnd(5).mul(0.45).add(0.4))), c.z.add(sin(a).mul(r)), rnd(6).mul(9).add(7))); w.assign(vec4(0, -0.4, 0, floor(rnd(7).mul(16))));
        });
      }).ElseIf(p.w.lessThanEqual(0).and(i.lessThan(FALLING + RIDING)), () => {
        If(this.nReach.greaterThan(0).and(rnd(1).lessThan(dt.mul(0.5))), () => { const c = this.reach.node.element(int(rnd(2).mul(float(this.nReach)))), a = rnd(3).mul(6.2832), r = rnd(4).mul(c.w), at = vec3(c.x.add(cos(a).mul(r)), c.y.add(0.012), c.z.add(sin(a).mul(r))); If(groundHeight(at).lessThan(c.y), () => { p.assign(vec4(at, rnd(5).mul(40).add(12))); w.assign(vec4(0, 0, 0, floor(rnd(7).mul(16)))); }); });
      });
      // A handful thrown by something that has just happened.
      Loop({ start: int(0), end: nToss, type: 'int' }, ({ i: k }) => { const a = t[0].node.element(k), b = t[1].node.element(k), c = t[2].node.element(k); If(i.greaterThanEqual(int(c.x)).and(i.lessThan(int(c.x.add(c.y)))), () => {
        const u = vec3(rnd(11), rnd(12), rnd(13)).sub(0.5).mul(2), q = u.div(max(length(u), 1)); p.assign(vec4(a.xyz.add(q.mul(a.w).mul(vec3(1, 0.7, 1))), c.w.mul(rnd(14).mul(0.6).add(0.7)))); w.assign(vec4(b.xyz.add(vec3(rnd(15), rnd(16), rnd(17)).sub(0.5).mul(2).add(q.mul(0.6)).mul(b.w)), c.z.mul(16).add(floor(rnd(18).mul(16))))); }); });
      P.element(instanceIndex).assign(p); W.element(instanceIndex).assign(w);
    })().compute(n);
    return pool;
  }
  // Lets leaves fall for a while before anyone is looking, so the air and the water are not empty.
  settle() { const { wind } = this, was = wind.dt.value, f = this.fall.value; for (let i = 0; i < 80; i++) { wind.dt.value = 0.1; this.fall.value = i < 60 ? 2.2 : f; this.frame.value++; this.stage.renderer.compute(this.solid.rule); } wind.dt.value = was; this.fall.value = f; }
  // Throws a handful: `where` within `spread` metres, flying off at (vx, vy, vz) give or take `wild`.
  toss(kind, count, { x, y, z, spread = 0.3, vx = 0, vy = 0, vz = 0, wild = 1, life = 1.5 }, solid = false) {
    // In the snow country no leaf flies up: what a blow throws about there is snow.
    if (solid && kind === KIND.leaf && this.frost.value > 0 && this.cold(x, z) > 0.5) { this.toss(KIND.snow, Math.ceil(count * 1.3), { x, y, z, spread, vx, vy, vz, wild, life: Math.min(life, 3.2) }); if (count > 16) this.toss(KIND.mist, Math.ceil(count / 22), { x, y, z, spread: spread * 0.8, vx: vx * 0.5, vy: vy * 0.5, vz: vz * 0.5, wild: wild * 0.5, life: 2.4 }); return; }
    const q = solid ? this.solid : this.soft; q.queue.push([kind, Math.min(count, 600), x, y, z, spread, vx, vy, vz, wild, life]); }
  frost = uniform(0); cold = () => 0;      // how far he stands in the snow, and how far any place lies in it
  // The trees and the reaches of water that leaves come from, a few of each, near the player.
  pick(trees, river) {
    let n = 0; for (const p of [...trees].filter((p) => p.picture && !p.gone && p.bare < 0.6 && p.t.tone === undefined).sort(() => 0.5 - Math.random()).slice(0, CROWNS)) this.crowns.list[n++].set(p.x, p.y, p.z, p.t.scale * (p.t.kind === 'spread' ? 21 : 4.6)); this.nCrown.value = n;
    n = 0; for (const r of river.filter((r) => !this.cold || this.cold(r[0], r[2]) < 0.4).slice(0, 16)) this.reach.list[n++].set(...r); this.nReach.value = n;
  }
  update(dt) {
    this.frame.value = (this.frame.value + 1) % 65521; const run = [];
    for (const q of [this.solid, this.soft]) {
      let n = 0; while (n < TOSSES && q.queue.length) { const [kind, count, x, y, z, spread, vx, vy, vz, wild, life] = q.queue.shift(); if (q.next + count > q.n) q.next = q.first; q.t[0].list[n].set(x, y, z, spread); q.t[1].list[n].set(vx, vy, vz, wild); q.t[2].list[n++].set(q.next, count, kind, life); q.next += count; q.lasts = Math.max(q.lasts, life * 1.4 + 0.2); } q.nToss.value = n; q.lasts -= dt;
      if (q === this.solid || q.lasts > 0) run.push(q.rule);
    }
    this.meshes[1].visible = this.soft.lasts > 0; return run;
  }
  quad() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; }

  leaves(stage, V) {
    const P = this.solid.P.toAttribute(), W = this.solid.W.toAttribute(), q = positionGeometry.xy, me = hash(instanceIndex.add(77)), kind = floor(W.w.div(16)), cell = W.w.mod(16), leaf = kind.lessThan(0.5), flying = smoothstep(0.05, 0.6, length(W.xyz)), size = select(leaf, me.mul(0.06).add(0.085), select(kind.equal(1), me.mul(0.34).add(0.10), select(kind.equal(2), me.mul(0.3).add(0.18), me.mul(0.09).add(0.05)))), thin = select(leaf, 1, select(kind.equal(1), 0.16, select(kind.equal(2), 0.035, 0.8)));
    const pose = (t) => { const a = me.mul(50).add(t.mul(me.mul(5).add(3)).mul(flying)), b = me.mul(91).add(t.mul(me.mul(4).add(2.4)).mul(flying)), tip = sin(b).mul(flying).mul(1.3).add(me.sub(0.5).mul(0.25)), X = vec3(cos(a), 0, sin(a)), Y0 = vec3(sin(a).negate(), 0, cos(a)); return [X, Y0.mul(cos(tip)).add(vec3(0, sin(tip), 0))]; };
    const at = (t, back) => { const [X, Y] = pose(t), alive = step(0.001, P.w).mul(smoothstep(0, 0.6, P.w)); return P.xyz.sub(back ? W.xyz.mul(this.wind.dt) : vec3(0)).add(X.mul(q.x.mul(thin).mul(select(leaf, 1, q.y.mul(0.8).oneMinus()))).add(Y.mul(q.y.sub(0.5))).mul(size.mul(alive))); };
    const [X, Y] = pose(this.wind.time), uv = varying(vec2(cell.mod(4).add(0.5).add(q.x.mul(0.98)), floor(cell.div(4)).add(1).sub(q.y.mul(0.98).add(0.01))).div(4)), pic = texture(V.tex.fallen_c, uv).bias(finer(-0.4)), solid = varying(select(leaf, 0, 1)), plain = varying(select(kind.equal(1), mix(vec3(0.46, 0.28, 0.13), vec3(0.62, 0.43, 0.24), me), select(kind.equal(2), vec3(0.52, 0.38, 0.18).mul(me.mul(0.5).add(0.7)), vec3(0.34, 0.31, 0.28))));
    const c = mix(pic.rgb.mul(varying(me.mul(0.7).add(0.9))), plain, solid), n = normalize(varying(cross(Y, X))), m = surface({ colour: vec4(c, max(pic.a, solid)), normal: n.mul(select(n.y.lessThan(0), -1, 1)), wrap: 0.35, through: c.mul(1.1), air: airLight(P.xyz.add(vec3(0, 0.1, 0))), farShade: true, small: true, dry: true }, { side: THREE.DoubleSide, alphaTest: 0.45 });
    m.positionNode = placed(at(this.wind.time), at(this.wind.was, true));
    const g = this.quad(); g.instanceCount = SOLID; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = !stage.webgpu; mesh.renderOrder = 2; mesh.name = 'flying bits'; stage.scene.add(mesh); return mesh;
  }
  puffs(stage) {
    const P = this.soft.P.toAttribute(), W = this.soft.W.toAttribute(), q = positionGeometry.xy.sub(vec2(0, 0.5)), me = hash(instanceIndex.add(77)), kind = floor(W.w.div(16)), is = (k) => select(kind.equal(k), 1, 0), left = P.w, speed = length(W.xyz);
    const born = smoothstep(0, 0.12, left), size = is(0).mul(float(1.5).sub(left.min(1.4)).mul(0.55).add(0.18)).add(is(1).mul(0.035)).add(is(2).mul(float(2.2).sub(left.min(2)).mul(0.9).add(0.5))).add(is(3).mul(float(3).sub(left.min(2.8)).mul(0.6).add(0.4))).add(is(4).mul(0.03)).add(is(5).mul(0.035)).add(is(6).mul(smoothstep(0, 0.6, left).mul(0.50).add(0.10))).add(is(7).mul(0.045)).add(is(8).mul(float(3.8).sub(left.min(3.6)).mul(0.72).add(0.75))).mul(me.mul(0.7).add(0.65));
    const see = normalize(cameraPosition.sub(P.xyz)), right = normalize(cross(vec3(0, 1, 0), see)), up = cross(see, right), along = W.xyz.div(max(speed, 0.01)), side = normalize(cross(along, see).add(vec3(1e-4, 0, 0))), streak = is(1).add(is(4)).min(1), long = speed.mul(0.028).add(0.03);
    const flat = right.mul(q.x).add(up.mul(q.y.mul(is(6).mul(1.35).add(1)))).mul(size), line = side.mul(q.x.mul(size)).add(along.mul(q.y.mul(long))), alive = step(0.001, left), at = P.xyz.add(mix(flat, line, streak).mul(alive).mul(born));
    const m = new THREE.NodeMaterial(); m.transparent = true; m.depthWrite = false; m.lights = false; m.fog = false; m.side = THREE.DoubleSide; m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.colorNode = vec4(0, 0, 0, 1);
    const v = varying(q), k = floor(varying(kind).add(0.5)), lit = airLight(P.xyz), glow = varying(day.sun.mul(0.10).add(mix(lit.down, lit.up, 0.6).mul(day.fill).mul(0.7))), strength = varying(is(0).mul(smoothstep(0, 1.1, left)).mul(0.34).add(is(1).mul(0.75)).add(is(2).mul(smoothstep(0, 1.4, left)).mul(0.17)).add(is(3).mul(smoothstep(0, 1.8, left)).mul(0.42)).add(is(4).mul(smoothstep(0, 0.5, left))).add(is(5).mul(0.9)).add(is(6).mul(smoothstep(0, 0.35, left)).mul(0.50)).add(is(7).mul(smoothstep(0, 0.6, left))).add(is(8).mul(smoothstep(0, 2.8, left)).mul(0.5)).mul(alive).mul(select(streak.greaterThan(0.5), 1, smoothstep(-0.05, size.mul(0.45).add(0.05), at.y.sub(groundHeight(at)))))), seed = varying(me.mul(40));
    // Thick dust is round: the side toward the sun is bright, the far side deep.
    const sunny = varying(vec3(dot(right, day.toSun), dot(up, day.toSun), dot(see, day.toSun))), low = varying(mix(lit.down, lit.up, 0.75).mul(day.fill).mul(0.8)), hue = varying(mix(mix(mix(mix(mix(mix(vec3(0.42, 0.33, 0.24), vec3(0.80, 0.84, 0.92), this.frost), vec3(0.85, 0.95, 1.05), is(1)), vec3(0.80, 0.88, 0.95), is(2)), vec3(0.10, 0.09, 0.09), is(3)), vec3(1), is(5)), vec3(1), is(4)).add(is(8).mul(mix(vec3(0.20, 0.19, 0.17), vec3(0.50, 0.53, 0.60), this.frost))));
    m.outputNode = Fn(() => {
      const r = length(vec2(v.x.mul(select(k.equal(6), v.y.add(0.5).mul(1.9).add(0.75), 1)), v.y)).mul(2), wisp = sin(v.x.mul(9).add(seed).add(sin(v.y.mul(7).add(seed.mul(1.3))).mul(1.2))).mul(sin(v.y.mul(8).add(seed.mul(1.7)).add(sin(v.x.mul(11)).mul(0.9)))).mul(0.22).add(sin(v.x.mul(23).add(seed.mul(3)).add(v.y.mul(5))).mul(sin(v.y.mul(21).add(seed.mul(2.1)))).mul(0.10)).toVar(), thick = k.equal(8), soft = smoothstep(1, 0.15, r.add(select(k.equal(0).or(k.equal(2)).or(k.equal(3)).or(k.equal(6)).or(thick), wisp, 0))), a = soft.mul(select(k.equal(6), smoothstep(-0.25, 0.25, wisp.add(0.16)), 1)).mul(strength).toVar(), air = hazeNode(), spark = select(k.equal(4).or(k.equal(6)).or(k.equal(7)), 1, 0), hot = select(k.equal(7), vec3(2.4, 1.9, 1.0), select(k.equal(6), mix(vec3(1.35, 0.13, 0.01), vec3(3.4, 1.25, 0.18), smoothstep(0.75, 0.05, r.add(v.y.mul(0.9)).add(wisp))), vec3(9, 3.6, 0.9)));
      const bend = v.add(vec2(wisp, wisp.negate()).mul(0.5)), face = clamp(dot(vec3(bend.mul(2), float(1).sub(dot(bend, bend).mul(4)).max(0).sqrt()), sunny).mul(0.5).add(0.5)), body = select(thick, day.sun.mul(face.mul(face).mul(0.20)).add(low), glow);
      const c = mix(mix(hue.mul(body), air.rgb, air.a), hot, spark); return vec4(c.mul(a), a.mul(spark.mul(select(k.equal(6), 0.35, 0.7)).oneMinus()));
    })();
    m.positionNode = placed(at); const g = this.quad(); g.instanceCount = SOFT; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.name = 'spray and dust'; mesh.visible = false; stage.scene.add(mesh); return mesh;
  }
  // The scene's zero point has moved: every bit goes with it, on the chip.
  shift(dx, dz) { (this.moves ??= [this.solid, this.soft].map((q) => { const by = uniform(new THREE.Vector2()); const f = Fn(() => { const p = q.P.element(instanceIndex); p.assign(vec4(p.x.sub(by.x), p.y, p.z.sub(by.y), p.w)); })().compute(q.n); f.by = by; return f; })).forEach((f) => { f.by.value.set(dx, dz); this.stage.renderer.compute(f); }); for (const q of [this.solid, this.soft]) for (const t of q.queue) { t[2] -= dx; t[4] -= dz; } }
  dispose() { for (const q of [this.solid, this.soft]) { q.rule.dispose(); q.P.value.dispose?.(); q.W.value.dispose?.(); } }
}
