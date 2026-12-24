"""The lie of the land: real hills, the river, and where everything stands.

The view is laid out from painting 07: each trunk and stone is put where its foot meets the
ground in the picture. Axes here are the game's: x right, z toward the viewer, y up. Water is at y = 0.
Writes work/land.npz and work/layout.json.
"""
import json, math, os
import numpy as np
from scipy import ndimage
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); RAW = f"{ROOT}/assets/raw"; WORK = f"{RAW}/work"
rng = np.random.default_rng(5)
EYE = np.array([-4.0, 44.0]); FOCAL, HORIZON = 1475.0, 400.0        # the painting is 1536 x 1024
place = lambda x, d: (EYE[0] + x, EYE[1] - d)


def foot(u, v, h):
    """Where a pixel of the painting touches ground that lies h metres below the eye."""
    d = h * FOCAL / (v - HORIZON); return (u - 768) / FOCAL * d, d


# --- hills from real elevation (White River valley, Vermont; USGS data, public domain) ---
dem = np.load(f"{RAW}/elevation/vermont.npy"); dem = ndimage.gaussian_filter(dem, 1.0)
SQUEEZE = 5.0                                                    # 27.5 m a sample becomes 5.5 m: a pocket valley
M = 27.5 / SQUEEZE
az = np.radians(np.array([-27, -20, -12, -4, 2, 6, 9, 13, 18, 24, 30])); want = np.radians([7, 7, 7.5, 8.5, 10.4, 11.5, 13, 12, 10.5, 9, 9])
r = np.arange(170, 760, 12.0); best = (9, None)
sample = lambda px, py: ndimage.map_coordinates(dem, [py, px], order=1, mode="nearest")
for _ in range(9000):
    cx, cy = rng.uniform(170, 598, 2); t = rng.uniform(0, 2 * math.pi)
    c0 = sample(np.array([cx]), np.array([cy]))[0]
    ring = sample(cx + 14 * np.cos(np.arange(8)), cy + 14 * np.sin(np.arange(8)))
    if ring.min() < c0 - 25 or np.median(ring) - c0 > 150: continue
    X = np.sin(az)[:, None] * r; Z = -np.cos(az)[:, None] * r
    h = (sample(cx + (X * math.cos(t) - Z * math.sin(t)) / M, cy + (X * math.sin(t) + Z * math.cos(t)) / M) - c0) / SQUEEZE
    sky = np.arctan2(h, r).max(1); e = np.abs(sky - want).mean() + .4 * np.abs(np.diff(sky) - np.diff(want)).mean()
    if e < best[0]: best = (e, (cx, cy, t, c0))
cx, cy, turn, c0 = best[1]; print("skyline fits the painting to", round(math.degrees(best[0]), 2), "degrees")


def hills(x, z):
    X, Z = x - EYE[0], z - EYE[1]
    return (sample(cx + (X * math.cos(turn) - Z * math.sin(turn)) / M, cy + (X * math.sin(turn) + Z * math.cos(turn)) / M) - c0) / SQUEEZE


# --- the river: its line in the painting, carried on to both edges of the plot ---
line = [(6, -100), (2, -84), (9, -60), (13, -34), (10, -14), (5.2, -2), (2.3, 4), (1.0, 8), (.75, 10), (.0, 13), (-.25, 16.2), (.55, 20.5), (2.3, 27), (4.9, 37), (10, 54), (15.5, 75), (19, 105), (17, 140), (24, 175), (30, 200)]
half = [3.4, 3.2, 3.2, 3.0, 2.6, 2.1, 1.75, 1.6, 1.55, 1.6, 1.6, 1.6, 1.8, 2.1, 2.5, 2.9, 3.2, 3.4, 3.6, 3.6]
W = np.array([place(*p) for p in line]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(W, axis=0), axis=1))]
S = np.linspace(0, s[-1], 4000); path = CubicSpline(s, W)(S); width = np.interp(S, s, half); tree = cKDTree(path)


def noise(x, z, size, seed):
    """Smooth random relief. Real high ground supplies the shapes, so it never looks like sine waves."""
    k = 27.5 / size
    return ndimage.map_coordinates(rough, [np.asarray(z) * k / 27.5 * 1.0 + 97.3 * seed, np.asarray(x) * k / 27.5 + 61.7 * seed], order=1, mode="wrap")


