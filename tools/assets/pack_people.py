"""Puts everybody's shapes, bones and motions into one file for the game."""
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
        g = lambda k: z[f"{who}_{L}.{k}"]; n = len(g("p")); put(f"{who}_{L}.p", g("p"), 3); put(f"{who}_{L}.n", g("n"), 4); put(f"{who}_{L}.u", g("u"), 2); put(f"{who}_{L}.t", np.concatenate([g("t"), np.zeros((n, 2), np.uint8)], 1), 4); put(f"{who}_{L}.j", g("j"), 4); put(f"{who}_{L}.w", g("w"), 4); put(f"{who}_{L}.i", g("i"), 1)
z = np.load(W + "moves.npz"); moves = json.load(open(W + "moves.json"))
for k in z.files: put(k, z[k], 4 if k.endswith("q") else 5)
raw = b"".join(blob); json.dump(dict(index=index, people=people, moves=moves), open(OUT + "people.json", "w"), separators=(",", ":")); gz = gzip.compress(raw, 9); open(OUT + "people.bin", "wb").write(gz); print(len(raw) >> 10, "KB, packed", len(gz) >> 10, "KB;", list(people))
