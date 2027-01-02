"""The towns of the kingdom, as the plan has them: Rookhold with its wall, gates, lanes, market and
keep, and the villages along their roads. All of it is built from the houses of the autumn valley
(tools/assets/houses.py and town.py) with that valley's own town builder (tools/assets/settle.py).

    python3 tools/maps/towns.py        lays them out and says how much found room

A plot of the plan is a parcel of land. One or two houses stand on it, doors to the nearest street.
"""
import math, os, sys
import numpy as np
from plan import PLAN, ROOT, UNIT, line, wx, wz
sys.path.insert(0, os.path.join(ROOT, 'tools/assets'))
from settle import Town, SIZE, MIDDLE, unit, GABLED, BROAD, NARROW, INN, CHURCH, CHAPEL, STALL, WELL, SHED, WALL, WALLHALF, GATE, TOWER, PLINTH      # noqa: E402

import remains      # noqa: E402

KILN, SAWPIT = 20, 21                                         # plans of this map's own (src/world/ruins.js)
SIZE |= {KILN: (12.0, 12.0), SAWPIT: (11.5, 9.0)}
HALF = dict(high=3.2, track=2.0, path=1.35, lane=2.1)          # half the width of each kind of road
ROOM = {'Bellwick': 250, 'Barleycross': 270, 'Greycut': 250, 'Cinderwood': 260, 'Reedbank': 150, 'Sheepfold': 140}
spot = lambda p: np.array([float(wx(p[0])), float(wz(p[1]))])
facing = lambda v: math.atan2(v[0], v[1])                     # the yaw whose door looks that way


