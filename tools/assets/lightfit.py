"""Boils Blender's baked light down to something that blends through the day and covers the whole map.

Five bakes (morning, noon, afternoon, sunset, night) of the plot say what colour the light has at every point.
Four numbers a point, and a small table of colours for each time of day, give nearly the same answer, so
one set of maps serves every hour. The rest of the map cannot all be baked, so this also works out how those
four numbers depend on the leaves overhead and around, and tile.js uses that rule beyond the plot.
"""
import json, os
import numpy as np
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); WORK = f"{ROOT}/assets/raw/work"
TIMES = ["morning", "noon", "day", "sunset", "night"]; grey = np.array([.3, .55, .15])
ground, air = [], []
for t in TIMES:
    b = {k: np.load(f"{WORK}/bake_{t}_{k}.npy") for k in ("ground", "bounce", "volume")}
    g = ndimage.gaussian_filter(b["ground"], (.7, .7, 0)) + ndimage.gaussian_filter(b["bounce"], (1.2, 1.2, 0)); g = g * .7 + (g @ grey)[..., None] * .3
    ground.append(g.reshape(256, 2, 256, 2, 3).mean((1, 3)))
    v = ndimage.gaussian_filter(b["volume"], (0, .4, .6, .6, 0)); air.append(v * .52 + (v @ grey)[..., None] * .48)       # leaf on leaf bounces come out redder than any painter would allow
lay = json.load(open(f"{WORK}/layout.json"))

# The leaves over each metre, exactly as tile.js reckons them.
PAD = 28; n = 256 + 2 * PAD; q = np.arange(n) - PAD + .5 - 128; c = np.zeros((n, n))
for t in lay["trees"]:
    R = t["scale"] * (12 if t["kind"] == "spread" else 1.7); c = np.maximum(c, np.exp(-((q[None, :] - t["x"]) ** 2 + (q[:, None] - t["z"]) ** 2) / R ** 2))
def blur(a, r):
    for _ in range(2):
        for ax in (0, 1): a = ndimage.uniform_filter1d(a, 2 * r + 1, axis=ax, mode="nearest")
    return a
f = [blur(c, r)[PAD:-PAD, PAD:-PAD] for r in (1, 4, 13)]
terms = lambda a, b, d: np.stack([np.ones_like(a), a, b, d, b * b, d * d, a * d, b * d], -1)
Tg = terms(*f); Ta = terms(*[x[2::4, 2::4] for x in f])


def boil(stack, name):
    """stack: times x samples x 3. Returns four numbers a sample in 0..1 and each time's five colours."""
    size = np.array([s.mean() for s in stack]); Y = np.concatenate([s / m for s, m in zip(stack, size)], 1); mean = Y.mean(0); U, S, Vt = np.linalg.svd(Y - mean, full_matrices=False)
    k = (Y - mean) @ Vt[:4].T; lo, hi = np.percentile(k, .1, axis=0), np.percentile(k, 99.9, axis=0); u = np.clip((k - lo) / (hi - lo), 0, 1); back = mean + (lo + u * (hi - lo)) @ Vt[:4]
    print(name, "kept", round(float((S[:4] ** 2).sum() / (S ** 2).sum()) * 100, 1), "% | typical error", round(float(np.abs(back - Y).mean() / Y.mean()) * 100, 1), "%")
    tables = {}
    for i, t in enumerate(TIMES): w = slice(i * 3, i * 3 + 3); tables[t] = ((np.vstack([(mean + lo @ Vt[:4])[w], ((hi - lo)[:, None] * Vt[:4])[:, w]])) * size[i]).round(4).tolist()
    return u, tables


ug, tg = boil([g.reshape(-1, 3) for g in ground], "ground"); ua, ta = boil([a.reshape(-1, 3) for a in air], "air"); ua = ua.reshape(10, 64, 64, 4)
inner = np.zeros((256, 256), bool); inner[28:-28, 28:-28] = True; ridge = lambda X, y: np.linalg.solve(X.T @ X + 1e-3 * len(X) * np.eye(8) * np.r_[0, np.ones(7)] * .02, X.T @ y)
X = Tg[inner]; y = ug.reshape(256, 256, 4)[inner]; wg = ridge(X, y); print("ground rule explains", (1 - ((X @ wg - y) ** 2).sum(0) / ((y - y.mean(0)) ** 2).sum(0)).round(2))
wa = []; ia = inner[2::4, 2::4]
for h in range(10): X = Ta[ia]; y = ua[h][ia]; w = ridge(X, y); wa.append(w); r2 = 1 - ((X @ w - y) ** 2).sum(0) / ((y - y.mean(0)) ** 2).sum(0); print("up  " if h < 5 else "down", h % 5, r2.round(2))
np.savez(f"{WORK}/light.npz", ground=wg.T.astype(np.float32), air=np.stack([w.T for w in wa]).astype(np.float32), glow=(ug.reshape(256, 256, 4) * 255 + .5).astype(np.uint8), homeair=(ua * 255 + .5).astype(np.uint8))
json.dump(dict(ground=tg, air=ta), open(f"{WORK}/light.json", "w"))
