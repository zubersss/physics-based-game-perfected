"""What towns are built of: tall houses, an inn, a church and a chapel, workshops, stalls, wells, and
city walls from a scanned stone fort. All of it comes apart like the houses do; see building.py.

  .cache/bpy tools/assets/town.py [number of one plan]      then once more with --join
Writes work/town_<k>.npz for each plan, and joins them into work/town.npz.
"""
from building import *
import building as B

w, p_, b_ = "window", "plain", "brace"
THIN = 1.                                                             # fewer, larger lumps for the biggest buildings
FIRST = 6                                                             # plans 0 to 4 are cottages, 5 is the footbridge
NAMES = ["gabled", "broad", "narrow", "inn", "church", "chapel", "stall", "well", "shed", "wall", "wallhalf", "gate", "tower", "plinth"]


def at_level(h, a, b, w_, d_, out):
    """A timber: whole up close, and only its face from afar."""
    if h.level < 3: return h.beam(a, b, w_, d_, up=[*out, 0] if abs(out[0]) + abs(out[1]) > 0 else (0, 0, 1))
    a, b, o = np.array(a, float), np.array(b, float), np.array([*out, 0.]); X = (b - a) / np.linalg.norm(b - a); S = np.cross(o, X) * w_ / 2; P = np.array([a - S, b - S, b + S, a + S]) + o * d_ / 2; L = np.linalg.norm(b - a) / 2; f = np.array([(0, 1, 2), (0, 2, 3)])
    if np.cross(P[1] - P[0], P[3] - P[0]) @ o < 0: f = f[:, ::-1]
    h.add(P, np.repeat(o[None], 4, 0), np.array([(0, .02), (L, .02), (L, .15), (0, .15)]), f, LOG, h.piece(WOOD))


def door(h, base, X, o, wide, tall):
    """The arched pair of scanned doors in its scanned frame, set on a wall."""
    F0 = DOORS[0][0]["v"]; lo, hi = F0.min(0), F0.max(0); k = np.array([wide / (hi[0] - lo[0]), 1., tall / (hi[2] - lo[2])])
    for d_ in DOORS:
        mid = ((d_[0]["v"].max(0) + d_[0]["v"].min(0)) / 2 - [(hi[0] + lo[0]) / 2, 0, lo[2]]) * k
        h.scan(d_, np.array([base[0] + X[0] * mid[0], base[1] + X[1] * mid[0], base[2] + mid[2]]) + np.array([*o, 0]) * (.09 if d_ is DOORS[0] else .10), np.ptp(d_[0]["v"], axis=0) * k, math.atan2(X[1], X[0]), None, DOOR, WOOD)


def window(h, mid, X, o, hw, y0, y1, shutters=True, stone=False):
    at = lambda s, z: np.array([*(np.array(mid) + X * s), z]); O = np.array([*o, 0.])
    if h.level < 3:
        for s in (-hw, hw, 0): at_level(h, at(s, y0), at(s, y1), .075 if s else .05, .12, o)
        at_level(h, at(-hw - .04, y1), at(hw + .04, y1), .09, .14, o); at_level(h, at(-hw - .06, y0), at(hw + .06, y0), .09, .20, o); at_level(h, at(-hw, (y0 + y1) / 2), at(hw, (y0 + y1) / 2), .045, .10, o)
    V = np.array([at(-hw, y0), at(hw, y0), at(hw, y1), at(-hw, y1)]) + O * (.02 if h.level == 3 else -.03); f = np.array([(0, 1, 2), (0, 2, 3)]); f = f if np.cross(V[1] - V[0], V[3] - V[0]) @ O > 0 else f[:, ::-1]
    h.add(V, np.repeat(O[None], 4, 0), np.array([(0, 0), (1, 0), (1, 1), (0, 1)]) * .98 + .01, f, PANE, h.piece(CLAY))
    if shutters and h.level < 3:
        for sg in (-1, 1):
            for j in range(2): h.scan(PLANKS[int(B.rng.integers(len(PLANKS)))], at(sg * (hw + .12 + j * .165), (y0 + y1) / 2) + O * (.13 + B.rng.uniform(0, .015)), (y1 - y0 + .1, .16, .035), 0, np.column_stack([[0, 0, 1], [*X, 0], [*o, 0]]) @ np.eye(3), PLANK, WOOD)


