"""Bakes the light that has bounced or come from the open sky (Cycles).

Usage: bake.py <time of day> <ground|bounce|sun|volume>
  ground  sky light reaching the ground          512 x 512 over the plot
  bounce  sunlight and skylight after bouncing   512 x 512
  sun     where the sun itself reaches           1024 x 1024, for shadows past the live ones
  volume  light from above and below in the air  64 x 64 points at 5 heights
"""
import math, time
from blend import *
from mathutils import Vector

when, what = sys.argv[1], sys.argv[2]
DAYS = dict(day=dict(to_sun=(-.80, .585, -.13), sun=(8.2, 6.6, 4.4), sky=(1.10, 1.16, 1.42)),
            morning=dict(to_sun=(.80, .34, -.50), sun=(7.4, 5.0, 3.0), sky=(.84, .94, 1.32)),
            noon=dict(to_sun=(-.18, .86, -.48), sun=(9.4, 8.3, 6.6), sky=(1.14, 1.28, 1.62)),
            sunset=dict(to_sun=(-.93, .17, -.33), sun=(7.6, 3.2, 1.05), sky=(.76, .64, .94)),
            night=dict(to_sun=(-.42, .62, -.66), sun=(.42, .58, .95), sky=(.085, .125, .25)))         # the moon
HEIGHTS = [.25, 1.6, 4.0, 8.0, 14.0]
D = DAYS[when]; sc = fresh(); lay = json.load(open(f"{WORK}/layout.json")); land = np.load(f"{WORK}/land.npz"); H = land["height"]; rng = np.random.default_rng(4)
from scipy import ndimage
ground = lambda x, z: ndimage.map_coordinates(H, [(np.asarray(z) + 128) * 4 - .5, (np.asarray(x) + 128) * 4 - .5], order=1, mode="nearest")
S = lambda p: np.column_stack([p[:, 0], -p[:, 2], p[:, 1]])          # game axes to Blender's


def matte(name, colour, thin=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear()
    o, d = N.new("ShaderNodeOutputMaterial"), N.new("ShaderNodeBsdfDiffuse"); d.inputs[0].default_value = (*colour, 1)
    if thin:
        t, mix = N.new("ShaderNodeBsdfTranslucent"), N.new("ShaderNodeMixShader"); t.inputs[0].default_value = (*colour, 1); mix.inputs[0].default_value = thin
        L.new(d.outputs[0], mix.inputs[1]); L.new(t.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], o.inputs[0])
    else: L.new(d.outputs[0], o.inputs[0])
    return m


def solid(name, V, F, mats, mi=None):
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist())
    for m in mats: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set("material_index", np.asarray(mi, int))
    return me


# --- the valley, simplified: leaves become plain coloured scales ---
LEAF = [(.80, .46, .05), (.78, .30, .04), (.60, .14, .04), (.42, .44, .07)]
wood = matte("wood", (.13, .10, .075)); leaf = [matte(f"leaf{i}", c, .45) for i, c in enumerate(LEAF)]
proto = {}
for k, share in (("maple", .34), ("spread", .2), ("shrub", .5), ("shrub2", .5)):
    z = np.load(f"{WORK}/tree_{k}.npz"); n = int(len(z["card_pos"]) * share); P, G, Fc, s = (z["card_" + q][:n] for q in ("pos", "grow", "face", "size")); sd = np.cross(G, Fc); s = s * .62 / math.sqrt(share)
    V = np.stack([P + sd * (s * (u - .5))[:, None] + G * (s * v)[:, None] for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))], 1).reshape(-1, 3); W = z["v2"]
    for c in range(4): proto[k, c] = solid(f"{k}{c}", V, np.arange(n * 4).reshape(-1, 4), [leaf[c]])
    proto[k, "wood"] = solid(k + "wood", W, z["f2"], [wood])
for t in lay["trees"] + lay["shrubs"]:
    for part in (t["a"], "wood"):
        o = bpy.data.objects.new("t", proto[t["kind"], part]); o.location = (t["x"], -t["z"], t["y"]); o.scale = [t["scale"]] * 3; o.rotation_euler = (0, 0, t["yaw"]); sc.collection.objects.link(o)
n = 256; q = np.linspace(-128, 128, n); gx, gz = np.meshgrid(q, q); V = np.column_stack([gx.ravel(), ground(gx, gz).ravel(), gz.ravel()]); i = np.arange(n * n).reshape(n, n)
F = np.column_stack([i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()])
earth = matte("earth", (.17, .155, .055)); plot = bpy.data.objects.new("plot", solid("plot", S(V), F, [earth])); sc.collection.objects.link(plot)

