"""The kingdom: three biomes on one piece of land five miles square, made from the plan in assets/kingdom.

    python3 tools/maps/kingdom.py [--overlook <folder of snowworld>/public/assets] [--quick]

Writes public/maps/kingdom/{land.bin,map.json}. Heights are in metres, x east, z south, with the middle of the map at 0, 0.
"""
import os, sys, time
import numpy as np
from plan import *
from ground import noise, fbm, ridged, fill, blur, smooth, take, along, tread, way as footpath
import peaks as P, firs, dress, towns

OUT = os.path.join(ROOT, 'public/maps/kingdom'); CACHE = os.path.join(ROOT, '.cache/kingdom'); os.makedirs(CACHE, exist_ok=True)
arg = lambda n, d: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
T0 = time.time(); say = lambda *a: print(f'{time.time() - T0:5.1f}s', *a)
c = (np.arange(N) + 0.5) * CELL - SIZE / 2; X, Z = np.meshgrid(c, c); PX, PY = np.clip((X - SX) / UNIT + 500, 0.01, 999.99), np.clip((Z - SZ) / UNIT + 500, 0.01, 999.99)     # the same places on the plan


def inside(ring, px, py):
    """Which places lie within a ring of points on the plan."""
    R = np.array(ring, float); k = np.zeros(px.shape, bool); q = R[-1]
    for r in R:
        m = (r[1] > py) != (q[1] > py); k ^= m & (px < (q[0] - r[0]) * (py - r[1]) / (q[1] - r[1] + 1e-12) + r[0]); q = r
    return k


def far(points, x, z, most=1e9):
    """How far places are from a line of points (metres), and the value carried along it as its third number."""
    return along(x, z, [tuple(p) for p in points])


def near_line(L, r):
    """The cells within r metres of a line, as a slice of the map. Long lines are done in pieces."""
    L = np.asarray(L); d = np.full((N, N), 1e9); v = np.zeros((N, N))
    for a in range(0, len(L) - 1, 6):
        q = L[a:a + 7]; i0, i1 = np.clip(((np.array([q[:, 0].min() - r, q[:, 0].max() + r]) + SIZE / 2) / CELL).astype(int) + [0, 1], 0, N); j0, j1 = np.clip(((np.array([q[:, 1].min() - r, q[:, 1].max() + r]) + SIZE / 2) / CELL).astype(int) + [0, 1], 0, N)
        if i0 >= i1 or j0 >= j1: continue
        e, h, _ = far(q, X[j0:j1, i0:i1], Z[j0:j1, i0:i1]); m = e < d[j0:j1, i0:i1]; d[j0:j1, i0:i1][m] = e[m]; v[j0:j1, i0:i1][m] = h[m]
    return d, v


def evenly(L, step):
    """Points along a line every `step` metres, with its corners rounded."""
    L = np.asarray(L, float)
    for _ in range(2): q = np.empty((len(L) * 2 - 2, L.shape[1])); q[0::2] = L[:-1] * 0.75 + L[1:] * 0.25; q[1::2] = L[:-1] * 0.25 + L[1:] * 0.75; L = np.vstack([L[:1], q, L[-1:]])
    s = np.r_[0, np.hypot(*np.diff(L[:, :2], axis=0).T).cumsum()]; t = np.linspace(0, s[-1], max(2, int(round(s[-1] / step)) + 1)); return np.stack([np.interp(t, s, L[:, k]) for k in range(L.shape[1])], 1)


def pools(h, fall=0.3):
    """A level that only ever goes down, in still pools with a short fall between one and the next, as the host's streams have it."""
    h = np.minimum.accumulate(h); return np.floor(h / fall) * fall