rough = dem - ndimage.gaussian_filter(dem, 6); rough /= rough.std()


def edge(x, z):
    """Signed distance to the water's edge: below zero is river."""
    d, i = tree.query(np.column_stack([np.ravel(x), np.ravel(z)])); d = d.reshape(np.shape(x)); w = width[i].reshape(np.shape(x))
    return d - w - .28 * noise(x, z, 2.2, 1) * np.clip(w / 3, .4, 1)


smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def height(x, z, e=None):
    e = edge(x, z) if e is None else e
    bed = -.12 - .42 * smooth(0, 1.5, -e)
    bank = .02 + .44 * smooth(-.05, .62, e) + .32 * smooth(.4, 7, e) + .55 * smooth(5, 40, e)
    h = np.where(e < 0, bed + (.14) * smooth(.35, 0, -e), bank)
    h = h + smooth(1.0, 9, e) * (.24 * noise(x, z, 17, 2) + .035 * noise(x, z, 5, 3))
    # The rise the viewer stands on: left bank, looking down the stream.
    k = np.exp(-(((x - EYE[0] + 2.4) / 4.2) ** 2 + ((z - EYE[1] + .4) / 4.6) ** 2)); h = h + k * smooth(.1, 1.5, e) * 1.35
    h = h + np.maximum(hills(x, z), 0) * smooth(118, 265, np.hypot(x - EYE[0], z - EYE[1])) * smooth(3, 45, e)
    return h


# --- what stands where -------------------------------------------------------
H = lambda x, z: float(height(np.array([x]), np.array([z]))[0])
trees, rocks, shrubs = [], [], []
GOLD, ORANGE, RED, GREEN = 0, 1, 2, 3


def add(kind, x, d, scale, yaw, colour, second, mix=.3, wide=.86, tilt=0, to=0):
    """`tilt` degrees of lean toward compass angle `to` (90 is the viewer's right)."""
    X, Z = place(x, d); trees.append(dict(kind=kind, x=X, z=Z, y=H(X, Z) - .06, scale=scale, yaw=math.radians(yaw), a=colour, b=second, mix=mix, wide=wide, tilt=math.radians(tilt), to=math.radians(to)))


# From the painting: the two that frame the view, then the groups behind.
add("maple", -2.85, 5.3, 2.55, 75, GOLD, ORANGE, .4, .72, 6, 90)
add("maple", -5.6, 17.0, 2.45, 100, ORANGE, GOLD, .45, .95, 5, 90)
add("maple", 2.75, 8.8, 2.4, 215, GOLD, GOLD, .2, .9, 7, 80)
add("maple", 4.35, 10.2, 1.18, 262, GOLD, ORANGE, .3, .8, 6, 275)                    # the low golden spray
add("maple", 5.4, 11.6, 2.2, 250, GOLD, GOLD, .2)
add("maple", 5.1, 17.5, 2.5, 20, GOLD, GOLD, .15)
add("maple", 8.3, 13.5, 2.4, 300, GOLD, ORANGE, .2)
add("maple", -2.7, 27.5, 1.38, 60, ORANGE, RED, .4)
add("maple", -1.5, 31.5, 1.36, 200, ORANGE, GOLD, .5)
add("maple", -.1, 34.0, 1.6, 310, GOLD, ORANGE, .4)
add("maple", 1.0, 47.0, 1.9, 120, GOLD, GREEN, .35)
add("spread", 3.0, 41.0, .235, 40, GOLD, GREEN, .25)
for x, d, c in [(-7.6, 29, ORANGE), (-9.6, 31, GOLD), (-11.6, 27, GOLD), (-13.5, 34, ORANGE), (-9.0, 40, ORANGE), (-7.0, 43, GOLD), (-17, 26, GOLD), (-18.5, 32, RED),
                (9.8, 24, ORANGE), (12.6, 21, GOLD), (12.0, 31, GOLD), (16, 28, ORANGE), (15.5, 38, RED), (20, 34, GOLD), (13.5, 16.5, GOLD), (18, 22, ORANGE), (11.5, 45, ORANGE), (14, 58, GOLD), (8.5, 60, RED), (21, 48, RED)]:
    add("maple", x, d, rng.uniform(2.0, 2.8), rng.uniform(0, 360), c, int(rng.choice([GOLD, ORANGE, RED])), .35)
