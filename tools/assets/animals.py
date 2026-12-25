"""Animals: CC0 rigged models (OpenGameArt), thinned to three levels, with
every movement stored as bone turns per frame so the game can draw a whole
flock in one call.

  .cache/bpy tools/assets/animals.py <folder of the downloaded files> [look]

Writes work/animals.npz + animals.json and the picture sheet work/animals_c.png.
"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from PIL import Image
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from gaits import MORE, STRIDE, HOOF, pose, bird
WORK, SRC = "assets/raw/work/", sys.argv[1]
TILES = ["stag_body", "stag_head", "antlers", "doe_body", "doe_head", "rabbit", "fur", "hen", "raven", "eye"]
# object: picture tile (by material name where one object uses several); clips are (action, first, last, every nth frame)
KINDS = {
    "stag": dict(file="old-deer-male_deer1.blend", parts={"Body": "stag_body", "Head": "stag_head", "Horns": "antlers", "Eyes": "eye"}, images={"stag_body": "body", "stag_head": "head", "antlers": "deer-antlers.png"}, long=1.95, levels=(9000, 4200, 900),
                 clips=dict(stand=("Idle.000", 0, 160, 2), graze=("Eat.001", 0, 118, 2), look=("LookAround.000", 0, 140, 2), run=("Run", 0, 14, 1), fall=("Die.000", 0, 16, 1))),
    "doe": dict(file="deer-female_doe.blend", parts={"Body": "doe_body", "Head": "doe_head", "Eyes": "eye"}, images={"doe_body": "doe-body", "doe_head": "doe-head"}, long=1.62, levels=(8000, 3600, 800),
                clips=dict(stand=("Idle.001", 0, 160, 2), graze=("Eat.001", 0, 118, 2), look=("LookAround.001", 0, 140, 2), run=("Run", 0, 13, 1), fall=("Die.001", 0, 16, 1))),
    "rabbit": dict(file="rabbit-0_rabbit.blend", parts={"Rabbit": "rabbit", "Fur": "fur"}, images={"rabbit": "rabbot-skinn", "fur": "Fur-skin"}, long=.46, levels=(5000, 2200, 450),
                   clips=dict(stand=("Sitting.000", 0, 260, 3), look=("Guarding", 0, 220, 3), run=("Running", 0, 16, 1), hop=("Jump", 0, 24, 1), fall=("Dying.000", 0, 20, 1))),
    "hen": dict(file="chicken-animated_chicken_0/chickenV2.blend", parts={"Chicken": "hen", "Eyes": "eye"}, images={"hen": "UV-Texture.png"}, tall=.42, levels=(4500, 2200, 400),
                clips=dict(stand=("Idle1", 1, 75, 2), look=("Idle2", 1, 37, 1), graze=("Eating", 1, 54, 1), walk=("Walk", 1, 54, 2), fall=("Dying", 1, 25, 1))),
    "raven": dict(file="raven-0_raven_0.blend", parts={"raven_mesh": "raven"}, images={"raven": "raven"}, wide=1.05, levels=(1190, 1190, 300),
                  clips=dict(stand=("stand", 0, 0, 1), fly=("fly", 0, 34, 1), glide=("Default", 0, 0, 1))),
}
turn = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)                      # Blender z up to game y up; they face -y, which is +z here
G = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]])
sheet = Image.new("RGBA", (2048, 2048), (90, 70, 50, 255)); out, info, rows = {}, {"tiles": TILES, "kinds": {}}, []


def shade(co, F, N, seeds=20):
    tree = BVHTree.FromPolygons(co.tolist(), F.tolist()); k = np.arange(seeds) + .5; ph = np.arccos(1 - k / seeds * .98); th = np.pi * (1 + 5 ** .5) * k; dome = np.stack([np.sin(ph) * np.cos(th), np.cos(ph), np.sin(ph) * np.sin(th)], 1); size = np.ptp(co, 0).max(); r = np.zeros(len(co))
    for i in range(len(co)):
        n = N[i]; t = np.cross(n, [1, 0, 0] if abs(n[0]) < .8 else [0, 0, 1]); t /= np.linalg.norm(t); b = np.cross(n, t); o = Vector(co[i] + n * size * .004)
        for d in dome: h = tree.ray_cast(o, Vector(t * d[0] + n * d[1] + b * d[2]), size * .35); r[i] += 1 if h[0] is None else h[3] / (size * .35) * .5
    return np.clip(r / seeds * 1.1, 0, 1)


for kind, K in KINDS.items():
    bpy.ops.wm.open_mainfile(filepath=f"{SRC}/{K['file']}", use_scripts=False, load_ui=False); S = bpy.context.scene; objs = [bpy.data.objects[k] for k in K["parts"]]
    for tile, img in K["images"].items():
        if img.startswith("file:"): im = Image.open(f"{SRC}/{img[5:]}").convert("RGBA")
        else: b = bpy.data.images[img]; a = np.empty(b.size[0] * b.size[1] * 4, np.float32); b.pixels.foreach_get(a); im = Image.fromarray((a.reshape(b.size[1], b.size[0], 4)[::-1] * 255 + .5).astype(np.uint8))
        t = TILES.index(tile); sheet.paste(im.resize((512, 512), Image.LANCZOS), (t % 4 * 512, t // 4 * 512))
    arm = next(m.object for m in objs[0].modifiers if m.type == "ARMATURE"); bones = [b.name for b in arm.data.bones]; A = np.array(arm.matrix_world); arm.data.pose_position = "REST"; co, F, U, W, at = [], [], [], [], 0
    for o in objs:
        for m in list(o.modifiers):
            if m.type in ("ARMATURE", "EDGE_SPLIT", "MULTIRES", "SUBSURF"): m.show_viewport = False
        bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); d = e.to_mesh(); n = len(d.vertices); v = np.empty(n * 3); d.vertices.foreach_get("co", v); M = np.array(o.matrix_world); v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]; d.calc_loop_triangles(); T = np.array([t.vertices[:] for t in d.loop_triangles]); L = np.array([t.loops[:] for t in d.loop_triangles]); uv = np.empty(len(d.loops) * 2); (next((x for x in d.uv_layers if x.active_render), d.uv_layers[0])).data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)[L] % 1.0
        w = np.zeros((n, len(bones))); names = [g.name for g in o.vertex_groups]
        for i, q in enumerate(d.vertices):
            for g in q.groups:
                if g.group < len(names) and names[g.group] in bones: w[i, bones.index(names[g.group])] += g.weight
        w[w.sum(1) < 1e-6, 0] = 1; w /= w.sum(1, keepdims=True); t = TILES.index(K["parts"][o.name]); uv = (np.clip(uv, .004, .996) * [1, 1]); uv = np.stack([(t % 4 + uv[..., 0]) / 4, (t // 4 + 1 - uv[..., 1]) / 4], -1); co.append(v); F.append(T + at); U.append(uv); W.append(w); at += n
    co, F, U, W = map(np.concatenate, (co, F, U, W)); arm.data.pose_position = "POSE"; ext = np.ptp(co, 0); scale = K["long"] / ext[1] if "long" in K else K["wide"] / ext[0] if "wide" in K else K["tall"] / ext[2]; low = co[:, 2].min(); mid = (co.max(0) + co.min(0)) / 2; print(kind, "size", ext.round(2), "scale", round(scale, 4), "bones", len(bones), flush=True)
    base = np.diag([scale, scale, scale, 1.]); base[:3, 3] = [-mid[0] * scale, -mid[1] * scale, -low * scale]; C = (np.diag([-1., 1, -1, 1]) if kind == "raven" else np.eye(4)) @ G @ base; Ci = np.linalg.inv(C); p = co @ C[:3, :3].T + C[:3, 3]
    # movements
    clips = {}; act = arm.animation_data or arm.animation_data_create()
    for name, (a, f0, f1, step) in K["clips"].items():
        x = bpy.data.actions[a]; act.action = x
        if hasattr(act, "action_slot") and x.slots: act.action_slot = x.slots[0]
        start = sum(len(r) for r in rows); fr = []
        for f in range(f0, f1 + 1, step):
            S.frame_set(f); m = np.zeros((40, 3, 4), np.float32)
            for j, b in enumerate(bones): m[j] = (C @ A @ np.array(arm.pose.bones[b].matrix) @ np.linalg.inv(np.array(arm.data.bones[b].matrix_local)) @ np.linalg.inv(A) @ Ci)[:3]
            fr.append(m)
        rows.append(np.array(fr)); clips[name] = [start, len(fr), round(24 / step, 3)]
    skin = lambda: np.array([(C @ A @ np.array(arm.pose.bones[b].matrix) @ np.linalg.inv(np.array(arm.data.bones[b].matrix_local)) @ np.linalg.inv(A) @ Ci)[:3] for b in bones])
    still, f0, how, more = MORE[kind]; x = bpy.data.actions[still]; act.action = x
    if hasattr(act, "action_slot") and x.slots: act.action_slot = x.slots[0]
    S.frame_set(f0); bpy.context.view_layer.update(); base = {b.name: b.matrix.copy() for b in arm.pose.bones}; act.action = None; tails = {S_: arm.pose.bones[f"Leg_{S_}.002"].tail.copy() for S_ in "LR"} if kind == "hen" else None; tip = lambda b: (C @ A @ np.append(np.array(base[b].translation), 1))[:3]
    for name, (n, fps) in more.items():
        start = sum(len(r) for r in rows); fr = []
        for f in range(n):
            t = f / (n - 1) if name in ("kneel", "rise") else f / n; m = np.zeros((40, 3, 4), np.float32)
            if kind == "raven": m[:len(bones)] = bird(skin(), bones, how(name, t), tip("Bone.003"), tip("ROOT"))
            else:
                P, hoof = how(name, t)
                for c in (c if c in base else c.replace("Fron", "Front") for c in changed) if f else (): arm.pose.bones[c].matrix = base[c]
                changed = [*P, *(HOOF.values() if hoof else ()), *([f"Finger{q_}_{S_}" for q_ in "1234" for S_ in "LR"] if kind == "hen" else ())]; pose(arm, base, P, hoof, bpy.context.view_layer.update, tails); m[:len(bones)] = skin()
            fr.append(m)
        for c in (c if c in base else c.replace("Fron", "Front") for c in changed) if kind != "raven" else (): arm.pose.bones[c].matrix = base[c]
        bpy.context.view_layer.update(); rows.append(np.array(fr)); clips[name] = [start, n, fps]
    if "walk" in more: gait = round(STRIDE * scale, 3)
    for L, want in enumerate(K["levels"]):
        me = bpy.data.meshes.new("x"); me.from_pydata(p.tolist(), [], F.tolist()); u = me.uv_layers.new(); u.data.foreach_set("uv", U.reshape(-1)); o = bpy.data.objects.new("x", me); S.collection.objects.link(o)
        if want < len(F): m = o.modifiers.new("d", "DECIMATE"); m.ratio = want / len(F); m.use_collapse_triangulate = True; m.delimit = {"UV"}
        d = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); v = np.empty(len(d.vertices) * 3); d.vertices.foreach_get("co", v); v = v.reshape(-1, 3); d.calc_loop_triangles(); T = np.array([t.vertices[:] for t in d.loop_triangles]); lo = np.array([t.loops[:] for t in d.loop_triangles]); uv = np.empty(len(d.loops) * 2); d.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)[lo]
        tree = BVHTree.FromPolygons(p.tolist(), F.tolist()); near = [tree.find_nearest(Vector(c)) for c in v]; ww = np.zeros((len(v), len(bones)))
        for i, (q, _, t, _) in enumerate(near): k = 1 / (np.linalg.norm(p[F[t]] - v[i], axis=1) + 1e-6); ww[i] = (k / k.sum()) @ W[F[t]]
        key = np.unique(np.round(v * 5000).astype(int), axis=0, return_inverse=True)[1].ravel(); fn = np.cross(v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]); N = np.zeros((key.max() + 1, 3))
        for k in range(3): np.add.at(N, key[T[:, k]], fn)
        N = N[key]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; ao = shade(v, T, N); k_ = np.concatenate([T.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 16384).astype(int)], 1); _, first, inv = np.unique(k_, axis=0, return_index=True, return_inverse=True); s = T.reshape(-1)[first]; top = np.argsort(-ww[s], 1)[:, :4]; w4 = np.take_along_axis(ww[s], top, 1); w4 /= w4.sum(1, keepdims=True); w4 = np.round(w4 * 255).astype(int); w4[:, 0] += 255 - w4.sum(1)
        out |= {f"{kind}_{L}.p": v[s].astype("<f4"), f"{kind}_{L}.n": np.concatenate([N[s] * 127, ao[s, None] * 127], 1).round().astype("i1"), f"{kind}_{L}.u": uv.reshape(-1, 2)[first].astype("<f4"), f"{kind}_{L}.j": top.astype("u1"), f"{kind}_{L}.w": w4.astype("u1"), f"{kind}_{L}.i": inv.ravel().astype("<u2")}; print(f"  level {L}: {len(T)} triangles, {len(s)} points", flush=True)
    info["kinds"][kind] = dict(clips=clips, stride=gait if kind in ("stag", "doe") else 0, bones=len(bones), size=np.round(np.ptp(p, 0), 3).tolist())
sheet.save(WORK + "animals_c.png"); poses = np.concatenate(rows); out["poses"] = poses.reshape(len(poses), 120, 4).astype("<f2"); info["frames"] = len(poses); np.savez(WORK + "animals.npz", **out); json.dump(info, open(WORK + "animals.json", "w")); print("frames", len(poses), out["poses"].nbytes // 1024, "KB")
