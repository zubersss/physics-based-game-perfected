"""Lays out market towns and a walled city: streets, a square, houses along both sides of every street,
stalls, wells, gates and walls. Used by world.py, which finds the ground and the roads that lead there.

A house's yaw turns its door toward +z; all lengths in metres. Plans are numbered as in houses.py and town.py.
"""
import math
import numpy as np

GABLED, BROAD, NARROW, INN, CHURCH, CHAPEL, STALL, WELL, SHED, WALL, WALLHALF, GATE, TOWER, PLINTH = range(6, 20)
SIZE = {0: (7.6, 5.0), 1: (5.6, 4.6), 2: (9.4, 5.4), 3: (6.4, 4.8), 4: (6.8, 4.8), GABLED: (5.7, 8.5), BROAD: (8.7, 6.3), NARROW: (5.2, 7.7), INN: (12.9, 7.7), CHURCH: (9.6, 22.4), CHAPEL: (7.0, 13.0), STALL: (3.4, 2.6), WELL: (2.6, 2.6), SHED: (5.8, 4.4), PLINTH: (3.2, 3.2)}
MIDDLE = {CHURCH: 2.3, CHAPEL: 1.4}                                  # how far a plan's middle lies toward its front from where it is set down
SIDE = 14.82 * 4; TOWERS = 10; RIM = SIDE / 2 / math.sin(math.pi / TOWERS); FACE = RIM * math.cos(math.pi / TOWERS)       # the city wall: ten sides of four lengths each
unit = lambda a: np.array([math.sin(a), math.cos(a)])                 # the way a yaw faces
apart = lambda a, b: abs((a - b + math.pi) % (2 * math.pi) - math.pi)