class Place(Town):
    """One town of the plan. Boxes already taken are kept by neighbourhood, and streets in one table, as there are many."""
    def __init__(self, name, at, square, seed):
        self.q = dict(name=name, x=float(at[0]), z=float(at[1]), y=0.0); self.c = np.array(at, float); self.sq = square; self.rng = np.random.default_rng(seed); self.houses, self.props, self.streets, self.taken, self.bins, self.gates, self.lost = [], [], [], [], {}, [], 0
    def claim(self, box):
        k = len(self.taken); self.taken.append(box); lo, hi = np.floor(box.min(0) / 16).astype(int), np.floor(box.max(0) / 16).astype(int)
        for i in range(lo[0], hi[0] + 1):
            for j in range(lo[1], hi[1] + 1): self.bins.setdefault((i, j), []).append(k)
    def free(self, box, pad=.3, own=None):
        lo, hi = np.floor((box.min(0) - pad) / 16).astype(int), np.floor((box.max(0) + pad) / 16).astype(int); seen = {k for i in range(lo[0], hi[0] + 1) for j in range(lo[1], hi[1] + 1) for k in self.bins.get((i, j), ())}
        for k in seen:
            other, clear = self.taken[k], False
            for P in (box, other):
                e = np.roll(P, -1, 0) - P; n = np.stack([-e[:, 1], e[:, 0]], 1) / np.linalg.norm(e, axis=1)[:, None]; a, b = n @ box.T, n @ other.T
                if ((a.min(1) > b.max(1) + pad) | (b.min(1) > a.max(1) + pad)).any(): clear = True; break
            if not clear: return False
        pts = np.vstack([box, (box + np.roll(box, 1, 0)) / 2, box.mean(0)[None]])
        if own != 'free' and self.streets:
            S = np.array(self.streets); a, e = S[:, :2], S[:, 2:4] - S[:, :2]; v = pts[:, None] - a; t = np.clip((v * e).sum(-1) / np.maximum((e * e).sum(-1), 1e-6), 0, 1); d = np.linalg.norm(v - t[..., None] * e, axis=-1)
            if (d < S[:, 4] + .2).any(): return False
        return own in ('square', 'free') or np.linalg.norm(pts - self.c, axis=1).min() > self.sq + .1
    def set(self, plan, x, z, yaw, pad=.3, own=None, force=False, sink=.10):
        w, d = SIZE.get(plan, (0, 0)); box = self.corners(*(np.array([x, z]) + unit(yaw) * MIDDLE.get(plan, 0)), yaw, w, d) if w else None
        if w and not force and not self.free(box, pad, own): return False
        if w: self.claim(box)
        self.houses.append(dict(plan=int(plan), x=float(x), z=float(z), sink=sink, yaw=float(yaw), hamlet=self.q['name'])); return True
    def nearest(self, p):
        """The nearest place on a street, and how far its edge is."""
        S = np.array(self.streets); a, e = S[:, :2], S[:, 2:4] - S[:, :2]; t = np.clip(((p - a) * e).sum(1) / np.maximum((e * e).sum(1), 1e-6), 0, 1); q = a + t[:, None] * e; d = np.linalg.norm(q - p, axis=1) - S[:, 4]; k = int(d.argmin()); return q[k], float(d[k])

    def roads(self, half, paved, room):
        """Every road of the plan that comes through here."""
        for r in PLAN['roads']:
            if r['kind'] == 'lane' and not r['id'].startswith(self.q['name']): continue
            P = line(r['points']); near = np.linalg.norm(P - self.c, axis=1) < room
            for k in range(len(P) - 1):
                if near[k] or near[k + 1]: self.streets.append([*P[k], *P[k + 1], half(r), paved(r)])

    def plot(self, b, plans, fill=1, room=.15, sheds=0.):
        """A parcel: as many houses side by side as fit on its front, up to `fill`, door to the nearest street."""
        _, cx, cy, front, deep, turn, _ = b; c = spot((cx, cy)); F, D = front * UNIT, deep * UNIT; a = math.radians(turn); u, n = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]); q, _ = self.nearest(c)
        if (q - c) @ n < 0: n = -n
        row, left = [], F + .3
        while len(row) < fill:
            can = [k for k in plans if SIZE[k][0] <= left]
            if not can: break
            k = int(self.rng.choice(can)); row.append(k); left -= SIZE[k][0] + room
        if not row: row = [min(plans, key=lambda k: SIZE[k][0])]; left = F - SIZE[row[0]][0]
        at, set_ = -F / 2 + max(left, 0) * self.rng.uniform(.3, .7), 0
        for k in row:
            w, d = SIZE[k]; base = c + u * (at + w / 2) + n * (max(D / 2 - d / 2 - .4, 0)); at += w + room; yaw = facing(n) + self.rng.normal() * .015
            for back, side in ((0, 0), (1, 0), (2.2, 0), (-1.2, 0), (1, 1.5), (1, -1.5), (3.6, 0), (3.6, 2.5), (3.6, -2.5), (5.2, 0)):      # a step aside where a street or a neighbour is in the way
                if self.set(k, *(base - n * back + u * side), yaw): set_ += 1; break
            else: self.lost += 1
        if set_ and self.rng.random() < sheds: self.set(SHED, *(c - n * (D / 2 + 1.5) + u * self.rng.uniform(-3, 3)), facing(n) + self.rng.choice([0, math.pi / 2]))
        return set_

    def wall(self, ring, gates, way_in=None, close=True):
        """Towers at the corners of a ring and lengths of wall between them; twin towers where there is a gate."""
        P = [spot(p) for p in ring]; P = P[:-1] if np.allclose(P[0], P[-1]) else P; m = len(P); mid = np.mean(P, 0); ends = []
        for i, p in enumerate(P):
            a, b = P[i - 1] - p, P[(i + 1) % m] - p; a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); o = -(a + b); o = o / np.linalg.norm(o) if np.linalg.norm(o) > .05 else np.array([-b[1], b[0]])
            if o @ (p - mid) < 0: o = -o
            if any(np.linalg.norm(spot(g) - p) < 3 for g in gates):
                t = np.array([o[1], -o[0]]); t = t if t @ a > 0 else -t; yaw = facing(o); self.houses.append(dict(plan=GATE, x=p[0], z=p[1], sink=.12, yaw=yaw, hamlet=self.q['name'])); self.gates.append([float(p[0] + o[0] * 9), float(p[1] + o[1] * 9), yaw]); pair = [p + t * 10.6, p - t * 10.6]
                self.streets.append([*(p - o * 16), *(p + o * 16), 1.75, 1.0])
            else: pair = [p, p]
            for q in pair[:1] if pair[0] is pair[1] else pair: self.houses.append(dict(plan=TOWER, x=q[0], z=q[1], sink=.6, yaw=facing(o) + i * 1.3, hamlet=self.q['name'])); self.claim(self.corners(*q, facing(o), 14.5, 14.5))
            ends.append(pair)
        for i in range(m):
            a, b = ends[i][1], ends[(i + 1) % m][0]; L = np.linalg.norm(b - a); e = (b - a) / L; o = np.array([-e[1], e[0]]); o = o if o @ ((a + b) / 2 - mid) > 0 else -o; span = L - 2 * 6.6; n = max(1, math.ceil(span / 7.35)); s = 6.6; step = span / n; k = 0
            self.claim(self.corners(*((a + b) / 2), facing(o), L, 2.7))
            while k < n: two = k + 1 < n; c = a + e * (s + (step if two else step / 2)); self.houses.append(dict(plan=WALL if two else WALLHALF, x=c[0], z=c[1], sink=.4, yaw=facing(o), hamlet=self.q['name'])); s += step * (2 if two else 1); k += 2 if two else 1

    def done(self, kind, r, grid, each, least):
        """What the game wants to know of it: its streets, and where in it people live."""
        home = [h for h in self.houses if h['plan'] < 5 or 5 < h['plan'] < 10]; cells = {}
        for h in home: cells.setdefault((round((h['x'] - self.c[0]) / grid), round((h['z'] - self.c[1]) / grid)), []).append(h)
        parts = [[round(float(np.mean([h['x'] for h in L])), 1), round(float(np.mean([h['z'] for h in L])), 1), int(min(max(round(len(L) * each), 4), 14))] for L in cells.values() if len(L) >= least]
        if kind == 'city': parts = [[*self.c.round(1).tolist(), 40]] + [p for p in parts if math.hypot(p[0] - self.c[0], p[1] - self.c[1]) > 46]
        self.q |= dict(kind=kind, r=float(r), square=[*self.c.round(2).tolist(), self.sq], streets=[[round(float(v), 2) for v in s] for s in self.streets], count=len(self.houses), gates=[[round(float(v), 2) for v in g] for g in self.gates], parts=parts); self.q.pop('y'); return self


