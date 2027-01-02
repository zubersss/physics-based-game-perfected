"""The three mountains, and the fine net they are kept on. Crow's Tooth and White Watch follow the kingdom picture (sharp ridges running out from a top, snow between them) and the words of the plan; Split Crown follows its own picture, see split_crown.py."""
import os
import numpy as np
from plan import PLAN, UNIT, SIZE, N, CELL, ROOT, wx, wz, line
from ground import noise, fbm, ridged, blur, smooth, take, along, tread, tiers, openness, way as footpath
import split_crown as crown, portrait, firs, dress

FINE = 1.5625; EDGE = SIZE / 2; GRID = dict(edge=EDGE, n=int(SIZE / FINE) + 1, cell=FINE)
PICTURE = os.path.join(ROOT, 'assets/kingdom/03_Split_Crown.jpg')


def rounded(land, x, z):
    """The coarse land between its points, just as the game rounds it (Atlas.coarse)."""
    u, v = np.clip((x + SIZE / 2) / CELL - 0.5, 1, N - 2.001), np.clip((z + SIZE / 2) / CELL - 0.5, 1, N - 2.001); i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
    f = lambda p, q, r, s, t: q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p))); row = lambda k: f(land[k, i - 1], land[k, i], land[k, i + 1], land[k, i + 2], a); return f(row(j - 1), row(j), row(j + 1), row(j + 2), b)


def body(E, S, radii, ridges, seed, wide=105, dome=60, rough=46):
    """Sharp ridges with their heights, each falling away hollow on both sides, on a low broad foot. Gives the heights, and how far out each place is."""
    rho = np.hypot(E / radii[0], S / radii[1]) + 0.07 * fbm(E, S, 260, 2, seed + 41); x, z = E + 30 * noise(E, S, 170, seed + 51) + 11 * noise(E, S, 52, seed + 52) + 3 * noise(E, S, 17, seed + 55), S + 30 * noise(E, S, 170, seed + 53) + 11 * noise(E, S, 52, seed + 54) + 3 * noise(E, S, 17, seed + 56); L = wide * (1 + 0.28 * noise(E, S, 210, seed + 61)); rise = np.zeros(E.shape); near = np.full(E.shape, 1e9)
    for r in ridges: q, h, _ = along(x, z, r); rise += (h * np.exp(-(q / L) ** 0.92)) ** 5; near = np.minimum(near, q)
    h = rise ** 0.2; foot = dome * np.clip(1 - rho, 0, 1) ** 1.3; h = (h ** 3 + foot ** 3) ** (1 / 3); cut = ridged(x + 40 * noise(E, S, 90, seed + 8), z, 105, 4, seed + 7) - 0.55      # lesser ribs and gullies between the ridges
    return (h + cut * rough * smooth(4, 60, near) * np.clip(h / 70, 0, 1)) * smooth(1.03, 0.72, rho), rho, np.clip(h / 120, 0, 1)


def block(E, S, at, half, turn, steps, lean=0.0, seed=0):
    """An upright block of rock: its top at `at`, half as wide and deep as `half`, and heights by how far out of its middle one is."""
    a = np.radians(turn); u, v = (E - at[0]) * np.cos(a) + (S - at[1]) * np.sin(a), -(E - at[0]) * np.sin(a) + (S - at[1]) * np.cos(a); w = np.arctan2(v, u); rib = 1 + 0.10 * np.abs(((w * 9 / np.pi + 0.35 * noise(E, S, 15, seed)) % 1) * 2 - 1) - 0.05; q = np.hypot(u / half[0], v / half[1]) * (1 + lean * np.cos(w)) * rib + 0.05 * noise(E, S, 11, seed + 1); return np.interp(q, *zip(*steps, (steps[-1][0] + 3, steps[-1][1] - 400))), q