def side(h, p0, p1, out, z0, z1, kinds, rise=0, stone=False, gate=(.74, 2.4), attic=False):
    """One storey of one wall, with a gable on top if `rise`. Kinds: window, door, brace, plain."""
    p0, p1 = np.array(p0, float), np.array(p1, float); L = np.linalg.norm(p1 - p0); X = (p1 - p0) / L; o = np.array(out, float); n = len(kinds); T = .17; at = lambda s, z: np.array([*(p0 + X * s), z])
    sheet, stuff, thick, dense, scale = (STONE, ROCK, .40, 1.5, 2.3) if stone else (PLASTER, CLAY, .11, 2.4, 1.7)
    pan = lambda s0, s1, y0, y1: h.slab([at(s0, y0), at(s1, y0), at(s1, y1), at(s0, y1)], thick, sheet, stuff, dense * THIN, [*o, 0], scale) if s1 - s0 > .02 and y1 - y0 > .02 else None
    wood = lambda a, b, w_=T, d_=T: None if stone else at_level(h, a, b, w_, d_, o)
    H = z1 - z0; rail = z0 + H * .42
    if stone: z_ = z0
    else:
        wood(at(0, z0 + .07), at(L, z0 + .07), T * 1.25, T * 1.3); wood(at(0, z1), at(L, z1), T * 1.2, T * 1.25)
        for i in range(n + 1): wood(at(L * i / n, z0 + .1), at(L * i / n, z1 - .06), T * (1.2 if i in (0, n) else 1), T * 1.1)
    for i, k in enumerate(kinds):
        a, b = L * i / n, L * (i + 1) / n; m = (a + b) / 2
        if k == "door":
            hw, tall = gate[0], min(gate[1], H - .12); pan(a, m - hw, z0, z1); pan(m + hw, b, z0, z1); pan(m - hw, m + hw, z0 + tall, z1); door(h, at(m, z0 + .02), X, o, hw * 2, tall)
            if h.level < 3: h.scan(STONES[2], np.array([*(p0 + X * m + o * .55), z0 - .12]), (hw * 2 + .2, .75, .34), math.atan2(X[1], X[0]), None, MOSSY, ROCK)
            continue
        if k == "window":
            hw = min((b - a) / 2 - .2, .40); y0, y1 = (rail + .06, min(rail + 1.0, z1 - .18)) if not stone else (z0 + H * .40, min(z0 + H * .40 + 1.05, z1 - .22))
            pan(a, b, z0, y0); pan(a, m - hw, y0, z1); pan(m + hw, b, y0, z1); pan(m - hw, m + hw, y1, z1); window(h, p0 + X * m, X, o, hw, y0, y1)
            if not stone: wood(at(a, rail), at(b, rail), T * .9, T * .95)
            continue
        pan(a, b, z0, z1)
        if stone: continue
        wood(at(a, rail), at(b, rail), T * .9, T * .95)
        if k == "brace": s0, s1 = (a, b) if i < n / 2 else (b, a); wood(at(s0, z1 - .1), at((s0 + s1 * 3) / 4, rail + .06), T * .85, T * .9)
    if rise:
        top, mid = z1 + rise, L / 2; z2 = z1 + rise * .42; hw = mid * (1 - .42); a0, a1 = z1 + .28, z1 + 1.12; aw = .36
        for s0, s1 in ((0, mid), (mid, L)):
            l = lambda s: z1 + rise * (1 - abs(s - mid) / mid)
            h.slab([at(s0, z1), at(s1, z1), at(s1, l(s1)), at(s0, l(s0) + 1e-3)] if s0 == 0 else [at(s0, z1), at(s1, z1), at(s1, l(s1) + 1e-3), at(s0, l(s0))], thick * .9, sheet, stuff, dense, [*o, 0], scale)
        for sg in (-1, 1): wood(at(mid + sg * mid * .97, z1 + .02), at(mid, top - .06), T, T)
        wood(at(mid - hw, z2), at(mid + hw, z2), T * .95, T)
        if attic: window(h, p0 + X * mid + o * (thick * .5 + .02), X, o, aw, a0, a1, False); wood(at(mid, a1 + .1), at(mid, top - .12))
        else: wood(at(mid, z1 + .05), at(mid, top - .12))
        for sg in (-1, 1): wood(at(mid + sg * mid * .5, z1 + .05), at(mid + sg * mid * .5, z2 - .05), T * .85)


def footing(h, w2, d2, stone=.32):
    step = [.62, .62, 1.6, 9][h.level]
    if h.level == 3: return
    for (x0, y0), (x1, y1) in (((-w2, -d2), (w2, -d2)), ((w2, -d2), (w2, d2)), ((w2, d2), (-w2, d2)), ((-w2, d2), (-w2, -d2))):
        L = math.hypot(x1 - x0, y1 - y0); n = max(1, int(L / step))
        for i in range(n): t = (i + .5) / n; h.scan(STONES[int(B.rng.integers(len(STONES)))], np.array([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, stone * .42]), (L / n * B.rng.uniform(1.15, 1.45), .5, stone * 1.35), math.atan2(y1 - y0, x1 - x0), None, MOSSY, ROCK)


