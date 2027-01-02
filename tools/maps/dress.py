"""What lies and stands low in the winter country: stones, bushes, dead grass, ferns, sticks, roots, lanterns.
The Overlook's own, each where that scene has it, and what stands before Split Crown in its picture.

A row is x, z, height, yaw, scale, tone, kind. A height below -900 means: on the ground, wherever that is."""
import json, math, os
import numpy as np
import crag

STONES = [f'rockA{i}' for i in range(6)] + [f'rockB{i}' for i in range(7)]
KINDS = STONES + ['bush_a', 'bush_b', 'bush_c', 'fern_a', 'fern_b', 'litter0', 'litter1', 'litter2', 'stick0', 'stick1', 'stick2', 'tussock', 'tuft', 'stump', 'idol', 'root0', 'root1', 'shrub0', 'shrub1', 'post', 'lantern', 'pit']
SINK = dict(stump=0.05, root0=0.05, root1=0.05, idol=0.3, litter0=0, litter1=0, litter2=0); ON = -999.0
number = {n: i for i, n in enumerate(KINDS)}


# How tall a stone of each kind is. That game draws the stones of its stream over the water, so even those too low for it are seen; here they are set high enough to stand out of it.
TALL = dict(rockA0=1.43, rockA1=1.27, rockA2=1.19, rockA3=1.65, rockA4=1.22, rockA5=1.27, rockB2=.9, rockB3=1.3, rockB4=.9, rockB5=1.4, rockB6=.89)


def overlook(folder, home, at, turn, up):
    """The Overlook's own, in the metres of this map."""
    scene = os.path.join(folder, 'scene'); place = json.load(open(os.path.join(scene, 'place.json'))); items = place['items']; S = np.frombuffer(open(os.path.join(scene, 'place.bin'), 'rb').read(), np.float32).reshape(-1, 6).copy(); T = np.ravel(turn); swing = math.atan2(T[1], T[0]); out = []
    def put(x, z, y, yaw, scale, tone, kind): dx, dz = np.subtract(x, home[0]), np.subtract(z, home[1]); out.append(np.stack(np.broadcast_arrays(at[0] + T[0] * dx + T[1] * dz, at[1] + T[2] * dx + T[3] * dz, y, (np.asarray(yaw) + swing) % 6.28319, scale, tone, float(kind)), -1).reshape(-1, 7))
    for name, n in place['river'].items(): a, k = items[name]; q = S[a + k - n:a + k]; q[:, 1] = np.maximum(q[:, 1], -0.35 * TALL[name] * q[:, 4])
    for name in KINDS:
        if name not in items: continue
        a, n = items[name]; q = S[a:a + n]; put(q[:, 0], q[:, 2], q[:, 1] + up - SINK.get(name, 0.05 if name in STONES else 0.02 if name[:4] != 'bush' else 0.03) * q[:, 4], q[:, 3], q[:, 4], q[:, 5], number[name])
    dress = json.load(open(os.path.join(scene, 'dress.json')))
    for x, z, deg in dress['posts']: put(x, z, ON, math.radians(-deg), 1, 0.5, number['post'])
    for x, z in dress['fires']: put(x, z, ON, 0, 1, 0.5, number['pit'])
    return np.concatenate(out).astype(np.float32)


def farms(folder, home, at, turn, up):
    """Its four farmhouses and the granary, and every light it has: lanterns, the fire and the lit windows."""
    scene = os.path.join(folder, 'scene'); T = np.ravel(turn); swing = math.atan2(T[1], T[0]); place = json.load(open(os.path.join(scene, 'place.json')))['houses']; dress = json.load(open(os.path.join(scene, 'dress.json'))); there = lambda x, z: (round(float(at[0] + T[0] * (x - home[0]) + T[1] * (z - home[1])), 3), round(float(at[1] + T[2] * (x - home[0]) + T[3] * (z - home[1])), 3)); homes, fires = [], []
    for i, h in enumerate(place): x, z = there(*h['at']); homes.append(dict(kind=h['kind'], x=x, z=z, y=round(h['y'] + up - 0.08, 3), yaw=round(math.radians(-h['turn']) + swing, 4), scale=h['scale'], size=h['size'], lit=dress['windows'][i] if i < len(dress['windows']) else []))
    # A light: x, z, height (below -900: over the ground), red, green, blue, how far it reaches, how restless, and where it looks (0, 0: all round).
    for x, z, deg in dress['posts']: a = math.radians(-deg); fires.append([*there(x + .582 * math.cos(a), z - .582 * math.sin(a)), ON + 1.979, 5.6, 2.1, .56, 18, .16, 0, 0])
    for x, z in dress['fires']: fires.append([*there(x, z), ON + .62, 21, 7.6, 1.7, 30, 1, 0, 0])
    for h, g in zip(place, homes):
        for k in g['lit']: X, Y, Z = np.multiply([[-1.9, 1.9, 4.6], [4.7, 1.9, 4.6], [-6.4, 1.6, 4.5], [7.5, 1.4, 4.4]][k], h['scale']); a = g['yaw']; fires.append([round(g['x'] + X * math.cos(a) + Z * math.sin(a), 3), round(g['z'] + Z * math.cos(a) - X * math.sin(a), 3), round(g['y'] + .08 + Y, 3), 6.2, 2.4, .66, 18, .05, round(math.sin(a), 4), round(math.cos(a), 4)])
    return homes, fires


