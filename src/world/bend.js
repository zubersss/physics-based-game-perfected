// The land can be folded. Everything stays where it is; what changes is where
// the eye finds it. From a line before the magus on, the ground is drawn in: a
// stretch of it sinks into a crease, and what lay beyond slides up close and
// curls into the sky. Every surface goes through the same bend on its way to
// the glass, so the whole world moves as one piece. Shadows, light and all
// that the powers reckon with keep to the land as it really lies.
import { NodeMaterial, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { Fn, If, uniform, vec2, vec3, vec4, dot, sin, cos, clamp, max, min, length, select, sub, positionLocal, positionPrevious, modelWorldMatrix, modelViewMatrix, cameraViewMatrix, velocity, varying, smoothstep } from 'three/tsl';

const FLAT = 9, CURVE = 1 / 95;                  // metres that stay level past the seam; how tightly the rest rolls up
// a: his place (x, ground, z) and whether anything is bent. b: which way, how
// far off the crease begins, how wide it is now. c: how far the land has been
// drawn in, how much it has sunk or risen to meet him, how deep the crease
// goes, and how far round the rest has curled.
const four = () => uniform(new Vector4()), sheet = () => ({ a: four(), b: four(), c: four() }), now = sheet(), was = sheet(), aim = { way: uniform(new Vector2()), rim: uniform(new Vector4(0, 0, 1e9, 0)) };

// Trees and houses are not cloth: in the crease each keeps its shape and goes
// where the ground under its foot goes. `foot` says where that is.
const through = (u, p, stays = null, foot = null) => Fn(() => {
  const P = vec3(p).toVar();
  If(u.a.w.greaterThan(0.5), () => {
    const d = P.xz.sub(u.a.xz).toVar(), s = dot(d, u.b.xy).toVar(), past = s.sub(u.b.z).toVar(), stood = foot ? dot(foot.xz.sub(u.a.xz), u.b.xy).sub(u.b.z).toVar() : past;
    If(stays ? stood.greaterThan(0).and(stays.not()) : stood.greaterThan(0), () => {
      // What stands in the crease is swallowed by it as it shuts.
      if (foot) { const all = u.b.w.add(u.c.x).max(1e-3), deep = clamp(stood.div(all)), shut = smoothstep(0.15, 0.85, u.c.x.div(all)).mul(smoothstep(0, 0.10, min(deep, deep.oneMinus()))), keep = shut.oneMinus().toVar(); P.assign(foot.add(P.sub(foot).mul(keep))); d.assign(P.xz.sub(u.a.xz)); s.assign(dot(d, u.b.xy)); past.assign(s.sub(u.b.z)); }
      const long = u.b.w.add(u.c.x).max(1e-3).toVar(), k = clamp(stood.div(long)), within = stood.lessThan(long), over = (foot ? select(within, past.sub(stood), past.sub(long)) : max(past.sub(long), 0)).toVar(), rise = max(over.sub(FLAT), 0), turn = min(rise.mul(CURVE), u.c.w).toVar(), on = max(rise.sub(u.c.w.div(CURVE)), 0), S = sin(turn).toVar(), C = cos(turn).toVar();
      const h = P.y.sub(u.c.y.mul(k)).sub(u.c.z.mul(sin(k.mul(Math.PI)))).sub(u.a.y).toVar(), run = min(over, FLAT).add(S.div(CURVE)).add(on.mul(C)), up = C.oneMinus().div(CURVE).add(on.mul(S));
      P.xz.addAssign(u.b.xy.mul(u.b.z.add(u.b.w.mul(k)).add(run).sub(h.mul(S)).sub(s))); P.y.assign(u.a.y.add(up).add(h.mul(C)));
    });
  });
  return P;
})();
// Where the eye finds a place, now and a frame ago.
export const bent = (P, stays, foot) => through(now, P, stays, foot);
const bentBefore = (P, stays, foot) => through(was, P, stays, foot);
// Whether something stands where he does: he himself is never bent.
export const atHim = (at) => length(at.xz.sub(now.a.xz)).lessThan(0.5);
// The ground is laid out from the eye, so it asks the other way round: which
// piece of land is to be found here?
export const lies = (q) => Fn(() => { const p = vec2(q).toVar(); If(now.a.w.greaterThan(0.5), () => { const past = dot(p.sub(now.a.xz), now.b.xy).sub(now.b.z).toVar(); If(past.greaterThan(0), () => { p.addAssign(now.b.xy.mul(now.c.x.mul(clamp(past.div(now.b.w.max(1e-3)))))); }); }); return p; })();
// Where things will be once the fold is closed. Detail is chosen by that.
export const closed = (xz) => { const past = dot(xz.sub(aim.rim.xy), aim.way).greaterThan(aim.rim.z); return xz.sub(aim.way.mul(select(past, aim.rim.w, 0))); };

// Every material puts its corners on the glass through the bend.
NodeMaterial.prototype.setupPositionView = function (builder) {
  if (builder.camera.isOrthographicCamera) return modelViewMatrix.mul(positionLocal).xyz;
  return cameraViewMatrix.mul(vec4(bent(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz, this.stays?.(), this.foot?.()), 1)).xyz;
};
// How far each point has moved since the last picture. Worked out at the corners
// and only passed on between them: a point of grass costs a third less so.
velocity.constructor.prototype.setup = function (builder) {
  const stays = builder.material?.stays?.(), foot = builder.material?.foot?.();
  const here = varying(this.currentProjectionMatrix.mul(cameraViewMatrix.mul(vec4(bent(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz, stays, foot), 1)))), before = varying(this.previousProjectionMatrix.mul(this.previousCameraViewMatrix.mul(vec4(bentBefore(this.previousModelWorldMatrix.mul(vec4(positionPrevious, 1)).xyz, stays, foot), 1))));
  return sub(here.xy.div(here.w), before.xy.div(before.w));
};

const spot = new Vector3();
// The fold itself, as the powers handle it.
export const bend = {
  on: false, focus: false, stamp: 0, x: 0, y: 0, z: 0, fx: 0, fz: 1, near: 3, gap: 1, shift: 0, drop: 0, sag: 0, curl: 0, rim: 0, all: 0, fall: 0,
  // Begins at a place, going (fx, fz). Whatever lies past `rim` will be found `all` metres nearer, and `fall` metres lower.
  begin({ x, y, z, fx, fz, rim, all, fall }) { Object.assign(this, { on: true, focus: true, x, y, z, fx, fz, rim, all, fall, shift: 0, drop: 0, sag: 0, curl: 0 }); this.stamp++; aim.way.value.set(fx, fz); aim.rim.value.set(x, z, rim, all); },
  end() { this.on = this.focus = false; this.stamp++; aim.rim.value.set(0, 0, 1e9, 0); },
  // How much nearer a place will be.
  moved(x, z) { return this.focus && (x - this.x) * this.fx + (z - this.z) * this.fz > this.rim ? this.all : 0; },
  // The same bend, reckoned here: for what is in view and what is written on the glass.
  warp(v) {
    if (!this.on) return v; const dx = v.x - this.x, dz = v.z - this.z, s = dx * this.fx + dz * this.fz, past = s - this.near; if (past <= 0) return v;
    const long = Math.max(1e-3, this.gap + this.shift), k = Math.min(1, past / long), over = Math.max(0, past - long), rise = Math.max(0, over - FLAT), turn = Math.min(rise * CURVE, this.curl), on = Math.max(0, rise - this.curl / CURVE), S = Math.sin(turn), C = Math.cos(turn), h = v.y - this.drop * k - this.sag * Math.sin(k * Math.PI) - this.y, go = this.near + this.gap * k + Math.min(over, FLAT) + S / CURVE + on * C - h * S - s;
    v.x += this.fx * go; v.z += this.fz * go; v.y = this.y + (1 - C) / CURVE + on * S + h * C; return v;
  },
  // How far a place seems from the eye.
  away(eye, x, y, z) { return this.on ? this.warp(spot.set(x, y, z)).distanceTo(eye) : Math.hypot(x - eye.x, y - eye.y, z - eye.z); },
  // Once for every picture, when all is in its place.
  frame() { for (const k of ['a', 'b', 'c']) was[k].value.copy(now[k].value); now.a.value.set(this.x, this.y, this.z, this.on ? 1 : 0); now.b.value.set(this.fx, this.fz, this.near, this.gap); now.c.value.set(this.shift, this.drop, this.sag, this.curl); },
  move(dx, dz) { this.x -= dx; this.z -= dz; aim.rim.value.x -= dx; aim.rim.value.y -= dz; },
};