def ridge(h, W, D, y0, y1, z1, pitch, roof, along, eave=.45, side_=.38, lift=.24):
    """A roof over the box x in +-W/2, y in y0..y1. `along` is the axis its ridge follows. Returns the rise."""
    span, lng, mid = ((y1 - y0) / 2, W, (y0 + y1) / 2) if along == "x" else (W / 2, y1 - y0, 0); rise = span * math.tan(math.radians(pitch)); drop = eave * rise / span; thick = .34 if roof == THATCH else .10; top = z1 + rise + lift
    P = (lambda l, s, z: (l, mid + s, z)) if along == "x" else (lambda l, s, z: (s, (y0 + y1) / 2 + l, z)); l2 = lng / 2 + side_
    for sg in (-1, 1): h.roof(P(-l2, sg * (span + eave), z1 - drop + lift), P(l2, sg * (span + eave), z1 - drop + lift), P(-l2, sg * .02, top), P(l2, sg * .02, top), thick, roof, STRAW if roof == THATCH else WOOD if roof == SHINGLE else ROCK, lng * span / math.cos(math.radians(pitch)) * .30)
    if h.level < 2:
        for i in range(int(lng / 1.5) + 1):
            l = -lng / 2 + lng * i / int(lng / 1.5)
            for sg in (-1, 1): h.beam(P(l, sg * (span + eave * .7), z1 - drop * .8 + .03), P(l, sg * .03, z1 + rise - .02), .10, .13)
    if h.level < 3: h.beam(P(-l2, 0, top + thick - .02), P(l2, 0, top + thick - .02), .24, .15, sag=.06)
    return rise


def tall(level, W, D, storeys, pitch, roof, fronts, sides, backs, chimneys, seed, jut=.30, stone=False, gabled=False, attic=False, gate=(.74, 2.4), thin=1.):
    """A house of several storeys, each a little further out over the street than the one below."""
    global THIN; THIN = thin; B.rng = np.random.default_rng(seed); h = House(level, seed); w2, d2 = W / 2, D / 2; z = .32; n = len(storeys)
    if stone: z = 0.
    else: footing(h, w2, d2)
    rise = (w2 if gabled else (D + jut * (n - 1)) / 2) * math.tan(math.radians(pitch))
    for s, H in enumerate(storeys):
        y0 = -d2 - jut * s; z1 = z + H; last = s == n - 1; rock = stone and s == 0; g = rise if last else 0
        side(h, (-w2, y0), (w2, y0), (0, -1), z, z1, fronts[s], g if gabled else 0, rock, gate, attic); side(h, (w2, d2), (-w2, d2), (0, 1), z, z1, backs[s], g if gabled else 0, rock)
        side(h, (w2, y0), (w2, d2), (1, 0), z, z1, sides[s][0], 0 if gabled else g, rock, attic=attic and not gabled); side(h, (-w2, d2), (-w2, y0), (-1, 0), z, z1, sides[s][1], 0 if gabled else g, rock, attic=attic and not gabled)
        if s and jut:                                                  # the floor that reaches out, on its joists
            h.slab([(-w2, y0, z), (w2, y0, z), (w2, y0 + jut + .1, z), (-w2, y0 + jut + .1, z)], .06, PLANK, WOOD, 1.2, (0, 0, -1), 1.4)
            if level < 2:
                for i in range(int(W / .8) + 1): x = -w2 + .1 + (W - .2) * i / int(W / .8); h.beam((x, y0 - .10, z - .06), (x, y0 + .7, z - .06), .13, .14)
        z = z1
    ridge(h, W, D, -d2 - jut * (n - 1), d2, z, pitch, roof, "y" if gabled else "x")
    for cx, cy in chimneys: h.chimney(cx * w2, cy * d2, 0, z + rise + 1.15, .80)
    return h