class Town:
    def __init__(self, q, kind, roads, rng):
        """`roads` are the bearings, seen from the middle, by which the ways come in."""
        self.q, self.kind, self.rng = q, kind, rng; self.c = np.array([q["x"], q["z"]]); self.houses, self.props, self.streets, self.taken = [], [], [], []
        spokes = []
        for a in sorted(roads):
            if all(apart(a, b) > .6 for b in spokes): spokes.append(a)
        self.spokes = spokes; self.city() if kind == "city" else self.town()
        q |= dict(kind=kind, r=self.r, square=[*self.c.tolist(), self.sq], streets=[[round(float(v), 2) for v in s] for s in self.streets], count=len(self.houses)); q["gates"] = [[round(float(v), 2) for v in g] for g in self.gates]

    # --- what is where ---
    def street(self, pts, half, paved):
        pts = [np.array(p, float) for p in pts]; self.streets += [[*a, *b, half, paved] for a, b in zip(pts, pts[1:])]; return pts
    def corners(self, x, z, yaw, w, d, pad=0.):
        f = unit(yaw); s = np.array([f[1], -f[0]]); return np.array([[x, z] + s * a * (w / 2 + pad) + f * b * (d / 2 + pad) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    def free(self, box, pad=.3, own=None):
        for other in self.taken:                                      # two boxes are clear if some line parts them
            clear = False
            for P in (box, other):
                for i in range(4):
                    e = P[(i + 1) % 4] - P[i]; n = np.array([-e[1], e[0]]) / np.linalg.norm(e); a, b = box @ n, other @ n
                    if a.min() > b.max() + pad or b.min() > a.max() + pad: clear = True; break
                if clear: break
            if not clear: return False
        pts = np.vstack([box, (box + np.roll(box, 1, 0)) / 2, box.mean(0)[None]])
        for ax, az, bx, bz, half, _ in self.streets:
            a, e = np.array([ax, az]), np.array([bx - ax, bz - az]); t = np.clip((pts - a) @ e / (e @ e), 0, 1); d = np.linalg.norm(pts - a - t[:, None] * e, axis=1).min()
            if d < half + .2: return False
        return np.linalg.norm(pts - self.c, axis=1).min() > self.sq + .1 or own == "square"
    def set(self, plan, x, z, yaw, pad=.3, own=None, force=False, sink=.10):
        w, d = SIZE.get(plan, (0, 0)); f = unit(yaw); box = self.corners(*(np.array([x, z]) + f * MIDDLE.get(plan, 0)), yaw, w, d)
        if w and not force and not self.free(box, pad, own): return False
        if w: self.taken.append(box)
        self.houses.append(dict(plan=plan, x=float(x), z=float(z), y=self.q["y"] - sink, yaw=float(yaw), hamlet=self.q["name"])); return True
    def put(self, h, u, v, kind, turn=0, scale=1., lift=0., lean=0.):
        """A thing by a house: u along its front, v out from it."""
        f = unit(h["yaw"]); s = np.array([f[1], -f[0]]); p = np.array([h["x"], h["z"]]) + s * u + f * (v + SIZE[h["plan"]][1] / 2); self.thing(*p, kind, h["yaw"] + math.radians(turn), scale, lift, lean)
    def thing(self, x, z, kind, yaw=0., scale=1., lift=0., lean=0.): self.props.append(dict(kind=kind, x=float(x), z=float(z), y=self.q["y"] + lift, yaw=float(yaw), scale=scale, lean=math.radians(lean)))

    def line(self, pts, half, plans, gap, sides=(1, -1), limit=1e9, first=0., own=None):
        """Houses along a street, door to the street, as tight as `gap` allows."""
        P = np.array(pts, float); seg = np.linalg.norm(np.diff(P, axis=0), axis=1); S = np.r_[0, np.cumsum(seg)]; at = lambda s: np.array([np.interp(s, S, P[:, 0]), np.interp(s, S, P[:, 1])]); n0 = len(self.houses)
        for sg in sides:
            s = first
            while s < S[-1]:
                plan = int(self.rng.choice(plans)); w, d = SIZE[plan]; m = s + w / 2
                if m > S[-1]: break
                t = at(min(m + 1, S[-1])) - at(max(m - 1, 0)); t /= np.linalg.norm(t); n = np.array([-t[1], t[0]]) * sg; back = self.rng.uniform(0, .5) + (1.2 if plan < 5 else .35); p = at(m) + n * (half + back + d / 2); yaw = math.atan2(-n[0], -n[1]) + self.rng.normal() * .02
                if np.linalg.norm(p - self.c) + d / 2 < limit and self.set(plan, *p, yaw, own=own): s = m + w / 2 + self.rng.uniform(*gap)
                else: s += 1.3
        return self.houses[n0:]

    def dress(self):
        """Things that stand about by doors and in corners. Kinds as in props.py."""
        BARREL, BUCKET, TRAY, BASKET, CRATE, LADDER, LANTERN, WHEEL, STOOL, TABLE, STUMP, AXE, BROOM, JUG, FIRE, LOG, BARK, BENCH, STATUE, VASE, APPLE, CASK = range(22); r = self.rng
        for h in self.houses:
            k = h["plan"]
            if k in (0, 1, 2, 3, 4, GABLED, BROAD, NARROW):
                side = SIZE[k][0] / 2; tall = k > 5
                for kit in r.permutation(8)[:2 if tall else 3]:
                    u = (side - .8) * (1 if kit % 2 else -1); out = .38 if tall else .55
                    if kit == 0: self.put(h, u, out, BARREL)
                    if kit == 1: self.put(h, u, out, CRATE, 90); self.put(h, u, out, BASKET, 10, 1.4, .46)
                    if kit == 2: self.put(h, u, out + .1, BENCH)
                    if kit == 3: self.put(h, side - .3, .38, LADDER, 0, 1.75, 0, 14) if not tall else self.put(h, u, out, CASK)
                    if kit == 4 and not tall: self.put(h, u, 1.6, WHEEL, 200, 1.05); self.put(h, u * .9, 2.4, STOOL, 10)
                    if kit == 5: self.put(h, u, out, VASE, 0, 1.6); self.put(h, u - .45, out + .1, VASE, 80, 1.2)
                    if kit == 6: self.put(h, u, .5, BUCKET, 25); self.put(h, u * .8, .40, BROOM, 0, 1.05, 0, 9)
                    if kit == 7: self.put(h, side - .5, .45, BASKET, 40, 1.5); self.put(h, side - 1.0, .5, JUG, 0, 1.2)
            if k == INN:
                for u, a in ((-4.4, 5), (4.2, -8)): self.put(h, u, 1.5, TABLE, a); self.put(h, u, 1.5, JUG, 40, 1.1, .8); self.put(h, u + .3, 1.55, JUG, 90, .8, .8); self.put(h, u - .8, 2.3, STOOL, 20); self.put(h, u + .8, 2.3, STOOL, 70); self.put(h, u, .5, BENCH)
                for u in (-5.8, 5.9, 5.2): self.put(h, u, .45, CASK, u * 40)
            if k == STALL:                                            # goods on the board, more behind and before it
                top = .95; s = int(r.integers(4))
                heap = lambda u, v, z, n, k=1.15: [self.put(h, u + (.085 if a < 5 else .045) * math.cos(a * 1.26 + u), v + (.085 if a < 5 else .045) * math.sin(a * 1.26 + u), APPLE, a * 70, k, z + (.075 if a >= 5 else 0)) for a in range(n)]
                if s == 0:                                            # fruit, heaped in baskets and loose along the front
                    for u in (-1.1, -.38, .34, 1.06): self.put(h, u, -.90, BASKET, u * 50, 1.1, top); heap(u, -.90, top + .13, 7)
                    for u in (-.74, .70): heap(u, -.56, top, 7)
                if s == 1:                                            # pots, tall ones behind
                    for i, u in enumerate((-1.15, -.72, -.25, .2, .66, 1.12)): self.put(h, u, -.92, VASE, u * 77, (1.05, .85, 1.15, .9, 1.1, .8)[i], top); self.put(h, u + .2, -.55, JUG if i % 2 else VASE, u * 131, (.55, .95, .5, 1.05, .6, .9)[i], top)
                if s == 2:                                            # wicker and staved ware, stacked
                    for i, u in enumerate((-1.05, -.35, .38, 1.05)):
                        if i % 2: [self.put(h, u, -.78, TRAY, u * 50 + j * 14, 1.25 - .1 * j, top + .10 * j) for j in range(3)]
                        else: self.put(h, u, -.90, BUCKET, u * 77, .8, top); self.put(h, u + .3, -.55, BASKET, u * 40, .85, top)
                if s == 3:                                            # toys, lamps and a few jugs
                    for i, u in enumerate((-1.1, -.68, -.2, .26, .72, 1.14)): self.put(h, u, -.90, LANTERN if i % 2 else STATUE, 20 + u * 60, .72 if i % 2 else 1.25, top); self.put(h, u + .12, -.54, STATUE if i % 3 else JUG, -30 + u * 90, .85, top)
                self.put(h, -1.25, -.05, CRATE, 90, .9); self.put(h, 1.2, 0, BASKET, 0, 1.6)
                if s != 1:
                    for a in range(5): self.put(h, 1.2 + .15 * math.cos(a * 1.3), .15 * math.sin(a * 1.3), APPLE, a * 70, 1.2, .20)
                self.put(h, -.9, -2.1, CASK if s % 2 else CRATE, 20, .9)
            if k == WELL: self.put(h, 1.2, .3, BUCKET, 40); self.put(h, -1.3, .0, BUCKET, 100, .9)
            if k == SHED: self.put(h, 0, -2.4, TABLE, 0); self.put(h, -1.4, -1.4, STUMP, 0, .62); self.put(h, -1.4, -1.4, AXE, 30, 1.25, .28, 24); self.put(h, 1.9, -.6, LOG, 85, .5); self.put(h, 1.6, -.9, LOG, 95, .42); self.put(h, 2.2, -2.2, BARREL)
        self.kinds = dict(TABLE=TABLE, FIRE=FIRE, STUMP=STUMP, LOG=LOG, STATUE=STATUE, BENCH=BENCH, LANTERN=LANTERN)

    def ring(self, R, n=40, a0=0.): return [self.c + unit(a0 + i / n * 2 * math.pi) * R for i in range(n + 1)]
    def gaps(self, bearings):
        """The middles of the spaces between bearings, widest first, with how wide they are."""
        b = sorted(a % (2 * math.pi) for a in bearings); out = [((b[(i + 1) % len(b)] - a) % (2 * math.pi) or 2 * math.pi, a) for i, a in enumerate(b)]; return [((a + w / 2) % (2 * math.pi), w) for w, a in sorted(out, reverse=True)]
    def stalls(self, R, bearings, n):
        for i in range(n):
            a = (i + .5) / n * 2 * math.pi + bearings[0]
            if min(apart(a, b) for b in bearings) > 3.4 / R: self.set(STALL, *(self.c + unit(a) * R), a + self.rng.normal() * .05, own="square")

    def town(self):
        c, rng = self.c, self.rng; self.r, self.sq = 58., 14.5; sp = list(self.spokes); lanes = []
        while len(sp) + len(lanes) < 4: a = self.gaps(sp + lanes)[0][0]; lanes.append(a)
        arms = [(self.street([c + unit(a) * (self.sq - 1), c + unit(a) * (66 if a in sp else 50)], 2.5 if a in sp else 2.0, .45 if a in sp else 0.), 2.5 if a in sp else 2.0) for a in sp + lanes]; self.gates = [[*(c + unit(a) * 66), a] for a in sp]
        hub = [(a, w) for a, w in self.gaps(sp + lanes)]; own = "square"
        a = hub[0][0]; self.set(CHAPEL, *(c + unit(a) * (self.sq + .8 + 7.9)), a + math.pi, own=own, force=True); a = hub[1][0]; self.set(INN, *(c + unit(a) * (self.sq + .8 + 3.9)), a + math.pi, own=own, force=True)
        self.set(WELL, *(c + unit(hub[0][0] + .5) * 5.2), .4, own=own); self.stalls(9.6, sp + lanes, 9)
        for a, half in arms: self.line(a, half, [GABLED, GABLED, BROAD, NARROW, 0, 2, 3], (.5, 2.4), limit=60, first=2)
        for a, half in arms[-1:] + arms[:1]:
            for u in range(48, 20, -2):
                f = unit(math.atan2(*(a[1] - a[0]))); n = np.array([-f[1], f[0]]); p = c + f * u + n * (half + 3.4)
                if self.set(SHED, *p, math.atan2(-n[0], -n[1])): break
        self.line(self.ring(self.sq + .2), 0, [GABLED, NARROW, BROAD, 1], (.4, 1.6), sides=(1,) if self.outward() > 0 else (-1,), limit=60); self.dress(); k = self.kinds
        self.q["tree"] = (c + unit(hub[1][0] + .3) * 4.6).tolist(); self.q["fire"] = (c + unit(hub[2][0]) * 6.2).tolist(); fx, fz = self.q["fire"]; self.thing(fx, fz, k["FIRE"]); self.thing(fx + 1.6, fz + .4, k["STUMP"], 1., .55); self.thing(fx - .4, fz + 1.8, k["LOG"], .2, .5)
        for i in range(3): a = hub[1][0] + .3 + i * 2.1; p = np.array(self.q["tree"]) + unit(a) * 2.2; self.thing(*p, k["BENCH"], a)
    def outward(self):
        P = self.ring(10.); t = P[1] - P[0]; n = np.array([-t[1], t[0]]); return 1 if n @ (P[0] - self.c) > 0 else -1

    def city(self):
        c, rng = self.c, self.rng; self.r, self.sq = RIM + 6, 21.5; step = 2 * math.pi / TOWERS
        turn = min(np.arange(0, step, .02), key=lambda t: sum(min(apart(a, t + i * step) for i in range(TOWERS)) for a in self.spokes)); mids = [turn + i * step for i in range(TOWERS)]; gates = []
        for a in self.spokes:
            i = min(range(TOWERS), key=lambda i: apart(a, mids[i]))
            if i not in gates: gates.append(i)
        for want in (5, 3, 7):                                         # at least three gates, well apart
            j = (gates[0] + want) % TOWERS
            if len(gates) < 3 and all(min((j - g) % TOWERS, (g - j) % TOWERS) > 1 for g in gates): gates.append(j)
        for i, a in enumerate(mids):
            o = unit(a); t = np.array([o[1], -o[0]]); m = c + o * FACE; self.set(TOWER, *(c + unit(a + step / 2) * RIM), a + i * 1.3, sink=.5)
            if i in gates:
                self.set(GATE, *m, a, sink=.12)
                for sg in (-1, 1): self.set(WALL, *(m + t * sg * 11.115), a, sink=.4); self.set(WALLHALF, *(m + t * sg * 22.2), a, sink=.4)
            else:
                for u in (-22.23, -7.41, 7.41, 22.23): self.set(WALL, *(m + t * u), a, sink=.4)
        sp = [mids[i] for i in gates]; self.gates = [[*(c + unit(a) * (FACE + 9)), a] for a in sp]; arms = [self.street([c + unit(a) * (self.sq - 1), c + unit(a) * (FACE + 9)], 3.3, 1.) for a in sp]
        R1, R2 = 50., 76.; one, two = self.ring(R1), self.ring(R2); self.street(one, 2.7, 1.); self.street(two, 2.4, .8); hub = self.gaps(sp); own = "square"; alleys = []
        for a, w in hub:                                              # narrow ways through between the rings
            for f in ((-.28, .0, .28) if w > 1.7 else (0,)): alleys.append(self.street([c + unit(a + f * w) * R1, c + unit(a + f * w) * R2], 1.6, .8))
        a = hub[0][0]; self.set(CHURCH, *(c + unit(a) * (self.sq + 1.0 + 13.6)), a + math.pi, own=own, force=True); self.holy = a
        for a, _ in hub[1:3]: self.set(INN, *(c + unit(a) * (self.sq + .8 + 3.9)), a + math.pi, own=own, force=True)
        for a, w in hub[1:3]: self.street([c + unit(a + w * .27) * (self.sq - 1), c + unit(a + w * .27) * R1], 1.6, .9)
        self.set(PLINTH, *c, self.holy + math.pi, own=own); self.set(WELL, *(c + unit(hub[1][0]) * 6.5), .4, own=own); self.stalls(13.2, sp, 11); out = self.outward(); side = lambda s: (1,) if out * s > 0 else (-1,); tall = [GABLED, GABLED, NARROW, NARROW, BROAD]
        self.line(self.ring(self.sq + .2), 0, tall, (.15, .5), sides=side(1), limit=FACE - 3, own=own)
        for a in arms: self.line(a, 3.3, tall, (.15, .9), limit=FACE - 12)
        self.line(one, 2.7, tall + [BROAD], (.2, 1.4), sides=side(-1), limit=FACE); self.line(one, 2.7, tall + [BROAD, 0, 3], (.3, 2.2), sides=side(1), limit=FACE - 14)
        self.line(two, 2.4, [0, 1, 2, 3, 4, BROAD], (1.0, 5.), sides=side(-1), limit=FACE); self.line(two, 2.4, [0, 1, 3, 4, SHED, SHED], (5., 13.), sides=side(1), limit=FACE - 2.2); self.dress(); k = self.kinds
        self.thing(*c, k["STATUE"], self.holy + math.pi, 13., 1.84); self.q["tree"] = (c + unit(hub[2][0]) * 8.0).tolist()
        for i in range(3): a = hub[2][0] + i * 2.1; p = np.array(self.q["tree"]) + unit(a) * 2.4; self.thing(*p, k["BENCH"], a)