# Houses and the cliff throw shade and give back their own warm light.
q = np.load(f"{WORK}/houses.npz"); c = np.load(f"{WORK}/cliff.npz"); STUFF = [(.20, .15, .10), (.55, .47, .34), (.36, .26, .12), (.30, .27, .23), (.36, .28, .22), (.12, .09, .07), (.12, .07, .05), (.16, .16, .10), (.15, .12, .09), (.5, .35, .1)]
stuff = [matte(f"b{i}", col) for i, col in enumerate(STUFF)]; granite = matte("granite", (.34, .27, .22))
for h in lay["houses"]:
    k = h["plan"]; o = bpy.data.objects.new("house", solid("house", q[f"h{k}v2"], q[f"h{k}f2"], stuff, q[f"h{k}y2"][q[f"h{k}f2"][:, 0]])); o.location = (h["x"], -h["z"], h["y"]); o.rotation_euler = (0, 0, h["yaw"]); sc.collection.objects.link(o)
for h in lay["cliffs"]:
    k = h["kind"]; o = bpy.data.objects.new("cliff", solid("cliff", c[f"p{k}v2"], c[f"p{k}f2"], [granite])); o.location = (h["x"], -h["z"], h["y"]); o.scale = [h["scale"]] * 3; o.rotation_euler = (0, 0, h["yaw"]); sc.collection.objects.link(o)

sun = bpy.data.lights.new("sun", "SUN"); sun.angle = math.radians(1.2); so = bpy.data.objects.new("sun", sun); so.rotation_euler = Vector((D["to_sun"][0], -D["to_sun"][2], D["to_sun"][1])).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(so)
sun.color = [c / max(D["sun"]) for c in D["sun"]]; sun.energy = max(D["sun"])
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (*D["sky"], 1); bg.inputs[1].default_value = 1

# --- what receives it ---
if what == "volume":
    m = 64; g = (np.arange(m) + .5) / m * 256 - 128; R = []; 
    for k, up in enumerate((1, 0)):
        for h in HEIGHTS:
            x, z = np.meshgrid(g, g); R.append(np.column_stack([x.ravel(), ground(x, z).ravel() + h, z.ravel(), np.full(m * m, up)]))
    R = np.concatenate(R); rows = len(HEIGHTS) * 2; size = (m, m * rows); e = .15
    C = S(R[:, :3]); up = R[:, 3] > .5; off = np.array([[-e, -e], [e, -e], [e, e], [-e, e]]); V = np.stack([C + np.column_stack([np.where(up, a, a), np.where(up, b, -b), np.zeros(len(C))]) for a, b in off], 1).reshape(-1, 3)
    F = np.arange(len(V)).reshape(-1, 4); px = np.arange(len(C)) % m; py = np.arange(len(C)) // m
    uv = np.stack([np.column_stack([(px + a) / size[0], (py + b) / size[1]]) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))], 1).reshape(-1, 2); spp = 256
else:
    size = (1024, 1024) if what == "sun" else (512, 512); n = 512; q = np.linspace(-128, 128, n + 1); gx, gz = np.meshgrid(q, q); V = S(np.column_stack([gx.ravel(), ground(gx, gz).ravel() + .06, gz.ravel()])); i = np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
    F = np.column_stack([i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()]); uv = np.column_stack([(gx.ravel() + 128) / 256, (gz.ravel() + 128) / 256])[F].reshape(-1, 2); spp = 24 if what == "sun" else 64
white = matte("white", (1, 1, 1)); img = bpy.data.images.new("bake", *size, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"; tn = white.node_tree.nodes.new("ShaderNodeTexImage"); tn.image = img; white.node_tree.nodes.active = tn
probe = bpy.data.objects.new("probe", solid("probe", V, F, [white])); lay_uv = probe.data.uv_layers.new(name="UVMap"); lay_uv.data.foreach_set("uv", uv.astype(np.float32).ravel()); sc.collection.objects.link(probe)
for a in ("visible_diffuse", "visible_glossy", "visible_transmission", "visible_shadow", "visible_volume_scatter"): setattr(probe, a, False)
if what != "volume" and what != "sun": plot.visible_diffuse = True

sc.render.engine = "CYCLES"; sc.cycles.samples = spp; sc.cycles.max_bounces = 5; sc.cycles.diffuse_bounces = 5; sc.cycles.transmission_bounces = 4; sc.cycles.use_adaptive_sampling = False; sc.render.bake.margin = 0; sc.cycles.use_denoising = False
bpy.ops.object.select_all(action="DESELECT"); probe.select_set(True); bpy.context.view_layer.objects.active = probe
grab = lambda: (lambda a: (img.pixels.foreach_get(a), a.reshape(size[1], size[0], 4)[..., :3].copy())[1])(np.empty(size[0] * size[1] * 4, np.float32))
t0 = time.time()
if what == "sun": bg.inputs[1].default_value = 0; bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT"}); out = grab()[..., 0] * math.pi / max(D["sun"]) / D["to_sun"][1]
elif what == "ground": sun.energy = 0; bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT"}); out = grab()
elif what == "bounce": bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}); out = grab()
else:
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}); out = grab(); sun.energy = 0; bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT"}); out = out + grab(); out = out.reshape(2, len(HEIGHTS), 64, 64, 3)
np.save(f"{WORK}/bake_{when}_{what}.npy", out); print(when, what, out.shape, f"{time.time() - t0:.0f} s", "mean", out.reshape(-1, out.shape[-1] if out.ndim > 2 else 1).mean(0).round(3))
