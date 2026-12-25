"""Packs shapes, maps and the layout into the map's own folder, public/maps/autumn (game axes, y up)."""
import gzip
from scipy.spatial import cKDTree
from blend import *
from crown import openness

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


def off_branch(z, L, k):
    """Thinning a crown sometimes welds two twigs into one big flat triangle. Finds the ones that stand clear of the scan."""
    V0, F0, V, F = z["v0"], z["f0"].reshape(-1, 3), z[f"v{L}"], z[f"f{L}"].reshape(-1, 3); T, t = V0[F0], V[F]; low = V0[:, 2].min(); high = np.ptp(V0[:, 2]); size = high / 19.13; g = np.random.default_rng(1)
    A = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1); i = g.choice(len(T), 400000, p=A / A.sum()); a, b = g.random((2, len(i))); m = a + b > 1; a[m], b[m] = 1 - a[m], 1 - b[m]
    near = cKDTree(T[i, 0] + (T[i, 1] - T[i, 0]) * a[:, None] + (T[i, 2] - T[i, 0]) * b[:, None]); at = np.stack([t.mean(1), (t[:, 0] + t[:, 1]) / 2, (t[:, 1] + t[:, 2]) / 2, (t[:, 2] + t[:, 0]) / 2], 1)
    d = near.query(at.reshape(-1, 3))[0].reshape(-1, 4).max(1); h = (t[:, :, 2].mean(1) - low) / high; return d > np.where(h < .22, .32, (0, .12, .13, .17)[L]) * (size if k == "spread" else size * 1.7)


info = {}
for k in ("maple", "spread", "shrub", "shrub2"):
    z = dict(np.load(f"{WORK}/tree_{k}.npz"))
    for L in (1, 2, 3): bad = off_branch(z, L, k); z[f"f{L}"] = z[f"f{L}"].reshape(-1, 3)[~bad].reshape(z[f"f{L}"][~bad].shape if z[f"f{L}"].ndim == 2 else -1); print(k, L, "stray triangles left out:", int(bad.sum()), "of", len(bad))
    for L in range(4): shape(f"{k}{L}", turn(z[f"v{L}"]), turn(z[f"n{L}"]), z[f"u{L}"], z[f"f{L}"], z[f"a{L}"], z[f"y{L}"])
    n = len(z["card_pos"]); g = np.random.default_rng(1)
    put(k + ".card", np.column_stack([turn(z["card_pos"]), z["card_size"]]), 4, "f32")
    put(k + ".grow", np.column_stack([snorm(turn(z["card_grow"])), snorm(openness(z["card_pos"], z["card_size"]))]), 4, "i8")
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
def far_look(z, i, k):                                                # walls and a roof, for a town on the horizon
    if f"o{k}v" not in z.files: return False
    n = f"house{i}_4"; V, N, U = turn(z[f"o{k}v"]), turn(z[f"o{k}n"]), z[f"o{k}u"]; put(n + ".p", V, 3, "f32"); put(n + ".n", np.column_stack([snorm(N), snorm(z[f"o{k}a"])]), 4, "i8"); put(n + ".u", np.column_stack([U[:, 0], 1 - U[:, 1]]), 2, "f32"); put(n + ".w", np.column_stack([z[f"o{k}p"], z[f"o{k}y"]]), 2, "f32"); put(n + ".i", z[f"o{k}f"], 1, "u16"); return True
z = np.load(f"{WORK}/town.npz"); firm = json.loads(str(z["solid"]))
for i in range(5): info["houses"][i]["far"] = far_look(z, i, i)
for t in range(int(z["n"])):                                         # the buildings of the towns, by the same rules
    i = 6 + t
    for L in range(4):
        n = f"house{i}_{L}"; V, N, U = turn(z[f"t{t}v{L}"]), turn(z[f"t{t}n{L}"]), z[f"t{t}u{L}"]
        put(n + ".p", V, 3, "f32"); put(n + ".n", np.column_stack([snorm(N), snorm(np.clip(z[f"t{t}a{L}"], 0, 1))]), 4, "i8"); put(n + ".u", np.column_stack([U[:, 0], 1 - U[:, 1]]), 2, "f32")
        put(n + ".w", np.column_stack([z[f"t{t}p{L}"], z[f"t{t}y{L}"]]), 2, "f32"); put(n + ".i", z[f"t{t}f{L}"], 1, "u32" if len(V) > 65535 else "u16")
    H_ = z[f"t{t}half"]; W_, D_, T_ = z[f"t{t}size"].tolist(); put(f"house{i}.mid", turn(z[f"t{t}mid"]), 3, "f32"); put(f"house{i}.half", H_[:, [0, 2, 1]], 3, "f32"); put(f"house{i}.stuff", z[f"t{t}stuff"], 1, "u8")
    # what stands in the way of a body: middle and half size, x along the front and z toward it
    info["houses"].append(dict(name=str(z["names"][t]), pieces=len(H_), size=[round(W_, 2), round(D_, 2), round(T_, 2)], solid=[[b[0], -b[1], b[2], b[3]] for b in firm[t]] if firm[t] else [[0, 0, round(W_ / 2, 2), round(D_ / 2, 2)]], far=far_look(z, i, i)))
