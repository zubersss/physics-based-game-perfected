"""The autumn map: 10.24 km a side, grown from a real landscape around the hand-made plot.

White River valley, Vermont (USGS elevation, public domain), at half size, so that hills and side
valleys come twice as often under foot. The hand-made plot sits at the middle; the river through it
is the real one, pulled in to meet it. Everything here is coarse (8 m); src/world/tile.js adds the fine
ground as the player comes near, by the same rules land.py uses for the plot.

Axes are the game's: x right, z toward the first view's onlooker, y up. The river runs toward -z.
"""
import json, math, os
import numpy as np
from scipy import ndimage, sparse
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); RAW = f"{ROOT}/assets/raw"; WORK = f"{RAW}/work"
SIZE, CELL = 10240, 8; N = SIZE // CELL; SQUEEZE = 2.0; M = 13.79 / SQUEEZE
rng = np.random.default_rng(8)
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

# --- the real landscape, turned so that its river runs the way ours does ---
dem = np.load(f"{RAW}/elevation13/whiteriver.npy").astype(np.float64); fl = np.load(f"{RAW}/elevation13/flow.npz"); acc, down = fl["acc"], fl["down"].ravel(); fn = acc.shape[0]
KM = (13.79 * 2 / 1000) ** 2
near = np.argwhere(acc * KM > 60); mid = np.array([555, 545]) / 1200 * fn; start = near[np.argmin(np.hypot(*(near - mid).T))]
c = int(start[0] * fn + start[1]); run = [c]
for _ in range(16): run.append(int(down[run[-1]]))
flow = np.array([run[-1] % fn - run[0] % fn, run[-1] // fn - run[0] // fn], float); flow /= np.linalg.norm(flow)
centre = np.array([run[8] % fn, run[8] // fn], float) * 2 + 1                # column, row in dem samples
want = np.array([.08, -1.]) / math.hypot(.08, 1); ang = math.atan2(flow[1], flow[0]) - math.atan2(want[1], want[0]); ca, sa = math.cos(ang), math.sin(ang)
to_dem = lambda x, z: (centre[0] + (x * ca - z * sa) / M, centre[1] + (x * sa + z * ca) / M)
def to_world(col, row): u, v = (np.asarray(col) - centre[0]) * M, (np.asarray(row) - centre[1]) * M; return u * ca + v * sa, -u * sa + v * ca
soft = ndimage.gaussian_filter(dem, .7); BASE = soft[int(centre[1]), int(centre[0])]
g = (np.arange(N) + .5) * CELL - SIZE / 2; gx, gz = np.meshgrid(g, g); dc, dr = to_dem(gx, gz)
big = (ndimage.map_coordinates(soft, [dr, dc], order=3, mode="nearest") - BASE) / SQUEEZE
wide = np.load(f"{WORK}/wide.npz"); W = wide["height"]; far = np.hypot(gx + 4, gz - 44)
own = ndimage.map_coordinates(W, [(gz + 1200) / 8 - .5, (gx + 1200) / 8 - .5], order=1, mode="nearest"); w = smooth(1050, 560, far)
H = own * w + big * (1 - w)

# --- rivers ---------------------------------------------------------------------
land = np.load(f"{WORK}/land.npz"); home_path, home_half = land["path"][::20], land["width"][::20]            # runs from z = 144 to z = -156
STREAM = 3.2; lines = []; owner = {}
inside = lambda x, z, m=0: (np.abs(x) < SIZE / 2 + m) & (np.abs(z) < SIZE / 2 + m)
ups = np.full(fn * fn, 0, np.int32); big_ = acc.ravel() * KM > STREAM; idx = np.nonzero(big_)[0]; dn = down[idx]; np.add.at(ups, dn[dn >= 0], 1)
heads = [int(i) for i in idx if ups[i] == 0]; heads.sort(key=lambda i: -len(str(i)))
def trail(h):
    out = [h]
    while down[out[-1]] >= 0: out.append(int(down[out[-1]]))
    return out
# The longest way down from a head is one river; each other head runs until it meets a river already drawn.
trails = sorted((trail(h) for h in heads), key=len, reverse=True); order = []
main_at = run[8]; first = max((t for t in trails if main_at in t), key=lambda t: t.index(main_at)); trails.remove(first); trails.insert(0, first)
for t in trails:
    cells = []; joins = None
    for q in t:
        if q in owner: joins = owner[q]; cells.append(q); break
        cells.append(q)
    x, z = to_world(np.array(cells) % fn * 2 + 1, np.array(cells) // fn * 2 + 1); keep = inside(x, z, 60)
    if keep.sum() < 14: continue
    # keep one unbroken run inside the map
    a = np.argmax(keep); b = len(keep) - np.argmax(keep[::-1]); km = acc.ravel()[np.array(cells)[a:b]] * KM; i = len(lines)
    for q in cells[a:b]: owner.setdefault(q, i)
    lines.append(dict(x=np.column_stack([x, z])[a:b], km=km, joins=joins if b == len(keep) and joins is not None else None))
print(len(lines), "rivers and streams")


def resample(P, V, step):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; n = max(2, int(round(s[-1] / step)) + 1); t = np.linspace(0, s[-1], n)
    return np.column_stack([np.interp(t, s, P[:, k]) for k in (0, 1)]), np.interp(t, s, V), t


at_grid = lambda A, x, z, order=1: at_grid(A, np.array([x]), np.array([z]), order)[0] if np.ndim(x) == 0 else ndimage.map_coordinates(A, [(np.asarray(z) + SIZE / 2) / CELL - .5, (np.asarray(x) + SIZE / 2) / CELL - .5], order=order, mode="nearest")
rivers = []
for i, L in enumerate(lines):
    P, km, s = resample(L["x"], L["km"], 8); half = .55 * km ** .30
    if i == 0:                                                  # the home reach is spliced in
        d = np.hypot(P[:, 0], P[:, 1]); mid_i = int(np.argmin(d)); a = mid_i - np.argmax(d[:mid_i][::-1] > 560); b = mid_i + np.argmax(d[mid_i:] > 560)
        up, dn_ = P[:a], P[b:]; hp = home_path; from scipy.interpolate import PchipInterpolator, CubicSpline
        tangent = lambda q, r, m: q + (r - q) * m
        K = np.vstack([up[-30:], tangent(hp[0], hp[6], -9)[None], hp, tangent(hp[-1], hp[-7], -9)[None], dn_[:30]]); t = np.r_[0, np.cumsum(np.hypot(*np.diff(K, axis=0).T) ** .5)]
        T = np.interp(np.arange(0, len(K) - 1, .125), np.arange(len(K)), t); C = CubicSpline(t, K)(T)
        P = np.vstack([up[:-30], C, dn_[30:]]); kmid = float(km[mid_i]); km_ = np.interp(np.arange(len(P)), [0, len(up), len(P) - len(dn_), len(P)], [km[0], km[max(a - 1, 0)], km[min(b, len(km) - 1)], km[-1]]); P, km, s = resample(P, km_, 4)
        half = .55 * km ** .30; nh = cKDTree(hp); dh, ih = nh.query(P); k = smooth(420, 20, dh); half = half * (1 - k) + home_half[ih] * k
    else: P, km, s = resample(P, km, 4); half = .55 * km ** .30
    # Take out the grid's stair steps, then let it wander where the ground is flat.
    keep_home = smooth(30, 160, np.maximum(np.abs(P[:, 0]) - 128, np.abs(P[:, 1]) - 140)) if i == 0 else np.ones(len(P)); Q = np.column_stack([ndimage.gaussian_filter1d(P[:, k], 7, mode="nearest") for k in (0, 1)]); Q[0], Q[-1] = P[0], P[-1]
    t = np.gradient(Q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9; nrm = np.column_stack([-t[:, 1], t[:, 0]])
    wob = ndimage.gaussian_filter1d(rng.normal(size=len(Q)), 5, mode="nearest"); wob += 1.6 * ndimage.gaussian_filter1d(rng.normal(size=len(Q)), 11, mode="nearest"); wob /= wob.std() + 1e-9
    y = at_grid(H, Q[:, 0], Q[:, 1]); flat = smooth(.05, .008, np.abs(ndimage.gaussian_filter1d(np.gradient(y, 4), 12))); ends = smooth(0, 12, np.minimum(np.arange(len(Q)), np.arange(len(Q))[::-1]))
    Q = Q + nrm * (wob * (1.5 + 7 * flat) * ends)[:, None]; P = P * (1 - keep_home)[:, None] + Q * keep_home[:, None]
    P, half, s = resample(P, half, 4)
    if L["joins"] is not None: P[-1] = rivers[L["joins"]]["P"][np.argmin(np.hypot(*(rivers[L["joins"]]["P"] - P[-1]).T))]
    rivers.append(dict(P=P, half=half, s=s, joins=L["joins"]))
# Water lies level in pools and drops between them over short falls, so each pool is a true mirror.
for i, r in enumerate(rivers):
    P, s = r["P"], r["s"]; y = ndimage.gaussian_filter1d(at_grid(H, P[:, 0], P[:, 1]), 5, mode="nearest"); y = np.minimum.accumulate(y) - .9
    if i == 0:
        hm = np.nonzero((np.abs(P[:, 0]) < 200) & (np.abs(P[:, 1]) < 235))[0]; y[:hm[0]] = np.maximum(y[:hm[0]], .02); y[hm[0]:hm[-1] + 1] = 0; y[hm[-1]:] = np.minimum(y[hm[-1]:], 0)
        k = np.maximum(np.arange(len(y)) - hm[-1], 0); y = np.where(k > 0, np.minimum(y, -.0035 * 4 * np.minimum(k, 120)), y); k = np.maximum(hm[0] - np.arange(len(y)), 0); y = np.where(k > 0, np.maximum(y, .0035 * 4 * np.minimum(k, 120)), y); y = np.minimum.accumulate(y)
    if r["joins"] is not None:
        o = rivers[r["joins"]]; end = o["level"][np.argmin(np.hypot(*(o["P"] - P[-1]).T))]; y = np.maximum(y, end); y[-3:] = end; y = np.minimum.accumulate(y)
    lev = np.empty(len(y)); here = y[0]; j = 0; r["falls"] = []
    while j < len(y):
        lev[j] = here; drop = here - y[j]
        step = .5 + 1.1 * float(rng.random()) + .9 * smooth(.01, .06, (y[max(j - 12, 0)] - y[min(j + 12, len(y) - 1)]) / 96)
        fixed = i == 0 and hm[0] - 2 <= j <= hm[-1]
        if (drop > step and not fixed) or (j == len(y) - 3 and drop > .05):
            new = y[j] if drop < 2.6 else here - 2.2; n = int(np.clip((here - new) * .9, 1, 4)); r["falls"].append((j, n, float(here - new)))
            for k in range(1, n + 1):
                if j + k < len(y): lev[j + k] = here + (new - here) * k / n
            j += n; here = new
        j += 1
    if i == 0: lev[hm[0]:] = np.minimum(lev[hm[0]:], 0); a = lev[hm[0] - 4]; lev[hm[0] - 3:hm[0]] = a * np.array([.75, .5, .25]); r["falls"].append((hm[0] - 4, 4, float(a)))      # one fall just above the home reach, then level
    r["level"] = np.minimum.accumulate(lev)
k = np.nonzero((np.abs(rivers[0]["P"][:, 0]) < 200) & (np.abs(rivers[0]["P"][:, 1]) < 230))[0]; assert np.abs(rivers[0]["level"][k]).max() < 1e-6, "the home reach must lie level"
print("falls", sum(len(r["falls"]) for r in rivers), "| river length", round(sum(r["s"][-1] for r in rivers) / 1000, 1), "km | main drop", round(rivers[0]["level"][0] - rivers[0]["level"][-1], 1))

# --- valleys cut to fit their water ---------------------------------------------
for r in rivers[::-1]:
    t = cKDTree(r["P"]); d, k = t.query(np.column_stack([gx.ravel(), gz.ravel()]), distance_upper_bound=260); d = d.reshape(N, N); ok = np.isfinite(d); k = np.where(ok, k.reshape(N, N), 0)
    lv, hf = np.maximum(ndimage.gaussian_filter1d(r["level"], 14, mode="nearest"), r["level"] - .4)[k], r["half"][k]; e = np.where(ok, np.maximum(d - hf, 0), 1e4); at_home = smooth(210, 130, np.maximum(np.abs(gx), np.abs(gz)))
    cap = lv + 1.15 + .035 * e + .0032 * np.maximum(e - 14, 0) ** 2; floor = np.where(e < 45, lv + .75 + .012 * np.minimum(e, 45), -1e4)
    H = np.where(ok, np.maximum(np.minimum(H, cap), floor) * (1 - at_home) + H * at_home, H)
soften = ndimage.gaussian_filter(H, .8); k = smooth(150, 260, far); H = H * (1 - k) + soften * k

# --- hamlets ---------------------------------------------------------------------
slope = np.hypot(*np.gradient(ndimage.gaussian_filter(H, 1.2), CELL)); allP = np.vstack([r["P"] for r in rivers]); allW = np.concatenate([r["half"] for r in rivers]); allL = np.concatenate([r["level"] for r in rivers]); rt = cKDTree(allP)
rd = rt.query(np.column_stack([gx.ravel(), gz.ravel()]))[0].reshape(N, N)
flat = ndimage.uniform_filter(slope, 9); score = -flat * 22 - np.abs(rd - 62) / 60 + .6 * rng.random((N, N)); score[(rd < 44) | (rd > 260) | (np.maximum(np.abs(gx), np.abs(gz)) > SIZE / 2 - 420) | (np.hypot(gx, gz) < 1150)] = -99
NAMES = ["Hazelford", "Amberwick", "Lowbridge", "Thornmere", "Ashcombe", "Millrace", "Oxenholt", "Fernditch", "Goldenbeck", "Wrenfall", "Hollin", "Cressbrook"]
hamlets = [dict(name="Magus Green", x=-39., z=-22., home=True)]
while len(hamlets) < 11:
    j = np.unravel_index(np.argmax(score), score.shape)
    if score[j] < -4: break
    x, z = gx[j], gz[j]; hamlets.append(dict(name=NAMES[len(hamlets) - 1], x=float(x), z=float(z))); score[np.hypot(gx - x, gz - z) < 1750] = -99
SIZES = [(7.6, 5.0), (5.6, 4.6), (9.4, 5.4), (6.4, 4.8), (6.8, 4.8)]; houses = []; props = []; heroes = []; fires = []
BARREL, BUCKET, TRAY, BASKET, CRATE, LADDER, LANTERN, WHEEL, STOOL, TABLE, STUMP, AXE, BROOM, JUG, FIRE, LOG = range(16)
for q in hamlets[1:]:
    q["y"] = float(at_grid(H, q["x"], q["z"])); k = smooth(62, 27, np.hypot(gx - q["x"], gz - q["z"])); H = H * (1 - k) + q["y"] * k
    q["first"] = len(houses); n = int(rng.integers(4, 7)); a0 = rng.uniform(0, 6.28); plans = rng.permutation([0, 1, 2, 3, 4, 0, 4])[:n]
    for m in range(n):
        a = a0 + (m + rng.uniform(-.18, .18)) * 2 * math.pi / n; R = rng.uniform(16.5, 21.5); p = int(plans[m]); x, z = q["x"] + math.cos(a) * R, q["z"] + math.sin(a) * R
        face = math.atan2(q["x"] - x, q["z"] - z) + rng.uniform(-.22, .22); houses.append(dict(plan=p, x=x, z=z, y=q["y"] - .10, yaw=face, hamlet=q["name"]))
        def put(u, v, kind, turn=0, scale=1., lift=0., lean=0.):
            v = v + SIZES[p][1] / 2; props.append(dict(kind=kind, x=x + u * math.cos(face) + v * math.sin(face), z=z - u * math.sin(face) + v * math.cos(face), y=q["y"] + lift, yaw=face + math.radians(turn), scale=scale, lean=math.radians(lean)))
        side = SIZES[p][0] / 2
        for kit in rng.permutation(7)[:3]:
            u = (side - .9) * (1 if kit % 2 else -1)
            if kit == 0: put(u, .55, BARREL); put(u * .72, .5, BARREL, 40, .9)
            if kit == 1: put(u, .5, CRATE, 90); put(u, .5, BASKET, 10, 1.4, .46)
            if kit == 2: put(u, .7, TABLE, 4); put(u, .7, JUG, 60, 1.1, .8); put(u * .8, 1.5, STOOL, 30)
            if kit == 3: put(side - .3, .38, LADDER, 0, 1.75, 0, 14)
            if kit == 4: put(u, 1.6, WHEEL, 200, 1.05); put(u * .9, 2.4, STOOL, 10)
            if kit == 5: put(u, 2.0, STUMP, 0, .62); put(u, 2.0, AXE, 30, 1.25, .28, 24); put(u * 1.35, 2.5, LOG, 65, .42); put(u * 1.45, 1.8, LOG, 80, .38)
            if kit == 6: put(u, .6, BUCKET, 25); put(u * .8, .45, BROOM, 0, 1.05, 0, 9)
    a = rng.uniform(0, 6.28); q["tree"] = [q["x"] + 4.2 * math.cos(a), q["z"] + 4.2 * math.sin(a)]; q["fire"] = [q["x"] - 3.6 * math.cos(a), q["z"] - 3.6 * math.sin(a)]; q["count"] = n
    fx, fz = q["fire"]; props += [dict(kind=FIRE, x=fx, z=fz, y=q["y"], yaw=0., scale=1., lean=0.), dict(kind=STUMP, x=fx + 1.6, z=fz + .4, y=q["y"], yaw=1., scale=.55, lean=0.), dict(kind=LOG, x=fx - .4, z=fz + 1.8, y=q["y"], yaw=.2, scale=.5, lean=0.)]
# --- a walled city and market towns, on wide level ground within a walk of a river -----------------
from settle import Town, FACE, TOWERS
luck = np.random.default_rng(21); hs = ndimage.gaussian_filter(H, 1.2)
def site(room, wet, near_, far_, others):
    """The levellest ground of that size: `wet` from a river at least, so far from home and from the others."""
    k = int(room / CELL); disc = np.hypot(*np.mgrid[-k:k + 1, -k:k + 1]) <= k; mean = ndimage.uniform_filter(hs, 2 * k + 1); rough_ = np.sqrt(np.maximum(ndimage.uniform_filter(hs * hs, 2 * k + 1) - mean * mean, 0)); hd_ = np.min([np.hypot(gx - q["x"], gz - q["z"]) for q in hamlets], 0); d0 = np.hypot(gx, gz)
    v = -rough_ - .004 * np.abs(rd - wet * 1.25) - .0009 * d0; v[(rd < wet) | (d0 < near_) | (d0 > far_) | (hd_ < others) | (np.maximum(np.abs(gx), np.abs(gz)) > SIZE / 2 - 500)] = -99; j = np.unravel_index(np.argmax(v), v.shape); print("  site", round(float(gx[j])), round(float(gz[j])), "rough", round(float(rough_[j]), 2), "river", round(float(rd[j]))); return float(gx[j]), float(gz[j]), float(mean[j])
towns = []
for name, kind, room, wet, near_, far_, others in (("Aldermoor", "city", 112, 128, 1000, 2600, 700), ("Cressbrook", "town", 66, 78, 700, 1900, 600), ("Hollinford", "town", 66, 78, 1500, 3600, 700), ("Eldergate", "town", 66, 78, 1500, 4600, 700)):
    x, z, y = site(room, wet, near_, far_, others); q = dict(name=name, x=x, z=z, y=y, kind=kind, room=room); hamlets.append(q); towns.append(q)
    k = smooth(room * 1.9, room, np.hypot(gx - x, gz - z)) * smooth(16, 60, rd); H = H * (1 - k) + y * k
print("hamlets", [(q["name"], round(q["x"]), round(q["z"])) for q in hamlets])

# --- ways between them ------------------------------------------------------------
half_n = N // 2; Hc = H.reshape(half_n, 2, half_n, 2).mean((1, 3)); sl = np.hypot(*np.gradient(ndimage.gaussian_filter(Hc, 1), 16)); qx = (np.arange(half_n) + .5) * 16 - SIZE / 2; qX, qZ = np.meshgrid(qx, qx); rdc, rkc = rt.query(np.column_stack([qX.ravel(), qZ.ravel()])); wet = np.maximum(0, 22 - rdc.reshape(half_n, half_n)) / 22
cost = 1 + (sl * 9) ** 2 + 9 * wet * (.4 + allW[rkc].reshape(half_n, half_n)) + .8 * rng.random((half_n, half_n)); homebox = (np.abs(qX) < 116) & (np.abs(qZ) < 116); cost[homebox] = 400
n_ = half_n * half_n; id_ = np.arange(n_).reshape(half_n, half_n); I, J, V = [], [], []
for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
    a = id_[:half_n - dy, max(0, -dx):half_n - max(0, dx)].ravel(); b = id_[dy:, max(0, dx):half_n + min(0, dx)].ravel(); climb = np.abs(Hc.ravel()[a] - Hc.ravel()[b]) / 16; v = (cost.ravel()[a] + cost.ravel()[b]) / 2 * math.hypot(dx, dy) * (1 + 60 * climb ** 2); I += [a, b]; J += [b, a]; V += [v, v]
G = sparse.csr_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), (n_, n_)); cell_of = lambda x, z: int(np.clip((z + SIZE / 2) // 16, 0, half_n - 1)) * half_n + int(np.clip((x + SIZE / 2) // 16, 0, half_n - 1))
GATES = [(-1, 134, (-1, 74)), (-73, -134, (-70, -124)), (-134, -9, (-124, -10))]; homeG = [cell_of(a, b) for a, b, _ in GATES]
nodes = [cell_of(q["x"], q["z"]) for q in hamlets]; D, prev = dijkstra(G, indices=nodes[1:] + homeG, return_predecessors=True)
m = len(nodes) - 1; full = np.zeros((m + 1, m + 1)); full[1:, 1:] = D[:m][:, nodes[1:]]; gate = D[m:][:, nodes[1:]]; full[0, 1:] = gate.min(0); full[1:, 0] = full[0, 1:]
joined = {0}; links = []
while len(joined) <= m:
    a, b = min(((a, b) for a in joined for b in range(m + 1) if b not in joined), key=lambda p: full[p]); joined.add(b); links.append((a, b))
extra = sorted(((full[a, b], a, b) for a in range(m + 1) for b in range(a + 1, m + 1) if (a, b) not in links and (b, a) not in links))[:4]; links += [(a, b) for _, a, b in extra]
ways = []; bridges = []
for a, b in links:
    if b == 0: a, b = b, a
    src = m + int(np.argmin(gate[:, b - 1])) if a == 0 else a - 1; t = nodes[b]; cells = [t]
    while prev[src, cells[-1]] >= 0: cells.append(int(prev[src, cells[-1]]))
    cells = np.array(cells[::-1]); P = np.column_stack([(cells % half_n + .5) * 16 - SIZE / 2, (cells // half_n + .5) * 16 - SIZE / 2]); P[-1] = [hamlets[b]["x"], hamlets[b]["z"]]
    if a == 0: P = np.vstack([GATES[src - m][2], P])
    else: P[0] = [hamlets[a]["x"], hamlets[a]["z"]]
    P, _, _ = resample(P, np.zeros(len(P)), 4); ends = P[0].copy(), P[-1].copy(); P = np.column_stack([ndimage.gaussian_filter1d(P[:, k], 5, mode="nearest") for k in (0, 1)]); P[0], P[-1] = ends; ways.append(P)
# Towns are laid out once it is known from where the ways come in; each way then runs through its gate.
def ending(w_, q): return 0 if np.hypot(*(w_[0] - [q["x"], q["z"]])) < 6 else -1 if np.hypot(*(w_[-1] - [q["x"], q["z"]])) < 6 else None
for q in towns:
    c_ = np.array([q["x"], q["z"]]); far_out = q["room"] + 26; coming = []
    for i, w_ in enumerate(ways):
        e = ending(w_, q)
        if e is None: continue
        P = w_ if e == 0 else w_[::-1]; j = int(np.argmax(np.hypot(*(P - c_).T) > far_out)); v = P[j] - c_; coming.append((i, e, j, math.atan2(v[0], v[1])))
    t = Town(q, q["kind"], [a for *_, a in coming], luck); q["first"] = len(houses); houses += t.houses; props += t.props
    for i, e, j, a in coming:
        P = ways[i] if e == 0 else ways[i][::-1]; g_ = min(t.gates, key=lambda g: abs((g[2] - a + math.pi) % (2 * math.pi) - math.pi)); o = np.array([math.sin(g_[2]), math.cos(g_[2])]); G0 = np.array(g_[:2]); K = np.vstack([[G0 - o * 4, G0, G0 + o * 9], P[j:]])
        n = 3 + max(1, int(np.hypot(*(P[j] - K[2])) / 4)); K = np.vstack([K[:3], [K[2] + (P[j] - K[2]) * f for f in np.linspace(0, 1, n - 1)[1:-1]], P[j:]]); S = np.column_stack([ndimage.gaussian_filter1d(K[:, k], 2.2, mode="nearest") for k in (0, 1)]); b = smooth(1, 6, np.arange(len(K)))[:, None] * smooth(60, 30, np.arange(len(K)))[:, None]; K = K * (1 - b) + S * b; K, _, _ = resample(K, np.zeros(len(K)), 4); ways[i] = K if e == 0 else K[::-1]
    for i, w_ in enumerate(ways):                                 # a way that only passes by keeps outside
        d = np.hypot(*(w_ - c_).T); near_ = (d < q["r"] + 9) & np.array([min(np.hypot(*(p - g[:2])) for g in t.gates) > 9 for p in w_])
        if near_.any(): w_[near_] = c_ + (w_[near_] - c_) / np.maximum(d[near_], 1)[:, None] * (q["r"] + 9); print("  way", i, "goes round", q["name"], int(near_.sum()))
    print(q["name"], q["kind"], len(t.houses), "buildings", len(t.props), "things", len(coming), "ways in", len(t.gates), "gates")
# Where a way crosses water it goes straight over: a bridge on wider water, stones in a shallow stream.
for w_ in ways:
    d, k = rt.query(w_); j = 0
    while j < len(w_):
        if d[j] < 3.2 + allW[k[j]]:
            e = j
            while e + 1 < len(w_) and d[e + 1] < 6 + allW[k[e + 1]]: e += 1
            mid_ = j + int(np.argmin(d[j:e + 1])); c_ = allP[k[mid_]]; q = allP[min(k[mid_] + 2, len(allP) - 1)] - allP[max(k[mid_] - 2, 0)]; q /= np.linalg.norm(q) + 1e-9; over = np.array([-q[1], q[0]])
            if over @ (w_[min(e + 3, len(w_) - 1)] - w_[max(j - 3, 0)]) < 0: over = -over
            if not any(np.hypot(b_["x"] - c_[0], b_["z"] - c_[1]) < 14 for b_ in bridges) and max(abs(c_)) > 170:
                bridges.append(dict(plan=5, x=float(c_[0]), z=float(c_[1]), y=float(allL[k[mid_]] + 1.0), yaw=math.atan2(over[0], over[1])))
            for i in range(max(j - 4, 0), min(e + 5, len(w_))): f = smooth(5, 1.2, abs(i - mid_)); w_[i] = w_[i] * (1 - f) + (c_ + over * (i - mid_) * 4) * f
            j = e + 1
        j += 1
# The deck spans six metres, so the water is pinched to fit under it, and kept level there.
for b in bridges:
    for r in rivers: d = np.hypot(r["P"][:, 0] - b["x"], r["P"][:, 1] - b["z"]); f = smooth(26, 6, d); r["half"] = r["half"] * (1 - f) + np.minimum(r["half"], 2.0) * f
print("ways", len(ways), round(sum(np.hypot(*np.diff(w_, axis=0).T).sum() for w_ in ways) / 1000, 1), "km | bridges", len(bridges))

# --- cliffs on the steepest ground -------------------------------------------------
Hs = ndimage.gaussian_filter(H, 1.5); dz_, dx_ = np.gradient(Hs, CELL); steep = np.hypot(dx_, dz_); wayP = np.vstack(ways); wd = cKDTree(wayP).query(np.column_stack([gx.ravel(), gz.ravel()]))[0].reshape(N, N); rd2 = cKDTree(allP).query(np.column_stack([gx.ravel(), gz.ravel()]))[0].reshape(N, N)
sc = steep + .10 * rng.random((N, N)) + .22 * smooth(420, 60, np.minimum(wd, rd2)); town_d = np.min([np.hypot(gx - q["x"], gz - q["z"]) - q["r"] for q in towns], 0); sc[(town_d < 60) | (wd < 24) | (rd2 < 20) | (np.maximum(np.abs(gx), np.abs(gz)) > SIZE / 2 - 60) | (np.hypot(gx, gz) < 300)] = 0; cliffs = []
while len(cliffs) < 150:
    j = np.unravel_index(np.argmax(sc), sc.shape)
    if sc[j] < .34: break
    x, z = float(gx[j]), float(gz[j]); yaw = math.atan2(-dx_[j], -dz_[j]); s_ = float(rng.uniform(1.7, 3.0)); cliffs.append(dict(kind=0, x=x, z=z, y=float(Hs[j]) - 3.3 * s_ * .55 - 1.2, yaw=yaw, scale=s_))
    for side in (-1, 1):
        if rng.random() < .7: u = side * rng.uniform(9, 13) * s_ * .62; X, Z = x + u * math.cos(yaw), z - u * math.sin(yaw); y = float(at_grid(Hs, X, Z)); k_ = int(rng.random() < .55); t_ = s_ * rng.uniform(.55, .8); cliffs.append(dict(kind=k_, x=X, z=Z, y=y - (1.4 if k_ else 2.2) * t_ - .6, yaw=yaw + rng.uniform(-.3, .3), scale=float(t_)))
    sc[np.hypot(gx - x, gz - z) < rng.uniform(95, 330)] = 0
print("cliffs", len(cliffs), "| steepest", round(float(steep.max()), 2))

# --- woods, meadows and the colour of groves -----------------------------------------
rough = wide["rough"]
def noise(size, seed): return ndimage.map_coordinates(rough, [gz / size + 97.3 * seed + 40000 % 768, gx / size + 61.7 * seed], order=1, mode="wrap")
blot = ndimage.gaussian_filter(rng.normal(size=(N, N)), 9); blot /= blot.std(); blot2 = ndimage.gaussian_filter(rng.normal(size=(N, N)), 22); blot2 /= blot2.std(); blot3 = ndimage.gaussian_filter(rng.normal(size=(N, N)), 14); blot3 /= blot3.std()
wood = .74 + .20 * blot2 + .16 * blot + .10 * smooth(.04, .25, slope); hd = np.min([np.hypot(gx - q["x"], gz - q["z"]) - max(q.get("r", 0) - 22, 0) for q in hamlets], 0)
wood = np.clip(wood, 0, .95) * (1 - .8 * smooth(110, 40, hd)) * (1 - .35 * smooth(40, 12, np.minimum(wd, rd2))); wood[wood < .22] *= .4
near_home = smooth(700, 420, far); wood = wood * (1 - near_home) + np.maximum(wood, .86) * near_home
crag = smooth(.42, .72, steep); meadow = np.clip(.5 + .3 * blot, 0, 1); red = np.clip(.5 + .30 * blot3 + .12 * blot, 0, 1); green = np.clip(.5 + .3 * blot2 - .1 * blot3 + smooth(90, 260, H) * .25, 0, 1)
cover = np.dstack([wood, meadow, red, np.clip(crag, 0, 1)]); cover = cover.reshape(half_n, 2, half_n, 2, 4).mean((1, 3))

LO, HI = float(H.min()), float(H.max()); print("ground from", round(LO, 1), "to", round(HI, 1))
np.savez_compressed(f"{WORK}/world.npz", height=H.astype(np.float32), cover=cover.astype(np.float32), **{f"r{i}": np.column_stack([r["P"], r["half"], r["level"]]).astype(np.float32) for i, r in enumerate(rivers)}, **{f"w{i}": w_.astype(np.float32) for i, w_ in enumerate(ways)})
json.dump(dict(size=SIZE, rivers=len(rivers), ways=len(ways), hamlets=hamlets, houses=houses, props=props, bridges=bridges, cliffs=cliffs), open(f"{WORK}/world.json", "w"))
