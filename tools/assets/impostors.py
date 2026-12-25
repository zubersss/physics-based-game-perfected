"""Far-away pictures of the trees: 2 kinds x 4 leaf colours x 4 sides, 512 px each.

Usage: impostors.py <kind 0|1> <colour 0..3>
"""
from blend import *
from crown import openness

ki, col = int(sys.argv[1]), int(sys.argv[2]); kind = ["maple", "spread"][ki]; rng = np.random.default_rng(3)
z = np.load(f"{WORK}/tree_{kind}.npz"); sc = fresh()
WOODS = {"maple": ("tree_small_02", ["tree_small_02_diff_2k.jpg", "tree_small_02_branch_diff_2k.png"]), "spread": ("jacaranda_tree", ["jacaranda_tree_trunk_diff_2k.png", "jacaranda_tree_branches_diff_2k.png"])}


def material(name, attr=None, image=None, alpha=False, gain=(1, 1, 1)):
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear()
    out, em = N.new("ShaderNodeOutputMaterial"), N.new("ShaderNodeEmission")
    t = None
    if image: t = N.new("ShaderNodeTexImage"); t.image = load(image, True)
    if attr: a = N.new("ShaderNodeAttribute"); a.attribute_name = attr; L.new(a.outputs["Color"], em.inputs[0])
    else:
        a, mx = N.new("ShaderNodeAttribute"), N.new("ShaderNodeVectorMath"); a.attribute_name = "tone"; mx.operation = "MULTIPLY"; L.new(t.outputs["Color"], mx.inputs[0]); L.new(a.outputs["Vector"], mx.inputs[1]); L.new(mx.outputs[0], em.inputs[0])
    if alpha:
        g = N.new("ShaderNodeMath"); g.operation = "GREATER_THAN"; g.inputs[1].default_value = .5; L.new(t.outputs["Alpha"], g.inputs[0])
        tr, mx = N.new("ShaderNodeBsdfTransparent"), N.new("ShaderNodeMixShader")
        L.new(g.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
    else: L.new(em.outputs[0], out.inputs[0])
    return m


def mesh(name, V, F, UV, normal, sky, mats, mi, tone=None):
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist()); uv = me.uv_layers.new(name="UVMap")
    vi = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vi); uv.data.foreach_set("uv", UV[vi].astype(np.float32).ravel())
    for n, v in (("nrm", normal * .5 + .5), ("sky", np.repeat(sky[:, None], 3, 1)), ("tone", np.repeat((np.ones(len(V)) if tone is None else tone)[:, None], 3, 1))):
        a = me.attributes.new(n, "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.column_stack([v, np.ones(len(v))]).astype(np.float32).ravel())
    for m in mats: me.materials.append(m)
    me.polygons.foreach_set("material_index", np.asarray(mi, int)); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o


# One sheet of the eight twig pictures.
sheet = f"{WORK}/twigsheet.png"
P, G, Fc, Rn, S, sky = (z["card_" + k] for k in ("pos", "grow", "face", "round", "size", "sky")); n = len(P)
side = np.cross(G, Fc); second = [[0, 1], [1, 2], [2, 1], [3, 0]][col][1]
# Clumps have light tops and dark undersides, and every twig is a little lighter or darker than its neighbour.
sky = .06 + .94 * openness(P, S); shade_ = .74 + .52 * rng.random(n) ** 1.2
cell = np.where(rng.random(n) < .3, second, col) + 4 * rng.integers(0, 2, n)
u0, u1 = .14, .86
V = np.stack([P + side * (S * (u - .5))[:, None] + G * (S * v)[:, None] for u, v in ((u0, 0), (u1, 0), (u1, 1), (u0, 1))], 1).reshape(-1, 3)
UV = np.stack([np.column_stack([(cell % 4 + u) / 4, 1 - (cell // 4 + 1 - v) / 2]) for u, v in ((u0, 0), (u1, 0), (u1, 1), (u0, 1))], 1).reshape(-1, 2)
q = mesh("leaves", V, np.arange(n * 4).reshape(-1, 4), UV, np.repeat(Rn, 4, 0), np.repeat(sky, 4), [None], np.zeros(n), np.repeat(shade_, 4))
L0 = 1; src, files = WOODS[kind]; ly = z[f"y{L0}"]; lo = ly.min()
w = mesh("wood", z[f"v{L0}"], z[f"f{L0}"], z[f"u{L0}"], z[f"n{L0}"], z[f"a{L0}"], [None, None], (ly - lo)[z[f"f{L0}"][:, 0]])
allp = np.concatenate([V, z[f"v{L0}"]]); mid = (allp.max(0) + allp.min(0)) / 2; span = max(np.ptp(allp[:, 2]), 2 * np.abs(allp[:, :2] - 0).max()) * 1.02; base = z["v0"][:, 2].min()
cam = ortho(sc, span, 512, 512, (0, 0, 0), (0, 0, 0))
json.dump(dict(span=float(span), base=float(base)), open(f"{WORK}/far_{kind}.json", "w"))
wt = [f"{RAW}/polyhaven/{src}/textures/{f}" for f in files]
for what, spp in (("colour", 20), ("nrm", 20), ("sky", 20)):
    at = None if what == "colour" else what
    q.data.materials[0] = material("l" + what, at, sheet, True)
    for i in range(2): w.data.materials[i] = material(f"w{i}{what}", at, wt[i] if not at else None)
    for v in range(4):
        a = v * math.pi / 2; cam.location = (math.sin(a) * 100, -math.cos(a) * 100, base + span / 2); cam.rotation_euler = (math.pi / 2, 0, a)
        shoot(sc, f"{WORK}/far{ki * 16 + col * 4 + v}_{dict(colour='colour', nrm='normal', sky='ao')[what]}.png", spp, what == "colour")
