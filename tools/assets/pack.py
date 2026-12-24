"""Packs shapes, maps and the layout into public/valley/valley.bin + valley.json (game axes, y up)."""
import gzip
from blend import *

blob = bytearray(); index = {}
turn = lambda v: np.column_stack([v[:, 0], v[:, 2], -v[:, 1]])      # Blender z-up to game y-up


def put(name, a, size, kind):
    a = np.ascontiguousarray(a, dict(f32="<f4", u32="<u4", u16="<u2", i8="i1", u8="u1", f16="<f2")[kind])
    while len(blob) % 4: blob.append(0)
    index[name] = [len(blob), a.size, size, kind]; blob.extend(a.tobytes())


snorm = lambda v: np.clip(np.round(v * 127), -127, 127)


def shape(name, V, N, U, F, w=None, layer=None):
    put(name + ".p", V, 3, "f32"); put(name + ".n", np.column_stack([snorm(N), snorm(w if w is not None else np.ones(len(V)))]), 4, "i8")
    if U is not None: put(name + ".u", np.column_stack([U[:, 0], 1 - U[:, 1]]), 2, "f32")
    if layer is not None: put(name + ".y", np.repeat(layer[:, None], 4, 1), 4, "u8")
    put(name + ".i", F, 1, "u32" if len(V) > 65535 else "u16")


info = {}
for k in ("maple", "spread", "shrub", "shrub2"):
    z = np.load(f"{WORK}/tree_{k}.npz")
    for L in range(4): shape(f"{k}{L}", turn(z[f"v{L}"]), turn(z[f"n{L}"]), z[f"u{L}"], z[f"f{L}"], z[f"a{L}"], z[f"y{L}"])
    n = len(z["card_pos"]); g = np.random.default_rng(1)
    put(k + ".card", np.column_stack([turn(z["card_pos"]), z["card_size"]]), 4, "f32")
    put(k + ".grow", np.column_stack([snorm(turn(z["card_grow"])), snorm(z["card_sky"])]), 4, "i8")
    put(k + ".face", np.column_stack([snorm(turn(z["card_face"])), snorm(g.random(n))]), 4, "i8")
    put(k + ".round", np.column_stack([snorm(turn(z["card_round"])), snorm(g.random(n))]), 4, "i8")
    V = z["v0"]; info[k] = dict(cards=n, base=float(V[:, 2].min()), top=float(V[:, 2].max()), reach=float(np.abs(z["card_pos"][:, :2]).max() + z["card_size"].max()), height=float(z["card_pos"][:, 2].max() + z["card_size"].max()))
    if k in ("maple", "spread"): info[k]["span"] = json.load(open(f"{WORK}/far_{k}.json"))["span"]
z = np.load(f"{WORK}/rocks.npz")
for k in range(13):
    for L in range(4): shape(f"rock{k}_{L}", turn(z[f"r{k}v{L}"]), turn(z[f"r{k}n{L}"]), z[f"r{k}u{L}"], z[f"r{k}f{L}"])
# Houses, the bridge, things and the cliff. Piece numbers let a house come apart in the vertex shader.
z = np.load(f"{WORK}/houses.npz"); info["houses"] = []
for i in range(int(z["n"])):
    for L in range(4):
        n = f"house{i}_{L}"; V, N, U = turn(z[f"h{i}v{L}"]), turn(z[f"h{i}n{L}"]), z[f"h{i}u{L}"]
        put(n + ".p", V, 3, "f32"); put(n + ".n", np.column_stack([snorm(N), snorm(np.clip(z[f"h{i}a{L}"], 0, 1))]), 4, "i8"); put(n + ".u", np.column_stack([U[:, 0], 1 - U[:, 1]]), 2, "f32")
        put(n + ".w", np.column_stack([z[f"h{i}p{L}"], z[f"h{i}y{L}"]]), 2, "f32"); put(n + ".i", z[f"h{i}f{L}"], 1, "u32" if len(V) > 65535 else "u16")
    H_ = z[f"h{i}half"]; put(f"house{i}.mid", turn(z[f"h{i}mid"]), 3, "f32"); put(f"house{i}.half", H_[:, [0, 2, 1]], 3, "f32"); put(f"house{i}.stuff", z[f"h{i}stuff"], 1, "u8"); info["houses"].append(dict(pieces=len(H_), size=z["size"][i].tolist()))
for kind in ("props", "cliff"):
    z = np.load(f"{WORK}/{kind}.npz"); names = json.load(open(f"{WORK}/{kind}.json")); info[kind] = [dict(name=n["name"], size=n["size"]) for n in names]
    for k in range(len(names)):
        for L in range(4): shape(f"{kind}{k}_{L}", turn(z[f"p{k}v{L}"]), turn(z[f"p{k}n{L}"]), z[f"p{k}u{L}"], z[f"p{k}f{L}"])
z = np.load(f"{WORK}/rocks.npz")
info["rockLayer"] = [int(z[f"r{k}layer"]) for k in range(13)]