def rookhold():
    market = np.array([spot(p) for p in PLAN['landmarks']['market']]); T = Place('Rookhold', market.mean(0) + [0, -4], 30.0, 5); main = {'Rookhold 1', 'Rookhold 2', 'Rookhold 4'}; T.wall(PLAN['capitalWall'], [g for g in PLAN['gates']])
    T.roads(lambda r: 3.3 if r['id'] in main else 2.3 if r['kind'] == 'lane' else HALF[r['kind']], lambda r: 1.0 if r['id'] in main else .85 if r['kind'] == 'lane' else .5, 640)
    # The high keep: a wall of its own on the rise in the west, a hall, a chapel and lodgings within.
    fort = list(PLAN['landmarks']['fort']); lane = np.array(next(r for r in PLAN['roads'] if r['id'] == 'Rookhold 21')['points'], float); K = spot(PLAN['landmarks']['keep'])
    for i, p in enumerate(fort):                               # the gate is where the lane to the keep meets the wall
        q = fort[(i + 1) % len(fort)]; a, b = np.array(p, float), np.array(q, float); u, v = b - a, lane[1] - lane[0]; det = u[0] * v[1] - u[1] * v[0]; w = lane[0] - a; s, t = (w[0] * v[1] - w[1] * v[0]) / det, (w[0] * u[1] - w[1] * u[0]) / det
        if 0 < s < 1 and 0 < t < 1: door = (a + u * s).tolist(); fort.insert(i + 1, door); break
    T.wall(fort, [door]); T.streets.append([*spot(door), *(K + (spot(door) - K) * .3), 2.6, 1.0])
    o = (spot(door) - K) / np.linalg.norm(spot(door) - K); t = np.array([o[1], -o[0]])
    for a in (-1, 1):
        for b in (-1, 1): c = K - o * 26 + t * 21 * a + o * 17 * b; T.houses.append(dict(plan=TOWER, x=c[0], z=c[1], sink=.5, yaw=facing(o) + a, hamlet='Rookhold')); T.claim(T.corners(*c, facing(o), 15, 15))
    for c, w, yaw in ((K - o * 26 + t * 21, 22, facing(t)), (K - o * 26 - t * 21, 22, facing(-t)), (K - o * 43, 28, facing(-o)), (K - o * 9, 28, facing(o))):      # the keep's own four walls, its gate to the court
        e = np.array([math.cos(yaw), -math.sin(yaw)]); n = round(w / 7.3)
        for k in range(n):
            p = c + e * (k - (n - 1) / 2) * 7.2; gate = yaw == facing(o) and abs(k - (n - 1) / 2) < .6 and not any(h['plan'] == GATE and math.hypot(h['x'] - p[0], h['z'] - p[1]) < 9 for h in T.houses); T.houses.append(dict(plan=GATE if gate else WALLHALF, x=p[0], z=p[1], sink=.12 if gate else .4, yaw=yaw, hamlet='Rookhold'))
    T.claim(T.corners(*(K - o * 26), facing(o), 60, 50)); T.claim(T.corners(*(K + o * 20), facing(o), 90, 60)); T.set(INN, *(K + o * 14 + t * 30), facing(-t), own='free'); T.set(INN, *(K + o * 14 - t * 30), facing(t), own='free'); T.set(CHAPEL, *(K + o * 36 - t * 30), facing(t), own='free'); T.set(WELL, *(K + o * 10), facing(o), own='free')
    b = next(q for q in PLAN['buildings'] if q[0] == 'Cathedral'); C = spot(b[1:3]); way = T.c - C; way = np.array([math.copysign(1, way[0]), 0.]); a = math.radians(b[5]); way = np.array([way[0] * math.cos(a), way[0] * math.sin(a)]); T.set(CHURCH, *C, facing(way), own='free', force=True); T.claim(T.corners(*C, facing(way), 26, 44)); T.streets.append([*(C + way * 17), *T.nearest(C + way * 40)[0], 3.0, 1.0])
    # The market, and what stands round it.
    for p, q in zip(market, np.roll(market, -1, 0)): T.streets.append([*(T.c + (p - T.c) * .72), *(T.c + (q - T.c) * .72), 5.0, .95])
    bear = [math.atan2(*(np.array(s[2:4]) - s[:2])) for s in T.streets[:3]]; T.set(PLINTH, *T.c, 0., own='square'); T.set(WELL, *(T.c + [9., 4.]), .4, own='square')
    for R, n in ((14., 11), (21., 16)): T.stalls(R, [.3, .3 + math.pi / 2, .3 + math.pi, .3 + 1.5 * math.pi], n)
    lots = [b for b in PLAN['buildings'] if b[0] == 'Rookhold']; lots.sort(key=lambda b: np.linalg.norm(spot(b[1:3]) - T.c)); inns = 0; kept = 0; terrace = []
    for b in lots:
        d = np.linalg.norm(spot(b[1:3]) - T.c); edge = min(np.linalg.norm(spot(b[1:3]) - spot(p)) for p in PLAN['capitalWall'])
        if inns < 5 and b[3] * UNIT > 13.3 and d > 40 + inns * 70 and T.plot(b, [INN]): inns += 1; kept += 1; continue
        tall = [GABLED, GABLED, NARROW, NARROW, BROAD]; kept += T.plot(b, tall if d < 300 else tall + [BROAD, 0, 2, 3], 2 if d < 360 or b[3] * UNIT > 15 else 1, sheds=.0 if d < 300 else .25) > 0
    # Between the parcels: rows of tall houses right on the main streets and round the market. These are not on the plan, which gives the parcels only.
    n0 = len(T.houses); tall = [GABLED, GABLED, NARROW, NARROW, BROAD]; M = [T.c + (p - T.c) * .72 for p in market]; M = [T.c + (p - T.c) * 1.0 for p in M]; T.line(M + M[:1], 5.0, tall, (.15, .6))
    for r in PLAN['roads']:
        if r['id'] in main | {'Rookhold 3', 'Rookhold 5', 'Rookhold 6', 'Rookhold 9'}: T.line(line(r['points']), 3.3 if r['id'] in main else 2.3, tall, (.15, 1.4) if r['id'] in main else (.4, 5.), limit=430 if r['id'] in main else 260)
    rows = len(T.houses) - n0
    T.dressed([h for h in T.houses if h['plan'] in (INN, STALL, WELL, SHED) or T.rng.random() < .55]); k = T.kinds; T.thing(*T.c, k['STATUE'], 0., 13., 1.84); T.q['tree'] = (T.c + [-11., 5.]).round(2).tolist()
    for i in range(3): a = i * 2.1; p = T.c + [-11., 5.] + unit(a) * 2.4; T.thing(*p, k['BENCH'], a)
    R = max(np.linalg.norm(spot(p) - T.c) for p in PLAN['capitalWall']); T.done('city', R + 10, 74., .9, 3); print(f"Rookhold: {kept} of {len(lots)} plots, {len(T.houses)} buildings ({rows} in rows along the streets), {T.lost} found no room, {len(T.q['parts'])} quarters, {len(T.props)} things"); return T