# --- water -------------------------------------------------------------------------------------
aut, look = Autumn(), None
folder = arg('--overlook', '/home/user/zubersss/snowworld/public/assets'); look = Overlook(folder)
W = {l['id']: line(l['points']) for l in PLAN['waterLines']}; rivers, frozen = [], []
def river(L, top, end, half0, half1, step=4.0): L = evenly(L, step); t = np.linspace(0, 1, len(L)); return np.column_stack([L, half0 + (half1 - half0) * t, pools(top + (end - top) * t)])
vey = river(W['River Vey'], 50, 19, 9.0, 13.0); rivers.append(vey)
def join(L): k = np.hypot(vey[:, 0] - L[-1][0], vey[:, 1] - L[-1][1]).argmin(); return vey[k, 3], vey[k, :2]
MERE, POND = 49.6, 33.6                                       # the levels of Stillmere and of the millpond
for name, top, a, b in (('Lake outlet', MERE, 3.0, 4.2), ('Mill outlet', POND - 0.3, 3.0, 3.4)): end, at = join(W[name]); rivers.append(river(np.vstack([W[name], at]), top, end, a, b))
# The stream of the autumn patch comes from a spring in the south and goes on to the head of the Greycut spring, so it is one water.
own = aut.rivers[0]; k = np.flatnonzero((own[:, 0] > aut.lo - 90) & (own[:, 0] < aut.hi + 90) & (own[:, 1] > aut.lo - 90) & (own[:, 1] < aut.hi + 90)); beck = own[k[0]:k[-1] + 1].copy(); beck[:, 0] += aut.DX; beck[:, 1] += aut.DZ; beck[:, 3] += aut.UP
head = river(np.vstack([line([[150, 451], [146, 441], [141, 431]]), beck[0, :2]]), beck[0, 3] + 2.4, beck[0, 3], 1.6, beck[0, 2]); end, at = join(W['Greycut spring']); tail = river(np.vstack([beck[-1, :2], line([[161, 314], [176, 297], [186, 276], [214, 262], [238, 236], [272, 205], [312, 172], [346, 168], [367, 184]]), W['Greycut spring'], at]), beck[-1, 3], end, beck[-1, 2], 3.6); rivers.append(np.vstack([head[:-1], beck, tail[1:]]))
# The river of The Overlook: its way in and its way out to the Vey. Inside the scene the land is that game's own, so what runs there is only joined in at the end.
def mouth(x, z): return np.array([float(v) for v in look.out(x, z)])
LEVEL = look.UP; up, down = mouth(176, -27), mouth(-150, 176); rivers.append(river(np.vstack([line([[500, 736], [490, 737.4], [479, 736.8], [468, 734.4], [460, 733.2], [455, 733.6]]), up]), LEVEL + 1.2, LEVEL, 2.2, 8.0)); end, at = join([line([[647, 826]])[0]]); rivers.append(river(np.vstack([down, line([[480, 785], [505, 791], [538, 797], [572, 808], [610, 820]]), at]), LEVEL, end, 8.0, 5.0))
say('water:', [(len(r), r[0, 3].round(1), r[-1, 3].round(1)) for r in rivers])
lakes = [dict(ring=line(s['ring']), level=l) for s, l in zip(PLAN['stillWater'], (MERE, POND))]

