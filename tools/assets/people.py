"""Builds people: a MakeHuman body and face, dressed, draped and rigged.

  .cache/bpy tools/assets/people.py <magus|miller|smith|elder|maid|granny|child>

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


def drape(part, pin, frames=45, grow=0., stiff=8, bend=.02, mass=.25, cut=1, bumps=0, quality=7, wind=None, own=0, damp=2.):
    """Lets a garment hang. pin: 1 holds a point, 0 lets it fall."""
    o = mesh(part["name"], part["co"], part["faces"], part["uv"]); g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(pin): g.add([i], float(w), "REPLACE")
    if cut: s = o.modifiers.new("fine", "SUBSURF"); s.levels = s.render_levels = cut; s.subdivision_type = "CATMULL_CLARK"
    c = o.modifiers.new("cloth", "CLOTH"); t = c.settings; t.quality = quality; t.mass = mass; t.tension_stiffness = t.compression_stiffness = stiff; t.shear_stiffness = stiff * .6; t.bending_stiffness = bend; t.vertex_group_mass = "pin"; t.pin_stiffness = 1.; t.shrink_min = -grow; t.air_damping = damp; c.collision_settings.distance_min = .005; c.collision_settings.collision_quality = 3; 
    if own: K = c.collision_settings; K.use_self_collision = True; K.self_distance_min = own; K.self_friction = 4
    c.point_cache.frame_start = 1; c.point_cache.frame_end = frames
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


def stockings(P, tint):
    """Legs under a long robe or skirt: out of sight until its wearer runs."""
    g = lambda *b: P.W[:, [BONES.index(x) for x in b]].sum(1); J = P.J; keep = (g("thighL", "thighR", "shinL", "shinR", "hips") > .5) & (g("footL", "footR", "toeL", "toeR") < .75) & (P.p[:, 1] < J["hips"][1] - .17 * (J["hips"][1] - J["footL"][1]) / .85) & (P.p[:, 1] > J["footL"][1] - .01); q = P.skin(keep, "wool", tint, "stockings", .010); q["uv"] = [[[c[0] * 6, c[1] * 6] for c in u] for u in q["uv"]]; q["levels"] = (.6, .5, .5, .4); return q


# --- the magus -----------------------------------------------------------------
def beard(P, sheet_uv, rng, length=.24, n=150):
    """Locks combed down from the chin, the jaw and the upper lip."""
    N = P.normals(); p = P.p; body = np.arange(len(p)) < 13380; chin = P.tips["jaw"]; mouth = p[:13380][(np.abs(p[:13380, 0]) < .004) & (np.abs(p[:13380, 1] - chin[1] - .045) < .01)][:, 2].max(); my = chin[1] + .045
    front = body & (p[:, 2] > chin[2] - .085) & (p[:, 1] > chin[1] - .03) & (np.abs(p[:, 0]) < .075) & (P.W[:, BONES.index("head")] > .6)
    side = np.abs(p[:, 0]); low = front & (p[:, 1] < my - .010 + np.clip(side - .028, 0, 1) * 1.3) & (N[:, 2] > -.35); lip = front & (p[:, 1] > my + .006) & (p[:, 1] < my + .021) & (side < .032) & (N[:, 2] > .2)
    pick = np.concatenate([rng.choice(np.nonzero(low)[0], n), rng.choice(np.nonzero(lip)[0], n // 5)]); co, F, U, W = [], [], [], []; b = P.bones.index("beard1"), P.bones.index("beard2"), BONES.index("head")
    for k, i in enumerate(pick):
        up = k >= n; s = abs(p[i, 0]) / .07; L = (.05 if up else length * (1 - .72 * min(1, s)) * rng.uniform(.75, 1.1)); at = p[i] - N[i] * .002; d = N[i] * (.55 if not up else .5) + [np.sign(p[i, 0]) * (.55 if up else 0), -.6 if not up else -.35, .1]; wide = rng.uniform(.008, .013) * min(1, max(.5, length / .16)); u0 = rng.uniform(.04, .82); seg = 5; base = len(co) and sum(len(c) for c in co); pts = []
        side_v = np.cross(N[i], [0, 1, 0]); side_v /= np.linalg.norm(side_v) + 1e-9; side_v = side_v * .85 + rng.normal(0, .25, 3); side_v /= np.linalg.norm(side_v)
        for j in range(seg + 1):
            t = j / seg; w = wide * (1 - .75 * t ** 2.2); pts += [at - side_v * w, at + side_v * w]; d = d / np.linalg.norm(d); at = at + d * L / seg; d = d + np.array([-at[0] * 2.4 * (not up), -.75, -.10]) + rng.normal(0, .05, 3)
        pts = np.array(pts); drop = np.clip((my - .03 - pts[:, 1]) / length, 0, 1); w = np.zeros((len(pts), len(P.bones))); w[:, b[2]] = np.clip(1 - drop * 3, 0, 1); w[:, b[1]] = np.clip(drop * 2 - .8, 0, 1); w[:, b[0]] = 1 - w[:, b[2]] - w[:, b[1]]; co.append(pts); W.append(w)
        for j in range(seg): F.append([base + 2 * j, base + 2 * j + 1, base + 2 * j + 3, base + 2 * j + 2]); v = lambda t: 1 - t * .97; U.append([sheet_uv(u, vv) for u, vv in ((u0, v(j / seg)), (u0 + .10, v(j / seg)), (u0 + .10, v((j + 1) / seg)), (u0, v((j + 1) / seg)))])
    W = np.concatenate(W); return P.add("beard", np.concatenate(co), F, U, np.clip(W, 0, 1), "hair", 6, levels=(1, 1, .9, .7))


def locks(P, sheet_uv, rng, tint, n=420, length=.42, name="hair", part=.012, bones=("hair1", "hair2"), strands=54):
    """Long hair combed back over the skull from a parting. Every lock leans toward the nearest of a few leading ones, so it falls in soft, wavy strands."""
    from mathutils.kdtree import KDTree
    N = P.normals(); p = P.p[:13380]; J = P.J["head"]; head = np.nonzero(P.W[:13380, BONES.index("head")] > .5)[0]; top = p[head, 1].max(); mid = np.array([0, (top + J[1] + .06) / 2, p[head, 2].mean()]); face = p[head, 2].max(); tree = KDTree(13380); [tree.insert(q, i) for i, q in enumerate(p)]; tree.balance()
    scalp = head[(p[head, 1] > top - .135 + np.clip(p[head, 2] - mid[2], -.1, .2) * .95) & (p[head, 2] < face - .035) & ~((p[head, 2] > mid[2] + .01) & (p[head, 1] < top - .085))]; seg = 11; ease = lambda t: t * t * (3 - 2 * t)
    def soft(at): near = tree.find_n(at, 10); d = np.array([q[2] for q in near]); w = 1 / (d + .006); w /= w.sum(); m = (N[[q[1] for q in near]] * w[:, None]).sum(0); return m / np.linalg.norm(m), min(((at - np.array(q[0])) @ N[q[1]]) for q in near[:3])
    def even(line, times=4):
        for _ in range(times): line[1:-1] = line[1:-1] * .5 + (line[:-2] + line[2:]) * .25
        return line
    def fall(root, L, gap, side, turn, off=0):
        at = p[root] + N[root] * gap + off; ahead = np.clip((at[2] - mid[2] + .02) / .09, 0, 1); line, out = [at], []; d = None
        for j in range(seg):
            t = j / seg; m, lie = soft(at); on = np.clip((at[1] - J[1] + .02) / .07, 0, 1); down = ease(min(1, t * 2.4)); want = np.array([side * (.10 + .85 * ahead), -.15, -.9]) * (1 - down) + np.array([math.sin(turn + t * 7) * .20, -1., math.cos(turn * 1.7 + t * 6) * .10 - .05]) * down; out.append(m)
            want = want - m * (want @ m) * on; want /= np.linalg.norm(want) + 1e-9; d = want if d is None else d * .45 + want * .55; d /= np.linalg.norm(d); at = at + d * L / seg; m, lie = soft(at); room = gap + .032 * np.clip((J[1] - .02 - at[1]) / .08, 0, 1)
            if lie < room: at = at + m * (room - lie)
            elif lie < .06: at = at + m * (room - lie) * .7 * (1 - down) * on
            line.append(at)
        return even(np.array(line)), even(np.array(out + [m]))
    lead = [rng.choice(scalp)]                                                    # leading locks, spread evenly
    for _ in range(strands - 1): d = np.min([np.linalg.norm(p[scalp] - p[i], axis=1) for i in lead], 0); lead.append(scalp[d.argmax()])
    which = lambda x: np.sign(x - part) or 1; turns = rng.uniform(0, 6.28, strands); leads = [fall(i, length * rng.uniform(.88, 1.06), .012, which(p[i, 0]), turns[k])[0] for k, i in enumerate(lead)]
    near = np.sort(np.linalg.norm(p[scalp][:, None] - p[scalp][None], axis=2), 1)[:, 4]; roots = rng.choice(scalp, n, p=near ** 2 / (near ** 2).sum()); wide_of = dict(zip(scalp, near))       # as many to every patch of skin, however fine its mesh
    order = np.argsort([p[i, 1] for i in roots]); co, F, U, W = [], [], [], []; b = [P.bones.index(x) for x in bones]; hd = BONES.index("head"); total = 0
    for rank, k in enumerate(order):                                              # the lowest first, so that higher ones lie over them
        i = roots[k]; own, out = fall(i, length * rng.uniform(.80, 1.05), .004 + .016 * rank / n + rng.uniform(0, .004), which(p[i, 0]), turns[int(np.argmin([np.linalg.norm(p[q] - p[i]) for q in lead]))], (lambda o: o - N[i] * (o @ N[i]))(rng.normal(0, .5, 3) * wide_of[i])); g = leads[int(np.argmin([np.linalg.norm(p[q] - p[i]) for q in lead]))]; t = np.linspace(0, 1, seg + 1); pull = (ease(np.clip((t - .12) / .8, 0, 1)) * rng.uniform(.45, .85))[:, None]; loose = rng.normal(0, .010, 3)
        line = own * (1 - pull) + (g + loose + out * .012 * (rank / n)) * pull; along = np.gradient(line, axis=0); along /= np.linalg.norm(along, axis=1, keepdims=True) + 1e-9; roll = rng.normal(0, .30) * ease(t)[:, None]; side = np.cross(along, out); side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-9; side = side * np.cos(roll) + out * np.sin(roll); wide = rng.uniform(.012, .020) * (.55 + .45 * np.minimum(1, t * 4)) * (1 - .45 * t ** 2.5)
        pts = np.stack([line - side * wide[:, None], line + side * wide[:, None]], 1).reshape(-1, 3); u0 = rng.uniform(.02, .82); s = np.clip((J[1] + .05 - pts[:, 1]) / .34, 0, 1); w = np.zeros((len(pts), len(P.bones))); w[:, hd] = np.clip(1 - s * 3, 0, 1); w[:, b[1]] = np.clip(s * 2 - 1, 0, 1); w[:, b[0]] = 1 - w[:, hd] - w[:, b[1]]; co.append(pts); W.append(np.clip(w, 0, 1))
        for j in range(seg): v = lambda t: 1 - t * .985; F.append([total + 2 * j, total + 2 * j + 1, total + 2 * j + 3, total + 2 * j + 2]); U.append([sheet_uv(u, vv) for u, vv in ((u0, v(j / seg)), (u0 + .16, v(j / seg)), (u0 + .16, v((j + 1) / seg)), (u0, v((j + 1) / seg)))])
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


def cape(P, rco, rfaces, rW, bare, cols=9, rows=6):
    """A full cloak of heavy wool: it lies smooth over the shoulders and back, and below them has twice the
    cloth it needs, so it has to fall in deep folds. A net of short links carries it; the game moves the
    net as cloth."""
    J = P.J; axis = J["neck"] + [0, 0, -.015]; nc, nr, n1 = 112, 46, 113; arc = math.radians(ARC); U = np.linspace(-1, 1, n1); rng = np.random.default_rng(5); top_y = J["neck"][1] + .015
    # it hangs on the body and the robe without the arms, which only pass through
    def armless(W, co, faces):
        out = sum(P_w(W, b + s) for s in "LR" for b in ("fore", "twist", "hand")); up = sum(np.clip(((co - J["arm" + s]) @ (J["fore" + s] - J["arm" + s])) / ((J["fore" + s] - J["arm" + s]) ** 2).sum(), 0, 1) * (np.sign(co[:, 0]) == (1 if s == "L" else -1)) for s in "LR"); bad = (out > .2) | ((up > .30) & (np.abs(co[:, 0]) > J["armL"][0])); return [f for f in faces if not bad[list(f)].any()]
    form = np.concatenate([rco, P.p[:13380]]); hold = armless(rW, rco, rfaces) + [[v + len(rco) for v in f] for f in armless(P.W[:13380], P.p[:13380], bare)]; tree = BVHTree.FromPolygons(form.tolist(), hold)
    # how far out the body stands at each height, all the way round; cloth falls straight from the widest place above
    Y = np.arange(top_y, .02, -.012); A = U * arc; around = np.arange(120) / 120 * 2 * math.pi - math.pi; R = np.zeros((len(Y), 120))
    for j, y in enumerate(Y):
        for c, a in enumerate(around):
            d = np.array([math.sin(a), 0, -math.cos(a)]); hit = tree.ray_cast(Vector((axis[0] + d[0], y, axis[2] + d[2])), Vector((-d[0], 0, -d[2])), 1.0); R[j, c] = 1 - hit[3] if hit[0] else .05
    from scipy.ndimage import gaussian_filter
    soft = lambda R, a, b: gaussian_filter(R, (a, b), mode=("nearest", "wrap")); R = np.maximum(np.maximum.accumulate(R, 0), .07); R = np.maximum(R, soft(R, 2.5, 4)); R = soft(R, 1.5, 2.5)
    j = np.arange(0, len(Y), 2); ring = np.stack([axis[0] + np.sin(around) * R[j], np.repeat(Y[j][:, None], 120, 1), axis[2] - np.cos(around) * R[j]], 2).reshape(-1, 3); body = solid(mesh("form", ring, [[a * 120 + c, a * 120 + (c + 1) % 120, (a + 1) * 120 + (c + 1) % 120, (a + 1) * 120 + c] for a in range(len(j) - 1) for c in range(120)]), .008)
    R = np.stack([np.interp(A, around, x, period=2 * math.pi) for x in R]) + .016
    # folds: unevenly spaced, deepening on the way down
    w = np.cumsum(rng.uniform(.6, 1.4, 9)); w = np.concatenate([[0], w]) / w[-1] * 2 - 1; phase = np.interp(U, w, np.arange(10)) * 2 * math.pi; deep = np.interp(U, np.linspace(-1, 1, 10), rng.uniform(.7, 1.2, 10)); wave = -np.cos(phase) * deep; below = np.clip(top_y - .20 - Y, 0, None)[:, None]
    R = R + below * FLARE + wave * FOLD * below ** .8 * (1 + .25 * below)
    pts = np.zeros((nr + 1, n1, 3)); uvs = []; flat = R - wave * FOLD * below ** .8 * (1 + .25 * below)
    for c, a in enumerate(A):
        run = np.concatenate([[0], np.cumsum(np.hypot(np.diff(flat[:, c]), np.diff(Y)))]); k = np.interp(np.arange(nr + 1) / nr * LONG, run, np.arange(len(Y))); y = np.interp(k, np.arange(len(Y)), Y); r = np.interp(k, np.arange(len(Y)), R[:, c]); pts[:, c] = np.stack([axis[0] + math.sin(a) * r, y, axis[2] - math.cos(a) * r], 1)
    print("cloth round the hem", np.linalg.norm(np.diff(pts[-1], axis=0), axis=1).sum().round(2), "m; at the shoulders", np.linalg.norm(np.diff(pts[7], axis=0), axis=1).sum().round(2))
    co = pts.reshape(-1, 3); uvs = [(u, r / nr) for r in range(nr + 1) for u in U]; F = [[r * n1 + c, (r + 1) * n1 + c, (r + 1) * n1 + c + 1, r * n1 + c + 1] for r in range(nr) for c in range(nc)]; Wt = rW[cKDTree(rco).query(co, k=6)[1]].mean(1); Wt = np.pad(Wt, ((0, 0), (0, len(P.bones) - Wt.shape[1])))
    q = P.add("cloak", co, F, [[uvs[i] for i in f] for f in F], Wt, "wool", 3); pin = np.repeat(np.clip((.25 - np.arange(nr + 1) / nr * LONG) / .09, 0, 1) ** 1.5, n1); drape(q, pin, int(os.environ.get("FRAMES", 45)), 0, 18, BEND, .45, cut=0, quality=9, damp=1.5); bpy.data.objects.remove(body)
    co = q["co"]; at = np.zeros((len(co), 2))
    for f, k in zip(q["faces"], q["uv"]): at[f] = k
    u, s = at.T; q["at"] = at; q["uv"] = [[(k[0] * 2.0, -k[1] * 2.6) for k in f] for f in q["uv"]]
    # the net
    top = .15; ids = []; near = lambda x, y: np.exp(-((u - x) / .11) ** 2 - ((s - y) / .05) ** 2); body_w = q["W"]
    for k in range(cols):
        x = (k / (cols - 1) * 2 - 1) * .95; line = [np.average(co, axis=0, weights=near(x, top + (1 - top) * r / rows)) for r in range(rows + 1)]; tie = np.average(body_w, axis=0, weights=near(x, top)); best = np.argsort(-tie)[:4]; best = best[tie[best] > .03]; prev, row = "chest", []
        for r in range(rows): row.append(P.bone(f"cloak{k}_{r}", prev, line[r])); prev = P.bones[-1]
        ids.append(row); P.chains.append(dict(kind="cloak", bones=row, end=np.round(line[-1], 4).tolist(), strip=k, tie=[[int(b), round(float(tie[b] / tie[best].sum()), 3)] for b in best]))
    T = np.array(ids); base = np.pad(q["W"], ((0, 0), (0, len(P.bones) - q["W"].shape[1]))); x = np.clip((u / .95 + 1) / 2, 0, .9999) * (cols - 1); k0 = np.floor(x).astype(int); fx = x - k0; t = np.clip((s - top) / (1 - top), 0, .9999) * rows; r0 = np.clip(np.floor(t - .5), 0, rows - 1).astype(int); r1 = np.clip(r0 + 1, 0, rows - 1); fr = np.clip(t - .5 - r0, 0, 1); W = np.zeros_like(base); i = np.arange(len(co))
    for kk, wk in ((k0, 1 - fx), (np.minimum(k0 + 1, cols - 1), fx)): np.add.at(W, (i, T[kk, r0]), wk * (1 - fr)); np.add.at(W, (i, T[kk, r1]), wk * fr)
    h = np.clip(1 - (s - .09) / .11, 0, 1)[:, None]; q["W"] = base * h + W * (1 - h); return q


ARC, FLARE, FOLD, LONG = (float(v) for v in os.environ.get("CAPE", "104,.30,.05,1.445").split(","))
BEND = float(os.environ.get("BEND", 1.2))


def magus():
    rng = np.random.default_rng(7); mix = H.person(1, .74, .5, .40, .5, more={"nose/nose-hump-incr": .7, "nose/nose-scale-vert-incr": .35, "nose/nose-point-down": .5, "cheek/l-cheek-bones-incr": .8, "cheek/r-cheek-bones-incr": .8, "head/head-rectangular": .5, "head/head-scale-vert-incr": .2, "eyebrows/eyebrows-angle-down": .3, "forehead/forehead-scale-vert-incr": .3})
    P = Person(mix); J = P.J; g = lambda *b: P.W[:, [BONES.index(x) for x in b]].sum(1); hands = sum((g(b + s) for s in "LR" for b in ("hand", "thumbA", "thumbB", "pointA", "pointB", "restA", "restB")), 0); print("height", round(P.p[:13380, 1].max(), 3))
    P.bone("beard1", "head", P.tips["jaw"] + [0, -.01, .02]); P.bone("beard2", "beard1", P.tips["jaw"] + [0, -.12, .035]); P.chains.append(dict(kind="beard", bones=[P.bones.index("beard1"), P.bones.index("beard2")], end=(P.tips["jaw"] + [0, -.24, .03]).round(4).tolist()))
    P.bone("hair1", "head", J["head"] + [0, .02, -.09]); P.bone("hair2", "hair1", J["head"] + [0, -.13, -.12]); P.chains.append(dict(kind="hair", bones=[P.bones.index("hair1"), P.bones.index("hair2")], end=(J["head"] + [0, -.30, -.13]).round(4).tolist()))
    head = (g("head", "neck") > .4) & (P.p[:, 1] > J["neck"][1] - .03); arms = sum(g("twist" + s, "fore" + s) for s in "LR"); full = solid(mesh("body", P.p[:13380], [f for f in tidy(P.faces[(P.faces < 13380).all(1)], P.uvs[P.fuv[(P.faces < 13380).all(1)]])[0]]), .004)
    remap(P.skin(head | (hands > .5) | (arms > .62), "oldman", 0), skinuv)
    # a linen shirt close to the body: seen at the chest and inside the sleeves
    chest = (g("chest", "clavL", "clavR", "mid") > .5) & (P.p[:, 1] < J["neck"][1] + .015) & (np.abs(P.p[:, 0]) < .17) & (P.p[:, 2] > -.10); fore = (arms > .5) & (hands < .25); remap(P.skin(chest | fore, "linen", 1, "shirt", .002), lambda u, v: [u * 9, v * 9])
    stockings(P, 5)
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
    # cloth in the armpit belongs to the chest: tied to the arm it would swing into his back like a wing
    for S in "LR":
        a, e = J["arm" + S], J["fore" + S]; x = np.abs(robe["co"][:, 0]); t = np.clip((x - abs(a[0])) / (abs(e[0]) - abs(a[0])), 0, 1); line = a[1] + (e[1] - a[1]) * t; below = np.clip((line - .02 - robe["co"][:, 1]) / .07, 0, 1); off = 1 - np.clip((x - abs(a[0]) + .02) / .13, 0, 1); k = BONES.index("arm" + S); w = robe["W"][:, k] * below * off * off * (3 - 2 * off); robe["W"][:, k] -= w; robe["W"][:, BONES.index("chest")] += w
    robe["W0"] = robe["W"]; R = solid(mesh("robe", robe["co"], robe["faces"]), .006)
    hem = robe["co"][:, 1].min(); W2, hold = around(P, np.where(low[:, None], robe["co"], robe["co"]), waist - .06, hem + .02, 8, 3, "skirt", "hips"); arm = np.clip(sum(P_w(robe["W"], b) for s in "LR" for b in ("arm" + s, "fore" + s, "twist" + s, "hand" + s)), 0, 1); keep = np.maximum(hold, arm)
    base = np.pad(robe["W"], ((0, 0), (0, len(P.bones) - robe["W"].shape[1]))); robe["W"] = base * keep[:, None] + W2 / np.maximum(1 - hold[:, None], 1e-6) * (1 - keep[:, None])
    # wide sleeves hang on two links of their own
    for s in "LR":
        x = (robe["co"] - J["fore" + s]); axis = J["hand" + s] - J["fore" + s]; ln = np.linalg.norm(axis); axis = axis / ln; along = x @ axis; off = x - along[:, None] * axis; hang = np.clip(((-off[:, 1]) - .055) / .10, 0, 1) * np.clip(along / ln * 1.6 - .1, 0, 1) * (P_w(robe["W"], "fore" + s) + P_w(robe["W"], "twist" + s) + P_w(robe["W"], "hand" + s)); m = hang > .3; a = J["fore" + s] + axis * ln * .72 + [0, -.05, 0]; e = robe["co"][m].copy(); tip = np.array([a[0], e[:, 1].min(), a[2]]) if m.any() else a - [0, .2, 0]
        i1 = P.bone("sleeveA" + s, "fore" + s, a); i2 = P.bone("sleeveB" + s, "sleeveA" + s, (a + tip) / 2); P.chains.append(dict(kind="sleeve", bones=[i1, i2], end=np.round(tip, 4).tolist())); robe["W"] = np.pad(robe["W"], ((0, 0), (0, 2))); t = np.clip((a[1] - robe["co"][:, 1]) / max(a[1] - tip[1], .05), 0, 1); robe["W"] *= (1 - hang * .92)[:, None]; robe["W"][:, i1] += hang * .92 * (1 - t); robe["W"][:, i2] += hang * .92 * t
    neck = J["neck"] + [0, 0, -.015]; bare = tidy(P.faces[(P.faces < 13380).all(1)], P.uvs[P.fuv[(P.faces < 13380).all(1)]])[0]; tree = BVHTree.FromPolygons(np.concatenate([robe["co"], P.p[:13380]]).tolist(), robe["faces"] + [[v + len(robe["co"]) for v in f] for f in bare if P.W[f, BONES.index("head")].max() < .3])          # never on the chin
    def rest_on(x, z, cz):
        # straight down onto the shoulders, drawing in toward the neck where there is nothing under
        for k in np.arange(1, .3, -.06):
            hit = tree.ray_cast(Vector((x * k, neck[1] + .05, cz + z * k)), Vector((0, -1, 0)))
            if hit[0] and hit[0].y > neck[1] - .15: return x * k, hit[0].y, cz + z * k
        return x * .5, neck[1] - .05, cz + z * .5
    cloak = cape(P, robe["co"], robe["faces"], robe["W0"], bare); solid(mesh("cloak", cloak["co"], cloak["faces"]), .006)
    # and a cowl that has slumped round the neck
    nc, nr = 44, 14; pts, uvs = [], []
    for r in range(nr + 1):
        v = r / nr
        for c in range(nc):
            a = 2 * np.pi * c / nc; rad = .150 + .020 * math.sin(v * 3.1) - (.030 + .016 * (.5 - .5 * math.cos(a))) * v + .03 * math.cos(a) * (1 - v); x, z = math.sin(a) * rad * 1.12, math.cos(a) * rad; wz = neck[2] + .02 + z
            if r == 0: x, y, wz = rest_on(x, z, neck[2] + .02); y += .022
            else: y = pts[c][1] * (1 - v) + (J["neck"][1] + .025 - .080 * math.cos(a)) * v
            pts.append((x, y, wz)); uvs.append((c / nc * 2.6, v * .9))
    F, U = [], []
    for r in range(nr):
        for c in range(nc): d = (c + 1) % nc; F.append([r * nc + c, r * nc + d, (r + 1) * nc + d, (r + 1) * nc + c]); U.append([(c / nc * 2.6, r / nr * .9), ((c + 1) / nc * 2.6, r / nr * .9), ((c + 1) / nc * 2.6, (r + 1) / nr * .9), (c / nc * 2.6, (r + 1) / nr * .9)])
    co = np.array(pts); W = np.zeros((len(co), len(P.bones))); W[:, BONES.index("chest")] = .75; W[:, BONES.index("neck")] = .25; cowl = P.add("cowl", co, F, U, W, "wool", 3); pin = np.zeros(len(co)); pin[:nc] = 1; drape(cowl, pin, 34, .06, 40, .05, .2, cut=1); print('cowl from', cowl['co'].min(0).round(2), 'to', cowl['co'].max(0).round(2), 'stretch', np.linalg.norm(cowl['co'] - cowl['was'], axis=1).max().round(2))
    cap = remap(P.wear("hair_long01", "hair", 7, "cap"), lambda u, v: hairuv(u / .625, v)); keep = [i for i, f in enumerate(cap["faces"]) if cap["co"][f][:, 1].min() > J["head"][1] + .035]; cap["faces"] = [cap["faces"][i] for i in keep]; cap["uv"] = [cap["uv"][i] for i in keep]; cap["co"] = cap["co"] - (cap["co"] - (J["head"] + [0, .10, 0])) * .045; cap["W"] = np.zeros((len(cap["co"]), len(P.bones))); cap["W"][:, BONES.index("head")] = 1; hair = locks(P, hairuv, rng, 6)
    # his hair falls over the cowl and the cloak, not inside them
    over = BVHTree.FromPolygons(np.concatenate([cloak["co"], cowl["co"]]).tolist(), cloak["faces"] + [[v + len(cloak["co"]) for v in f] for f in cowl["faces"]]); moved = 0
    for i, c in enumerate(hair["co"]):
        d = c - neck; d[1] = 0; r = np.linalg.norm(d)
        if d[2] > .02 or c[1] > neck[1] + .11 or r < 1e-4: continue
        d /= r; hit = over.ray_cast(Vector(neck * [1, 0, 1] + d * .5 + [0, c[1], 0]), Vector(-d), .5)
        if hit[0] and .5 - hit[3] > r - .008: c += d * min(.07, .5 - hit[3] - r + .008 + .010 * (i // 24 % 5) / 5); moved += 1
    c = hair["co"].reshape(-1, 12, 2, 3)
    for _ in range(3): c[:, 3:-1] = c[:, 3:-1] * .5 + (c[:, 2:-2] + c[:, 4:]) * .25
    hair["co"] = c.reshape(-1, 3); print("hair laid over the cowl:", moved, "points")
    remap(P.wear("eyebrows_eyebrow009", "hair", 7, "brows"), lambda u, v: [.5 + u * .25, .5 + v * .25]); remap(P.wear("eyes_low-poly", "eyes", 4, "eyes"), lambda u, v: [u * .5, .5 + v * .5]); remap(P.wear("eyelashes_eyelashes01", "hair", 7, "lashes"), lambda u, v: [.75 + u * .25, .5 + v * .25]); beard(P, hairuv, rng)
    # weave runs at its true size; borders are brocade
    robe = next(q for q in P.parts if q["name"] == "robe"); trim = robe["kind"] == 1; comp = islands(len(robe["co"]), robe["faces"]); sash = np.array([(comp == comp[f[0]]).sum() for f in robe["faces"]]); thin_one = sash == sash.min(); P.parts.remove(robe)
    # nobody sees the robe under the yoke of the cloak, where a swinging arm would only push it through
    N = np.zeros_like(robe["co"]); ct = BVHTree.FromPolygons(cloak["co"].tolist(), cloak["faces"]); under = np.zeros(len(N), bool)
    for f in robe["faces"]: c = robe["co"][list(f)]; N[list(f)] += np.cross(c[1] - c[0], c[2] - c[0])
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; mid = P.J["chest"] * [1, 0, 1]; N *= np.where(((robe["co"] * [1, 0, 1] - mid) * N).sum(1) < 0, -1, 1)[:, None]
    for i in np.nonzero(robe["co"][:, 1] > P.J["chest"][1] - .05)[0]:
        hit = ct.ray_cast(Vector(robe["co"][i]), Vector(N[i]), .12); near = ct.find_nearest(Vector(robe["co"][i]), .035)
        for h in (hit, near):
            if h[0]: u, v = cloak["at"][list(cloak["faces"][h[2]])].mean(0); under[i] |= abs(u) < .80 and v < .40
    hidden = np.array([under[list(f)].all() for f in robe["faces"]]); print("robe under the yoke:", hidden.sum(), "of", len(hidden)); thin_one, over = thin_one & ~hidden, ~hidden
    for nm, mask, share in (("robe", ~thin_one & over, 1.5), ("sash", thin_one, .22)):
        ff = [f for f, m in zip(robe["faces"], mask) if m]; uu = [u for u, m in zip(robe["uv"], mask) if m]; kk = trim[mask]; s = np.unique(np.concatenate([np.array(f) for f in ff])); bk = np.full(len(robe["co"]), -1); bk[s] = np.arange(len(s)); scale = np.where(kk, 5., 3.2); P.add(nm, robe["co"][s], [bk[np.array(f)].tolist() for f in ff], [[[c[0] * k, c[1] * k] for c in u] for u, k in zip(uu, scale)], robe["W"][s], "velvet", 2, looks=(("velvet", 2), ("jacquard", 8)), look=kk.astype(int), levels=(share,) * 4)
    return P


# --- villagers -----------------------------------------------------------------
FOLK = {
    "miller": dict(body=dict(gender=1, age=.66, muscle=.62, weight=.86, height=.42), more={"nose/nose-scale-horiz-incr": .6, "cheek/l-cheek-volume-incr": .7, "cheek/r-cheek-volume-incr": .7, "chin/chin-width-incr": .5}, skin="youngman", hair="hair_short04", beard=.045, look="man", apron="hessian", scarf=True,
        tint=dict(skin=[1.03, .93, .90], shirt=[.62, .55, .42], tunic=[.30, .20, .11], legs=[.17, .14, .11], leather=[.20, .115, .06], hair=[.20, .13, .08], brow=[.13, .08, .05], extra=[.60, .53, .40], hat=[.55, .49, .38])),
    "smith": dict(body=dict(gender=1, age=.52, muscle=.92, weight=.52, height=.60), more={"chin/chin-prominent-incr": .5, "head/head-square": .5, "forehead/forehead-scale-vert-decr": .3}, skin="youngman", hair="hair_short04", beard=.030, look="man", vest=True,
        tint=dict(skin=[.92, .80, .74], shirt=[.50, .44, .34], tunic=[.085, .125, .150], legs=[.115, .095, .080], leather=[.13, .075, .042], hair=[.075, .05, .035], brow=[.05, .035, .025], extra=[.28, .16, .08], hat=[.2, .15, .1])),
    "elder": dict(body=dict(gender=1, age=.86, muscle=.36, weight=.42, height=.46), more={"nose/nose-hump-incr": .5, "ears/l-ear-scale-incr": .5, "ears/r-ear-scale-incr": .5, "head/head-oval": .5}, skin="oldman", hair="hair_short04", beard=.10, look="man", hat="hat_fedora01", mantle=.42,
        tint=dict(skin=[1, .95, .92], shirt=[.52, .47, .37], tunic=[.23, .085, .045], legs=[.16, .15, .13], leather=[.19, .12, .07], hair=[.60, .57, .52], brow=[.42, .40, .36], extra=[.115, .135, .070], hat=[.23, .17, .10])),
    "maid": dict(body=dict(gender=0, age=.50, muscle=.42, weight=.46, height=.52), more={"nose/nose-point-up": .4, "mouth/mouth-scale-horiz-incr": .3}, skin="youngwoman", hair="hair_elvs_reverse_french_braid_bun", look="woman", apron="linen",
        tint=dict(skin=[1.02, .95, .92], shirt=[.70, .64, .53], tunic=[.36, .075, .045], legs=[.42, .20, .055], leather=[.17, .10, .06], hair=[.36, .17, .07], brow=[.20, .10, .05], extra=[.66, .60, .48], hat=[.5, .4, .3])),
    "granny": dict(body=dict(gender=0, age=.92, muscle=.34, weight=.66, height=.30), more={"nose/nose-hump-incr": .5, "cheek/l-cheek-volume-incr": .4, "cheek/r-cheek-volume-incr": .4}, skin="oldwoman", hair="hair_elvs_reverse_french_braid_bun", look="woman", apron="hessian", mantle=.46, scarf=True,
        tint=dict(skin=[1, .95, .92], shirt=[.50, .45, .36], tunic=[.12, .10, .13], legs=[.10, .125, .16], leather=[.17, .10, .06], hair=[.55, .52, .48], brow=[.36, .33, .30], extra=[.42, .36, .26], hat=[.44, .10, .055])),
    "child": dict(body=dict(gender=.75, age=.24, muscle=.45, weight=.50, height=.5), more={}, skin="youngman", hair="hair_short02", look="man",
        tint=dict(skin=[1.06, .97, .93], shirt=[.62, .56, .44], tunic=[.42, .24, .05], legs=[.15, .16, .15], leather=[.20, .12, .06], hair=[.34, .20, .09], brow=[.22, .13, .06], extra=[.3, .3, .2], hat=[.2, .15, .1])),
}
DYE = ["skin", "shirt", "tunic", "legs", "eye", "leather", "hair", "brow", "extra", "hat"]


def cut_part(P, item, sheet, tint, name, keep, grow=0.):
    """Some faces of a ready-made garment, moved out a little along its own normals."""
    q = P.wear(item, sheet, tint, name); co, F = q["co"], q["faces"]; n = np.zeros_like(co)
    for f in F: k = np.cross(co[f[1]] - co[f[0]], co[f[-1]] - co[f[0]]); n[f] += k
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; ok = keep(co, q); on = [i for i, f in enumerate(F) if ok[f].all()]; used = np.unique(np.concatenate([F[i] for i in on])); bk = np.full(len(co), -1); bk[used] = np.arange(len(used)); q.update(co=(co + n * grow)[used], faces=[bk[np.array(F[i])].tolist() for i in on], uv=[q["uv"][i] for i in on], W=q["W"][used]); return q


def weave(part, k): part["uv"] = [[[c[0] * k, c[1] * k] for c in u] for u in part["uv"]]; return part


def clear_of(part, others, gap=.006):
    """Pushes a garment out wherever it dips under the one below."""
    trees = [BVHTree.FromPolygons(o["co"].tolist(), o["faces"]) for o in others]; mid = part["co"].mean(0)
    for _ in range(2):
        for t in trees:
            for i, c in enumerate(part["co"]):
                at, n, _, d = t.find_nearest(Vector(c), .06)
                if at is None: continue
                n = np.array(n); v = c - np.array(at); out = np.array(at) - [mid[0], c[1], mid[2]]; n = n if n @ out > 0 else -n
                if v @ n < gap: part["co"][i] = np.array(at) + n * gap
    return part


def band(P, over, y, tall, sheet, tint, name, gap=.007):
    """A belt laid round whatever is worn at that height."""
    t = BVHTree.FromPolygons(np.concatenate([o["co"] for o in over]).tolist(), sum([[[v + sum(len(q["co"]) for q in over[:k]) for v in f] for f in o["faces"]] for k, o in enumerate(over)], [])); n = 40; c = P.J["spine"]; hull = np.max([ring_at(t, c, y + r * tall / 2, n) for r in (-1, 0, 1)], 0) + gap; d = np.stack([np.sin(2 * np.pi * np.arange(n) / n), np.zeros(n), np.cos(2 * np.pi * np.arange(n) / n)], 1)
    co = np.concatenate([np.array([c[0], y + (r - 1) * tall / 2, c[2]]) + d * (hull + (.003 if r == 1 else 0))[:, None] for r in range(3)]); F, U = [], []
    for r in range(2):
        for k in range(n): m = (k + 1) % n; F.append([r * n + k, r * n + m, (r + 1) * n + m, (r + 1) * n + k]); U.append([(k / n * 3, r * .1), ((k + 1) / n * 3, r * .1), ((k + 1) / n * 3, r * .1 + .1), (k / n * 3, r * .1 + .1)])
    W = np.zeros((len(co), len(P.bones))); W[:, BONES.index("hips")] = .45; W[:, BONES.index("spine")] = .55; return P.add(name, co, F, U, W, sheet, tint, levels=(1, 1, .6, 0))


def ring_at(tree, c, y, n, reach=.27):
    """How far out the body or its clothes stand at one height; arms are too far off to count."""
    out = []
    for k in range(n):
        a = 2 * np.pi * k / n; d = Vector((np.sin(a), 0, np.cos(a))); at, far = 0., .13
        while at < reach:
            h = tree.ray_cast(Vector((c[0], y, c[2])) + d * at, d, reach - at)
            if not h[0]: break
            at += h[3] + 1e-4; far = max(far, at) if far != .13 else at
        out.append(far)
    r = np.array(out); return np.max([np.roll(r, k) * np.cos(2 * np.pi * k / n) for k in range(-6, 7)], 0)


def layer(P, src, name, sheet, tint, inside, grow, hide=None):
    """A second garment cut to lie exactly over one already worn. inside(points)
    is above zero where it covers, and its edge is cut clean through the faces.
    hide: what lies this far in under it is taken away, or it would show through when they move."""
    co, F = src["co"], src["faces"]; n = np.zeros_like(co)
    for f in F: n[f] += np.cross(co[f[1]] - co[f[0]], co[f[2]] - co[f[0]])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; h = inside(co); pts, W, new, faces, uvs = [], [], {}, [], []
    def point(i, j=None):
        k = (i, i) if j is None else (min(i, j), max(i, j))
        if k not in new:
            if j is None: q, w = co[i] + n[i] * grow, src["W"][i]
            else: t = h[k[0]] / (h[k[0]] - h[k[1]]); m = n[k[0]] * (1 - t) + n[k[1]] * t; q = co[k[0]] * (1 - t) + co[k[1]] * t + m * grow * .4; w = src["W"][k[0]] * (1 - t) + src["W"][k[1]] * t      # the edge itself lies close
            new[k] = len(pts); pts.append(q); W.append(w)
        return new[k]
    for f, u in zip(F, src["uv"]):
        out, uo = [], []
        for a in range(len(f)):
            i, j = f[a], f[(a + 1) % len(f)]; ui, uj = np.array(u[a]), np.array(u[(a + 1) % len(f)])
            if h[i] > 0: out.append(point(i)); uo.append(ui.tolist())
            if (h[i] > 0) != (h[j] > 0): t = h[i] / (h[i] - h[j]); out.append(point(i, j)); uo.append((ui * (1 - t) + uj * t).tolist())
        if len(out) > 2: faces.append(out); uvs.append(uo)
    if hide is not None: open_ = [k for k, f in enumerate(F) if h[list(f)].min() < hide]; print(name, "hides", len(F) - len(open_), "faces of", src["name"]); src["faces"] = [F[k] for k in open_]; src["uv"] = [src["uv"][k] for k in open_]
    return P.add(name, np.array(pts), faces, uvs, np.array(W), sheet, tint)


low = lambda *a: np.minimum.reduce([np.broadcast_to(x, np.shape(a[0])) for x in a])
high = lambda *a: np.maximum.reduce([np.broadcast_to(x, np.shape(a[0])) for x in a])


def villager(who):
    C = FOLK[who]; rng = np.random.default_rng(len(who) * 7 + ord(who[0])); P = Person(H.person(**C["body"], more=C["more"])); J = P.J; g = lambda *b: P.W[:, [BONES.index(x) for x in b]].sum(1); D = {k: i for i, k in enumerate(DYE)}; tall = P.p[:13380, 1].max(); size = tall / 1.75
    hands = sum((g(b + s) for s in "LR" for b in ("hand", "thumbA", "thumbB", "pointA", "pointB", "restA", "restB")), 0); arms = g("armL", "armR", "foreL", "foreR", "twistL", "twistR"); torso = g("chest", "mid", "spine", "hips", "clavL", "clavR"); legs = g("thighL", "thighR", "shinL", "shinR"); feet = g("footL", "footR", "toeL", "toeR"); p = P.p; woman = C["look"] == "woman"; print(who, "height", tall.round(2))
    fb = (P.faces < 13380).all(1); base_f = tidy(P.faces[fb], P.uvs[P.fuv[fb]])[0]; solid(mesh("body", p[:13380], base_f), .004); under = BVHTree.FromPolygons(p[:13380].tolist(), base_f); waist = J["spine"][1] + .035 * size
    collar = J["neck"][1] + .012 * size; head = (g("head", "neck") > .3) & (p[:, 1] > J["neck"][1] - .07 * size); rolled = C.get("vest") or who == "maid"; cuff = sum(np.clip(((p - J["fore" + s]) @ (J["hand" + s] - J["fore" + s])) / ((J["hand" + s] - J["fore" + s]) ** 2).sum(), 0, 1) * (np.sign(p[:, 0]) == (1 if s == "L" else -1)) for s in "LR") * (g("foreL", "foreR", "twistL", "twistR", "handL", "handR") > .4); until = .16 if rolled else .93
    bib = (torso > .5) & (p[:, 1] > collar - .11 * size) & (np.abs(p[:, 0]) < .13 * size); remap(P.skin(head | bib | (hands > .3) | (cuff > until - .12), C["skin"], D["skin"]), skinuv)
    # shirt or blouse, cut from the body's own pattern and let hang loose
    keep = ((torso + arms) > .5) & (p[:, 1] < collar + .02) & (cuff < until) & (hands < .5) & (p[:, 1] > J["hips"][1] - .06 * size); shirt = P.skin(keep, "linen", D["shirt"], "shirt", .010 * size); weave(shirt, 9); neck = np.clip((shirt["co"][:, 1] - collar + .05) / .05, 0, 1) * (np.abs(shirt["co"][:, 0]) < .11); arm = np.clip(np.abs(shirt["co"][:, 0]) - .17 * size, 0, 1) > 0; idx = np.unique(P.faces[fb & keep[P.faces].all(1)]); ends = np.clip((cuff[idx] - until + .10) / .08, 0, 1); drape(shirt, np.clip(np.maximum(neck, ends) + .02, 0, 1), 34, .085, 7, .010, .2, cut=1); solid(mesh("shirt", shirt["co"], shirt["faces"]), .003); over = [shirt]
    if not woman:
        keep = ((legs + g("hips")) > .5) & (p[:, 1] < waist) & (p[:, 1] > J["footL"][1] - .01 * size) & (feet < .75); hose = P.skin(keep, "wool", D["legs"], "hose", .012 * size); weave(hose, 7); y = hose["co"][:, 1]; pin = np.clip(np.maximum((y - waist + .09) / .05, (J["footL"][1] + .12 * size - y) / .04), 0.01, 1); drape(hose, pin, 34, .075, 8, .015, .3, cut=1); solid(mesh("hose", hose["co"], hose["faces"]), .003)
        tunic = weave(P.wear("outfit_wdg_mycenaean_tunic", "wool", D["tunic"], "tunic"), 5); grow = np.array([0, 0, 0]); clear_of(tunic, [shirt], .012); y = tunic["co"][:, 1]; dn = np.clip((waist - y) / (waist - y.min()), 0, 1); an = np.arctan2(tunic["co"][:, 0], tunic["co"][:, 2] - J["spine"][2]); wide = 1 + dn ** .7 * (.26 + .06 * np.cos(an * 7)); mid = tunic["co"][:, [0, 2]] * 0 + J["spine"][[0, 2]]; tunic["co"][:, [0, 2]] = mid + (tunic["co"][:, [0, 2]] - mid) * wide[:, None]; pin = np.clip(np.exp(-((y - waist) / .02) ** 2) + np.clip((y - J["armL"][1] - .01) / .05, 0, 1), .0, 1); drape(tunic, pin, 44, .05, 8, .012, .3, cut=1); solid(mesh("tunic", tunic["co"], tunic["faces"]), .003); over = [tunic]; top = J["thighL"][1] - .06 * size; seen = [i for i, f in enumerate(hose["faces"]) if hose["co"][list(f), 1].min() < top]; hose["faces"] = [hose["faces"][i] for i in seen]; hose["uv"] = [hose["uv"][i] for i in seen]       # under the tunic nobody sees them, until they poke through it
        # the skirt of the tunic goes with the legs
        band(P, over, waist, .045 * size, "leather", D["leather"], "belt")
        if C.get("vest"): layer(P, tunic, "vest", "leather", D["extra"], lambda co: low(co[:, 1] - waist + .13 * size, .172 * size - np.abs(co[:, 0]), high(J["spine"][2] - co[:, 2], np.abs(co[:, 0]) - .03 * size - np.clip(co[:, 1] - J["mid"][1], 0, 1) * .22)), .009, .03)
    else:
        stockings(P, D["legs"])
        n, rows = 72, 22; r0 = ring_at(BVHTree.FromPolygons(np.concatenate([p[:13380], shirt["co"]]).tolist(), base_f + [[v + 13380 for v in f] for f in shirt["faces"]]), J["spine"], waist, n) + .008; long = waist - J["footL"][1] + (.0 if who == "granny" else -.03); pts, F, U = [], [], []
        for r in range(rows + 1):
            for k in range(n): a = 2 * np.pi * k / n; v = r / rows; R = r0[k] + v * long * (.40 + .06 * np.cos(9 * a)); pts.append((J["spine"][0] + np.sin(a) * R, waist - v * long * .93, J["spine"][2] + np.cos(a) * R))
        for r in range(rows):
            for k in range(n): m = (k + 1) % n; F.append([(r + 1) * n + k, (r + 1) * n + m, r * n + m, r * n + k]); U.append([(k / n * 6, -(r + 1) / rows * 2.4), ((k + 1) / n * 6, -(r + 1) / rows * 2.4), ((k + 1) / n * 6, -r / rows * 2.4), (k / n * 6, -r / rows * 2.4)])
        skirt = P.add("skirt", pts, F, U, np.zeros((len(pts), len(P.bones))), "wool", D["legs"]); skirt["W"][:, BONES.index("hips")] = 1; pin = np.zeros(len(pts)); pin[:n] = 1; pin[n:2 * n] = .7; drape(skirt, pin, 60, .02, 14, .03, .3, cut=0); solid(mesh("skirt", skirt["co"], skirt["faces"]), .004); hem = skirt["co"][:, 1].min()
        W2, hold = around(P, skirt["co"], waist - .10 * size, hem + .02, 8, 2, "skirt", "hips"); W = np.pad(skirt["W"], ((0, 0), (0, len(P.bones) - skirt["W"].shape[1]))); skirt["W"] = W * hold[:, None] + W2
        top = J["armL"][1] - .055 * size; x = lambda co: np.abs(co[:, 0]); bod = layer(P, shirt, "bodice", "wool", D["tunic"], lambda co: low(co[:, 1] - waist + .04 * size, .20 * size - x(co), high(top - np.clip(.06 - x(co), 0, 1) * .8 * (co[:, 2] > J["spine"][2]) - co[:, 1], .024 * size - np.abs(x(co) - .098 * size))), .007, .012); over = [bod, skirt]
        tail = [i for i, f in enumerate(shirt["faces"]) if shirt["co"][list(f), 1].max() > waist - .035 * size]; shirt["faces"] = [shirt["faces"][i] for i in tail]; shirt["uv"] = [shirt["uv"][i] for i in tail]    # a tucked-in tail would show through when she strides
        band(P, [bod], waist, .03 * size, "leather", D["leather"], "belt", .010)
    if C.get("apron") and woman:                                               # an apron that follows the folds of the skirt beneath it
        c = J["spine"]; long = (waist - J["shinL"][1]) * .92; weave(layer(P, skirt, "apron", C["apron"], D["extra"], lambda co: low(co[:, 1] - waist + long, .80 * size * .26 + (waist - co[:, 1]) * .20 - np.abs(co[:, 0] - c[0]), co[:, 2] - c[2] - .02), .011, .035), 1)
    elif C.get("apron"):
        nc, nr = 16, 20; c = J["spine"]; wide = .62 if woman else .55; long = (waist - J["shinL"][1] + (.06 if not woman else -.12)); allo = np.concatenate([o["co"] for o in over]); off = np.cumsum([0] + [len(o["co"]) for o in over]); t = BVHTree.FromPolygons(allo.tolist(), sum([[[v + off[k] for v in f] for f in o["faces"]] for k, o in enumerate(over)], [])); pts, F, U = [], [], []; rr = np.maximum.accumulate([ring_at(t, c, waist + .01 - r / nr * long, 72, .27 if r == 0 else .55) for r in range(nr + 1)], 0)
        for r in range(nr + 1):
            for k in range(nc + 1): u = k / nc * 2 - 1; a = u * (.92 - .12 * r / nr); R = np.interp(a % (2 * np.pi), np.arange(73) / 72 * 2 * np.pi, np.append(rr[r], rr[r][0])) + .014 + .02 * r / nr; pts.append((c[0] + np.sin(a) * R, waist + .01 - r / nr * long, c[2] + np.cos(a) * R))
        for r in range(nr):
            for k in range(nc): i = r * (nc + 1) + k; F.append([i + nc + 1, i + nc + 2, i + 1, i]); U.append([(k / nc * 1.4, -(r + 1) / nr * 1.8), ((k + 1) / nc * 1.4, -(r + 1) / nr * 1.8), ((k + 1) / nc * 1.4, -r / nr * 1.8), (k / nc * 1.4, -r / nr * 1.8)])
        ap = P.add("apron", pts, F, U, np.zeros((len(pts), len(P.bones))), C["apron"], D["extra"]); pin = np.zeros(len(pts)); pin[:nc + 1] = 1; pin[nc + 1:2 * nc + 2] = .5; drape(ap, pin, 45, .0, 14, .03, .25, cut=0); src = np.concatenate([np.pad(o["W"], ((0, 0), (0, len(P.bones) - o["W"].shape[1]))) for o in over]); d, k = cKDTree(allo).query(ap["co"], k=6); w = 1 / (d + .01); w /= w.sum(1, keepdims=True); ap["W"] = (src[k] * w[..., None]).sum(1)
    if C.get("mantle"):                                                        # a shawl or short cape over the shoulders
        over = over + [shirt] * woman
        allo = np.concatenate([p[:13380]] + [o["co"] for o in over]); off = np.cumsum([13380] + [len(o["co"]) for o in over]); t = BVHTree.FromPolygons(allo.tolist(), base_f + sum([[[v + off[k] for v in f] for f in o["faces"]] for k, o in enumerate(over)], [])); nc, nr, long = 44, 16, C["mantle"]; nk = J["neck"] + [0, 0, -.005]; pts, F, U = [], [], []; span = math.radians(164)
        for r in range(nr + 1):
            for k in range(nc + 1):
                u = k / nc * 2 - 1; a = u * span; rad = .085 * size + r / nr * long * (.80 + .05 * math.cos(k * 1.9)); x, z = math.sin(a) * rad, -math.cos(a) * rad * .9; h = t.ray_cast(Vector((x, nk[1] + .13, nk[2] + z)), Vector((0, -1, 0)), 1.2); h = t.ray_cast(Vector((x, nk[1] + .02, nk[2] + z)), Vector((0, -1, 0)), 1.2) if h[0] and h[0].y > nk[1] + .045 else h; y = pts[(r - 1) * (nc + 1) + k][1] - long / nr * .5 if r else 0; y = max(y, (h[0].y + .016) if h[0] else -1) if r else (h[0].y if h[0] else nk[1] - .05) + .018; pts.append((x, y, nk[2] + z))
        for r in range(nr):
            for k in range(nc): i = r * (nc + 1) + k; F.append([i + nc + 1, i + nc + 2, i + 1, i]); U.append([((k + j) / nc * 4, -(r + q) / nr * 1.2) for j, q in ((0, 1), (1, 1), (1, 0), (0, 0))])
        m = P.add("cloak", pts, F, U, np.zeros((len(pts), len(P.bones))), "wool", D["hat"] if who == "granny" else D["extra"]); pin = np.zeros(len(pts)); pin[:nc + 1] = 1; drape(m, pin, 45, .02, 22, .05, .3, cut=0); src = np.concatenate([P.W[:13380]] + [o["W"][:, :len(BONES)] for o in over]); d, k = cKDTree(allo).query(m["co"], k=8); w = 1 / (d + .02) ** 2; w /= w.sum(1, keepdims=True); m["W"] = (src[k] * w[..., None]).sum(1); a_ = sum(m["W"][:, BONES.index(b)] for b in ("foreL", "foreR", "twistL", "twistR", "handL", "handR")); m["W"][:, BONES.index("chest")] += a_
        for b in ("foreL", "foreR", "twistL", "twistR", "handL", "handR"): m["W"][:, BONES.index(b)] = 0
        g_ = m["W"].reshape(nr + 1, nc + 1, -1)                                 # wool does not follow an elbow into a spike: it goes with the arm only a little, and evenly
        for b, u in (("armL", "clavL"), ("armR", "clavR")): i, j = BONES.index(b), BONES.index(u); lift = np.minimum(g_[..., i], .55); g_[..., j] += g_[..., i] - lift; g_[..., i] = lift
        for _ in range(14): q = np.pad(g_, ((1, 1), (1, 1), (0, 0)), mode="edge"); g_ = (q[1:-1, 1:-1] * 2 + q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 6
        m["W"] = g_.reshape(-1, g_.shape[-1])
    remap(P.wear("shoes_shoes02", "eyes", D["leather"], "boots"), lambda u, v: [.5 + u * .5, v * .5]); h = C["hair"]
    if h in ("hair_short02",): hair = remap(P.wear(h, "hair", D["hair"], "hair"), lambda u, v: [.5 + u * .5, v * .5])
    else: x0 = .75 if h == "hair_short04" else .5; hair = remap(P.wear(h, "hair", D["hair"], "hair"), lambda u, v: [x0 + min(max(u, .01), .99) * .25, .75 + min(max(v, .01), .99) * .25])
    skin = next(q for q in P.parts if q["name"] == "skin"); hy, hz = J["head"][1], J["head"][2]; on = P_w(skin["W"], "head"); line = lambda co, back, front: co[:, 1] - (hy + back * size + np.clip((co[:, 2] - hz + .075 * size) / (.17 * size), 0, 1) ** 1.3 * (tall - hy - front * size - back * size))
    if not C.get("scarf") and h != "hair_elvs_reverse_french_braid_bun": weave(layer(P, skin, "scalp", "velvet", D["hair"], lambda co: low(line(co, .035, .076), on - .5), .0025), 6)
    if C.get("scarf"):                                                         # a cap or kerchief drawn tight round the head
        s = weave(layer(P, skin, "scarf", "linen", D["hat"], lambda co: low(line(co, .030, .058), on - .5), .012), 8); g_ = line(s["co"], .030, .058); drape(s, np.clip(1 - (g_ - .012) / .02, .02, 1), 26, .10, 8, .012, .2, cut=0); f_ = line(hair["co"], .030, .058); keep = [i for i, f in enumerate(hair["faces"]) if f_[f].max() < .012 and hair["co"][f][:, 2].max() < hz + .015]; hair["faces"] = [hair["faces"][i] for i in keep]; hair["uv"] = [hair["uv"][i] for i in keep]
    if C.get("hat"): hat = weave(P.wear(C["hat"], "wool", D["hat"], "hat"), 3); c = hat["co"].mean(0); hat["co"] = c + (hat["co"] - c) * [1.10, .92, 1.10] + [0, -.006, 0]
    if C.get("beard"):
        P.bone("beard1", "head", P.tips["jaw"] + [0, -.01, .02]); P.bone("beard2", "beard1", P.tips["jaw"] + [0, -.06, .03]); b = beard(P, hairuv, rng, C["beard"], 190); P.parts[-1]["tint"] = D["hair"]; W = P.parts[-1]["W"]; W[:, BONES.index("head")] += W[:, -1] + W[:, -2]; W[:, -2:] = 0
        for k in ("beard1", "beard2"): P.bones.remove(k); P.parent.pop(k); P.J.pop(k)
        P.parts[-1]["W"] = W[:, :-2]
    remap(P.wear("eyebrows_eyebrow009", "hair", D["brow"], "brows"), lambda u, v: [.5 + u * .25, .5 + v * .25]); remap(P.wear("eyes_low-poly", "eyes", D["eye"], "eyes"), lambda u, v: [(u + (1 if who in ("smith", "maid", "child") else 0)) * .5, .5 + v * .5]); remap(P.wear("eyelashes_eyelashes01", "hair", D["brow"], "lashes"), lambda u, v: [.75 + u * .25, .5 + v * .25])
    for q in P.parts:
        if q["name"] in ("brows", "lashes"): q["levels"] = (1, .7, 0, 0)
        if q["name"] == "eyes": q["levels"] = (.6, .4, .2, 0)
        if q["name"] == "skin": q["levels"] = (1.15, 1.1, 1, 1)
    return P


def P_w(W, bone): return W[:, BONES.index(bone)]
def P_faces(P, item): m, a = H.pack("proxies/" + item); return tidy(a["faceVerts"].reshape(-1, 4).astype(int), a["uvs"].reshape(-1, 2)[a["faceUVs"].astype(int)].reshape(-1, 4, 2))[0]


TINT = {"magus": [[1, 1, 1], [.52, .44, .31], [.036, .150, .056], [.052, .160, .062], [1, 1, 1], [.42, .30, .20], [.46, .44, .41], [.22, .20, .18], [.58, .29, .05]]}

if __name__ == "__main__":
    who = next(a for a in sys.argv[1:] if a == "magus" or a in FOLK); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.gravity = (0, 0, -9.8); P = magus() if who == "magus" else villager(who); os.environ.get("STILL") and sys.exit(); shade(P)
    for q in P.parts:                                                        # hair is lit as one soft mass, not card by card
        if q["name"] in ("hair", "cap") or q["name"].startswith("hair"): mid = P.J["head"] + [0, .09, .0]; o = q["co"] - mid; o[:, 1] = np.where(o[:, 1] < 0, o[:, 1] * .25, o[:, 1]); o /= np.linalg.norm(o, axis=1, keepdims=True) + 1e-9; q["N"] = o * .8 + q["N"] * np.sign((o * q["N"]).sum(1, keepdims=True) + 1e-9) * .35; q["N"] /= np.linalg.norm(q["N"], axis=1, keepdims=True)
    print({q["name"]: len(q["tri"]) for q in P.parts}); import pickle; pickle.dump(dict(parts=P.parts, bones=P.bones, parent=P.parent, J=P.J, tips=P.tips, chains=P.chains), open(f".cache/{who}.pkl", "wb"))
    total = sum(len(q["tri"]) for q in P.parts); levels = (.9, .5, .2, .06) if who == "magus" else [w / total for w in (24000, 11000, 2600, 900)]
    out, info = pack(P, levels, who); info["tint"] = TINT[who] if who in TINT else [FOLK[who]["tint"].get(k, [1, 1, 1]) for k in DYE]; np.savez(WORK + f"people_{who}.npz", **out); json.dump(info, open(WORK + f"people_{who}.json", "w"))
