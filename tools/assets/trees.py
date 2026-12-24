"""Trees and shrubs: scanned wood at four detail levels, and where each leaf twig sits.

Usage: trees.py <maple|spread|shrub|shrub2>
Writes assets/raw/work/tree_<name>.npz (Blender axes: z up).
"""
from blend import *
import bmesh

KIND = {
    # wood file, objects, texture layer of each object, triangles per level, twigs, twig size (model metres)
    "maple": dict(src="tree_small_02", layers=[0, 1], tris=[9000, 3600, 1300, 380], cards=1300, size=.40),
    "spread": dict(src="jacaranda_tree", layers=[2, 3], tris=[17000, 6500, 2200, 600], cards=2600, size=1.55, thin=[.0045, .009, .017, .034]),
    "shrub": dict(src="searsia_lucida", obj="searsia_lucida_a_LOD0", layers=[4], tris=[2600, 1100, 420, 120], cards=300, size=.42),
    "shrub2": dict(src="searsia_burchellii", obj="searsia_burchellii_small_LOD0", layers=[4], tris=[2600, 1100, 420, 120], cards=300, size=.40),
}
name = sys.argv[1]; K = KIND[name]; rng = np.random.default_rng(11)
sc = fresh(); objs = []

if "obj" in K:
    o = append(f"{RAW}/polyhaven/{K['src']}/{K['src']}.blend", [K["obj"]])[0]
    sc.collection.objects.link(o); o.location = (0, 0, 0); o.modifiers.clear()
    mats = [m.name for m in o.data.materials]
    leafy = {i for i, m in enumerate(mats) if "leaves" in m}
    v = np.array([p.center for p in o.data.polygons if p.material_index in leafy])
    points = v[rng.choice(len(v), 4000)]
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in leafy], context="FACES"); bm.to_mesh(o.data)
    objs = [o]
else:
    objs = list(append(f"{RAW}/wood/{K['src']}_wood.blend", lambda n: n.startswith("wood")))
    objs.sort(key=lambda o: o.name)
    for o in objs: sc.collection.objects.link(o)
    z = np.load(f"{RAW}/wood/{K['src']}_inst.npz")
    points = np.concatenate([z[k][:, :3, 3] for k in z.files if "trunk" not in k and "BezierCurve" not in k])

for o in objs:
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(o.data)
    for p in o.data.polygons: p.use_smooth = True
full = [len(o.data.polygons) for o in objs]