rng = np.random.default_rng(12)                                  # fixed from here, so the view above can change alone
# The rest of the plot: woods with clearings, thinner by the river.
pts = np.array([[t["x"], t["z"]] for t in trees]); X = lambda p: p
opening = lambda x, d: (-5 < x < 9 and 6 < d < 26) or (-4.5 < x < 1.8 + d * .11 and 5 < d < 30)
for _ in range(9000):
    x, z = rng.uniform(-123, 123, 2); d = EYE[1] - z; lx = x - EYE[0]
    if edge(np.array([x]), np.array([z]))[0] < 2.2 or opening(lx, d): continue
    if math.hypot(x - EYE[0], z - EYE[1]) < 7: continue
    if -34 < lx < -7 and -8 < d < 34 and rng.random() < .62: continue             # let the sun in from the left
    dens = float(noise(np.array([x]), np.array([z]), 34, 4)[0])
    if dens < (.05 if 0 < d < 46 and abs(lx) < 24 else -.9): continue
    if np.min(np.hypot(pts[:, 0] - x, pts[:, 1] - z)) < (rng.uniform(4.5, 8.5) if d < 46 else rng.uniform(3.2, 6.2)): continue
    low = .5 if d > 20 and -.14 < lx / d < .26 else 1.0             # keep the hills in sight down the middle
    c = int(rng.choice([GOLD, ORANGE, RED, GREEN], p=[.46, .33, .13, .08])); kind = "spread" if rng.random() < .16 else "maple"
    trees.append(dict(kind=kind, x=x, z=z, y=H(x, z) - .06, scale=low * float(rng.uniform(.42, .62) if kind == "spread" else rng.uniform(1.9, 3.1)), yaw=float(rng.uniform(0, 6.28)), a=c, b=int(rng.choice([GOLD, ORANGE, RED])), mix=.35, wide=.86, tilt=0., to=0.))
    pts = np.vstack([pts, [x, z]])
    if len(trees) > 620: break

# Shrubs: the red-orange one in the near left corner, one in the right corner, then along the wood's edge.
for kind, x, d, sc, yaw, c, b in [("shrub", -1.95, 6.2, .70, 200, RED, ORANGE), ("shrub2", -2.9, 7.6, .8, 40, ORANGE, RED), ("shrub", 3.1, 6.2, .62, 90, RED, ORANGE), ("shrub2", 4.4, 7.4, .7, 10, ORANGE, RED), ("shrub", -4.2, 9.5, .7, 130, RED, ORANGE)]:
    X_, Z_ = place(x, d); shrubs.append(dict(kind=kind, x=X_, z=Z_, y=H(X_, Z_) - .03, scale=sc, yaw=math.radians(yaw), a=c, b=b, mix=.4, wide=1.0))
for _ in range(1500):
    t = trees[rng.integers(len(trees))]; a = rng.uniform(0, 6.28); q = rng.uniform(1.0, 3.5); x, z = t["x"] + math.cos(a) * q, t["z"] + math.sin(a) * q
    if max(abs(x), abs(z)) > 122 or edge(np.array([x]), np.array([z]))[0] < 1.0 or opening(x - EYE[0], EYE[1] - z) or math.hypot(x - EYE[0], z - EYE[1]) < 5: continue
    shrubs.append(dict(kind=str(rng.choice(["shrub", "shrub2"])), x=x, z=z, y=H(x, z) - .03, scale=float(rng.uniform(.5, 1.0)), yaw=float(rng.uniform(0, 6.28)), a=int(rng.choice([GOLD, ORANGE, RED, GREEN], p=[.35, .3, .2, .15])), b=ORANGE, mix=.35, wide=1.0))
    if len(shrubs) > 150: break