def village(name):
    at = spot(PLAN['anchors'][name]); T = Place(name, at, 11.0, sum(map(ord, name))); T.roads(lambda r: HALF[r['kind']], lambda r: 0., ROOM[name])
    if name == 'Cinderwood': T.set(KILN, *(at + remains.KILN_AT), remains.KILN_YAW, own='square', force=True, sink=.05); T.set(SAWPIT, *(at + remains.PIT_AT), remains.PIT_YAW, own='square', force=True, sink=.05)
    lots = [b for b in PLAN['buildings'] if b[0] == name]; lots.sort(key=lambda b: np.linalg.norm(spot(b[1:3]) - at)); inn = len(lots) < 20; kept = 0
    for b in lots:
        if not inn and b[3] * UNIT > 15 and T.plot(b, [INN]): inn = True; kept += 1; continue
        kept += T.plot(b, [0, 1, 2, 3, 4, 2, 0] if T.rng.random() > .15 else [BROAD, GABLED], 1, sheds=.35) > 0
    for i in range(24):
        a = i * .7 + .5
        if T.set(WELL, *(at + unit(a) * (6.5 + i * .25)), a, own='square'): break
    T.dressed(T.houses); k = T.kinds
    for i in range(40):                                       # the fire, in a clear place by the crossing, and a tree over the green
        p = at + unit(i * .9 + 2.) * (9 + i * .35)
        if T.free(T.corners(*p, 0, 4, 4), own='square'): T.q['fire'] = p.round(2).tolist(); T.claim(T.corners(*p, 0, 4, 4)); T.thing(*p, k['FIRE']); T.thing(p[0] + 1.6, p[1] + .4, k['STUMP'], 1., .55); T.thing(p[0] - .4, p[1] + 1.8, k['LOG'], .2, .5); break
    for i in range(40):
        p = at + unit(i * .9 + 4.4) * (11 + i * .4)
        if name != 'Cinderwood' and T.free(T.corners(*p, 0, 5, 5), own='square'): T.q['tree'] = p.round(2).tolist(); [T.thing(*(p + unit(j * 2.1) * 2.3), k['BENCH'], j * 2.1) for j in range(3)]; break
    r = max([np.linalg.norm(spot(b[1:3]) - at) for b in lots]) + 24; T.done('village', r, 62., 2.2, 1); print(f"{name}: {kept} of {len(lots)} plots, {len(T.houses)} buildings, {T.lost} found no room, {len(T.q['parts'])} quarters, {len(T.props)} things"); return T


