"""Puts everybody's shapes, bones and motions into one file for the game."""
# Pictures start at their top left here, so heights are turned over on the way out.
import json, os, gzip, glob
import numpy as np
W, OUT = "assets/raw/work/", "public/people/"; os.makedirs(OUT, exist_ok=True)
index, blob, at = {}, [], 0; people = {}
def put(k, a, size):
    global at
    b = a.tobytes(); index[k] = [at, a.size, size, {"f": "f32", "u": {1: "u8", 2: "u16"}.get(a.itemsize), "i": {1: "i8", 2: "i16"}.get(a.itemsize)}[a.dtype.kind]]; blob.append(b); at += len(b); pad = -at % 4; blob.append(b"\0" * pad); at += pad
for f in sorted(glob.glob(W + "people_*.npz")):
    who = os.path.basename(f)[7:-4]; z = np.load(f); people[who] = json.load(open(f[:-4] + ".json"))
    for L in range(4):
        g = lambda k: z[f"{who}_{L}.{k}"]; n = len(g("p")); put(f"{who}_{L}.p", g("p"), 3); put(f"{who}_{L}.n", g("n"), 4); put(f"{who}_{L}.u", (g("u") * [1, -1] + [0, 1]).astype("<f4"), 2); put(f"{who}_{L}.t", np.concatenate([g("t"), np.zeros((n, 2), np.uint8)], 1), 4); put(f"{who}_{L}.j", g("j"), 4); put(f"{who}_{L}.w", g("w"), 4); put(f"{who}_{L}.i", g("i"), 1)
z = np.load(W + "props.npz"); hold = {}
for k, (name, prop) in enumerate((("axe", 11), ("broom", 12), ("bucket", 1), ("basket", 3))):                          # things to carry: one bone, the last sheet
    for L in range(4):
        q = min(L, 2); v = z[f"p{prop}v{q}"]; n = z[f"p{prop}n{q}"]; u = z[f"p{prop}u{q}"] % 1.0; g3 = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); m = len(v)
        put(f"{name}_{L}.p", g3(v).astype("<f4"), 3); put(f"{name}_{L}.n", np.concatenate([g3(n) * 127, np.full((m, 1), 105.)], 1).round().astype("i1"), 4); put(f"{name}_{L}.u", np.stack([(k % 2 + u[:, 0]) / 2, (k // 2 + 1 - u[:, 1]) / 2], 1).astype("<f4"), 2); put(f"{name}_{L}.t", np.tile(np.array([[14, 0, 0, 0]], np.uint8), (m, 1)), 4); put(f"{name}_{L}.j", np.zeros((m, 4), np.uint8), 4); put(f"{name}_{L}.w", np.tile(np.array([[255, 0, 0, 0]], np.uint8), (m, 1)), 4); put(f"{name}_{L}.i", z[f"p{prop}f{q}"].ravel().astype("<u2"), 1)
    hold[name] = np.ptp(z[f"p{prop}v0"], axis=0)[[0, 2, 1]].round(3).tolist()
z = np.load(W + "moves.npz"); moves = json.load(open(W + "moves.json"))
for k in z.files: put(k, z[k], 4 if k.endswith("q") else 5)
raw = b"".join(blob); json.dump(dict(index=index, people=people, moves=moves, hold=hold), open(OUT + "people.json", "w"), separators=(",", ":")); gz = gzip.compress(raw, 9, mtime=0); open(OUT + "people.bin", "wb").write(gz); print(len(raw) >> 10, "KB, packed", len(gz) >> 10, "KB;", list(people))

# animals, in a file of their own
index, blob, at = {}, [], 0; z = np.load(W + "animals.npz"); I = json.load(open(W + "animals.json"))
for k in z.files:
    if k == "poses": put(k, z[k].view("<u2"), 4)
    else: put(k, z[k], dict(p=3, n=4, u=2, j=4, w=4, i=1)[k[-1]])
raw = b"".join(blob); json.dump(dict(index=index, **I), open(OUT + "animals.json", "w"), separators=(",", ":")); gz = gzip.compress(raw, 9, mtime=0); open(OUT + "animals.bin", "wb").write(gz); print("animals", len(raw) >> 10, "KB, packed", len(gz) >> 10, "KB")