rng = np.random.default_rng(21)
# Stones at the river's edge: painting pixels of each stone's foot, and its width in pixels.
SIZE = [3.37, 3.26, 2.11, 2.13, 3.0, 2.76, 2.49, 1.21, 1.63, 2.2, 1.95, 1.58, 2.09]
painted = [(645, 697, 80), (768, 621, 70), (815, 620, 42), (718, 625, 44), (895, 652, 48), (820, 702, 50), (868, 728, 56), (868, 782, 68), (684, 852, 98), (735, 880, 50), (822, 918, 58), (970, 860, 100), (1072, 914, 172), (1132, 938, 62), (1168, 955, 58),
           (935, 602, 50), (955, 562, 46), (880, 552, 42), (990, 514, 40), (930, 640, 30), (590, 690, 50), (560, 742, 60), (1040, 830, 44), (700, 765, 30), (905, 800, 40), (780, 560, 34), (845, 578, 26),
           (660, 720, 54), (612, 740, 44), (640, 800, 60), (700, 885, 66), (600, 830, 46), (905, 640, 44), (1010, 800, 52), (930, 830, 70), (1000, 885, 60), (1100, 860, 40), (842, 660, 30), (800, 770, 26), (760, 905, 40), (950, 590, 34), (860, 600, 30), (1010, 540, 34), (930, 535, 30)]
for u, v, w in painted:
    x, d = foot(u, v, 3.2); X_, Z_ = place(x, d); k = int(rng.integers(13)); m = w / FOCAL * d / SIZE[k] * 1.4
    rocks.append(dict(kind=k, x=X_, z=Z_, y=H(X_, Z_) - m * .16, scale=float(m), yaw=float(rng.uniform(0, 6.28))))
rp = np.array([[r_["x"], r_["z"]] for r_ in rocks])
for _ in range(20000):
    i = rng.integers(len(path)); a = rng.uniform(0, 6.28); q = width[i] + rng.normal(.1, .55); x, z = path[i] + q * np.array([math.cos(a), math.sin(a)])
    if max(abs(x), abs(z)) > 123: continue
    e = edge(np.array([x]), np.array([z]))[0]
    if not -.7 < e < .8 or np.min(np.hypot(rp[:, 0] - x, rp[:, 1] - z)) < rng.uniform(.35, 1.7): continue
    m = float(np.clip(rng.lognormal(-1.9, .55), .07, .16 if math.hypot(x - EYE[0], z - EYE[1]) < 9 else .55)); k = int(rng.integers(13))
    rocks.append(dict(kind=k, x=x, z=z, y=H(x, z) - m * .2, scale=m, yaw=float(rng.uniform(0, 6.28)))); rp = np.vstack([rp, [x, z]])
    if len(rocks) > 420: break
for _ in range(26000):                                           # cobbles where water meets bank
    i = rng.integers(len(path)); a = rng.uniform(0, 6.28); q = width[i] + rng.normal(.05, .35); x, z = path[i] + q * np.array([math.cos(a), math.sin(a)])
    if max(abs(x), abs(z)) > 123: continue
    e = edge(np.array([x]), np.array([z]))[0]; near = math.hypot(x - EYE[0], z - EYE[1]) < 45
    if not -.45 < e < .42 or np.min(np.hypot(rp[:, 0] - x, rp[:, 1] - z)) < rng.uniform(.12, .5 if near else 1.2): continue
    m = float(np.clip(rng.lognormal(-2.75, .4), .035, .16)); rocks.append(dict(kind=int(rng.integers(13)), x=x, z=z, y=H(x, z) - m * .25, scale=m, yaw=float(rng.uniform(0, 6.28)))); rp = np.vstack([rp, [x, z]])
    if len(rocks) > 2100: break
for _ in range(70):                                              # a few big ones out in the meadow and woods
    x, z = rng.uniform(-120, 120, 2); e = edge(np.array([x]), np.array([z]))[0]
    if e < 4 or opening(x - EYE[0], EYE[1] - z) or math.hypot(x - EYE[0], z - EYE[1]) < 8: continue
    m = float(rng.uniform(.3, .85)); rocks.append(dict(kind=int(rng.integers(13)), x=x, z=z, y=H(x, z) - m * .25, scale=m, yaw=float(rng.uniform(0, 6.28))))