def dressed(self, some): every = self.houses; self.houses = some; Town.dress(self); self.houses = every
Place.dressed = dressed


def alone():
    """Buildings that stand by themselves. The plan's mill and windmill have no likeness among these houses yet: a tall house and a shed stand for them."""
    c = spot(PLAN['biomes'].get('chapelAt', (464, 729))); out = [dict(plan=CHAPEL, x=c[0], z=c[1], sink=.1, yaw=facing(spot((458, 727)) - c), hamlet='The chapel')]
    for (x, y), plan, name in ((PLAN['landmarks']['mill'], BROAD, 'The mill'), (PLAN['landmarks']['windmill'], NARROW, 'The windmill')): c = spot((x, y)); out.append(dict(plan=plan, x=c[0], z=c[1], sink=.1, yaw=.6, hamlet=name)); out.append(dict(plan=SHED, x=c[0] + 9, z=c[1] + 3, sink=.1, yaw=.6, hamlet=name))
    return out


def far(h, x, z):
    """How far places are from a building's walls."""
    w, d = SIZE.get(h['plan'], (0, 0)); c, s = math.cos(h['yaw']), math.sin(h['yaw']); dx, dz = x - h['x'], z - h['z']; u, v = dx * c - dz * s, dx * s + dz * c - MIDDLE.get(h['plan'], 0); return np.hypot(np.maximum(abs(u) - w / 2, 0), np.maximum(abs(v) - d / 2, 0))