for kind in ("props", "cliff"):
    z = np.load(f"{WORK}/{kind}.npz"); names = json.load(open(f"{WORK}/{kind}.json")); info[kind] = [dict(name=n["name"], size=n["size"]) for n in names]
    for k in range(len(names)):
        for L in range(4): shape(f"{kind}{k}_{L}", turn(z[f"p{k}v{L}"]), turn(z[f"p{k}n{L}"]), z[f"p{k}u{L}"], z[f"p{k}f{L}"])
z = np.load(f"{WORK}/breaks.npz")                                    # torn wood, for snapped and split trunks
for n in ("snap", "cleft"):
    for L in range(4): shape(f"{n}_{L}", turn(z[f"{n}v{L}"]), turn(z[f"{n}n{L}"]), z[f"{n}u{L}"], z[f"{n}f{L}"])
z = np.load(f"{WORK}/rocks.npz")
info["rockLayer"] = [int(z[f"r{k}layer"]) for k in range(13)]

from scipy import ndimage
land = np.load(f"{WORK}/land.npz"); H = land["height"]
half = lambda m: (m[0::2, 0::2] + m[1::2, 0::2] + m[0::2, 1::2] + m[1::2, 1::2]) / 4
put("height", half(H), 1, "f16")
put("ground", np.dstack([half(np.clip(land["edge"] / 8 + .5, 0, 1)), half(land["litter"]), half(land["meadow"]), half(land["canopy"])]).reshape(-1, 4) * 255 + .5, 4, "u8")
put("worn", half(np.clip(land["worn"], 0, 1)) * 255 + .5, 1, "u8")
lay = json.load(open(f"{WORK}/layout.json")); r3 = lambda o: {k: round(v, 3) if isinstance(v, float) else v for k, v in o.items()}

# The whole map, coarsely. Heights are stored as steps from their neighbour, which pack far smaller.
W = np.load(f"{WORK}/world.npz"); J = json.load(open(f"{WORK}/world.json")); T = W["height"]; lo, hi = float(T.min()), float(T.max()); q = np.round((T - lo) / (hi - lo) * 65535).astype(np.int64)
d = q.copy(); d[:, 1:] = q[:, 1:] - q[:, :-1]; d[1:, 0] = q[1:, 0] - q[:-1, 0]; d &= 65535; put("top.low", d & 255, 1, "u8"); put("top.high", d >> 8, 1, "u8"); put("cover", W["cover"].reshape(-1, 4) * 255 + .5, 4, "u8")
rough = np.load(f"{WORK}/wide.npz")["rough"]; k = 512; b_ = 64; R = rough[:k + b_, :k + b_].copy(); f = np.linspace(0, 1, b_); R[:b_] = R[:b_] * f[:, None] + R[k:k + b_] * (1 - f)[:, None]; R[:, :b_] = R[:, :b_] * f + R[:, k:k + b_] * (1 - f)
put("rough", np.clip(R[:k, :k] * 40, -127, 127), 1, "i8")
for i in range(J["rivers"]): put(f"river{i}", W[f"r{i}"], 4, "f32")
for i in range(J["ways"]): put(f"way{i}", W[f"w{i}"], 2, "f32")
for i, w in enumerate(lay["ways"]):                               # the plot's own paths carry on into the map's
    put(f"way{J['ways'] + i}", np.array(w), 2, "f32")
fit = np.load(f"{WORK}/light.npz")
for k in ("ground", "air"): put(f"fit.{k}", fit[k], 8, "f32")
put("home.glow", fit["glow"], 4, "u8"); put("home.air", fit["homeair"], 4, "u8")
place = min(range(len(J["hamlets"])), key=lambda i: 0 if J["hamlets"][i].get("home") else 1)
for h in lay["houses"]: h["hamlet"] = J["hamlets"][0]["name"]
out = dict(name="Autumn valley", size=J["size"], low=lo, high=hi, rivers=J["rivers"], ways=J["ways"] + len(lay["ways"]), index=index, info=info, eye=lay["eye"], light=json.load(open(f"{WORK}/light.json")), hamlets=[r3(o) for o in J["hamlets"]],
           **{k: [r3(o) for o in lay[k]] for k in ("trees", "shrubs", "rocks")}, houses=[r3(o) for o in lay["houses"] + J["houses"] + J["bridges"]], props=[r3(o) for o in lay["props"] + J["props"]], cliffs=[r3(o) for o in lay["cliffs"] + J["cliffs"]])
json.dump(out, open(f"{OUT}/map.json", "w"), separators=(",", ":"))
with open(f"{OUT}/map.bin", "wb") as f: f.write(gzip.compress(bytes(blob), 9, mtime=0))
print("shapes and maps", round(len(blob) / 1e6, 1), "MB, packed", round(os.path.getsize(f"{OUT}/map.bin") / 1e6, 1), "MB")
