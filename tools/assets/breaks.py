"""How wood breaks: scanned splinters of a dead trunk, set along the grain.
`snap` is a torn-off trunk's end, one trunk radius wide; `cleft` is the raw face of a trunk split down its
length, one high and one radius to each side. Writes work/breaks.npz (z up), four detail levels each."""
from blend import *

SRC = f"{RAW}/polyhaven/bark_debris_01/bark_debris_01.blend"; TRIS = (150, 56, 22, 10); rng = np.random.default_rng(7)
sc = fresh(); shards = []
for o in append(SRC, lambda n: n.endswith("LOD3")):
    sc.collection.objects.link(o); bpy.context.view_layer.update(); levels = []; full = sum(len(p.vertices) - 2 for p in o.data.polygons)
    for t in TRIS:
        o.modifiers.clear(); w = o.modifiers.new("w", "WELD"); w.merge_threshold = .002; o.modifiers.new("t", "TRIANGULATE"); o.modifiers.new("d", "DECIMATE").ratio = t / full
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles(); nl = len(me.loops)
        vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi); uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
        co = np.array([v.co for v in me.vertices]); no = np.array([v.normal for v in me.vertices])
        _, first, inv = np.unique(np.column_stack([vi, np.round(uv * 2048).astype(int)]), axis=0, return_index=True, return_inverse=True)
        levels.append([co[vi[first]], no[vi[first]], uv[first], inv.ravel()[np.array([q.loops for q in me.loop_triangles])]])
    P = levels[0][0]; lo, hi = P.min(0), P.max(0); long = hi[1] - lo[1]
    for l in levels: l[0] = (l[0] - (lo + hi) / 2) / long                      # its length runs along y, from -.5 to .5
    shards.append(levels); print(o.name, [len(l[3]) for l in levels])


def frame(up, out):
    """Turns a shard so that its length runs `up` and its flat side faces `out`."""
    y = up / np.linalg.norm(up); z = out - y * (out @ y); z /= np.linalg.norm(z); return np.column_stack([np.cross(y, z), y, z])


def build(places):
    out = {}
    for L in range(4):
        V, N, U, F, nv = [], [], [], [], 0
        for k, at, R, size in places:
            v, n, u, f = shards[k][L]; V.append((v * size) @ R.T + at); N.append((n / size) @ R.T); U.append(u); F.append(f + nv); nv += len(v)
        n = np.concatenate(N); out[L] = [np.concatenate(V), n / np.linalg.norm(n, axis=1, keepdims=True), np.concatenate(U), np.concatenate(F)]
    return out


# A trunk never tears level: it stands highest on the side that gave way last.
snap = []
for r, count, wide in ((.80, 15, 1.35), (.50, 10, 1.3), (.14, 4, 1.2)):
    for i in range(count):
        a = (i + rng.uniform(-.25, .25)) / count * 2 * math.pi; high = 1.0 + .75 * math.cos(a - .6) + rng.uniform(-.35, .55) + (.8 - r) * .5; long = high + .9
        out = np.array([math.cos(a), math.sin(a), 0]); up = np.array([0, 0, 1.]) + out * rng.uniform(-.10, .10) + np.cross(out, [0, 0, 1.]) * rng.uniform(-.12, .12)
        s = np.array([wide * min(1.25, 1.5 / long), long, 1.5 * wide / long * .8]); s[0] *= long; s[2] *= long
        if i % 2: up = -up                                                      # half of them the other way up, so no two look alike
        snap.append((int(rng.integers(4)), out * r * rng.uniform(.88, 1.03) + np.array([0, 0, long / 2 - .9]), frame(up, out), s))
cleft = []
for i in range(46):
    x = rng.uniform(-.92, .92); long = rng.uniform(.22, .52); z = rng.uniform(.02, 1 - long * .55); up = np.array([rng.uniform(-.05, .05), 0, 1.])
    cleft.append((int(rng.integers(4)), np.array([x * (1 - .25 * z), .02 + rng.uniform(0, .10), z]), frame(up if i % 2 else -up, np.array([rng.uniform(-.3, .3), 1., 0])), np.array([rng.uniform(1.1, 1.9), long, rng.uniform(.8, 1.6)])))
res = {}
for name, places in (("snap", snap), ("cleft", cleft)):
    for L, (v, n, u, f) in build(places).items(): res |= {f"{name}v{L}": v.astype(np.float32), f"{name}n{L}": n.astype(np.float32), f"{name}u{L}": u.astype(np.float32), f"{name}f{L}": f.astype(np.int32)}
    print(name, [len(res[f"{name}f{L}"]) for L in range(4)], res[f"{name}v0"].min(0).round(2), res[f"{name}v0"].max(0).round(2))
np.savez_compressed(f"{WORK}/breaks.npz", **res)