def oak(folder, home, at, turn):
    """The old oak above the valley, as one more planted tree."""
    items = json.load(open(os.path.join(folder, 'scene/place.json')))['items']; x, y, z, yaw, scale, tone = np.frombuffer(open(os.path.join(folder, 'scene/place.bin'), 'rb').read(), np.float32).reshape(-1, 6)[items['hero'][0]]; T = np.ravel(turn); dx, dz = x - home[0], z - home[1]
    return np.array([[at[0] + T[0] * dx + T[1] * dz, at[1] + T[2] * dx + T[3] * dz, (yaw + math.atan2(T[1], T[0])) % 6.28319, scale, tone, 15]], np.float32)


# Before Split Crown, measured off its picture. Each is kind, where its foot is (across and down in the picture), how far off (metres), scale and yaw.
LOW = [('rockA3', 524, 792, 7.9, 0.46, 1.35), ('rockB5', 636, 960, 5.75, 0.46, 0.25), ('rockB0', 470, 676, 10.0, 0.55, 0.3), ('rockA1', 212, 612, 12.6, 0.36, 1.5), ('rockB0', 40, 985, 4.7, 0.62, 1.1), ('rockB3', 600, 900, 6.2, 0.22, 2.7), ('rockB1', 128, 640, 11.6, 0.35, 1.0),
       ('bush_a', 38, 850, 5.6, 0.84, 0.5), ('bush_b', 118, 1000, 4.6, 0.42, 2.2), ('bush_b', 60, 900, 5.0, 0.60, 4.0), ('bush_c', 140, 705, 9.0, 0.42, 1.0), ('bush_c', 285, 712, 9.2, 0.42, 3.0), ('bush_b', 482, 750, 8.1, 0.36, 5.0), ('bush_a', 748, 1010, 6.4, 0.46, 1.9), ('bush_c', 660, 1000, 5.4, 0.4, 0.9),
       ('bush_a', 215, 628, 14.2, 0.80, 0.2), ('bush_b', 272, 636, 13.6, 0.80, 3.5), ('bush_b', 306, 648, 13.2, 0.62, 2.0), ('bush_a', 180, 622, 14.9, 0.86, 4.4), ('bush_b', 20, 420, 9.0, 0.7, 1.0), ('bush_b', 76, 250, 11.4, 0.5, 2.6),
       ('tussock', 166, 738, 8.3, 0.7, 0.0), ('tussock', 512, 808, 7.4, 0.8, 1.0), ('tuft', 188, 668, 10.2, 0.8, 2.0), ('tussock', 540, 800, 7.3, 0.6, 4.0), ('tussock', 262, 700, 9.4, 0.6, 3.0)]
# kind (2 ash, 3 oak, 4 maple), across, along, scale, yaw as the picture sees it, and how high its foot (or, from 100 on, how far down the picture its top): the old bough over his head, which was sought by trying where a tree lays its boughs as the picture has them; two thin trees behind the bluff; and those white with frost down on the right
HIGH = {2: 17.9, 3: 12.0, 4: 17.5}
TREES = [(3, 2, 10.684, 0.414, 2.547, -0.43), (2, 186, 16.2, 0.24, 1.5, 205), (4, 176, 17.5, 0.26, 0.4, 290), (4, 1600, 30, 0, 0.7, 748), (4, 1452, 30.5, 0, 4.1, 818), (2, 1676, 27, 0, 2.2, 735), (4, 1540, 34, 0, 5.6, 790), (2, 1345, 33, 0, 1.4, 890), (4, 1240, 30, 0, 3.0, 912)]


def before(lens, H, x0, z0, cell, take):
    """The low things, the trees and the bluff of the picture's foreground, in the metres of this map."""
    ex, ey, ez = lens['eye']; a = math.radians(lens['yaw']); f = lens['f']; cx, cy = lens['at']; across = lambda u, d: (u - cx) / f * d; down = lambda v, d: ey - (v - cy) / f * d; spot = lambda r, d: (ex + math.sin(a) * d + math.cos(a) * r, ez - math.cos(a) * d + math.sin(a) * r); ground = lambda x, z: float(take(H, np.array([(x - x0) / cell]), np.array([(z - z0) / cell]))[0])
    low, trees = [], []
    for i, (k, u, v, d, s, yaw) in enumerate(LOW): x, z = spot(across(u, d), d); y = down(v, d); y = y if abs(y - ground(x, z)) < 0.9 or v < 500 else ground(x, z) - 0.05; low.append((x, z, y, yaw, s, 0.5 + 0.4 * math.sin(i * 2.4), number[k]))
    for i, (k, u, d, s, yaw, h) in enumerate(TREES): x, z = spot(across(u, d), d); y = ground(x, z); s = s or max((down(h, d) - y) / HIGH[k], 0.12); trees.append((x, z, (yaw - a) % 6.28319, s, 0.3 if u < 300 else 0.97, k + 10))
    shapes, at, size = crag.parts(2); x, z = spot(*at)      # the bluff on the left, see crag.py
    return np.array(low, np.float32), np.array(trees, np.float32), dict(shapes=shapes, size=size, at=dict(kind=2, x=round(x, 3), z=round(z, 3), y=round(ey + crag.FOOT, 3), yaw=round(-a, 4), scale=1, cold=1))