def church(level, W, D, H, tower, high, spire, seed, bays, pitch=54):
    """A stone nave with a tower at its front, door at the foot, bells at the top."""
    B.rng = np.random.default_rng(seed); h = House(level, seed); w2, d2 = W / 2, D / 2; ty = -d2 - tower / 2 + .5; t2 = tower / 2; X, Y = np.array([1., 0]), np.array([0, 1.])
    pan = lambda a, b, c, d, o, dense=.62: h.slab([a, b, c, d], .55, STONE, ROCK, dense, o, 2.3)
    for sg in (-1, 1):                                                # the long walls: tall windows between buttresses
        o = np.array([sg, 0.]); x = sg * w2
        for i in range(bays):
            a, b = -d2 + D * i / bays, -d2 + D * (i + 1) / bays; m = (a + b) / 2; hw = .48; y0, y1 = H * .30, H * .84; q = lambda s0, s1, z0, z1: pan((x, s0, z0), (x, s1, z0), (x, s1, z1), (x, s0, z1), (sg, 0, 0))
            q(a, b, 0, y0); q(a, m - hw, y0, H); q(m + hw, b, y0, H); q(m - hw, m + hw, y1, H); window(h, (x, m), Y, o, hw, y0, y1, False)
        for i in range(bays + 1): h.chimney(x + sg * .42, -d2 + .35 + (D - .7) * i / bays, 0, H * .86, .78)
    rise = w2 * math.tan(math.radians(pitch))
    for sg in (-1, 1):                                                # the two ends
        y = sg * d2; pan((-w2, y, 0), (w2, y, 0), (w2, y, H), (-w2, y, H), (0, sg, 0)); h.slab([(-w2, y, H), (w2, y, H), (0, y, H + rise)], .5, STONE, ROCK, .9, (0, sg, 0), 2.3)
    window(h, (0, d2 + .3), X, np.array([0, 1.]), .8, H * .4, H * .95, False); ridge(h, W, D, -d2, d2, H, pitch, SHINGLE, "y", .42, .15)
    for k, (o, along) in enumerate((((0, -1), X), ((1, 0), Y), ((0, 1), X), ((-1, 0), Y))):       # the tower
        o_, c = np.array(o, float), np.array([0, ty]) + np.array(o) * t2; P = lambda s, z: (*(c + along * s), z); q = lambda s0, s1, z0, z1: pan(P(s0, z0), P(s1, z0), P(s1, z1), P(s0, z1), (*o, 0)); z0, bell0, bell1, bw = 0, high - 2.7, high - .8, .5
        if k == 0: dw, dt = min(1.05, t2 * .55), min(3.2, H * .75); q(-t2, -dw, 0, dt); q(dw, t2, 0, dt); q(-t2, t2, dt, bell0); door(h, np.array(P(0, .05)), along, o_, dw * 2, dt); window(h, c, along, o_, .32, dt + (bell0 - dt) * .4, dt + (bell0 - dt) * .4 + 1.3, False); h.scan(STONES[2], np.array([c[0], c[1] - .8, .02]), (dw * 2.6, 1.3, .34), 0, None, MOSSY, ROCK) if level < 3 else None
        else: q(-t2, t2, 0, bell0)
        q(-t2, -bw, bell0, high); q(bw, t2, bell0, high); q(-bw, bw, bell1, high); window(h, c, along, o_, bw, bell0, bell1, False)
        e = t2 + .45; E = lambda s, r, z: (*(np.array([0, ty]) + np.array(o) * r + along * s), z); a0, a1 = E(-e, e, high - .25), E(e, e, high - .25); h.roof(a0, a1, E(-.05, .03, high + spire), E(.05, .03, high + spire), .12, SHINGLE, WOOD, 6)
    for sx in (-1, 1): h.chimney(sx * (t2 + .05), ty - t2 - .05, 0, high * .62, .85)
    if level < 3: h.beam((0, ty, high + spire - .1), (0, ty, high + spire + 1.5), .09, .09); h.beam((-.38, ty, high + spire + .95), (.38, ty, high + spire + .95), .08, .08)
    return h


def stall(level, seed):
    B.rng = np.random.default_rng(seed); h = House(level, seed); W, D = 2.9, 1.9
    for x in (-W / 2, W / 2):
        for y, z in ((-D / 2, 2.15), (D / 2, 2.5)): h.beam((x, y, 0), (x, y, z), .10, .10)
        h.beam((x, -D / 2, 2.15), (x, D / 2, 2.5), .08, .08)
    n = [10, 6, 3, 1][level]; z = lambda s, t: 2.18 + .36 * t - .10 * math.sin(math.pi * s) - .05 * math.sin(math.pi * t)                 # cloth sags between its poles
    x_, y_ = lambda s: (s - .5) * (W + .3), lambda t: -D / 2 - .45 + t * (D + .6); p = [h.piece(STRAW) for _ in range(3)]; V, U = [], []
    for j in range(n + 1):
        for i in range(n + 1): s, t = i / n, j / n; V.append((x_(s), y_(t), z(s, t))); U.append((s * 1.6, t * 1.3))
    V, U = np.array(V), np.array(U); q = np.array([j * (n + 1) + i for j in range(n) for i in range(n)]); F = np.vstack([np.column_stack([q, q + 1, q + n + 2]), np.column_stack([q, q + n + 2, q + n + 1])]); own = np.minimum((np.r_[q, q] % (n + 1)) * 3 // max(n, 1), 2); N = normals(V, F)
    for k in range(3):
        if (own == k).any(): h.add(V + N * .008, N, U, F[own == k], CLOTH, p[k]); h.add(V - N * .008, -N, U, F[own == k][:, ::-1], CLOTH, p[k])
    m = max(2, n); hem = np.array([(x_(i / m), y_(0), z(i / m, 0) - d) for d in (0, .26) for i in range(m + 1)]); f = np.array([t for i in range(m) for t in ((i, i + m + 1, i + m + 2), (i, i + m + 2, i + 1))]); nn = np.repeat([[0, -1., 0]], len(hem), 0); u = np.column_stack([hem[:, 0] / 1.8, hem[:, 2]])
    h.add(hem + nn * .008, nn, u, f, CLOTH, p[0]); h.add(hem - nn * .008, -nn, u, f[:, ::-1], CLOTH, p[0])
    if level < 3:
        for j in range(5): h.scan(PLANKS[j % len(PLANKS)], np.array([0, -D / 2 + .12 + j * .18, .92]), (W + .1, .175, .045), 0, None, PLANK, WOOD)
        for j in range(4): h.scan(PLANKS[(j + 1) % len(PLANKS)], np.array([0, -D / 2 + .02, .16 + j * .20]), (W, .19, .035), 0, np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]]), PLANK, WOOD)
    else: h.slab([(-W / 2, -D / 2, 0), (W / 2, -D / 2, 0), (W / 2, -D / 2, .94), (-W / 2, -D / 2, .94)], .04, PLANK, WOOD, 1, (0, -1, 0), 1.2)
    for j in (.35, .85): h.beam((-W / 2, -D / 2 + .05, j), (W / 2, -D / 2 + .05, j), .07, .07)
    return h


