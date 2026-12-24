"""The twelve scanned mossy stones at four detail levels. Writes work/rocks.npz (z up, base at 0)."""
from blend import *
import bmesh

TRIS = [1500, 520, 180, 60]
sc = fresh(); res = {}; k = 0
for layer, src in enumerate(("rock_moss_set_01", "rock_moss_set_02")):
    for o in sorted(append(f"{RAW}/polyhaven/{src}/{src}.blend", lambda n: "_rock" in n), key=lambda o: o.name):
        sc.collection.objects.link(o); o.location = (0, 0, 0); f = len(o.data.polygons)
        P = np.array([v.co for v in o.data.vertices]); mid = (P.max(0) + P.min(0)) / 2; mid[2] = P[:, 2].min()
        for L, t in enumerate(TRIS):
            o.modifiers.clear(); m = o.modifiers.new("t", "TRIANGULATE"); m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, t / f)
            me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles()
            nl = len(me.loops); vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi)
            uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
            co = np.array([v.co for v in me.vertices]); no = np.array([v.normal for v in me.vertices])
            _, first, inv = np.unique(np.column_stack([vi, np.round(uv * 4096).astype(int)]), axis=0, return_index=True, return_inverse=True)
            tri = np.array([t.loops for t in me.loop_triangles])
            res |= {f"r{k}v{L}": co[vi[first]] - mid, f"r{k}n{L}": no[vi[first]], f"r{k}u{L}": uv[first], f"r{k}f{L}": inv[tri], f"r{k}layer": layer}
        print(k, o.name, "size", np.ptp(P, axis=0).round(2), [len(res[f'r{k}f{L}']) for L in range(4)]); k += 1
np.savez_compressed(f"{WORK}/rocks.npz", **res)
