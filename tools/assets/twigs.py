"""Leaf twigs: scanned maple leaves set on scanned twigs, seen flat, in 8 cells.

Columns are colour groups (gold, orange, red, green-gold), two twigs of each.
Usage: twigs.py <cell 0..7>
"""
from blend import *
from mathutils import Matrix, Vector, Euler

cell = int(sys.argv[1]); random.seed(40 + cell)
SIZE, SPAN = 512, 1.0                      # pixels, metres
MIX = [{"gold": 8, "green": 2}, {"orange": 6, "gold": 4, "red": 1}, {"red": 7, "orange": 3}, {"green": 8, "gold": 2}][cell % 4]
leaves = json.load(open(f"{RAW}/leaves.json"))
maple = [l for l in leaves if l["sheet"] != "LeafSet007" and sum(l["rgb"]) > .5]

sc = fresh()
twigs = append(f"{RAW}/polyhaven/island_tree_01/island_tree_01.blend", [f"island_tree_01_branches_{'ab'[(cell + cell // 4) % 2]}_LOD0"])
tw = twigs[0]; sc.collection.objects.link(tw); wood = tw.data.materials[0]
# Lay the twig in the picture plane: longest direction up, thinnest away.
P = np.array([v.co for v in tw.data.vertices]); P -= P[np.argmin(P[:, 2])]
_, _, ax = np.linalg.svd(P - P.mean(0), full_matrices=False)
R = np.array([ax[1], ax[0], np.cross(ax[1], ax[0])])
P = P @ R.T
if P[:, 1].mean() < 0: P[:, :2] *= -1
P *= .80 / np.ptp(P[:, 1]); P[:, 2] *= .6; P[:, 1] -= P[:, 1].min()
P[:, 0] -= (P[:, 0].max() + P[:, 0].min()) / 2
if cell in (1, 2, 4): P[:, 0] *= -1
for v, p in zip(tw.data.vertices, P): v.co = p
tw.location = (0, -.5 * SPAN + .01, 0); tw.rotation_euler = (0, 0, 0); tw.data.update()

# Leaves grow from the outer part of the twig, stems on the wood, blades out.
spots = []
order = list(np.argsort(-P[:, 1] - np.abs(P[:, 0]) * .8)); random.shuffle(order)
for i in order:
    p = P[i]
    if p[1] < .14: continue
    if all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > .07 ** 2 for q in spots): spots.append(p)
    if len(spots) >= 17: break
made = []
for k in range(46):
    s = spots[k % len(spots)]
    g = random.choices(list(MIX), list(MIX.values()))[0]
    l = random.choice([m for m in maple if m["group"] == g] or maple)
    w, h = l["px"]; long, wide = (h, w) if l["stem"] == "down" else (w, h)
    L = random.uniform(.17, .25) * (1.12 if l["sheet"] == "LeafSet028" else 1); Wd = L * wide / long
    n = 5; verts, faces, uvs = [], [], []
    x0, y0, x1, y1 = l["box"]
    for a in range(n):
        for b in range(n):
            u, v = a / (n - 1), b / (n - 1)
            z = -.16 * L * (v ** 2) - .22 * L * abs(u - .5) ** 1.5 * (1 if k % 3 else -1)
            verts.append(((u - .5) * Wd, v * L, z))
            uvs.append((x0 + (x1 - x0) * u, y0 + (y1 - y0) * v) if l["stem"] == "down" else (x0 + (x1 - x0) * v, y0 + (y1 - y0) * (1 - u)))
    for a in range(n - 1):
        for b in range(n - 1): faces.append((a * n + b, (a + 1) * n + b, (a + 1) * n + b + 1, a * n + b + 1))
    me = bpy.data.meshes.new("leaf"); me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new(name="UVMap")
    for li, lo in enumerate(me.loops): uv.data[li].uv = uvs[lo.vertex_index]
    for p in me.polygons: p.use_smooth = True
    out = math.atan2(s[0] * 1.5, max(s[1] - .25, .05) * 1.2)
    o = bpy.data.objects.new("leaf", me); sc.collection.objects.link(o); o["sheet"] = l["sheet"]
    o.rotation_euler = Euler((random.uniform(-.75, .35), random.uniform(-.65, .65), -out + random.gauss(0, .85)))
    o.location = (s[0], s[1] - .5 * SPAN + .01, s[2] + random.uniform(.0, .07))
    me.materials.append(None); made.append(o)

ortho(sc, SPAN, SIZE, SIZE, (0, 0, 5), (0, 0, 0))
wc, wn = image_of(wood, ["diff", "col"]), image_of(wood, ["nor"])
sheet = lambda s, k: f"{RAW}/ambientcg/{s}/{s}_2K-JPG_{k}.jpg"
for what, samples in (("colour", 24), ("normal", 24), ("ao", 32)):
    mats = {s: flat_material(s + what, what, sheet(s, "Color"), sheet(s, "Opacity"), sheet(s, "NormalGL")) for s in {o["sheet"] for o in made}}
    for o in made: o.data.materials[0] = mats[o["sheet"]]
    tw.data.materials[0] = flat_material("wood" + what, what, wc, None, wn)
    shoot(sc, f"{WORK}/twig{cell}_{what}.png", samples, what == "colour")