# The plot: a half-metre grid, thinned by Blender where the ground is even.
land = np.load(f"{WORK}/land.npz"); H = land["height"]; n = 513; t = np.linspace(-128, 128, n)
from scipy import ndimage
gx, gz = np.meshgrid(t, t); y = ndimage.map_coordinates(H, [(gz + 128) * 4 - .5, (gx + 128) * 4 - .5], order=1, mode="nearest")
i = np.arange(n * n).reshape(n, n); a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
fresh(); me = bpy.data.meshes.new("plot")
me.vertices.add(n * n); me.vertices.foreach_set("co", np.column_stack([gx.ravel(), -gz.ravel(), y.ravel()]).astype(np.float32).ravel())
F = np.column_stack([a, d, c, b]); me.loops.add(F.size); me.polygons.add(len(F)); me.loops.foreach_set("vertex_index", F.ravel().astype(np.int32)); me.polygons.foreach_set("loop_start", np.arange(0, F.size, 4, dtype=np.int32)); me.update(calc_edges=True); me.validate()
o = bpy.data.objects.new("plot", me); bpy.context.scene.collection.objects.link(o)
m = o.modifiers.new("t", "TRIANGULATE"); m = o.modifiers.new("d", "DECIMATE"); m.ratio = 30000 / (len(F) * 2)
e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
V = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
T = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get("vertices", T); T = T.reshape(-1, 3)
put("plot.p", turn(V), 3, "f32"); put("plot.i", T, 1, "u32" if len(V) > 65535 else "u16"); print("plot", len(T), "triangles")

# Far ground, trees beyond the plot, and the maps.
q = np.load(f"{WORK}/outer.npz"); P = q["P"]; R, A = P.shape[:2]; F = []
for r in range(R - 1):
    for s in range(A): p0, p1, p2, p3 = r * A + s, r * A + (s + 1) % A, (r + 1) * A + (s + 1) % A, (r + 1) * A + s; F += [(p0, p3, p2), (p0, p2, p1)]
put("outer.p", P.reshape(-1, 3), 3, "f32"); put("outer.i", np.array(F), 1, "u16"); put("far", q["far"], 6, "f32")
half = lambda m: (m[0::2, 0::2] + m[1::2, 0::2] + m[0::2, 1::2] + m[1::2, 1::2]) / 4
put("height", half(H), 1, "f16")
put("ground", np.dstack([np.clip(land["edge"] / 8 + .5, 0, 1), land["litter"], land["meadow"], land["canopy"]]).reshape(-1, 4) * 255 + .5, 4, "u8")
put("worn", np.clip(land["worn"], 0, 1) * 255 + .5, 1, "u8")
put("river", np.column_stack([land["path"][::20], land["width"][::20]]), 3, "f32")
lay = json.load(open(f"{WORK}/layout.json")); r3 = lambda o: {k: round(v, 3) if isinstance(v, float) else v for k, v in o.items()}
out = dict(index=index, info=info, eye=lay["eye"], **{k: [r3(o) for o in lay[k]] for k in ("trees", "shrubs", "rocks", "houses", "props", "cliffs")}, hero=lay["hero"], green=lay["green"], ways=lay["ways"])
# Baked light: square root of light over 6, one set for each time of day.
enc = lambda a: np.clip(np.sqrt(np.clip(a, 0, 6) / 6), 0, 1) * 255 + .5; rgba = lambda a, w: np.dstack([a.reshape(a.shape[0], -1, 3), w.reshape(a.shape[0], -1, 1)])
for when in ("day",):
    b = {k: np.load(f"{WORK}/bake_{when}_{k}.npy") for k in ("ground", "bounce", "sun", "volume")}
    g = ndimage.gaussian_filter(b["ground"], (.7, .7, 0)) + ndimage.gaussian_filter(b["bounce"], (1.2, 1.2, 0)); g = g * .7 + (g @ np.array([.3, .55, .15]))[..., None] * .3; s = b["sun"]
    put(f"{when}.ground", np.dstack([enc(g), np.full(g.shape[:2], 255.)]), 4, "u8"); put(f"{when}.sun", np.clip(s, 0, 1) * 255 + .5, 1, "u8")
    calm = lambda a: a * .52 + (a @ np.array([.3, .55, .15]))[..., None] * .48     # leaf on leaf bounces come out redder than any painter would allow
    v = calm(ndimage.gaussian_filter(b["volume"], (0, .4, .6, .6, 0))); put(f"{when}.air", np.concatenate([enc(v), np.full((*v.shape[:4], 1), 255.)], -1), 4, "u8")
json.dump(out, open(f"{OUT}/valley.json", "w"), separators=(",", ":"))
with open(f"{OUT}/valley.bin", "wb") as f: f.write(gzip.compress(bytes(blob), 9, mtime=0))
print("shapes", round(len(blob) / 1e6, 1), "MB, packed", round(os.path.getsize(f"{OUT}/valley.bin") / 1e6, 1), "MB")