# --- what is known of the heights --------------------------------------------------------------
# Places on the plan with their heights, and how far round them (in metres) that holds.
KNOWN = [
    (467, 449, 68, 70), (488, 470, 62, 60), (520, 481, 57, 60), (487, 500, 57, 60), (455, 500, 58, 70), (470, 540, 52, 60), (500, 530, 52, 50), (416, 510, 57, 50), (397, 512, 56, 60), (497, 430, 59, 45), (497, 412, 57, 60), (491, 567, 46, 40), (491, 580, 43, 50), (561, 495, 43.5, 30), (508, 562, 45, 30), (549, 537, 37, 25), (545, 470, 51, 50), (535, 520, 47, 50), (592, 495, 40, 60),
    (476, 688, 38, 200), (228, 506, 68, 260), (398, 245, 60, 170), (764, 381, 64, 260), (690, 795, 27.5, 130), (208, 727, 82, 170), (464, 729, 40, 60), (448, 733, 31.5, 60),
    (330, 20, 176, 130), (420, 40, 158, 150), (500, 60, 92, 120), (60, 40, 190, 300), (200, 60, 178, 250), (262, 150, 112, 130), (60, 200, 170, 300), (30, 330, 142, 250), (200, 252, 68, 70), (290, 290, 82, 150), (280, 380, 84, 150), (359, 203, 74, 80), (335, 240, 96, 90), (0, 466, 104, 160), (100, 475, 86, 120), (330, 490, 64, 200), (300, 560, 68, 180), (360, 620, 62, 150), (50, 560, 112, 200), (90, 650, 118, 200), (150, 800, 104, 180), (30, 760, 138, 200), (20, 990, 146, 200), (125, 881, 98, 420), (240, 860, 92, 180), (300, 780, 74, 200), (330, 700, 62, 200), (400, 720, 48, 100), (344, 1000, 72, 150), (380, 890, 74, 120), (290, 950, 88, 180), (428, 836, 66, 60), (531, 922, 46, 420), (470, 1000, 62, 180), (590, 900, 30, 130), (600, 990, 32, 120),
    (640, 90, 70, 180), (720, 60, 78, 180), (900, 60, 118, 300), (980, 220, 132, 220), (880, 200, 92, 200), (700, 250, 72, 180), (650, 340, 58, 150), (690, 440, 62, 180), (843, 397, 76, 150), (1000, 329, 108, 150), (900, 480, 96, 250), (980, 600, 118, 220), (840, 600, 90, 250), (720, 560, 60, 180), (700, 660, 50, 150), (825, 715, 74, 130), (940, 730, 98, 200), (773, 718, 62, 80), (760, 860, 44, 170), (879, 867, 62, 330), (980, 920, 84, 180), (774, 1000, 38, 150), (900, 990, 66, 180),
]
K, M = np.zeros((N, N)), np.zeros((N, N), bool)
for x, y, h, r in KNOWN: m = np.hypot(X - wx(x), Z - wz(y)) < r; K[m] = h; M |= m
shore = np.full((N, N), 1e9); level = np.zeros((N, N))
for r in rivers: d, v = near_line(np.column_stack([r[:, 0], r[:, 1], r[:, 3] + np.minimum(r[:, 2], 99) * 0]), 420); w, _ = near_line(np.column_stack([r[:, 0], r[:, 1], r[:, 2]]), 420); half = near_line(np.column_stack([r[:, 0], r[:, 1], r[:, 2]]), 420)[1]; e = d - half; m = e < shore; shore[m] = e[m]; level[m] = v[m]
lake = np.full((N, N), -99.0)
for l in lakes: R = np.vstack([l['ring'], l['ring'][:1]]); d = far(np.column_stack([R, R[:, 0] * 0]), X, Z)[0]; d = np.where(inside((R - [SX, SZ]) / UNIT + 500, PX, PY), -d, d); m = d < shore; shore[m] = d[m]; level[m] = l['level']; lake = np.maximum(lake, -d); l['d'] = d
m = (shore < 46) & ~M; K[m] = level[m] + 0.9 + 0.028 * np.maximum(shore[m], 0); M |= m; say('known places', int(M.sum()))
base = fill(K, M, 30); base = blur(base, 4); low = level + 0.55 + 0.02 * np.maximum(shore, 0); base = base + (low - base) * smooth(130, 8, shore); say('smooth land')