def trees(T, zone, wood):
    """Trees that somebody planted: the plan's own orchard, hedge and roadside trees, those in yards and courts, and along the roads.
    Rows of x, z, size and how much fresh green there is in the crown. `zone(x, z)` is how deep in winter a place is, `wood(x, z)` how deep in a forest."""
    rng = np.random.default_rng(31); out = [[*spot(p), rng.uniform(.75, 1.25), 0.] for p in PLAN['fixedTreeCandidates']]
    for b in PLAN['buildings']:
        if b[6] not in ('town plot', 'homestead'): continue
        c = spot(b[1:3]); a = math.radians(b[5]); n = np.array([-math.sin(a), math.cos(a)]); u = np.array([n[1], -n[0]]); D = b[4] * UNIT; town = b[0] == 'Rookhold'
        for k in range(1 if town else 4):
            if town and rng.random() > .62: continue
            s = rng.choice([-1, 1]); p = c + n * s * (D / 2 + rng.uniform(1.5, 6 if town else 16)) + u * rng.uniform(-.7, .7) * b[3] * UNIT * (1 if town else 1.6); out.append([*p, rng.uniform(.6, 1.05) if town else rng.uniform(.75, 1.25), 0.])
    for t in T:
        if t.q['name'] == 'Cinderwood': out += [[*remains.turned(t.c + remains.KILN_AT, remains.KILN_YAW, u, v), s, 0.] for u, v, s in ((-8.5, -5.5, 1.75), (9.0, -3.0, 1.9), (-3.5, -11.0, 1.5))]      # the great dead trees that lean away from the kiln
    gates = [np.array(g[:2]) for t in T if t.q['name'] == 'Rookhold' for g in t.gates[:6]]
    for r in PLAN['roads']:
        if r['kind'] == 'lane': continue
        P = line(r['points']); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; half = HALF[r['kind']]; s = 6.0
        while s < L[-1]:
            p = np.array([np.interp(s, L, P[:, 0]), np.interp(s, L, P[:, 1])]); q = np.array([np.interp(s + 1, L, P[:, 0]), np.interp(s + 1, L, P[:, 1])]); t = (q - p) / max(np.linalg.norm(q - p), 1e-6); n = np.array([-t[1], t[0]]); g = min(np.linalg.norm(p - a) for a in gates); close = g < 420 and r['kind'] != 'path'
            gap = rng.uniform(7.5, 11) if close and g < 130 else rng.uniform(11, 21) if close else rng.uniform(16, 60) if r['kind'] != 'path' else rng.uniform(30, 110)
            if wood(*p) < .5:
                for side in ((-1, 1) if close else (rng.choice([-1, 1]),)):
                    if rng.random() < (.9 if close else .8): fresh = (.18 * max(0, 1 - g / 420) + (.95 * max(0, 1 - g / 125) ** .6 if g < 125 else 0)) * rng.uniform(.5, 1.15) * (rng.random() < .8) if r['kind'] != 'path' else 0; out.append([*(p + n * side * (half + rng.uniform(2.0, 4.2)) + t * rng.uniform(-2, 2)), rng.uniform(.9, 1.35), float(np.clip(fresh, 0, 1))])
            s += gap
    return np.array(out, np.float32)


def arrivals(T):
    """Where somebody who travels there sets foot: on the road, a little way off, looking in. Rookhold's is before the south gate."""
    for t in T:
        if t.q['name'] == 'Rookhold': c = spot((491, 567)); o = (c - t.c) / np.linalg.norm(c - t.c); p = c + o * 46; to = t.c
        else:
            far = 75 if len(t.houses) > 14 else 55; best = None
            for r in PLAN['roads']:
                if r['kind'] not in ('high', 'track'): continue
                P = line(r['points']); d = np.linalg.norm(P - t.c, axis=1)
                for i in np.flatnonzero((d[:-1] - far) * (d[1:] - far) <= 0):
                    k = (far - d[i]) / (d[i + 1] - d[i] + 1e-9); q = P[i] + (P[i + 1] - P[i]) * k; score = (r['kind'] != 'high', -q[1] if t.q['name'] == 'Bellwick' else 0)
                    if best is None or score < best[0]: best = (score, q)
            p = best[1] if best else t.c + np.array([0., far]); to = t.c
        d = to - p; t.q['arrive'] = [round(float(p[0]), 2), round(float(p[1]), 2), round(math.atan2(-d[0], -d[1]), 3)]


