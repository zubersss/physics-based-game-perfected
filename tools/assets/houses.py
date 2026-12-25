"""Five timber-framed houses and the footbridge. See building.py for how they are made.
Writes work/houses.npz: for each house and detail level v n u f y(sheet) p(piece), and for each piece its middle, size and stuff.
"""
from building import *

w, p_, b_ = "window", "plain", "brace"
PLANS = [dict(W=7.6, D=5.0, H=2.35, pitch=49, roof=THATCH, door=2, windows=[(w, p_, w), (w, p_, p_), (p_, w, p_), (p_, p_, p_)], chimney=(.62, .28), seed=11),
         dict(W=5.6, D=4.6, H=2.25, pitch=52, roof=THATCH, door=1, windows=[(p_, w), (p_, w), (w, p_), (p_, p_)], chimney=(-.55, -.2), seed=12),
         dict(W=9.4, D=5.4, H=2.5, pitch=46, roof=SHINGLE, door=3, windows=[(w, p_, p_, w), (w, p_, w, p_), (p_, w, p_), (p_, w, p_)], chimney=(.1, .3), seed=13),
         dict(W=6.4, D=4.8, H=3.3, pitch=50, roof=SHINGLE, door=2, windows=[(w, p_), (w, w), (w, p_), (p_, w)], chimney=(.6, .3), seed=14),
         dict(W=6.8, D=4.8, H=2.2, pitch=53, roof=THATCH, door=2, windows=[(w, p_, p_), (p_, w, p_), (p_, p_), (w, p_)], chimney=(-.6, .25), seed=15)]



if "--shade" in sys.argv:                                                     # only the shading again, for houses already built
    z = dict(np.load(f"{WORK}/houses.npz"))
    for i in range(int(z["n"]) - 1):
        for L in range(4): z[f"h{i}a{L}"] = shade(z[f"h{i}v{L}"].astype(float), z[f"h{i}f{L}"]).astype(np.float32)
    np.savez_compressed(f"{WORK}/houses.npz", **z); y = z["h0y0"]; print("shade of walls", [round(float(z[f"h0a{L}"][z[f"h0y{L}"] == 1].mean()), 2) for L in range(4)]); sys.exit()

res = {}; summary = []
for i, plan in enumerate(PLANS):
    for L in range(4):
        h = build(L, **plan); a = {k: np.concatenate(v) for k, v in h.out.items()}
        res |= {f"h{i}{k}{L}": a[k].astype(np.float32 if k in "vnu" else np.int32) for k in "vnufyp"}
        if L == 0:
            mids, half = np.zeros((len(h.pieces), 3)), np.zeros((len(h.pieces), 3))
            for q in range(len(h.pieces)): P = a["v"][a["p"] == q]; P = P if len(P) else np.zeros((1, 3)); mids[q] = (P.max(0) + P.min(0)) / 2; half[q] = np.ptp(P, axis=0) / 2
            res |= {f"h{i}mid": mids.astype(np.float32), f"h{i}half": half.astype(np.float32), f"h{i}stuff": np.array(h.pieces, np.int32)}; count = len(h.pieces)
        if L == 1: assert len(h.pieces) == count, "the first two levels must break alike"
        summary.append((i, L, len(a["f"]), len(h.pieces)))

# The footbridge: two bays of the scanned pier, end to end. Each plank and pole is a piece.
from scipy.spatial import cKDTree
o = append(f"{RAW}/polyhaven/modular_wooden_pier/modular_wooden_pier.blend", lambda n: n == "modular_wooden_pier_section_02")[0]; sc.collection.objects.link(o); o.location = (0, 0, 0)
bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); isle = np.full(len(bm.verts), -1); k = 0
for v in bm.verts:
    if isle[v.index] >= 0: continue
    stack = [v]; isle[v.index] = k
    while stack:
        q = stack.pop()
        for e in q.link_edges:
            w_ = e.other_vert(q)
            if isle[w_.index] < 0: isle[w_.index] = k; stack.append(w_)
    k += 1
co = np.array([v.co for v in bm.verts]); bm.free(); names = [m.name for m in o.data.materials]; mat_v = np.zeros(len(co), int)
for f_ in o.data.polygons: mat_v[list(f_.vertices)] = POLE if "poles" in names[f_.material_index] else PLANK
near = cKDTree(co); B = len(PLANS); lo, hi = co.min(0), co.max(0); span = 3.0; mid = (lo + hi) / 2
for L, t in enumerate((4200, 1500, 500, 180)):
    m = read(o, t); at = near.query(m["v"])[1]; parts = []
    for j in (-.5, .5): parts.append(dict(v=m["v"] - [mid[0], mid[1], 2.61] + [0, j * span * 1.02, 0], n=m["n"], u=m["u"], f=m["f"], y=mat_v[at], p=isle[at] + (k if j > 0 else 0)))
    off = len(m["v"]); g_ = lambda q: np.concatenate([parts[0][q], parts[1][q]])
    res |= {f"h{B}v{L}": g_("v").astype(np.float32), f"h{B}n{L}": g_("n").astype(np.float32), f"h{B}u{L}": g_("u").astype(np.float32), f"h{B}f{L}": np.concatenate([parts[0]["f"], parts[1]["f"] + off]).astype(np.int32), f"h{B}y{L}": g_("y").astype(np.int32), f"h{B}p{L}": g_("p").astype(np.int32)}
    summary.append((B, L, len(m["f"]) * 2, k * 2))
P, A = res[f"h{B}p0"], res[f"h{B}v0"]; mm = [(A[P == q].min(0), A[P == q].max(0)) if (P == q).any() else (np.zeros(3), np.zeros(3)) for q in range(k * 2)]
res |= {f"h{B}mid": np.array([(a + b) / 2 for a, b in mm], np.float32), f"h{B}half": np.array([(b - a) / 2 for a, b in mm], np.float32), f"h{B}stuff": np.zeros(k * 2, np.int32)}
for i in range(len(PLANS)):
    for L in range(4): res[f"h{i}a{L}"] = shade(res[f"h{i}v{L}"], res[f"h{i}f{L}"]).astype(np.float32)
for L in range(4): res[f"h{B}a{L}"] = np.ones(len(res[f"h{B}v{L}"]), np.float32)
np.savez_compressed(f"{WORK}/houses.npz", n=B + 1, size=np.array([(p["W"], p["D"]) for p in PLANS] + [(2.4, 6.2)]), **res)
for s in summary: print("house %d level %d: %d triangles, %d pieces" % s)
print("shade", res["h0a0"].min(), res["h0a0"].mean())