# --- hills -------------------------------------------------------------------------------------
forest = np.zeros((N, N))
for f in PLAN['forests']: forest = np.maximum(forest, inside(f['ring'], PX, PY).astype(float))
field = np.zeros((N, N))
for q in PLAN['fieldParcels']: field = np.maximum(field, inside(q, PX, PY).astype(float))
town = np.zeros((N, N)); TOWNS = {'Rookhold': 640, 'Bellwick': 230, 'Barleycross': 250, 'Greycut': 200, 'Cinderwood': 270, 'Reedbank': 150, 'Sheepfold': 130}
for n, r in TOWNS.items(): x, y = PLAN['anchors'][n]; town = np.maximum(town, smooth(r * 1.5, r * 0.8, np.hypot(X - wx(x), Z - wz(y))))
# Inside The Overlook the plan's lines only say where its roads are bound (see planOverrides). The way north keeps to the level floor of that valley,
# west of its river all the way, so he leaves it dry-shod, and meets the plan's road again where it turns for Bellwick.
NORTH = np.column_stack(look.out(*np.array([(-109.0, 4.2), (-93, 14), (-70, 17), (-57, 5), (-11, 2), (39, -6), (89, -21), (139, -31), (168, -40), (186, -44)]).T)); NORTH = np.vstack([NORTH, line([[450.6, 731.6], [454, 729]])])
def course(r): p = r['points']; L = line(p); k = [i for i, (x, y) in enumerate(p) if 727.5 < y <= 771 and 440 < x < 462]; return L if r['id'] not in ('Kingsway', 'Chapel') else np.vstack([L[:k[0]], NORTH, L[k[-1] + 1:]])
roads = [dict(id=r['id'], kind=r['kind'], line=evenly(course(r), 8.0)) for r in PLAN['roads']]; road = np.full((N, N), 1e9)
for r in roads: road = np.minimum(road, near_line(np.column_stack([r['line'], r['line'][:, 0] * 0]), 200)[0])
calm = np.maximum.reduce([smooth(160, 20, shore), town, blur(field, 3) * 0.85, smooth(130, 20, road) * 0.72]); wild = blur(forest, 9); high = smooth(70, 150, base)
hills = (ridged(X + 90 * noise(X, Z, 700, 3), Z + 90 * noise(X, Z, 700, 4), 620, 5, 11) - 0.56) * (34 + 74 * high) * (0.35 + 0.65 * wild) + fbm(X, Z, 420, 4, 21) * (7 + 9 * wild) + fbm(X, Z, 90, 3, 25) * (1.2 + 2.2 * wild)
land = base + hills * (1 - calm); land = np.maximum(land, np.where(shore < 400, level + 0.5 + 0.012 * np.maximum(shore, 0), -99)); say('hills', land.min().round(1), land.max().round(1))

# --- the two patches taken over unchanged -------------------------------------------------------
fixed = np.zeros((N, N), bool); want = np.zeros((N, N)); i0, j0, n, a = aut.cells(); pad = 2; s = np.s_[j0 - pad:j0 + n + pad, i0 - pad:i0 + n + pad]; want[s] = aut.H[a - pad:a + n + pad, a - pad:a + n + pad]; fixed[s] = True
h, deep = look.height(X, Z); m = deep > -10; want[m] = h[m]; fixed |= m
def reach(m, r): d = np.where(m, 0.0, 1e9); k = blur(m.astype(float), r); return k
apart = np.minimum(np.maximum(np.maximum(wx(0) - 0, np.abs(X - (aut.DX - 64)) - 336), np.abs(Z - (aut.DZ - 64)) - 336), np.maximum(-deep - 10, 0)); rest = (apart > 330) | (shore < -2)
diff = fill(np.where(fixed, want - land, 0), fixed | rest, 40); land = np.where(fixed, want, land + diff * smooth(335, 250, apart) + 0 * diff); say('patches joined')

# --- mountains ----------------------------------------------------------------------------------
np.save(os.path.join(CACHE, 'before.npy'), land); land, patches, trails, marks = P.raise_all(land, X, Z, dict(quick='--quick' in sys.argv, say=say, roads=roads, rivers=rivers, cache=CACHE, shore=shore)); say('mountains')
OV = P.overlook_patch(land, look); patches.append(OV)

