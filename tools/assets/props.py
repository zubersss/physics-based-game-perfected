"""Scanned things to stand about the hamlet, and the scanned cliff, at four detail levels each.
Writes work/props.npz + props.json and work/cliff.npz + cliff.json (z up, base at 0)."""
import glob
from blend import *

PH = f"{RAW}/polyhaven"
PROPS = ["wooden_barrels_01", "wooden_bucket_01", "wicker_basket_01", "wicker_basket_02", "wooden_crate_02", "wooden_ladder", "wooden_lantern_01", "spinning_wheel_01", "wooden_stool_01", "wooden_table_02", "tree_stump_01", "wooden_axe", "wooden_broom", "jug_01", "stone_fire_pit", "dead_tree_trunk_02", "bark_debris_01", "painted_wooden_bench", "horse_statue_01", "ceramic_vase_01", "food_apple_01", "wine_barrel_01"]
HANDS = ["wooden_hammer_01", "handsaw_wood", "rusted_spade_01", "Ukulele_01", "wooden_bowl_02"]              # carried, not standing about
CLIFF = [("namaqualand_cliff_02", "LOD3"), ("namaqualand_cliff_01", "LOD3")]


def pick(name, key, size):
    name_ = name; hit = [p for p in sorted(glob.glob(f"{PH}/{name}/textures/*")) if f"_{key}_" in os.path.basename(p).lower() and "glass" not in p and "bristles" not in p]
    if not hit and key == "nor_gl": return pick(name, "nor", 0)
    return hit[0] if hit else None


def gather(name, tris, want):
    objs = [o for o in append(f"{PH}/{name}/{name}.blend", lambda n: True) if o and o.type == "MESH" and want(o.name) and len(o.data.polygons) > 8 and o.data.uv_layers]
    for o in objs: bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update(); full = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons); out = []
    for t in tris:
        V, N, U, F, nv = [], [], [], [], 0
        for o in objs:
            n = sum(len(p.vertices) - 2 for p in o.data.polygons); o.modifiers.clear(); o.modifiers.new("t", "TRIANGULATE")
            if t < full: o.modifiers.new("d", "DECIMATE").ratio = max(t / full, 6 / n)
            me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles(); nl = len(me.loops)
            vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi); uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
            M = np.array(o.matrix_world); co = np.array([v.co for v in me.vertices]) @ M[:3, :3].T + M[:3, 3]; no = np.array([v.normal for v in me.vertices]) @ np.linalg.inv(M[:3, :3])
            _, first, inv = np.unique(np.column_stack([vi, np.round(uv * 4096).astype(int)]), axis=0, return_index=True, return_inverse=True)
            V.append(co[vi[first]]); N.append(no[vi[first]] / np.linalg.norm(no[vi[first]], axis=1, keepdims=True).clip(1e-6)); U.append(uv[first]); F.append(inv.ravel()[np.array([q.loops for q in me.loop_triangles])] + nv); nv += len(first)
        out.append([np.concatenate(a) for a in (V, N, U, F)])
    P = out[0][0]; mid = (P.max(0) + P.min(0)) / 2; mid[2] = P[:, 2].min()
    for a in out: a[0] = a[0] - mid
    for o in objs: bpy.data.objects.remove(o)
    return out


sc = fresh()
for file, items, tris in (("props", [(p, {"wooden_barrels_01": "barrel01", "bark_debris_01": "a_LOD3"}.get(p, "")) for p in PROPS], (1400, 420, 140, 48)), ("cliff", CLIFF, (14000, 5200, 1900, 600)), ("hands", [(h, "") for h in HANDS], (1100, 420, 140, 48))):
    if len(sys.argv) > 1 and file not in sys.argv[1:]: continue
    res, info = {}, []
    for k, (name, key) in enumerate(items):
        lv = gather(name, tris if file == "cliff" or name not in ("spinning_wheel_01", "stone_fire_pit", "wooden_ladder") else tuple(t * 2 for t in tris), lambda n: key in n and "bung" not in n and "stash" not in n and "bristles" not in n.lower().replace("wooden_broom_bristles", "") and not (name == "dead_tree_trunk_02" and "LOD3" not in n))
        for L, (v, n, u, f) in enumerate(lv): res |= {f"p{k}v{L}": v.astype(np.float32), f"p{k}n{L}": n.astype(np.float32), f"p{k}u{L}": u.astype(np.float32), f"p{k}f{L}": f.astype(np.int32)}
        info.append(dict(name=name, size=[round(float(q), 2) for q in np.ptp(lv[0][0], axis=0)], diff=pick(name, "diff", 0), nor=pick(name, "nor_gl", 0), rough=pick(name, "rough", 0))); print(k, name, info[-1]["size"], [len(a[3]) for a in lv])
    np.savez_compressed(f"{WORK}/{file}.npz", **res); json.dump(info, open(f"{WORK}/{file}.json", "w"))