# --- pictures of the ground --------------------------------------------------
N = 1024; g = (np.arange(N) + .5) / N * 256 - 128; gx, gz = np.meshgrid(g, g); E = edge(gx, gz)
canopy = np.zeros((N, N)); tk = cKDTree(np.array([[t["x"], t["z"]] for t in trees])); dn, ix = tk.query(np.column_stack([gx.ravel(), gz.ravel()]), k=3)
R = np.array([t["scale"] * (12 if t["kind"] == "spread" else 1.7) for t in trees]); canopy = np.exp(-(dn / R[ix]) ** 2).max(1).reshape(N, N)
litter = np.clip(canopy * .95 + .22 * noise(gx, gz, 4, 6) + .12 * noise(gx, gz, 1.5, 7) - .30, 0, 1) * smooth(.3, 1.6, E)
meadow = np.clip(.5 + .28 * noise(gx, gz, 11, 8) + .16 * noise(gx, gz, 3.5, 9), 0, 1)
np.savez_compressed(f"{WORK}/land.npz", edge=E.astype(np.float32), litter=litter.astype(np.float32), meadow=meadow.astype(np.float32), canopy=canopy.astype(np.float32),
                    height=height(gx, gz, E).astype(np.float32), path=path, width=width)
# Woods beyond the plot, for the far pictures.
RINGS = np.array([118, 135, 155, 180, 210, 245, 285, 330, 380, 440, 510, 590, 680, 790])
polar = [(rr, a) for rr in RINGS for a in np.arange(144) / 144 * 2 * math.pi]
P = np.array([[rr * math.sin(a), 0, rr * math.cos(a)] for rr, a in polar]); P[:, 1] = height(P[:, 0], P[:, 2]) - np.repeat([1.2] + [0] * 13, 144)
def on_hill(x, z):                                               # the hill mesh is coarser than the height data; trees stand on the mesh
    r, a = math.hypot(x, z), (math.atan2(x, z) / (2 * math.pi) * 144) % 144; i = int(np.clip(np.searchsorted(RINGS, r) - 1, 0, 12)); f = (r - RINGS[i]) / (RINGS[i + 1] - RINGS[i]); j = int(a); g_ = a - j; Y = P[:, 1].reshape(14, 144)
    return float((Y[i, j] * (1 - g_) + Y[i, (j + 1) % 144] * g_) * (1 - f) + (Y[i + 1, j] * (1 - g_) + Y[i + 1, (j + 1) % 144] * g_) * f)
# Evenly spaced, closer together near the plot, so no bare patch opens up.
far = []; taken = {}; k = 0
while len(far) < 7000 and k < 260000:
    k += 1; a = rng.uniform(0, 6.28); q = math.sqrt(rng.uniform(128 ** 2, 688 ** 2)) if k % 4 else rng.uniform(128, 300)
    x, z = EYE[0] * .3 + math.sin(a) * q, math.cos(a) * q
    if max(abs(x), abs(z)) < 126: continue
    room = 7.8 + min(1, (q - 128) / 240) * 3.4; gx_, gz_ = int(x // 16), int(z // 16)
    if any(math.hypot(x - u, z - v) < room for i in (-1, 0, 1) for j in (-1, 0, 1) for u, v in taken.get((gx_ + i, gz_ + j), ())): continue
    if edge(np.array([x]), np.array([z]))[0] < 3: continue
    taken.setdefault((gx_, gz_), []).append((x, z))
    far.append([x, max(H(x, z) if q < 135 else -9, on_hill(x, z) - .3), z, float(rng.uniform(1, 1.7)) * (9.5 if q < 260 else 12.5), int(rng.integers(4)), float(rng.random())])
np.savez_compressed(f"{WORK}/outer.npz", P=P.reshape(14, 144, 3), far=np.array(far))
json.dump(dict(eye=[*EYE.tolist(), H(*EYE)], trees=trees, shrubs=shrubs, rocks=rocks), open(f"{WORK}/layout.json", "w"))
print("eye stands at", round(H(*EYE), 2), "| trees", len(trees), "shrubs", len(shrubs), "stones", len(rocks), "far", len(far))