def crows_tooth(E, S):
    R = [[(-15, 6, 152), (20, -10, 158), (55, -36, 157), (90, -57, 161), (150, -92, 132), (300, -140, 78), (520, -170, 26)], [(-15, 6, 152), (-70, -18, 138), (-150, -60, 108), (-330, -95, 58), (-590, -60, 14)], [(0, 10, 150), (36, 66, 128), (84, 128, 134), (128, 190, 84), (190, 310, 22)], [(-70, -18, 138), (-112, -140, 92), (-170, -290, 24)], [(55, -36, 157), (44, -150, 96), (10, -330, 20)], [(84, 128, 134), (190, 120, 92), (360, 170, 30)], [(-150, -60, 108), (-210, 40, 74), (-330, 130, 30)]]
    h, rho, t = body(E, S, (93 * UNIT, 54 * UNIT), R, 100, 112, 62); h = tiers(h, E, S, [(146, 128), (112, 92), (74, 60)], 0.8 * smooth(0.3, 0.6, t) * smooth(-0.3, 0.25, fbm(E, S, 130, 2, 177)))
    bowl = np.hypot((E + 250) / 1.5, S - 158); h = np.minimum(h, np.where(bowl < 130, 34 + 0.9 * np.maximum(bowl - 26, 0), 1e9)); q = along(E, S, [(-20, 20, 128), (-88, 72, 84), (-200, 134, 38), (-274, 169, 33), (-394, 266, 8)]); h = h + np.minimum(q[1] + 0.75 * q[0] - h, 0) * np.exp(-(q[0] / 50) ** 2)
    flat = np.hypot(E - 90, S + 57); h = h + (161 - h) * np.exp(-np.maximum(flat / 7 - 0.8, 0) ** 2)         # the ledge to cast from
    big, _ = block(E, S, (0, 0), (27, 19), -24, [(0, 215), (0.10, 213), (0.24, 208), (0.34, 196), (0.5, 190), (0.62, 178), (0.8, 171), (0.95, 158), (1.2, 148), (2, 90)], -0.22, 5); small, _ = block(E, S, (19, -7), (13, 10), -10, [(0, 192), (0.3, 188), (0.6, 176), (1, 160), (2, 110)], 0.1, 6); third, _ = block(E, S, (-20, 12), (10, 8), 20, [(0, 181), (0.4, 177), (0.8, 163), (1.3, 146), (2, 110)], 0, 7); return np.maximum.reduce([h, big, small, third]), rho


def white_watch(E, S):
    R = [[(-560, -40, 22), (-420, -44, 50), (-300, -30, 88), (-205, -14, 108), (-150, -30, 124), (-97, -32, 131), (-45, -14, 130), (0, 0, 140), (34, 6, 134), (70, 2, 122), (110, -6, 136), (150, -4, 130), (215, -20, 102), (320, -36, 70), (520, -30, 18)], [(-205, -14, 108), (-240, 90, 62), (-270, 210, 18)], [(-45, -14, 130), (-60, 80, 86), (-30, 200, 24)], [(0, 0, 140), (-20, -110, 74), (-30, -240, 16)], [(150, -4, 130), (176, -110, 62), (190, -230, 14)], [(150, -4, 130), (185, 60, 88), (210, 190, 22)], [(-205, -14, 108), (-190, -130, 58), (-200, -250, 14)]]
    h, rho, t = body(E, S, (76 * UNIT, 40 * UNIT), R, 300, 92, 48); h = tiers(h, E, S, [(118, 100), (84, 70)], 0.75 * smooth(0.3, 0.6, t) * smooth(-0.3, 0.25, fbm(E, S, 120, 2, 377)))
    hole = np.hypot((E - 92) / 1.2, S - 60); h = np.minimum(h, np.where(hole < 90, 76 + 2.0 * np.maximum(hole - 21, 0), 1e9)); q = along(E, S, [(92, 60, 76), (150, 92, 62), (241, 129, 30), (378, 137, 2)]); h = h + np.minimum(q[1] + 0.9 * np.maximum(q[0] - 9, 0) - h, 0) * np.exp(-(q[0] / 46) ** 2)
    flat = np.hypot(E + 96.5, S + 32); h = h + (131 - h) * np.exp(-np.maximum(flat / 7 - 0.8, 0) ** 2); top, _ = block(E, S, (0, 0), (25, 17), 12, [(0, 174), (0.14, 172), (0.32, 168), (0.42, 158), (0.62, 153), (0.75, 142), (1, 136), (1.4, 120), (2, 90)], -0.15, 15); second, _ = block(E, S, (104, 2), (17, 12), -14, [(0, 154), (0.3, 150), (0.6, 140), (1, 130), (2, 90)], 0.1, 16); return np.maximum.reduce([h, top, second]), rho


PEAKS = {p['id']: p for p in PLAN['mountains']['peaks']}