def well(level, seed):
    B.rng = np.random.default_rng(seed); h = House(level, seed); R = .95
    if level < 3:
        for row in range(3):
            n = 9
            for i in range(n): a = (i + row * .5) / n * 6.283; h.scan(STONES[(i * 3 + row) % len(STONES)], np.array([math.cos(a) * R, math.sin(a) * R, .14 + row * .27]), (.78, .42, .34), a + math.pi / 2, None, MOSSY, ROCK)
    else: h.chimney(0, 0, 0, .85, 1.9)
    V = np.array([(math.cos(a) * R * .85, math.sin(a) * R * .85, .42) for a in np.arange(10) / 10 * 6.283] + [(0, 0, .42)]); h.add(V, np.repeat([[0, 0, 1.]], 11, 0), V[:, :2] * .02 + .5, np.array([(i, (i + 1) % 10, 10) for i in range(10)]), SHINGLE, h.piece(ROCK))
    for x in (-1, 1): h.beam((x * 1.12, 0, 0), (x * 1.12, 0, 2.3), .14, .14)
    h.beam((-1.25, 0, 1.75), (1.25, 0, 1.75), .13, .13); h.beam((.1, 0, 1.72), (.1, 0, .95), .03, .03); ridge(h, 2.7, 1.7, -.85, .85, 2.15, 42, TILE, "x", .12, .1, .05); return h


def plinth(level, seed):
    B.rng = np.random.default_rng(seed); h = House(level, seed); h.chimney(0, 0, 0, .30, 3.0); h.chimney(0, 0, 0, .55, 2.4); h.chimney(0, 0, 0, 1.75, 1.5); h.chimney(0, 0, 1.70, 1.95, 1.8); return h


def shed(level, seed):
    """An open workshop: a back wall, a side wall, posts and a roof."""
    B.rng = np.random.default_rng(seed); h = House(level, seed); W, D, H = 5.4, 3.8, 2.5; w2, d2 = W / 2, D / 2
    side(h, (w2, d2), (-w2, d2), (0, 1), .05, H, [b_, p_, b_]); side(h, (-w2, d2), (w2, d2), (0, -1), .05, H, [p_, b_, p_]) if level < 3 else None; side(h, (-w2, d2), (-w2, -d2), (-1, 0), .05, H, [b_, p_])
    for x in (-w2, 0, w2): h.beam((x, -d2, 0), (x, -d2, H), .18, .18)
    h.beam((w2, 0, 0), (w2, 0, H), .16, .16); h.beam((-w2 - .1, -d2, H), (w2 + .1, -d2, H), .2, .2); h.beam((w2, -d2, H), (w2, d2, H), .18, .18); ridge(h, W, D, -d2, d2, H, 34, SHINGLE, "x", .45, .3, .12); return h