def settle(ground, lent, pall):
    """All of it, set down on the land. `ground(x, z)` gives heights, `pall(x, z)` how deep in the Pall a place is. Returns the towns, and the rows of houses and things."""
    T = [rookhold()] + [village(n) for n in ROOM]; arrivals(T); remains.lay(next(t for t in T if t.q['name'] == 'Cinderwood'), pall, lambda r: HALF[r['kind']]); names = [h['name'] for h in lent['hamlets']] + [t.q['name'] for t in T]; H = [h for t in T for h in t.houses] + alone(); rows, things = [], []
    for h in H:
        k = h['plan']; w, d = {WALL: (14.8, 2.5), WALLHALF: (7.4, 2.5), TOWER: (15.8, 15.8), GATE: (7.4, 2.7)}.get(k) or SIZE[k]; c, s = math.cos(h['yaw']), math.sin(h['yaw']); m = MIDDLE.get(k, 0); g = [float(ground(h['x'] + u * w / 2 * c + (v * d / 2 + m) * s, h['z'] - u * w / 2 * s + (v * d / 2 + m) * c)) for u in (-1, 0, 1) for v in (-1, 0, 1)]
        h['y'] = (min(g) if k in (WALL, WALLHALF, TOWER) else float(np.mean(g))) - h['sink']; h['slope'] = max(g) - min(g); rows.append([k, h['x'], h['z'], h['y'], h['yaw'], names.index(h['hamlet']) if h['hamlet'] in names else -1])
    for h in lent['houses']: rows.append([h['plan'], h['x'], h['z'], h['y'], h['yaw'], names.index(h['hamlet'])])
    print('  steepest under a house:', round(max(h['slope'] for h in H if h['plan'] not in (WALL, WALLHALF, TOWER)), 2), 'm; under the walls', round(max(h['slope'] for h in H), 2))
    for t in T:
        near = {}
        for h in t.houses:
            if h['plan'] in (WALL, WALLHALF, TOWER): continue
            for a in (-1, 0, 1):
                for b in (-1, 0, 1): near.setdefault((int(h['x'] // 16) + a, int(h['z'] // 16) + b), []).append(h)
        for o in t.props:
            y, best, k = float(ground(o['x'], o['z'])), 9., None
            for h in near.get((int(o['x'] // 16), int(o['z'] // 16)), ()):
                q = float(far(h, o['x'], o['z']))
                if q < best: best, k = q, h
            if k: f = min(max((2.4 - best) / 2.0, 0), 1); f = f * f * (3 - 2 * f); y += (k['y'] + k['sink'] - y) * f
            things.append([o['kind'], o['x'], o['z'], y + o['y'], o['yaw'], o['scale'], o['lean']])
    for o in lent['props']: things.append([o[k] for k in ('kind', 'x', 'z', 'y', 'yaw', 'scale', 'lean')])
    return T, np.array(rows, np.float32), np.array(things, np.float32)


if __name__ == '__main__':
    from PIL import Image, ImageDraw
    S = 3.0; T = [rookhold()] + [village(n) for n in ROOM]
    for t in T[:2] + T[4:5]:
        R = t.q['r'] + 30; n = int(2 * R * S if R < 400 else 2 * R * 1.5); k = n / (2 * R); im = Image.new('RGB', (n, n), (96, 104, 70)); d = ImageDraw.Draw(im); at = lambda p: ((p[0] - t.c[0] + R) * k, (p[1] - t.c[1] + R) * k)
        for s in t.streets: d.line([at(s[:2]), at(s[2:4])], fill=(176, 164, 140), width=max(1, int(2 * s[4] * k)))
        for h in t.houses:
            w, e = {WALL: (14.8, 2.5), WALLHALF: (7.4, 2.5), TOWER: (15.8, 15.8), GATE: (7.4, 2.7)}.get(h['plan']) or SIZE[h['plan']]; box = t.corners(*(np.array([h['x'], h['z']]) + unit(h['yaw']) * MIDDLE.get(h['plan'], 0)), h['yaw'], w, e); d.polygon([at(p) for p in box], fill={GATE: (200, 60, 40), STALL: (70, 110, 180), WELL: (60, 160, 200), SHED: (120, 90, 60), INN: (220, 170, 60), CHURCH: (230, 230, 240), CHAPEL: (230, 230, 240)}.get(h['plan'], (110, 104, 100) if h['plan'] > 14 else (150, 74, 52) if h['plan'] > 5 else (172, 132, 74)))
        for q in t.q['parts']: x, y = at(q); d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(255, 255, 0))
        im.save(os.path.join(ROOT, '.cache', f"town_{t.q['name'].lower()}.png"))