def raise_one(name, land, say=print):
    """One mountain on the fine net: where its corner is, and its heights. Its rim is the coarse land itself."""
    p = PEAKS[name]; cx, cz = float(wx(p['summit'][0])), float(wz(p['summit'][1])); rx, rz = p['radii'][0] * UNIT * 1.14 + 34, p['radii'][1] * UNIT * 1.14 + 34; i0, j0 = int((cx - rx + EDGE) / FINE), int((cz - rz + EDGE) / FINE); w, h = int(2 * rx / FINE), int(2 * rz / FINE); h = min(h, int((SIZE - 24) / FINE) - j0)
    x = (i0 + np.arange(w * 2) / 2) * FINE - EDGE; z = (j0 + np.arange(h * 2) / 2) * FINE - EDGE; E, S = np.meshgrid(x - cx, z - cz)
    if name == 'split_crown':
        from PIL import Image
        rel, mine, rho, rock = crown.mountain(E, S, np.array(Image.open(PICTURE).convert('RGB')))
    else: rel, rho = (crows_tooth if name == 'crows_tooth' else white_watch)(E, S); mine = np.zeros(E.shape, bool); rock = np.zeros(E.shape)
    # bare rock: what the picture shows, and elsewhere whatever is too steep for snow to lie on, with ledges that hold some
    gz, gx = np.gradient(rel, FINE / 2); own = smooth(0.95, 1.45, np.hypot(gx, gz) + 0.5 * noise(E, S, 7, 91) + 0.35 * noise(E * 0.4, rel, 5, 92)); steep = np.hypot(gx, gz) + 0.5 * noise(E, S, 7, 91); rock = np.where(rock < 0, smooth(0.5, 0.95, steep), np.where(mine, np.maximum(rock, own * 0.75), own)); rock = (rock[::2, ::2] * 2 + np.roll(rock, 1, 0)[::2, ::2] + np.roll(rock, 1, 1)[::2, ::2]) / 4
    rel = np.maximum(rel, 0) * smooth(1.05, 0.97, rho); k = np.array([1, 4, 6, 4, 1]) / 16; q = np.pad(rel, 2, mode='edge'); q = sum(q[n:q.shape[0] - 4 + n] * k[n] for n in range(5)); rel = sum(q[:, n:q.shape[1] - 4 + n] * k[n] for n in range(5))[::2, ::2]; rho = rho[::2, ::2]
    X, Z = np.meshgrid(x[::2], z[::2]); foot = rounded(land, X, Z); mid = float(rounded(land, np.array([[cx]]), np.array([[cz]]))[0, 0]); return dict(name=name, i=i0, j=j0, H=foot + (mid - foot) * smooth(0.98, 0.55, rho) + rel, X=X, Z=Z, cx=cx, cz=cz, rho=rho, rock=rock)


def lower(land, p, X, Z):
    """The coarse land under a mountain: the mean of it, so that from afar it is the same mountain."""
    x0, z0 = p['X'][0, 0], p['Z'][0, 0]; h, w = p['H'].shape; m = (X > x0 + 14) & (X < x0 + w * FINE - 16) & (Z > z0 + 14) & (Z < z0 + h * FINE - 16); s = 0; n = 0
    for a in (-3, -1, 1, 3):
        for b in (-3, -1, 1, 3): s = s + take(p['H'], (X[m] + a - x0) / FINE, (Z[m] + b - z0) / FINE); n += 1
    land = land.copy(); land[m] = s / n; return land


def rim(land, p):
    """Ties the edge of a mountain's net to the coarse land, so there is no step."""
    h, w = p['H'].shape; j, i = np.mgrid[0:h, 0:w]; d = np.minimum.reduce([i, j, w - 1 - i, h - 1 - j]) * FINE; k = smooth(8, 22, d); m = k < 1; p['H'][m] += (rounded(land, p['X'][m], p['Z'][m]) - p['H'][m]) * (1 - k[m])


def on_any(patches, X, Z): m = np.zeros(X.shape, bool); [m.__ior__((X > p['X'][0, 0]) & (X < p['X'][0, -1]) & (Z > p['Z'][0, 0]) & (Z < p['Z'][-1, 0])) for p in patches]; return m