# --- the scanned fort ---------------------------------------------------------------
def fort(level, name, seed, cells, tris):
    """A piece of the stone fort, cut into blocks that fit together, as masonry comes apart in lumps."""
    B.rng = np.random.default_rng(seed); h = House(level, seed); o = append(f"{RAW}/polyhaven/modular_fort_01/modular_fort_01.blend", lambda n: n == f"modular_fort_01_{name}")[0]
    bm0 = bmesh.new(); bm0.from_mesh(o.data); bmesh.ops.transform(bm0, matrix=o.matrix_basis.to_3x3().to_4x4(), verts=bm0.verts); co = np.array([v.co for v in bm0.verts]); lo, hi = co.min(0), co.max(0); mid = (lo + hi) / 2; mid[2] = lo[2]
    if hi[0] - lo[0] < hi[1] - lo[1] or name == "tower_round": R = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1.]])                                # the kit's walls run along y; ours along x, faces to -y
    else: R = np.eye(3)
    slot = bm0.loops.layers.uv[0]; big = [f for f in bm0.faces if f.material_index == 0 and f.calc_area() > .5]; flat = lambda f: abs(sum((lambda p, q: p[0] * q[1] - p[1] * q[0])(np.array(f.loops[i][slot].uv) - f.loops[0][slot].uv, np.array(f.loops[i + 1][slot].uv) - f.loops[0][slot].uv) for i in range(1, len(f.loops) - 1))) / 2
    metre = math.sqrt(sum(f.calc_area() for f in big) / sum(flat(f) for f in big))                                  # how much wall one length of the picture covers
    def emit(bm, piece):
        bm.normal_update(); V, N, U, F, S = [], [], [], [], []
        for f in bm.faces:
            L = list(f.loops); s = FORT if f.material_index < 3 else STONE; k = len(V); fn = np.array(f.normal)
            for l in L:
                n = sum((np.array(g.normal) * g.calc_area() for g in l.vert.link_faces if g.normal.dot(f.normal) > .78 and g.material_index < 3), np.zeros(3)) if f.material_index < 3 else fn
                V.append((np.array(l.vert.co) - mid) @ R.T); N.append(n @ R.T / max(np.linalg.norm(n), 1e-9)); q = np.array(l.vert.co); a = int(np.argmax(np.abs(fn))); U.append(np.array(l[slot].uv) if f.material_index == 0 else np.delete(q, a) / (metre if f.material_index < 3 else 2.3))
            F += [(k, k + i, k + i + 1) for i in range(1, len(L) - 1)]; S += [s] * (len(L) - 2)
        V, N, U, F, S = (np.array(a) for a in (V, N, U, F, S))
        for s in np.unique(S): f = F[S == s]; used, inv = np.unique(f, return_inverse=True); h.add(V[used], N[used], U[used], inv.reshape(-1, 3), int(s), piece)
    if level > 1:
        me = bpy.data.meshes.new("f"); bm0.to_mesh(me); q = bpy.data.objects.new("f", me); bpy.context.scene.collection.objects.link(q); n = sum(len(f.verts) - 2 for f in bm0.faces); q.modifiers.new("d", "DECIMATE").ratio = min(1, tris[level] / n); bm = bmesh.new(); bm.from_mesh(q.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()); slot = bm.loops.layers.uv[0]; emit(bm, h.piece(ROCK)); bpy.data.objects.remove(q); return h
    seeds = lo + B.rng.random((cells, 3)) * (hi - lo)
    for _ in range(6):                                                  # spread them evenly
        P = lo + B.rng.random((4000, 3)) * (hi - lo); own = np.argmin(((P[:, None] - seeds[None]) ** 2).sum(-1), 1); seeds = np.array([P[own == i].mean(0) if (own == i).any() else seeds[i] for i in range(cells)])
    for i in range(cells):
        bm = bm0.copy(); slot = bm.loops.layers.uv[0]
        for j in range(cells):
            if i == j or not bm.faces: continue
            g = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector((seeds[i] + seeds[j]) / 2), plane_no=Vector(seeds[j] - seeds[i]), clear_outer=True)
            cut = [e for e in g["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_valid and e.is_boundary]
            if len(cut) > 2:
                for f in bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=cut, normal=Vector(seeds[j] - seeds[i]))["geom"]:
                    if isinstance(f, bmesh.types.BMFace): f.material_index = 3
        p = h.piece(ROCK)
        if len(bm.faces) > 3: emit(bm, p)
        bm.free()
    return h


# --- and as they look from very far off: walls and a roof -----------------------------
def outline(boxes, roofs, spires=()):
    """`boxes` are (x0, x1, y0, y1, z0, z1, sheet); `roofs` (x0, x1, y0, y1, z, rise, along, sheet); `spires` (x, y, half, z, rise)."""
    V, N, U, F, Y = [], [], [], [], []
    def face(P, sheet, scale=2.3):
        P = np.array(P, float); n = np.cross(P[1] - P[0], P[2] - P[0]); n /= np.linalg.norm(n) + 1e-9; x = P[1] - P[0]; x /= np.linalg.norm(x); y = np.cross(n, x); k = sum(len(v) for v in V); V.append(P); N.append(np.repeat(n[None], len(P), 0)); U.append(np.column_stack([(P - P[0]) @ x, (P - P[0]) @ y]) / scale); F.extend([(k, k + i, k + i + 1) for i in range(1, len(P) - 1)]); Y.append(np.full(len(P), sheet))
    for x0, x1, y0, y1, z0, z1, s in boxes:
        for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))): face([(*a, z0), (*b, z0), (*b, z1), (*a, z1)], s)
        face([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], s)
    for x0, x1, y0, y1, z, r, along, s in roofs:
        e = .4; w = PLASTER if s != SHINGLE or x1 - x0 > 9 else PLASTER
        if along == "x": m = (y0 + y1) / 2; d = e * r / (m - y0); face([(x0 - e, y0 - e, z - d), (x1 + e, y0 - e, z - d), (x1 + e, m, z + r), (x0 - e, m, z + r)], s); face([(x1 + e, y1 + e, z - d), (x0 - e, y1 + e, z - d), (x0 - e, m, z + r), (x1 + e, m, z + r)], s); face([(x1, y0, z), (x1, y1, z), (x1, m, z + r)], w); face([(x0, y1, z), (x0, y0, z), (x0, m, z + r)], w)
        else: m = (x0 + x1) / 2; d = e * r / (m - x0); face([(x1 + e, y0 - e, z - d), (x1 + e, y1 + e, z - d), (m, y1 + e, z + r), (m, y0 - e, z + r)], s); face([(x0 - e, y1 + e, z - d), (x0 - e, y0 - e, z - d), (m, y0 - e, z + r), (m, y1 + e, z + r)], s); face([(x0, y0, z), (x1, y0, z), (m, y0, z + r)], w); face([(x1, y1, z), (x0, y1, z), (m, y1, z + r)], w)
    for x, y, h, z, r in spires:
        c = [(x - h, y - h, z), (x + h, y - h, z), (x + h, y + h, z), (x - h, y + h, z)]
        for i in range(4): face([c[i], c[(i + 1) % 4], (x, y, z + r)], SHINGLE)
    v = np.vstack(V); return dict(v=v, n=np.vstack(N), u=np.vstack(U), f=np.array(F), y=np.concatenate(Y), p=np.zeros(len(v)), a=np.full(len(v), .62))