def islands(me):
    """Which loose piece each triangle belongs to, and each piece's surface area."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    T = np.empty(len(me.polygons) * 3, int); me.polygons.foreach_get("vertices", T); T = T.reshape(-1, 3)
    n = len(me.vertices); e = np.concatenate([T[:, :2], T[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), e.T), (n, n)), directed=False)
    a = np.empty(len(T)); me.polygons.foreach_get("area", a)
    return T, lab[T[:, 0]], np.bincount(lab[T[:, 0]], a, minlength=lab.max() + 1)


pieces = [islands(o.data) for o in objs]
print(name, "loose pieces", [int((p[2] > 0).sum()) for p in pieces])
whole = [o.data for o in objs]
PER_PIECE = [44, 30, 22, 18]      # triangles each kept piece may use at a level


def cut_thin(k, least):
    """Object k without wood so thin that its narrowest face edge is under `least` metres."""
    me = whole[k].copy(); bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if min(e.calc_length() for e in f.edges) < least], context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=least * .6); bm.to_mesh(me); bm.free()
    return me


def keep_largest(k, count):
    """Object k with only its `count` largest pieces."""
    if "thin" in K and k == 1: return cut_thin(k, K["thin"][L])
    T, lab, area = pieces[k]
    top = np.zeros(len(area), bool); top[np.argsort(-area)[:count]] = True
    me = whole[k].copy()
    if (area > 0).sum() > count:
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(~top[lab])], context="FACES"); bm.to_mesh(me); bm.free()
    return me
lo = np.min([np.array([v.co for v in o.data.vertices]).min(0) for o in objs], 0)

# --- where twigs sit: spread evenly over the scan's own leaf points --------
points = points[points[:, 2] > lo[2] + .12]
pick = [rng.integers(len(points))]; d = np.linalg.norm(points - points[pick[0]], axis=1)
while len(pick) < min(K["cards"], len(points)):      # farthest first: any first part of the list also covers the crown
    i = int(np.argmax(d + rng.random(len(d)) * .02 * d.max())); pick.append(i); d = np.minimum(d, np.linalg.norm(points - points[i], axis=1))
P = points[pick]; n = len(P); s = K["size"]
centre = P.mean(0); centre[2] = np.percentile(P[:, 2], 30)
out = P - centre; r = np.linalg.norm(out / np.ptp(P, axis=0), axis=1); out /= np.linalg.norm(out, axis=1)[:, None]
grow = out * [1, 1, .45] + rng.normal(0, .42, (n, 3)) + [0, 0, -.10]; grow /= np.linalg.norm(grow, axis=1)[:, None]
face = np.array([0, 0, .75]) + out * .55 + rng.normal(0, .55, (n, 3)); face -= grow * (face * grow).sum(1)[:, None]; face /= np.linalg.norm(face, axis=1)[:, None]
round_ = out * [1, 1, .8] + [0, 0, .35]; round_ /= np.linalg.norm(round_, axis=1)[:, None]
size = s * rng.uniform(.8, 1.2, n)
# How much sky each twig still sees through the twigs above and around it.
mid = P + grow * s * .5; sky = np.empty(n)
for i in range(n):
    v = mid - mid[i]; dist = np.linalg.norm(v, axis=1) + 1e-6; up = v[:, 2] / dist
    sky[i] = np.exp(-(np.clip(up + .25, 0, 1) * (s * .55) ** 2 / (dist ** 2 + (s * .7) ** 2))[dist > 1e-3].sum() * .55)
sky = np.clip(sky / np.percentile(sky, 97), .05, 1)

# --- wood at four levels ----------------------------------------------------
res = dict(card_pos=P, card_grow=grow, card_face=face, card_round=round_, card_size=size, card_sky=sky)
for L, total in enumerate(K["tris"]):
    V, N, U, Y, F, base = [], [], [], [], [], 0
    share = np.array(full, float) ** .5; share /= share.sum()
    for k, (o, layer, sh) in enumerate(zip(objs, K["layers"], share)):
        o.data = keep_largest(k, max(3, int(total * sh / PER_PIECE[L]))); f = len(o.data.polygons)
        o.modifiers.clear(); m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, total * sh / f); m.use_collapse_triangulate = True
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        nl = len(me.loops); vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi)
        uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
        no = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("normal", no); no = no.reshape(-1, 3)
        key, first, inv = np.unique(np.column_stack([vi, np.round(uv * 2048).astype(int)]), axis=0, return_index=True, return_inverse=True)
        V.append(co[vi[first]]); N.append(no[vi[first]]); U.append(uv[first]); Y.append(np.full(len(first), layer)); F.append(inv.reshape(-1, 3) + base); base += len(first)
        o.to_mesh_clear() if hasattr(o, "to_mesh_clear") else None
    V, F = np.concatenate(V), np.concatenate(F)
    # Shade under the crown, and darker toward the inside of forks.
    ao = np.empty(len(V))
    sub = mid[::max(1, n // 400)]; w = n / len(sub)
    for i in range(len(V)):
        v = sub - V[i]; dist = np.linalg.norm(v, axis=1) + 1e-6
        ao[i] = np.exp(-(np.clip(v[:, 2] / dist + .25, 0, 1) * (s * .55) ** 2 / (dist ** 2 + (s * .7) ** 2)).sum() * w * .45)
    res |= {f"v{L}": V, f"n{L}": np.concatenate(N), f"u{L}": np.concatenate(U), f"y{L}": np.concatenate(Y), f"f{L}": F, f"a{L}": np.clip(ao / max(np.percentile(ao, 95), 1e-3), .08, 1)}
    print(name, "level", L, len(F), "triangles", len(V), "corners")
np.savez_compressed(f"{WORK}/tree_{name}.npz", **res)
print(name, "twigs", n, "size", np.ptp(np.concatenate([P, V]), axis=0).round(2))