def climb(job):
    """One mountain with the ways up it. Runs in a process of its own."""
    name, land, quick = job; p = raise_one(name, land); x0, z0 = p['X'][0, 0], p['Z'][0, 0]; at = lambda x, z: ((x - x0) / FINE, (z - z0) / FINE); q = PEAKS[name]; plan = lambda P: [round(float(wx(P[0])), 2), round(float(wz(P[1])), 2)]; led = at(*plan(q['ledge'])); H = p['H']; trails, told = [], []; r_, d_ = crown.turn(p['X'] - p['cx'], p['Z'] - p['cz']); ledge = ((np.abs(r_ + 6) < 26) & (np.abs(d_ - 2) < 30)).astype(float)      # no path is dug where he stands in the picture
    mark = dict(summit=[round(p['cx'], 2), round(p['cz'], 2)], ledge=plan(q['ledge']), runout=[plan(v) for v in q['runout']])
    if name == 'split_crown':
        view = at(*[float(v) + c for v, c in zip(crown.back(-1.9, 4.5), (p['cx'], p['cz']))]); T = crown.trail(H - (H.max() - (crown.EYE + 54.9)), FINE, x0 - p['cx'], z0 - p['cz']); spot = lambda r, d: at(*[float(v) + c for v, c in zip(crown.back(r, d), (p['cx'], p['cz']))]); legs = [T, (at(*plan((476, 858))), spot(-20, -37)), (spot(-29, 38), led), (led, T[0])]; e = crown.back(0, 0); mark['view'] = [round(float(e[0]) + p['cx'], 2), round(float(e[1]) + p['cz'], 2)]; mark['yaw'] = crown.YAW
    elif name == 'crows_tooth': legs = [(at(*plan((226, 868))), led)]
    else: legs = [(at(*plan((800, 858))), led)]
    for l in legs[:1] if quick and name == 'split_crown' else [] if quick else legs:
        way = l if isinstance(l, list) else footpath(H, FINE, l[0], l[1], 0.36, 3, None if name != 'split_crown' else ledge * 40); H, near, Y = tread(H, FINE, way, 1.5, 4.5, 0.5); p['rock'] *= smooth(1.6, 4.0, near); trails.append(np.stack([Y[::3, 0] * FINE + x0, Y[::3, 1] * FINE + z0], 1)); told.append(f'way of {len(Y)} m from {Y[0, 2]:.0f} to {Y[-1, 2]:.0f} m, steepest {np.abs(np.diff(Y[:, 2])).max():.2f}')
    if name == 'split_crown': H = crown.outline(crown.shelf(H, p['X'] - p['cx'], p['Z'] - p['cz']), p['X'] - p['cx'], p['Z'] - p['cz']); gz, gx = np.gradient(H, FINE); r_, d_ = crown.turn(p['X'] - p['cx'], p['Z'] - p['cz']); near = (np.hypot(r_, d_ - 8) < 44) & (r_ > -4); p['rock'] = np.where(near, np.maximum(p['rock'], smooth(0.75, 1.3, np.hypot(gx, gz))), p['rock'])
    p['H'] = H; p['open'] = openness(H[::2, ::2], FINE * 2)
    if name == 'split_crown': p['seen'] = portrait.seen(H[::2, ::2], x0, z0, FINE * 2, eye := (mark['view'][0], float(H.max()) - 54.9, mark['view'][1])); p['portrait'] = portrait.lens(eye); p['firs'] = firs.pictured(H, x0, z0, FINE, p['portrait']); p['before'] = dress.before(p['portrait'], H, x0, z0, FINE, take); p['mist'] = dress.mist(H, x0, z0, FINE, p['portrait'], take)
    return p, trails, mark, told


def raise_all(land, X, Z, o):
    """All three, each on a core of its own. Gives the new coarse land, the mountains, the paths and the places worth knowing."""
    from concurrent.futures import ProcessPoolExecutor
    out, trails, marks = [], [], {}
    with ProcessPoolExecutor(3) as crew: done = list(crew.map(climb, [(n, land, o['quick']) for n in ('split_crown', 'crows_tooth', 'white_watch')]))
    for p, t, mark, told in done: land = lower(land, p, X, Z); rim(land, p); out.append(p); trails += t; marks[p['name']] = mark; o['say'](' ', p['name'], 'top', p['H'].max().round(1), 'net', p['H'].shape, *told)
    return land, out, trails, marks


def overlook_patch(land, look):
    """The winter scene on the same net, for everything beyond the fine ground round the player. Close by, the game reads its own heights."""
    cx, cz = look.out(0, 0); r = 214; i0, j0 = int((cx - r + EDGE) / FINE), int((cz - r + EDGE) / FINE); n = int(2 * r / FINE); X, Z = np.meshgrid((i0 + np.arange(n)) * FINE - EDGE, (j0 + np.arange(n)) * FINE - EDGE); own, deep = look.height(X, Z); H = rounded(land, X, Z); p = dict(name='overlook', i=i0, j=j0, H=H + (own - H) * smooth(-9, 0, deep), X=X, Z=Z); rim(land, p); return p