def house_outline(W, D, storeys, pitch, roof, stone=False, gabled=False, jut=0.):
    y0 = -D / 2 - jut * (len(storeys) - 1); z = sum(storeys) + (0 if stone else .32); g = storeys[0] if stone else 0; span = W / 2 if gabled else (D / 2 - y0) / 2
    return outline([(-W / 2, W / 2, -D / 2, D / 2, 0, g, STONE)] * bool(g) + [(-W / 2, W / 2, y0, D / 2, g, z, PLASTER)], [(-W / 2, W / 2, y0, D / 2, z, span * math.tan(math.radians(pitch)) + .3, "y" if gabled else "x", roof)])
def church_outline(W, D, H, tower, high, spire, pitch=54): t = tower / 2; ty = -D / 2 - t + .5; return outline([(-W / 2, W / 2, -D / 2, D / 2, 0, H, STONE), (-t, t, ty - t, ty + t, 0, high, STONE)], [(-W / 2, W / 2, -D / 2, D / 2, H, W / 2 * math.tan(math.radians(pitch)), "y", SHINGLE)], [(0, ty, t + .4, high - .2, spire)])
def tower_outline(R, z, n=10): c = [(math.cos(a) * R, math.sin(a) * R) for a in np.arange(n) / n * 2 * math.pi]; o = outline([], [(0, 1, 0, 1, -9, 1, "x", FORT)]); V = np.array([(*p, 0) for p in c] + [(*p, z) for p in c]); q = np.arange(n); r = (q + 1) % n; f = np.vstack([np.column_stack([q, r, r + n]), np.column_stack([q, r + n, q + n]), [(n, n + i, n + i + 1) for i in range(1, n - 1)]]); m = np.column_stack([V[:, :2] / R, np.zeros(2 * n)]); return dict(v=V, n=m, u=np.column_stack([np.r_[q, q] * 2 * math.pi * R / n / 3, V[:, 2] / 3]), f=f, y=np.full(2 * n, FORT), p=np.zeros(2 * n), a=np.full(2 * n, .62))
OUTLINES = [lambda: house_outline(7.6, 5.0, [2.35], 49, THATCH), lambda: house_outline(5.6, 4.6, [2.25], 52, THATCH), lambda: house_outline(9.4, 5.4, [2.5], 46, SHINGLE), lambda: house_outline(6.4, 4.8, [3.3], 50, SHINGLE), lambda: house_outline(6.8, 4.8, [2.2], 53, THATCH), None,
    lambda: house_outline(5.4, 8.2, [2.65, 2.45], 57, TILE, gabled=True, jut=.3), lambda: house_outline(8.4, 6.0, [2.75, 2.45], 47, TILE, True, jut=.3), lambda: house_outline(4.9, 7.4, [2.75, 2.45, 2.35], 60, SHINGLE, True, True, .26), lambda: house_outline(12.6, 7.4, [2.95, 2.6], 45, TILE, True, jut=.36), lambda: church_outline(8.2, 16.5, 6.6, 5.2, 16.5, 9.5), lambda: church_outline(5.6, 8.6, 3.9, 3.0, 8.0, 5.2),
    None, None, lambda: outline([], [(-2.7, 2.7, -1.9, 1.9, 2.5, 1.4, "x", SHINGLE)]), lambda: outline([(-7.41, 7.41, -1.2, 1.2, 0, 8.2, FORT)], []), lambda: outline([(-3.7, 3.7, -1.2, 1.2, 0, 8.2, FORT)], []), lambda: outline([(-3.7, -1.8, -1.2, 1.2, 0, 8.2, FORT), (1.8, 3.7, -1.2, 1.2, 0, 8.2, FORT), (-1.8, 1.8, -1.2, 1.2, 5.2, 8.2, FORT)], []), lambda: tower_outline(7.0, 13.2)]