# --- roads lie easier than the land -----------------------------------------------------------
ways = []
for r in roads:
    L = r['line']; u, v = (L[:, 0] + SIZE / 2) / CELL - 0.5, (L[:, 1] + SIZE / 2) / CELL - 0.5
    if r['kind'] != 'lane': land2, _, _ = tread(land, CELL, np.stack([u, v], 1), 5, 22, {'high': 0.10, 'track': 0.14, 'path': 0.24}[r['kind']]); k = np.where(fixed | (lake > -14) | P.on_any(patches, X, Z), 0, 1); land = land + (land2 - land) * k
land = np.where(fixed, want, land); say('roads')

# --- what grows where ----------------------------------------------------------------------------
zone = {z['id']: inside(z['ring'], PX, PY).astype(float) for z in PLAN['biomes']['zones']}; r = int(100 / CELL / 2); soft = {k: blur(v, r) for k, v in zone.items()}; wob = 0.5 + 0.0 * X
gx, gz = np.gradient(land, CELL)[1], np.gradient(land, CELL)[0]; steep = np.hypot(gx, gz); open_ = np.maximum.reduce([smooth(28, 10, shore), smooth(14, 6, road), field, smooth(0.1, 0.5, town)]); patchy = smooth(-0.5, 0.35, fbm(X, Z, 210, 3, 61))
woods = blur(forest, 3) * (0.55 + 0.4 * patchy) * (1 - open_); bare = smooth(0.75, 1.25, steep); cover = np.stack([woods, 0.45 + 0.2 * fbm(X, Z, 300, 3, 71), 0.5 + 0.42 * fbm(X, Z, 380, 3, 81), bare], -1)
q = np.repeat(np.repeat(aut.cover, 2, 0), 2, 1)[a:a + n, a:a + n] / 255.0; cover[j0:j0 + n, i0:i0 + n] = q; cover8 = (np.clip(cover, 0, 1) * 255).astype(np.uint8)
biomes = (np.clip(np.stack([soft['winter'], soft['pall']], -1), 0, 1) * 255).astype(np.uint8); say('cover')