# Mist before the picture's walls: where it is seen (across, up), how near to the rock behind it, how wide and high in the picture, how thick.
MIST = [(575, 650, 0.86, 330, 150, 1.0), (700, 722, 0.86, 340, 150, 1.0), (330, 560, 0.80, 420, 170, 0.75), (430, 660, 0.72, 520, 220, 0.95), (560, 740, 0.66, 560, 240, 1.0), (700, 850, 0.72, 620, 240, 1.0), (880, 905, 0.80, 640, 210, 0.95), (520, 700, 0.5, 520, 260, 0.9), (640, 790, 0.45, 640, 260, 1.0), (820, 900, 0.5, 760, 220, 1.0), (1120, 930, 0.6, 800, 170, 1.0), (1380, 905, 0.7, 620, 170, 0.8), (1060, 880, 0.82, 520, 170, 0.75), (600, 900, 0.62, 700, 230, 0.9), (1300, 850, 0.84, 560, 130, 0.55), (1500, 690, 0.9, 420, 120, 0.45), (1620, 560, 0.9, 380, 150, 0.65), (1560, 420, 0.92, 420, 100, 0.6), (1650, 640, 0.86, 300, 180, 0.6), (250, 500, 0.9, 380, 130, 0.6), (150, 440, 0.95, 500, 120, 0.5)]
# Snow blown off the two tops: left foot of the plume, its far end, in the picture.
PLUMES = [((905, 60), (1010, 20), 302), ((868, 20), (1000, -10), 300), ((1180, 232), (1330, 96), 352), ((1250, 190), (1400, 60), 352), ((1352, 128), (1400, 30), 346)]


def mist(H, x0, z0, cell, lens, take):
    """Sheets of mist before the mountain: x, height, z, seed, width, height, strength, 0; and plumes of snow off its tops, with 1 at the end and their far ends."""
    ex, ey, ez = lens['eye']; a = math.radians(lens['yaw']); f = lens['f']; cx, cy = lens['at']; rows = []; d = np.arange(20, 700, 1.0)
    at = lambda u, v, k: (ex + math.sin(a) * k + math.cos(a) * (u - cx) / f * k, ey - (v - cy) / f * k, ez - math.cos(a) * k + math.sin(a) * (u - cx) / f * k)
    for n, (u, v, k, w, h, much) in enumerate(MIST):
        x, y, z = at(u, v, d); i, j = (x - x0) / cell, (z - z0) / cell; on = (i > 0) & (j > 0) & (i < H.shape[1] - 1.01) & (j < H.shape[0] - 1.01); g = np.where(on, take(H, np.clip(i, 0, H.shape[1] - 1.01), np.clip(j, 0, H.shape[0] - 1.01)), -1e9); hit = np.nonzero(y < g)[0]; far = (float(d[hit[0]]) if len(hit) else 420.0) * k; x, y, z = at(u, v, far); rows.append((x, y, z, n * 0.137 % 1, w / f * far, h / f * far, much, 0))
    for n, ((u, v), (p, q), k) in enumerate(PLUMES): x, y, z = at(u, v, k); X, Y, Z = at(p, q, k + 8); rows.append((x, y, z, n * 0.37 % 1, X - x, Y - y, Z - z, 1))
    return np.array(rows, np.float32)


def valley(height, home, at, turn, up):
    """The Overlook's own sheets of mist: on its river and low meadows, over the far fields, and between the trunks behind the oak."""
    seed = [5]; T = np.ravel(turn); rows = []
    def r(): seed[0] = seed[0] * 16807 % 2147483647; return seed[0] / 2147483647
    for _ in range(4000):
        if len(rows) >= 30: break
        x, z = r() * 176, r() * 200 - 62; y = float(height(x, z))
        if y > 3.5 or (y > 1.2 and r() > 0.25) or any(math.hypot(q[0] - x, q[2] - z) < 15 for q in rows): continue
        rows.append([x, max(y, 0), z, r(), 26 + r() * 34, 1.5 + r() * 1.3, 0.8, 0])
    for i in range(9): a, d = math.radians(52 + r() * 34), 26 + i * 4.5; x, z = -116.5 + math.sin(a) * d, 5.2 - math.cos(a) * d; rows.append([x, float(height(x, z)), z, r(), 16 + r() * 10, 3 + r() * 1.8, 0.62, 0])
    q = np.array(rows, np.float32); dx, dz = q[:, 0] - home[0], q[:, 2] - home[1]; q[:, 0], q[:, 2] = at[0] + T[0] * dx + T[1] * dz, at[1] + T[2] * dx + T[3] * dz; q[:, 1] += up; return q