PLANS = dict(
    gabled=lambda L: tall(L, 5.4, 8.2, [2.65, 2.45], 57, TILE, [[b_, "door", w, b_], [w, w, w]], [([p_, w, p_, b_], [b_, p_, w, p_]), ([b_, w, p_, w, b_], [b_, p_, w, p_, b_])], [[p_, w, p_], [b_, w, b_]], [(.55, .35)], 31, gabled=True, attic=True),
    broad=lambda L: tall(L, 8.4, 6.0, [2.75, 2.45], 47, TILE, [[w, p_, "door", w], [b_, w, w, w, b_]], [([p_, w, p_], [p_, p_, w]), ([b_, w, b_], [b_, w, b_])], [[w, p_, w], [b_, w, p_, w, b_]], [(-.62, .3)], 32, stone=True, attic=True),
    narrow=lambda L: tall(L, 4.9, 7.4, [2.75, 2.45, 2.35], 60, SHINGLE, [["door", w], [w, w, w], [w, b_, w]], [([p_, w, p_], [p_, p_, p_]), ([b_, w, p_, b_], [b_, p_, w, b_]), ([b_, w, p_, b_], [b_, p_, w, b_])], [[p_, p_], [b_, w, b_], [b_, w, b_]], [(-.5, .45)], 33, stone=True, gabled=True, attic=True, jut=.26),
    inn=lambda L: tall(L, 12.6, 7.4, [2.95, 2.6], 45, TILE, [[w, p_, w, "door", w, w], [b_, w, w, w, w, w, w, b_]], [([p_, w, p_], [p_, w, p_]), ([b_, w, w, b_], [b_, w, w, b_])], [[w, p_, p_, w, p_], [b_, w, p_, w, w, p_, w, b_]], [(-.7, .25), (.55, -.1)], 34, stone=True, attic=True, jut=.36, gate=(.95, 2.6), thin=.52),
    church=lambda L: church(L, 8.2, 16.5, 6.6, 5.2, 16.5, 9.5, 35, 4), chapel=lambda L: church(L, 5.6, 8.6, 3.9, 3.0, 8.0, 5.2, 36, 3),
    stall=lambda L: stall(L, 37), well=lambda L: well(L, 38), shed=lambda L: shed(L, 39),
    wall=lambda L: fort(L, "wall_thin_straight_02", 40, 26, (0, 0, 400, 150)), wallhalf=lambda L: fort(L, "wall_thin_straight_04", 41, 13, (0, 0, 150, 80)), gate=lambda L: fort(L, "wall_thin_gate_01", 42, 12, (0, 0, 300, 160)),
    tower=lambda L: fort(L, "tower_round", 43, 44, (0, 0, 1100, 420)), plinth=lambda L: plinth(L, 46))
# What cannot be walked through, for those that are not simply a box: middle and half size, in the plan's own axes (x along the front, z toward the back).
SOLID = dict(church=[[0, 0, 4.4, 8.6], [0, -10.4, 2.7, 2.7]], chapel=[[0, 0, 3.0, 4.6], [0, -5.3, 1.6, 1.6]], stall=[[0, -.55, 1.5, .5]], well=[[0, 0, 1.0, 1.0]], shed=[[0, 1.9, 2.75, .12], [-2.7, 0, .12, 1.9]], gate=[[-2.75, 0, .98, 1.3], [2.75, 0, .98, 1.3]])

if __name__ == "__main__" and "--join" not in sys.argv:
    which = [int(a) for a in sys.argv[1:] if a.isdigit()] or range(len(NAMES))
    for k in which:
        name = NAMES[k]; res = {}; tris = []
        for L in range(4):
            h = PLANS[name](L); a = {q: np.concatenate(v) for q, v in h.out.items()}; tris.append(len(a["f"]))
            if L == 0:
                n = len(h.pieces); assert n < 1000, (name, n); mids, half = np.zeros((n, 3)), np.zeros((n, 3))
                for q in range(n): P = a["v"][a["p"] == q]; P = P if len(P) else np.zeros((1, 3)); mids[q] = (P.max(0) + P.min(0)) / 2; half[q] = np.ptp(P, axis=0) / 2
                size = np.ptp(a["v"], axis=0); res |= dict(mid=mids.astype(np.float32), half=half.astype(np.float32), stuff=np.array(h.pieces, np.int32))
            if L == 1: assert len(h.pieces) == n, (name, "the first two levels must break alike", n, len(h.pieces))
            if L > 1: a["p"][:] = 0
            res |= {f"{q}{L}": a[q].astype(np.float32 if q in "vnu" else np.int32) for q in "vnufyp"}; res[f"a{L}"] = shade(a["v"].astype(float), a["f"]).astype(np.float32)
        W, D = dict(gabled=(5.4, 8.2), broad=(8.4, 6.0), narrow=(4.9, 7.4), inn=(12.6, 7.4)).get(name, (size[0], size[1])); np.savez_compressed(f"{WORK}/town_{k}.npz", size=np.array([W, D, size[2]]), **res); print(name, tris, n, "pieces", size.round(1), "shade", res["a0"].mean().round(2), flush=True)
elif __name__ == "__main__":
    out = dict(n=len(NAMES), names=np.array(NAMES), solid=json.dumps([SOLID.get(k) for k in NAMES]))
    for k in range(len(NAMES)):
        z = np.load(f"{WORK}/town_{k}.npz"); out |= {f"t{k}{q}": z[q] for q in z.files}
    for k, o in enumerate(OUTLINES):
        if o: out |= {f"o{k}{q}": v.astype(np.float32 if q in "vnua" else np.int32) for q, v in o().items()}
    np.savez_compressed(f"{WORK}/town.npz", **out); print("joined", len(NAMES))