# --- write ---------------------------------------------------------------------------------------
lo, hi = float(np.floor(min(land.min(), 0)) - 1), float(np.ceil(land.max()) + 1); walkways = [r for r in roads if r['kind'] != 'lane']
parts = dict(cover=(cover8, 4), biomes=(biomes, 2), shore=((np.clip(-lake, -32, 31.7) * 4 + 128).astype(np.uint8), 1)); heights = dict(top=(land, lo, hi))
own = __import__('beck').course(folder, (174, -27), (-150, 174)); rivers[-2:] = [np.vstack([rivers[-2][:-1], np.column_stack([*look.out(own[:, 0], own[:, 1]), own[:, 2], np.full(len(own), LEVEL)])[1:-1], rivers[-1][1:]])]; say('The Overlook\'s river is one water,', len(rivers[-1]), 'points')
for i, r in enumerate(rivers): parts[f'river{i}'] = (r.astype(np.float32), 4)
lines = [r['line'] for r in walkways] + trails
for i, r in enumerate(lines): parts[f'way{i}'] = (np.asarray(r)[:, :2].astype(np.float32), 2)
for i, p in enumerate(patches): parts[f'rock{i}'] = ((np.clip(p['rock'] if 'rock' in p else np.zeros(p['H'].shape), 0, 1) * 255).astype(np.uint8), 1); o = p['H'][::2, ::2].shape; parts[f'open{i}'] = ((np.stack([p.get('open', np.ones(o)), p.get('seen', np.zeros(o))], -1) * 255).astype(np.uint8), 2)
for i, p in enumerate(patches): heights[f'peak{i}'] = (p['H'], -50.0, 605.35)
lent = {n: [{**o, 'x': o['x'] + aut.DX, 'z': o['z'] + aut.DZ, **({'y': o['y'] + aut.UP} if 'y' in o else {})} for o in aut.kit.m[n] if aut.lo <= o['x'] < aut.hi and aut.lo <= o['z'] < aut.hi] for n in ('houses', 'props', 'cliffs', 'hamlets')}
parts['planted'] = (np.concatenate([firs.overlook(folder, look.HOME, (float(wx(look.AT[0])), float(wz(look.AT[1]))), look.M, look.half), *[p['firs'] for p in patches if 'firs' in p]]), 6)
spot = (look.HOME, (float(wx(look.AT[0])), float(wz(look.AT[1]))), look.M); before = next(p for p in patches if 'firs' in p); parts['planted'] = (np.concatenate([parts['planted'][0], dress.oak(folder, *spot), before['before'][1]]), 6)
parts['laid'] = (np.concatenate([dress.overlook(folder, *spot, look.UP), before['before'][0]]), 7); parts['mist'] = (np.concatenate([dress.valley(lambda x, z: take(look.H, np.array([x + look.half]), np.array([z + look.half]))[0], *spot, look.UP), before['mist']]), 8)
crag = before['before'][2]; lent['cliffs'].append(crag['at']); parts.update(crag['shapes']); parts['inset.h'] = (np.round((look.H - look.H.min()) / (look.H.max() - look.H.min()) * 65535).astype(np.uint16), 1); parts['inset.d'] = (look.D.astype(np.uint16), 1)
eye = mouth(-116.5, 5.2); at = lambda A: lambda x, z: take(A, np.array([(x + SIZE / 2) / CELL - 0.5]), np.array([(z + SIZE / 2) / CELL - 0.5]))[0]; places, houses, things = towns.settle(at(land), lent, at(soft['pall'])); parts['homes'] = (houses, 6); parts['things'] = (things, 7); lone = towns.trees(places, at(soft['winter']), at(forest)); parts['lone'] = (lone, 4); say('towns;', len(lone), 'planted trees')
hamlets = lent['hamlets'] + [t.q for t in places] + [dict(name='The Overlook', x=float(wx(448)), z=float(wz(771)))]
layout = dict(name='kingdom', size=SIZE, low=lo, high=hi, eye=[float(eye[0]), float(eye[1]), float(look.height(eye[0], eye[1])[0])], plot=False, relief=1, rivers=len(rivers), ways=len(lines), hamlets=hamlets, houses=[], props=[], hedges=[[[round(float(v), 1) for v in p] for p in line(q)] for q in PLAN['fieldParcels']], wide=[towns.HALF[r['kind']] - 1.35 for r in walkways] + [0] * len(trails), cliffs=lent['cliffs'], biomes=True, trees=[], shrubs=[], rocks=[], lakes=[dict(level=l['level'], ring=[[round(float(a), 1), round(float(b), 1)] for a, b in l['ring']]) for l in lakes], grid=P.GRID, peaks=[dict(i=p['i'], j=p['j'], w=p['H'].shape[1], h=p['H'].shape[0]) for p in patches], marks=marks,
              guest=dict(dx=aut.DX, dz=aut.DZ, up=aut.UP, tiles=aut.TILES), inset=dict(home=look.HOME, at=[float(wx(look.AT[0])), float(wz(look.AT[1]))], turn=(look.M).ravel().tolist(), up=look.UP, half=look.half, low=float(look.H.min()), high=float(look.H.max())))
layout['routes'] = __import__('routes').routes(); layout['farms'], layout['fires'] = dress.farms(folder, *spot, look.UP); layout['crags'] = [dict(name='bluff', size=crag['size'])]; layout['portrait'] = next(p['portrait'] for p in patches if 'portrait' in p); from PIL import Image; import portrait; Image.fromarray(portrait.make(np.array(Image.open(P.PICTURE).convert('RGB'))), 'RGB').save(os.path.join(OUT, layout['portrait']['file']), lossless=True, exact=True)
size = pack(OUT, layout, parts, heights); say(f'{size / 1e6:.2f} MB, land from {lo} to {hi} m')
np.savez(os.path.join(CACHE, 'land.npz'), land=land.astype(np.float32), shore=shore.astype(np.float32), road=road.astype(np.float32), biomes=biomes, cover=cover8, lake=lake.astype(np.float32))
