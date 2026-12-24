"""Builds people: a MakeHuman body and face, dressed, draped and rigged.

  .cache/bpy tools/assets/people.py magus [look.png]

Clothes hang by cloth simulation over the body, get their light and shade
from ray casting, and are thinned to four levels. Every point is tied to a
small skeleton that all people share; loose cloth, beard and hair hang on
short chains that swing in the game.
"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
import human as H
import moves as MV
from sheets import SHEETS

WORK = "assets/raw/work/"
SHEET = {k: i for i, k in enumerate(SHEETS)}
BONES = MV.BONES + [b + s for s in "LR" for b in ("twist", "thumbA", "thumbB", "pointA", "pointB", "restA", "restB")]
PARENT = dict(MV.PARENT)
for s in "LR": PARENT.update({"twist" + s: "fore" + s, "thumbA" + s: "hand" + s, "thumbB" + s: "thumbA" + s, "pointA" + s: "hand" + s, "pointB" + s: "pointA" + s, "restA" + s: "hand" + s, "restB" + s: "restA" + s})
HEAD = dict(hips="root", spine="spine04", mid="spine03", chest="spine02", neck="neck01", head="head")
for s in "LR": HEAD.update({"clav" + s: f"clavicle.{s}", "arm" + s: f"upperarm01.{s}", "fore" + s: f"lowerarm01.{s}", "twist" + s: f"lowerarm02.{s}", "hand" + s: f"wrist.{s}", "thigh" + s: f"upperleg01.{s}", "shin" + s: f"lowerleg01.{s}", "foot" + s: f"foot.{s}", "toe" + s: f"toe1-1.{s}", "thumbA" + s: f"finger1-1.{s}", "thumbB" + s: f"finger1-2.{s}", "pointA" + s: f"finger2-1.{s}", "pointB" + s: f"finger2-2.{s}", "restA" + s: f"finger3-1.{s}", "restB" + s: f"finger3-2.{s}"})


def home(b):
    """Which of our bones a MakeHuman bone belongs to."""
    s = b[-1] if b[-2:] in (".L", ".R") else ""; n = b[:-2] if s else b
    if n in ("root", "pelvis", "spine05"): return "hips"
    if n == "spine04": return "spine"
    if n == "spine03": return "mid"
    if n in ("spine02", "spine01", "breast"): return "chest"
    if n.startswith("neck"): return "neck"
    for k, v in (("clavicle", "clav"), ("shoulder01", "clav"), ("upperarm", "arm"), ("lowerarm01", "fore"), ("lowerarm02", "twist"), ("wrist", "hand"), ("metacarpal", "hand"), ("upperleg", "thigh"), ("lowerleg", "shin"), ("foot", "foot"), ("toe", "toe")):
        if n.startswith(k): return v + s
    if n.startswith("finger"): f, k = n[6:].split("-"); return {"1": "thumb", "2": "point"}.get(f, "rest") + ("A" if k == "1" else "B") + s
    return "head"


class Person:
    def __init__(self, mix):
        self.B = B = H.Body(); p = B.shape(mix) * .1; self.floor = p[:13380, 1].min(); self.p = p - [0, self.floor, 0]; a = B.arrays; names = [b["name"] for b in B.meta["bones"]]
        self.J = {b: self.p[B.meta["joints"][HEAD[b] + "____head"]].mean(0) for b in BONES}; self.tips = {b: self.p[B.meta["joints"][n + "____tail"]].mean(0) for b, n in (("head", "head"), ("handL", "finger3-1.L"), ("handR", "finger3-1.R"), ("pointBL", "finger2-3.L"), ("pointBR", "finger2-3.R"), ("restBL", "finger3-3.L"), ("restBR", "finger3-3.R"), ("thumbBL", "finger1-3.L"), ("thumbBR", "finger1-3.R"), ("jaw", "jaw"))}
        self.bones, self.parent = list(BONES), dict(PARENT); W = np.zeros((len(p), len(BONES))); to = np.array([BONES.index(home(n)) for n in names]); vi = np.repeat(np.arange(len(p)), np.diff(a["wOff"].astype(int))); np.add.at(W, (vi, to[a["wBone"]]), a["wVal"]); self.W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
        self.jaw = np.zeros(len(p)); face = np.array([n.startswith(("jaw", "oris", "tongue")) for n in names]); np.add.at(self.jaw, vi, a["wVal"] * face[a["wBone"]]); self.faces = a["faceVerts"].reshape(-1, 4).astype(int); self.uvs = a["uvs"].reshape(-1, 2); self.fuv = a["faceUVs"].reshape(-1, 4).astype(int); self.parts, self.chains = [], []

    def bone(self, name, parent, at): self.bones.append(name); self.parent[name] = parent; self.J[name] = np.asarray(at, float); return len(self.bones) - 1

    def add(self, name, co, faces, uv, W, sheet, tint, **more): self.parts.append(dict(name=name, co=np.asarray(co, float), faces=faces, uv=uv, W=W, sheet=sheet, tint=tint, **more)); return self.parts[-1]

    def skin(self, keep, sheet, tint, name="skin", grow=0, uv=None):
        """The body itself, where it shows; or a close-fitting garment grown from it."""
        f = self.faces; ok = (f < 13380).all(1) & keep[f].all(1); used = np.unique(f[ok]); back = np.full(len(self.p), -1); back[used] = np.arange(len(used)); co = self.p[used]
        if grow: co = co + self.normals()[used] * grow
        F, U = tidy(back[f[ok]], (self.uvs[self.fuv[ok]] if uv is None else uv[ok])); return self.add(name, co, F, U, self.W[used], sheet, tint)

    def normals(self):
        f = self.faces[(self.faces < 13380).all(1)]; p = self.p; n = np.cross(p[f[:, 2]] - p[f[:, 0]], p[f[:, 3]] - p[f[:, 1]]); out = np.zeros_like(p)
        for k in range(4): np.add.at(out, f[:, k], n)
        return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)

    def wear(self, item, sheet, tint, name=None):
        m, a, co, ref, w = H.worn((self.p + [0, self.floor, 0]) * 10, item); co = co * .1 - [0, self.floor, 0]; W = (self.W[ref] * w[..., None]).sum(1); W = np.maximum(W, 0); W /= np.maximum(W.sum(1, keepdims=True), 1e-9); s = a["faceSizes"].astype(int); assert (s == 4).all()
        F, U = tidy(a["faceVerts"].reshape(-1, 4).astype(int), a["uvs"].reshape(-1, 2)[a["faceUVs"].astype(int)].reshape(-1, 4, 2)); q = self.add(name or item, co, F, U, W, sheet, tint); q["hide"] = a.get("deleteVerts"); return q


def tidy(faces, uv):
    F, U = [], []
    for f, u in zip(faces.tolist(), uv.tolist()):
        k = [i for i in range(len(f)) if f[i] not in f[:i]]
        if len(k) > 2: F.append([f[i] for i in k]); U.append([u[i] for i in k])
    return F, U


def islands(n, faces):
    """Which joined-up piece every point belongs to."""
    par = np.arange(n)
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for f in faces:
        r = find(f[0])
        for v in f[1:]: par[find(v)] = r
    return np.array([find(i) for i in range(n)])


# --- Blender side: x, y, z in the game are x, z, -y here ------------------------
flip = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
back = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)


def mesh(name, co, faces, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata(flip(co).tolist(), [], faces); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if uv is not None: me.uv_layers.new().data.foreach_set("uv", np.array([c for f in uv for c in f], np.float32).ravel())
    return o


def read(o):
    d = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); co = np.empty(len(d.vertices) * 3); d.vertices.foreach_get("co", co); faces = [list(p.vertices) for p in d.polygons]; uv = np.empty(len(d.loops) * 2); L = d.uv_layers
    if L: L[0].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2); U = [uv[p.loop_start:p.loop_start + p.loop_total].tolist() for p in d.polygons]; return back(co.reshape(-1, 3)), faces, U


def solid(o, thick=.006): o.modifiers.new("hit", "COLLISION"); o.collision.thickness_outer = thick; o.collision.thickness_inner = .02; o.collision.cloth_friction = 12; return o


def drape(part, pin, frames=45, grow=0., stiff=8, bend=.02, mass=.25, cut=1, bumps=0, quality=7, wind=None):
    """Lets a garment hang. pin: 1 holds a point, 0 lets it fall."""
    o = mesh(part["name"], part["co"], part["faces"], part["uv"]); g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(pin): g.add([i], float(w), "REPLACE")
    if cut: s = o.modifiers.new("fine", "SUBSURF"); s.levels = s.render_levels = cut; s.subdivision_type = "CATMULL_CLARK"
    c = o.modifiers.new("cloth", "CLOTH"); t = c.settings; t.quality = quality; t.mass = mass; t.tension_stiffness = t.compression_stiffness = stiff; t.shear_stiffness = stiff * .6; t.bending_stiffness = bend; t.vertex_group_mass = "pin"; t.pin_stiffness = 1.; t.shrink_min = -grow; t.air_damping = 2.; c.collision_settings.distance_min = .005; c.collision_settings.collision_quality = 3; c.point_cache.frame_start = 1; c.point_cache.frame_end = frames
    if part["name"] in os.environ.get("STILL", ""): frames = 2
    for f in range(1, frames + 1): bpy.context.scene.frame_set(f)
    co, F, U = read(o); bpy.data.objects.remove(o); 
    # the finer mesh keeps the pattern's ties: look them up from where each new point began
    fine = mesh("t", part["co"], part["faces"], part["uv"])
    if cut: s = fine.modifiers.new("fine", "SUBSURF"); s.levels = s.render_levels = cut
    was, _, _ = read(fine); bpy.data.objects.remove(fine); d, k = cKDTree(part["co"]).query(was, k=4); w = 1 / (d + 1e-4) ** 2; w /= w.sum(1, keepdims=True); part["W"] = (part["W"][k] * w[..., None]).sum(1); part["was"] = was; part["co"], part["faces"], part["uv"] = co, F, U
    for key in ("mark",):
        if key in part: part[key] = np.repeat(part[key], [len(f) for f in part["faces0"]]) if len(part[key]) != len(F) else part[key]
    print(part["name"], len(co), "points hang; moved", np.linalg.norm(co - was, axis=1).mean().round(3), "m", flush=True); return part


# --- finishing ---------------------------------------------------------------
def triangles(part):
    I, U, K = [], [], []
    for n, (f, u) in enumerate(zip(part["faces"], part["uv"])):
        for k in range(1, len(f) - 1): I.append((f[0], f[k], f[k + 1])); U.append((u[0], u[k], u[k + 1])); K.append(part["look"][n] if "look" in part else 0)
    part["tlook"] = np.array(K)
    return np.array(I), np.array(U, float)


def shade(P, seeds=22):
    """Smooth normals for every part and how open each point lies to the sky."""
    allp, allf, at = [], [], 0
    for q in P.parts:
        I, U = triangles(q); co = q["co"]
        if q["name"] in ("cloak", "cowl"):                                    # cloth faces away from the body
            n = np.cross(co[I[:, 1]] - co[I[:, 0]], co[I[:, 2]] - co[I[:, 0]]); out = co[I].mean(1) - P.J["chest"]; out[:, 1] = 0
            if (n * out).sum() < 0: I, U = I[:, ::-1], U[:, ::-1]; print(q["name"], "turned to face out")
        q["tri"], q["tuv"] = I, U; key = np.round(co * 4000).astype(int); _, same = np.unique(key, axis=0, return_inverse=True); same = same.ravel(); n = np.cross(co[I[:, 1]] - co[I[:, 0]], co[I[:, 2]] - co[I[:, 0]]); N = np.zeros((same.max() + 1, 3))
        for k in range(3): np.add.at(N, same[I[:, k]], n)
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); q["N"] = N[same]; allp.append(co); allf.append(I + at); at += len(co)
    co, F = np.concatenate(allp), np.concatenate(allf); tree = BVHTree.FromPolygons(co.tolist(), F.tolist()); rng = np.random.default_rng(3); k = np.arange(seeds) + .5; ph = np.arccos(1 - k / seeds * .98); th = np.pi * (1 + 5 ** .5) * k; dome = np.stack([np.sin(ph) * np.cos(th), np.cos(ph), np.sin(ph) * np.sin(th)], 1)
    for q in P.parts:
        n = q["N"]; t = np.cross(n, np.where(np.abs(n[:, :1]) < .8, [[1., 0, 0]], [[0, 0, 1.]])); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(n, t); out = np.zeros(len(n)); two = q.get("two")
        for i in range(len(n)):
            o = Vector(q["co"][i] + n[i] * .004); hit = 0.
            for d in dome:
                r = tree.ray_cast(o, Vector(t[i] * d[0] + n[i] * d[1] + b[i] * d[2]), .45)
                if r[0] is None: hit += 1
                else: hit += min(1, r[3] / .45) * .5
            out[i] = hit / seeds
        q["open"] = np.clip(out * 1.1, 0, 1)


def thin(part, want):
    """A simpler copy of a part with about this many triangles; ties, light and slopes come from the full one."""
    I, U = part["tri"], part["tuv"]; full = len(I); o = mesh("thin", part["co"], I.tolist(), U.tolist())
    looks = part.get("looks", ((part["sheet"], part["tint"]),))
    for _ in looks: o.data.materials.append(bpy.data.materials.new("k"))
    o.data.polygons.foreach_set("material_index", part["tlook"].astype(np.int32)); 
    if want < full: m = o.modifiers.new("d", "DECIMATE"); m.ratio = max(want, 4) / full; m.use_collapse_triangulate = True; m.delimit = {"UV", "MATERIAL"}
    d = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); K = np.zeros(len(d.polygons), np.int32); d.polygons.foreach_get("material_index", K); co, F, UV = read(o); bpy.data.objects.remove(o); F, UV = np.array(F), np.array(UV, float)
    tree = BVHTree.FromPolygons(part["co"].tolist(), I.tolist()); W, N, O = np.zeros((len(co), part["W"].shape[1])), np.zeros((len(co), 3)), np.zeros(len(co)); mine = np.zeros((len(co), 3)); nn = np.cross(co[F[:, 1]] - co[F[:, 0]], co[F[:, 2]] - co[F[:, 0]])
    for k in range(3): np.add.at(mine, F[:, k], nn)
    for i, c in enumerate(co):
        at, _, t, _ = tree.find_nearest(Vector(c)); a, b, d = part["co"][I[t]]; v0, v1, v2 = b - a, d - a, np.array(at) - a; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; q = d00 * d11 - d01 * d01 or 1e-12; y, z = (d11 * d20 - d01 * d21) / q, (d00 * d21 - d01 * d20) / q; w = np.clip([1 - y - z, y, z], 0, 1); w /= w.sum()
        W[i] = w @ part["W"][I[t]]; n = w @ part["N"][I[t]]; N[i] = n if n @ mine[i] > 0 else mine[i]; O[i] = w @ part["open"][I[t]]
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); return co, F, UV, W, N, O, K


def pack(P, levels, name, scale_by=None):
    """Joins the parts into one mesh a level, split where pictures split, and writes it down."""
    out, nb = {}, len(P.bones)
    for q in P.parts: q["W"] = np.pad(q["W"], ((0, 0), (0, nb - q["W"].shape[1]))); 
    for L, share in enumerate(levels):
        V, I, at = [], [], 0
        for q in P.parts:
            keep = q.get("levels", (1, 1, 1, 1))[L]
            if not keep: continue
            co, F, UV, W, N, O, K = thin(q, max(int(len(q["tri"]) * min(1, share * keep)), min(len(q["tri"]), 12))); vi, uv = F.ravel(), UV.reshape(-1, 2); look = np.repeat(K, 3); key = np.concatenate([vi[:, None], look[:, None], np.round(uv * 8192).astype(int)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); s = vi[first]
            top = np.argsort(-W[s], 1)[:, :4]; w = np.take_along_axis(W[s], top, 1); w /= w.sum(1, keepdims=True); w = np.round(w * 255).astype(int); w[:, 0] += 255 - w.sum(1); kinds = np.array([[SHEET[a], b] for a, b in q.get("looks", ((q["sheet"], q["tint"]),))])[look[first]]
            V.append((co[s], np.concatenate([N[s] * 127, O[s, None] * 127], 1).round(), uv[first], kinds, top, w)); I.append(inv.ravel().reshape(-1, 3) + at); at += len(s)
        c = [np.concatenate(k) for k in zip(*V)]; I = np.concatenate(I); 
        for k, v, t in zip("pnutjw", c, ("<f4", "i1", "<f4", "u1", "u1", "u1")): out[f"{name}_{L}.{k}"] = v.astype(t)
        out[f"{name}_{L}.i"] = I.ravel().astype("<u2"); print(f"  {name} level {L}: {len(I)} triangles, {at} points", flush=True); assert at < 65536
    info = dict(bones=P.bones, parent=[P.bones.index(P.parent[b]) if P.parent[b] else -1 for b in P.bones], joint=[np.round(P.J[b], 4).tolist() for b in P.bones], tips={k: np.round(v, 4).tolist() for k, v in P.tips.items()}, chains=P.chains)
    return out, info


# --- the magus -----------------------------------------------------------------
def beard(P, sheet_uv, rng, length=.24, n=150):
    """Locks combed down from the chin, the jaw and the upper lip."""
    N = P.normals(); p = P.p; body = np.arange(len(p)) < 13380; chin = P.tips["jaw"]; mouth = p[:13380][(np.abs(p[:13380, 0]) < .004) & (np.abs(p[:13380, 1] - chin[1] - .045) < .01)][:, 2].max(); my = chin[1] + .045
    front = body & (p[:, 2] > chin[2] - .085) & (p[:, 1] > chin[1] - .03) & (np.abs(p[:, 0]) < .075) & (P.W[:, BONES.index("head")] > .6)
    side = np.abs(p[:, 0]); low = front & (p[:, 1] < my - .010 + np.clip(side - .028, 0, 1) * 1.3) & (N[:, 2] > -.35); lip = front & (p[:, 1] > my + .006) & (p[:, 1] < my + .021) & (side < .032) & (N[:, 2] > .2)
    pick = np.concatenate([rng.choice(np.nonzero(low)[0], n), rng.choice(np.nonzero(lip)[0], n // 5)]); co, F, U, W = [], [], [], []; b = P.bones.index("beard1"), P.bones.index("beard2"), BONES.index("head")
    for k, i in enumerate(pick):
        up = k >= n; s = abs(p[i, 0]) / .07; L = (.05 if up else length * (1 - .72 * min(1, s)) * rng.uniform(.75, 1.1)); at = p[i] - N[i] * .002; d = N[i] * (.55 if not up else .5) + [np.sign(p[i, 0]) * (.55 if up else 0), -.6 if not up else -.35, .1]; wide = rng.uniform(.008, .013); u0 = rng.uniform(.04, .82); seg = 5; base = len(co) and sum(len(c) for c in co); pts = []
        side_v = np.cross(N[i], [0, 1, 0]); side_v /= np.linalg.norm(side_v) + 1e-9; side_v = side_v * .85 + rng.normal(0, .25, 3); side_v /= np.linalg.norm(side_v)
        for j in range(seg + 1):
            t = j / seg; w = wide * (1 - .75 * t ** 2.2); pts += [at - side_v * w, at + side_v * w]; d = d / np.linalg.norm(d); at = at + d * L / seg; d = d + np.array([-at[0] * 2.4 * (not up), -.75, -.10]) + rng.normal(0, .05, 3)
        pts = np.array(pts); drop = np.clip((my - .03 - pts[:, 1]) / length, 0, 1); w = np.zeros((len(pts), len(P.bones))); w[:, b[2]] = np.clip(1 - drop * 3, 0, 1); w[:, b[1]] = np.clip(drop * 2 - .8, 0, 1); w[:, b[0]] = 1 - w[:, b[2]] - w[:, b[1]]; co.append(pts); W.append(w)
        for j in range(seg): F.append([base + 2 * j, base + 2 * j + 1, base + 2 * j + 3, base + 2 * j + 2]); v = lambda t: 1 - t * .97; U.append([sheet_uv(u, vv) for u, vv in ((u0, v(j / seg)), (u0 + .10, v(j / seg)), (u0 + .10, v((j + 1) / seg)), (u0, v((j + 1) / seg)))])
    W = np.concatenate(W); return P.add("beard", np.concatenate(co), F, U, np.clip(W, 0, 1), "hair", 6, levels=(1, 1, .9, .7))


def locks(P, sheet_uv, rng, tint, n=250, length=.40, name="hair", part=.012, bones=("hair1", "hair2")):
    """Long hair combed back over the skull from a parting, lock by lock."""
    from mathutils.kdtree import KDTree
    N = P.normals(); p = P.p[:13380]; J = P.J["head"]; head = np.nonzero(P.W[:13380, BONES.index("head")] > .5)[0]; top = p[head, 1].max(); mid = np.array([0, (top + J[1] + .06) / 2, p[head, 2].mean()]); face = p[head, 2].max(); tree = KDTree(13380); [tree.insert(q, i) for i, q in enumerate(p)]; tree.balance()
    scalp = head[(p[head, 1] > top - .135 + np.clip(p[head, 2] - mid[2], -.1, .2) * .95) & (p[head, 2] < face - .035) & ~((p[head, 2] > mid[2] + .01) & (p[head, 1] < top - .085))]; co, F, U, W = [], [], [], []; b = [P.bones.index(x) for x in bones]; hd = BONES.index("head"); total = 0
    for k in range(n):
        i = rng.choice(scalp); L = length * rng.uniform(.72, 1.08); at = p[i] + N[i] * rng.uniform(.004, .013); s = np.sign(at[0] - part) or 1; d = np.array([s * .5, .12, -.55]); wide = rng.uniform(.013, .022); u0 = rng.uniform(.02, .80); seg = 9; pts = []; gap = rng.uniform(.006, .020)
        ahead = np.clip((p[i, 2] - mid[2] + .02) / .09, 0, 1)
        for j in range(seg + 1):
            t = j / seg; q, m, _ = tree.find(at); n0 = N[m]; on = at[1] > J[1] - .02; fall = np.clip(t * 2.2, 0, 1); want = np.array([s * (.15 + .75 * ahead), -.25, -.75]) * (1 - fall) + np.array([0, -1., -.10]) * fall + rng.normal(0, .06, 3)
            if on: want = want - n0 * (want @ n0)                             # combed flat along the skull
            d = d * .35 + want / (np.linalg.norm(want) + 1e-9) * .65; d /= np.linalg.norm(d); side = np.cross(d, n0 if on else [0, 0, -1.]); side /= np.linalg.norm(side) + 1e-9; w = wide * (.5 + .5 * min(1, t * 3)) * (1 - .7 * t ** 3); pts += [at - side * w, at + side * w]; at = at + d * L / seg
            q, m, _ = tree.find(at); lie = (at - np.array(q)) @ N[m]; low = at[1] < J[1] - .06; room = gap + (.036 if low else 0)
            if lie < room or (not low and at[1] > J[1] + .01 and lie < .06): at = at + N[m] * (room - lie)
        pts = np.array(pts); t = np.clip((J[1] + .05 - pts[:, 1]) / .34, 0, 1); w = np.zeros((len(pts), len(P.bones))); w[:, hd] = np.clip(1 - t * 3, 0, 1); w[:, b[1]] = np.clip(t * 2 - 1, 0, 1); w[:, b[0]] = 1 - w[:, hd] - w[:, b[1]]; co.append(pts); W.append(np.clip(w, 0, 1))
        for j in range(seg): v = lambda t: 1 - t * .97; F.append([total + 2 * j, total + 2 * j + 1, total + 2 * j + 3, total + 2 * j + 2]); U.append([sheet_uv(u, vv) for u, vv in ((u0, v(j / seg)), (u0 + .18, v(j / seg)), (u0 + .18, v((j + 1) / seg)), (u0, v((j + 1) / seg)))])
        total += len(pts)
    return P.add(name, np.concatenate(co), F, U, np.concatenate(W), "hair", tint, levels=(1, 1, .8, .6))


hairuv = lambda u, v: [.02 + u * .46, .02 + v * .96]                                       # long strands: the left half of the hair sheet
def remap(part, f): part["uv"] = [[f(*c) for c in u] for u in part["uv"]]; return part
def skinuv(u, v): return [min(max((u - .64) / .36, 0), 1) * .5, (v - .10) / .80] if u > .635 else [.5 + u / .64 * .5, v]          # a head's half and a body's half


def around(P, co, y0, y1, cols, rows, name, parent, mid=None):
    """Ties cloth to a ring of short chains hung round the body."""
    c = np.array([P.J["hips"][0], 0, P.J["hips"][2] + .01]) if mid is None else mid; ang = np.arctan2(co[:, 0] - c[0], co[:, 2] - c[2]); rad = np.hypot(co[:, 0] - c[0], co[:, 2] - c[2]); ids = []
    for k in range(cols):
        a = 2 * np.pi * k / cols; near = np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi) < np.pi / cols * 1.4; line = []
        for r in range(rows + 1): y = y0 + (y1 - y0) * r / rows; m = near & (np.abs(co[:, 1] - y) < .10); R = np.median(rad[m]) if m.any() else np.median(rad[near]); line.append(c + [np.sin(a) * R, 0, np.cos(a) * R] + np.array([0, y, 0]))
        prev = parent; row = []
        for r in range(rows): prev_i = P.bone(f"{name}{k}_{r}", prev, line[r]); prev = P.bones[-1]; row.append(prev_i)
        ids.append(row); P.chains.append(dict(kind=name, bones=row, end=np.round(line[-1], 4).tolist(), loop=k))
    x = (ang / (2 * np.pi) % 1) * cols; k0 = np.floor(x).astype(int) % cols; fx = x - np.floor(x); t = np.clip((y0 - co[:, 1]) / (y0 - y1), 0, .999) * rows; W = np.zeros((len(co), len(P.bones))); hold = np.clip((co[:, 1] - y0) / .06 + .35, 0, 1); i = np.arange(len(co)); T = np.array(ids)
    r0 = np.clip(np.floor(t - .5), 0, rows - 1).astype(int); r1 = np.clip(r0 + 1, 0, rows - 1); fr = np.clip(t - .5 - r0, 0, 1)
    for kk, wk in ((k0, 1 - fx), ((k0 + 1) % cols, fx)):
        np.add.at(W, (i, T[kk, r0]), wk * (1 - fr)); np.add.at(W, (i, T[kk, r1]), wk * fr)
    return W * (1 - hold[:, None]), hold


def magus():
    rng = np.random.default_rng(7); mix = H.person(1, .74, .5, .40, .5, more={"nose/nose-hump-incr": .7, "nose/nose-scale-vert-incr": .35, "nose/nose-point-down": .5, "cheek/l-cheek-bones-incr": .8, "cheek/r-cheek-bones-incr": .8, "head/head-rectangular": .5, "head/head-scale-vert-incr": .2, "eyebrows/eyebrows-angle-down": .3, "forehead/forehead-scale-vert-incr": .3})
    P = Person(mix); J = P.J; g = lambda *b: P.W[:, [BONES.index(x) for x in b]].sum(1); hands = sum((g(b + s) for s in "LR" for b in ("hand", "thumbA", "thumbB", "pointA", "pointB", "restA", "restB")), 0); print("height", round(P.p[:13380, 1].max(), 3))
    P.bone("beard1", "head", P.tips["jaw"] + [0, -.01, .02]); P.bone("beard2", "beard1", P.tips["jaw"] + [0, -.12, .035]); P.chains.append(dict(kind="beard", bones=[P.bones.index("beard1"), P.bones.index("beard2")], end=(P.tips["jaw"] + [0, -.24, .03]).round(4).tolist()))
    P.bone("hair1", "head", J["head"] + [0, .02, -.09]); P.bone("hair2", "hair1", J["head"] + [0, -.13, -.12]); P.chains.append(dict(kind="hair", bones=[P.bones.index("hair1"), P.bones.index("hair2")], end=(J["head"] + [0, -.30, -.13]).round(4).tolist()))
    head = (g("head", "neck") > .4) & (P.p[:, 1] > J["neck"][1] - .03); arms = sum(g("twist" + s, "fore" + s) for s in "LR"); full = solid(mesh("body", P.p[:13380], [f for f in tidy(P.faces[(P.faces < 13380).all(1)], P.uvs[P.fuv[(P.faces < 13380).all(1)]])[0]]), .004)
    remap(P.skin(head | (hands > .5) | (arms > .62), "oldman", 0), skinuv)
    # a linen shirt close to the body: seen at the chest and inside the sleeves
    chest = (g("chest", "clavL", "clavR", "mid") > .5) & (P.p[:, 1] < J["neck"][1] + .015) & (np.abs(P.p[:, 0]) < .17) & (P.p[:, 2] > -.10); fore = (arms > .5) & (hands < .25); remap(P.skin(chest | fore, "linen", 1, "shirt", .007), lambda u, v: [u * 9, v * 9])
    robe = P.wear("outfit_mindfront_kimono", "velvet", 2, "robe"); co = robe["co"]; comp = islands(len(co), robe["faces"]); sizes = {c: (comp == c).sum() for c in np.unique(comp)}; print("robe pieces", sorted(sizes.values())[::-1][:8]); uv = np.array(robe["uv"]).mean(1); strip = (uv[:, 1] > .945) | ((uv[:, 0] > .575) & (uv[:, 0] < .625))
    kind = np.where(strip, 1, 0); robe["kind"] = kind; waist = J["spine"][1] + .02; y = co[:, 1]; belt = np.array([comp[f[0]] for f in robe["faces"]]); top = np.clip((y - waist + .10) / .10, 0, 1); sleeve = np.clip(sum(P_w(robe["W"], b) for b in ("foreL", "foreR", "twistL", "twistR", "handL", "handR")) * 1.2, 0, 1); pin = np.clip(top * (1 - sleeve * .97), 0, 1)
    was = robe["co"].copy(); kinds = kind.copy(); drape(robe, pin, 40, .12, 6, .012); robe["kind"] = np.repeat(kinds, [len(f) for f in P_faces(P, "outfit_mindfront_kimono")]); low = robe["co"][:, 1] < waist + .02
    boots = remap(P.wear("shoes_shoes02", "eyes", 5, "boots"), lambda u, v: [.5 + u * .5, v * .5]); near = robe["co"][:, 1] < .30; bt = [BVHTree.FromPolygons(boots["co"].tolist(), boots["faces"])]
    for _ in range(3):
        for i in np.nonzero(near)[0]:
            at, n, _, d = bt[0].find_nearest(Vector(robe["co"][i])); v = np.array(Vector(robe["co"][i]) - at); inside = v @ np.array(n) < 0
            if inside or d < .012: o = robe["co"][i] * [1, 0, 1] - P.J["hips"] * [1, 0, 1]; robe["co"][i] += o / np.linalg.norm(o) * (.014 + (d if inside else 0))
    ring = [set() for _ in robe["co"]]
    for f in robe["faces"]:
        for a, b in zip(f, f[1:] + f[:1]): ring[a].add(b); ring[b].add(a)
    for _ in range(6):
        c = robe["co"].copy()
        for i in np.nonzero(near)[0]:
            if ring[i]: c[i, [0, 2]] = c[i, [0, 2]] * .5 + robe["co"][list(ring[i])][:, [0, 2]].mean(0) * .5
        robe["co"] = c
    robe["W0"] = robe["W"]; R = solid(mesh("robe", robe["co"], robe["faces"]), .006)
    hem = robe["co"][:, 1].min(); W2, hold = around(P, np.where(low[:, None], robe["co"], robe["co"]), waist - .06, hem + .02, 8, 3, "skirt", "hips"); arm = np.clip(sum(P_w(robe["W"], b) for s in "LR" for b in ("arm" + s, "fore" + s, "twist" + s, "hand" + s)), 0, 1); keep = np.maximum(hold, arm)
    base = np.pad(robe["W"], ((0, 0), (0, len(P.bones) - robe["W"].shape[1]))); robe["W"] = base * keep[:, None] + W2 / np.maximum(1 - hold[:, None], 1e-6) * (1 - keep[:, None])
    # wide sleeves hang on two links of their own
    for s in "LR":
        x = (robe["co"] - J["fore" + s]); axis = J["hand" + s] - J["fore" + s]; ln = np.linalg.norm(axis); axis = axis / ln; along = x @ axis; off = x - along[:, None] * axis; hang = np.clip(((-off[:, 1]) - .055) / .10, 0, 1) * np.clip(along / ln * 1.6 - .1, 0, 1) * (P_w(robe["W"], "fore" + s) + P_w(robe["W"], "twist" + s) + P_w(robe["W"], "hand" + s)); m = hang > .3; a = J["fore" + s] + axis * ln * .72 + [0, -.05, 0]; e = robe["co"][m].copy(); tip = np.array([a[0], e[:, 1].min(), a[2]]) if m.any() else a - [0, .2, 0]
        i1 = P.bone("sleeveA" + s, "fore" + s, a); i2 = P.bone("sleeveB" + s, "sleeveA" + s, (a + tip) / 2); P.chains.append(dict(kind="sleeve", bones=[i1, i2], end=np.round(tip, 4).tolist())); robe["W"] = np.pad(robe["W"], ((0, 0), (0, 2))); t = np.clip((a[1] - robe["co"][:, 1]) / max(a[1] - tip[1], .05), 0, 1); robe["W"] *= (1 - hang * .92)[:, None]; robe["W"][:, i1] += hang * .92 * (1 - t); robe["W"][:, i2] += hang * .92 * t
    # a long cloak from shoulder to shoulder
    tree = BVHTree.FromPolygons(np.concatenate([robe["co"], P.p[:13380]]).tolist(), robe["faces"] + [[v + len(robe["co"]) for v in f] for f in tidy(P.faces[(P.faces < 13380).all(1)], P.uvs[P.fuv[(P.faces < 13380).all(1)]])[0]]); nc, nr, long = 34, 40, J["chest"][1] + .22; pts, uvs = [], []
    neck = J["neck"] + [0, 0, -.015]
    def rest_on(x, z, cz):
        # straight down onto the shoulders, drawing in toward the neck where there is nothing under
        for k in np.arange(1, .3, -.06):
            hit = tree.ray_cast(Vector((x * k, neck[1] + .05, cz + z * k)), Vector((0, -1, 0)))
            if hit[0] and hit[0].y > neck[1] - .15: return x * k, hit[0].y, cz + z * k
        return x * .5, neck[1] - .05, cz + z * .5
    for r in range(nr + 1):
        v = r / nr
        for c in range(nc + 1):
            u = c / nc * 2 - 1; a = u * math.radians(88); rad = .115 + .05 * abs(u) + v * long * (.27 + .055 * math.cos(c * 1.75)); x, z = math.sin(a) * rad, -math.cos(a) * rad
            if r == 0: x, y, wz = rest_on(x, z, neck[2]); y += .014
            else: y = pts[c][1] - v * long * .955 + .01; wz = min(neck[2] + z, pts[c][2] - .004 * r)
            pts.append((x, y, wz)); uvs.append((u * 1.5, -v * 2.6))
    F = [[r * (nc + 1) + c, (r + 1) * (nc + 1) + c, (r + 1) * (nc + 1) + c + 1, r * (nc + 1) + c + 1] for r in range(nr) for c in range(nc)]; co = np.array(pts); W = np.zeros((len(co), len(P.bones))); _, k = cKDTree(robe["co"]).query(co[:nc + 1], k=6); W[:, :] = 0; Wt = robe["W0"][k].mean(1); Wt = np.pad(Wt, ((0, 0), (0, len(P.bones) - Wt.shape[1])))
    cloak = P.add("cloak", co, F, [[uvs[i] for i in f] for f in F], W, "wool", 3); cloak["W"] = np.tile(Wt, (nr + 1, 1)); pin = np.zeros(len(co)); pin[:nc + 1] = 1; pin[nc + 1:2 * nc + 2] = .6; drape(cloak, pin, 55, .02, 30, .05, .3, cut=1); C = solid(mesh("cloak", cloak["co"], cloak["faces"]), .006)
    co = cloak["co"]; was = cloak["was"]; v = np.clip((was[:nc + 1, 1].max() - was[:, 1]) / long, 0, 1); a = np.arctan2(was[:, 0], -(was[:, 2] - neck[2])) / math.radians(88); cols, rows = 5, 4; ids = []
    for k in range(cols):
        u = (k / (cols - 1) * 2 - 1) * .92; prev = "chest"; row = []; line = []
        for r in range(rows + 1): m = (np.abs(a - u) < .3) & (np.abs(v - (.10 + .90 * r / rows)) < .09); line.append(co[m].mean(0))
        for r in range(rows): row.append(P.bone(f"cloak{k}_{r}", prev, line[r])); prev = P.bones[-1]
        ids.append(row); P.chains.append(dict(kind="cloak", bones=row, end=np.round(line[-1], 4).tolist(), strip=k))
    T = np.array(ids); base = np.pad(cloak["W"], ((0, 0), (0, len(P.bones) - cloak["W"].shape[1]))); x = np.clip((a / .92 + 1) / 2, 0, .9999) * (cols - 1); k0 = np.floor(x).astype(int); fx = x - k0; t = np.clip((v - .10) / .90, 0, .999) * rows; r0 = np.clip(np.floor(t - .5), 0, rows - 1).astype(int); r1 = np.clip(r0 + 1, 0, rows - 1); fr = np.clip(t - .5 - r0, 0, 1); W = np.zeros_like(base); i = np.arange(len(co))
    for kk, wk in ((k0, 1 - fx), (np.minimum(k0 + 1, cols - 1), fx)): np.add.at(W, (i, T[kk, r0]), wk * (1 - fr)); np.add.at(W, (i, T[kk, r1]), wk * fr)
    h = np.clip(1 - (v - .06) / .12, 0, 1)[:, None]; cloak["W"] = base * h + W * (1 - h)
    # and a cowl that has slumped round the neck
    nc, nr = 44, 14; pts, uvs = [], []
    for r in range(nr + 1):
        v = r / nr
        for c in range(nc):
            a = 2 * np.pi * c / nc; rad = .150 + .020 * math.sin(v * 3.1) - .030 * v + .03 * math.cos(a) * (1 - v); x, z = math.sin(a) * rad * 1.12, math.cos(a) * rad; wz = neck[2] + .02 + z
            if r == 0: x, y, wz = rest_on(x, z, neck[2] + .02); y += .022
            else: y = pts[c][1] * (1 - v) + (J["neck"][1] + .085 - .075 * math.cos(a)) * v
            pts.append((x, y, wz)); uvs.append((c / nc * 2.6, v * .9))
    F, U = [], []
    for r in range(nr):
        for c in range(nc): d = (c + 1) % nc; F.append([r * nc + c, r * nc + d, (r + 1) * nc + d, (r + 1) * nc + c]); U.append([(c / nc * 2.6, r / nr * .9), ((c + 1) / nc * 2.6, r / nr * .9), ((c + 1) / nc * 2.6, (r + 1) / nr * .9), (c / nc * 2.6, (r + 1) / nr * .9)])
    co = np.array(pts); W = np.zeros((len(co), len(P.bones))); W[:, BONES.index("chest")] = .75; W[:, BONES.index("neck")] = .25; cowl = P.add("cowl", co, F, U, W, "wool", 3); pin = np.zeros(len(co)); pin[:nc] = 1; drape(cowl, pin, 34, .06, 40, .05, .2, cut=1); print('cowl from', cowl['co'].min(0).round(2), 'to', cowl['co'].max(0).round(2), 'stretch', np.linalg.norm(cowl['co'] - cowl['was'], axis=1).max().round(2))
    cap = remap(P.wear("hair_long01", "hair", 7, "cap"), lambda u, v: hairuv(u / .625, v)); keep = [i for i, f in enumerate(cap["faces"]) if cap["co"][f][:, 1].min() > J["head"][1] + .035]; cap["faces"] = [cap["faces"][i] for i in keep]; cap["uv"] = [cap["uv"][i] for i in keep]; cap["co"] = cap["co"] - (cap["co"] - (J["head"] + [0, .10, 0])) * .045; cap["W"] = np.zeros((len(cap["co"]), len(P.bones))); cap["W"][:, BONES.index("head")] = 1; locks(P, hairuv, rng, 6)
    remap(P.wear("eyebrows_eyebrow009", "hair", 7, "brows"), lambda u, v: [.5 + u * .25, .5 + v * .25]); remap(P.wear("eyes_low-poly", "eyes", 4, "eyes"), lambda u, v: [u * .5, .5 + v * .5]); remap(P.wear("eyelashes_eyelashes01", "hair", 7, "lashes"), lambda u, v: [.75 + u * .25, .5 + v * .25]); beard(P, hairuv, rng)
    # weave runs at its true size; borders are brocade
    robe = next(q for q in P.parts if q["name"] == "robe"); trim = robe["kind"] == 1; comp = islands(len(robe["co"]), robe["faces"]); sash = np.array([(comp == comp[f[0]]).sum() for f in robe["faces"]]); thin_one = sash == sash.min(); P.parts.remove(robe)
    for nm, mask, share in (("robe", ~thin_one, 1.5), ("sash", thin_one, .22)):
        ff = [f for f, m in zip(robe["faces"], mask) if m]; uu = [u for u, m in zip(robe["uv"], mask) if m]; kk = trim[mask]; s = np.unique(np.concatenate([np.array(f) for f in ff])); bk = np.full(len(robe["co"]), -1); bk[s] = np.arange(len(s)); scale = np.where(kk, 5., 3.2); P.add(nm, robe["co"][s], [bk[np.array(f)].tolist() for f in ff], [[[c[0] * k, c[1] * k] for c in u] for u, k in zip(uu, scale)], robe["W"][s], "velvet", 2, looks=(("velvet", 2), ("jacquard", 8)), look=kk.astype(int), levels=(share,) * 4)
    return P


def P_w(W, bone): return W[:, BONES.index(bone)]
def P_faces(P, item): m, a = H.pack("proxies/" + item); return tidy(a["faceVerts"].reshape(-1, 4).astype(int), a["uvs"].reshape(-1, 2)[a["faceUVs"].astype(int)].reshape(-1, 4, 2))[0]


TINT = {"magus": [[1, 1, 1], [.52, .44, .31], [.036, .150, .056], [.052, .160, .062], [1, 1, 1], [.42, .30, .20], [.46, .44, .41], [.22, .20, .18], [.58, .29, .05]]}

if __name__ == "__main__":
    who = sys.argv[1] if sys.argv[1] in ("magus",) else sys.argv[sys.argv.index("--") + 1]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.gravity = (0, 0, -9.8); P = magus(); os.environ.get("STILL") and sys.exit(); shade(P)
    for q in P.parts:                                                        # hair is lit as one soft mass, not card by card
        if q["name"] in ("hair", "cap") or q["name"].startswith("hair"): mid = P.J["head"] + [0, .09, .0]; o = q["co"] - mid; o[:, 1] = np.where(o[:, 1] < 0, o[:, 1] * .25, o[:, 1]); o /= np.linalg.norm(o, axis=1, keepdims=True) + 1e-9; q["N"] = o * .8 + q["N"] * np.sign((o * q["N"]).sum(1, keepdims=True) + 1e-9) * .35; q["N"] /= np.linalg.norm(q["N"], axis=1, keepdims=True)
    print({q["name"]: len(q["tri"]) for q in P.parts}); import pickle; pickle.dump(dict(parts=P.parts, bones=P.bones, parent=P.parent, J=P.J, tips=P.tips, chains=P.chains), open(f".cache/{who}.pkl", "wb"))
    out, info = pack(P, (.46, .235, .09, .03), who); info["tint"] = TINT[who]; np.savez(WORK + f"people_{who}.npz", **out); json.dump(info, open(WORK + f"people_{who}.json", "w"))
