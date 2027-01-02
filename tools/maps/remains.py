"""What lies about in the Pall, and where: along the roads and round the kiln of Cinderwood.

Shapes come from src/world/remains.js, whose numbers are repeated here. Everything gets
closer together and leans further the nearer it is to the kiln, and always away from it.
"""
import math
import numpy as np
from plan import PLAN, line

SKULL, RIBS, BONE, POST, RAIL, WRECK, RIM, BEAM, BRICKS, PICK, DOORWAY, LOGS, SACK, STOOK = range(22, 36)
BARREL, BUCKET, BASKET, BASKET2, CRATE, STOOL, AXE, BROOM, JUG, APPLE, WINE = 0, 1, 2, 3, 4, 8, 11, 12, 13, 20, 21
KILN_AT, KILN_YAW, PIT_AT, PIT_YAW = np.array([9.5, 13.5]), -1.75, np.array([-1.5, 24.5]), .22      # from the middle of Cinderwood


def turned(at, yaw, u, v): return at[0] + u * math.cos(yaw) + v * math.sin(yaw), at[1] - u * math.sin(yaw) + v * math.cos(yaw)


def lay(T, pall, half):
    """T: Cinderwood with its houses. `pall(x, z)`: how deep in it a place is."""
    rng = np.random.default_rng(66); heart = T.c + KILN_AT; n0 = len(T.props); deg = math.degrees
    box = [np.array([[h['x'], h['z']]]) for h in T.houses]; H = np.vstack(box)
    def put(x, z, kind, yaw=0., scale=1., lift=0., lean=0.): T.props.append(dict(kind=kind, x=float(x), z=float(z), y=lift, yaw=float(yaw), scale=float(scale), lean=float(lean)))
    def clear(x, z, r): return np.hypot(H[:, 0] - x, H[:, 1] - z).min() > r
    away = lambda x, z: (x - heart[0], z - heart[1])
    def bones(x, z, much):
        a = rng.uniform(0, 6.28); put(x, z, RIBS if rng.random() < .6 else BONE, a, rng.uniform(.9, 1.05), -.03)
        if rng.random() < much: put(x + math.sin(a) * .42 + rng.normal() * .05, z + math.cos(a) * .42, SKULL, a + rng.normal() * .9, 1., -.012, rng.uniform(-.5, .3))
        for _ in range(int(rng.integers(1, 4))): put(x + rng.normal() * .55, z + rng.normal() * .55, BONE, rng.uniform(0, 6.28), rng.uniform(.75, 1.05), -.006)
    def fence(a, b, near):
        """A run of posts from a to b. Some are gone; rails hang from others by one end."""
        a, b = np.array(a), np.array(b); L = np.linalg.norm(b - a); t = (b - a) / max(L, 1e-6); way = math.atan2(t[0], t[1]); s = 0.
        while s < L:
            p = a + t * s + rng.normal(size=2) * .10
            if rng.random() < .86 and clear(*p, 4.5):
                dx, dz = away(*p); lean = (.10 + .62 * near ** 1.5) * rng.uniform(.5, 1.35) + (rng.random() < .12) * .6; put(*p, POST, math.atan2(-dx, -dz) + rng.normal() * .12, rng.uniform(.85, 1.1), -.04, lean)
                if rng.random() < .62:
                    down = rng.random() < .55; q = p + t * 1.25; tilt = rng.choice([-1, 1]) * rng.uniform(.25, .36) if down else rng.normal() * .05; put(*(q + rng.normal(size=2) * .05), RAIL, way + rng.normal() * .06, 1., .42 if down else rng.choice([.38, .72]), tilt)
                elif rng.random() < .4: put(*(p + t * 1.2 + rng.normal(size=2) * .45), RAIL, way + rng.normal() * .6, rng.uniform(.6, 1.), .05, rng.normal() * .03)
            s += 2.5
    def wreck(p, way):
        put(*p, WRECK, way, 1., -.02)
        for k, u, v, sc, lean in ((BARREL, -1.3, .9, .9, 1.5), (CRATE, -1.6, -.5, .8, .15), (SACK, -.9, 1.5, 1., 0), (SACK, -1.25, .15, .9, 0), (BASKET, -1.9, .5, 1.3, 1.2), (RIM, 1.7, -1.5, 1., 0), (BUCKET, -2.3, -1.2, 1., 1.4)):
            if rng.random() < .78: put(*turned(p, way, u + rng.normal() * .2, v + rng.normal() * .2), k, rng.uniform(0, 6.28), sc, .14 if lean > 1 else 0., lean)
        for _ in range(int(rng.integers(3, 9))): put(*turned(p, way, rng.normal() * .8 - 1.6, rng.normal() * .9), APPLE, rng.uniform(0, 6), rng.uniform(.7, 1.), 0.)
    # Along every road: fences that lean away from the kiln, carts nobody came back for, bones.
    for r in PLAN['roads']:
        if r['kind'] == 'lane' and not r['id'].startswith('Cinderwood'): continue
        P = line(r['points']); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; at = lambda s: np.array([np.interp(s, L, P[:, 0]), np.interp(s, L, P[:, 1])]); h = half(r); s = 4.; cart = 30.; high = r['kind'] == 'high'
        while s < L[-1] - 2:
            p = at(s); d = float(np.linalg.norm(p - heart)); deep = float(pall(*p))
            if deep < .35 or d > (900 if high else 420): s += 10; cart = max(cart, 26.); continue
            near = max(0, 1 - d / 420); t = at(min(s + 1, L[-1])) - p; t /= max(np.linalg.norm(t), 1e-6); n = np.array([-t[1], t[0]])
            if r['kind'] != 'path' and rng.random() < .30 + .35 * near: side = rng.choice([-1, 1]); run = rng.uniform(8, 24); e = at(min(s + run, L[-1])); u = at(min(s + run + 1, L[-1])) - e; u /= max(np.linalg.norm(u), 1e-6); o = h + rng.uniform(1.5, 2.3); d > 17 and fence(p + n * side * o, e + np.array([-u[1], u[0]]) * side * o, near)
            if rng.random() < .10 + .42 * near: q = p + n * rng.choice([-1, 1]) * rng.uniform(h * .6, h + 2.5); clear(*q, 4) and bones(*q, .35 + .5 * near)
            cart -= 12
            if high and cart < 0 and d > 24: side = rng.choice([-1, 1]); q = p + n * side * (h * .75 + .8); wreck(q, math.atan2(t[0], t[1]) + rng.normal() * .5 + (side > 0) * math.pi); cart = rng.uniform(46, 120)
            s += 12
    # By the kiln, as somebody left it: a pick in the road, bones at the pit's fence, black beams and bricks.
    k = lambda u, v: turned(heart, KILN_YAW, u, v); pit = T.c + PIT_AT; w = lambda u, v: turned(pit, PIT_YAW, u, v)
    put(*k(3.2, 7.6), PICK, .7, 1.15); put(*w(-5.3, -2.7), RIBS, .5, 1.05, -.02); put(*w(-5.05, -2.2), SKULL, -1.3, 1.1, -.01, -.15); put(*w(-5.6, -2.1), BONE, 1.9, 1.05); put(*w(-5.0, -3.5), BONE, .6, 1.1); put(*w(-5.8, -3.2), BONE, 2.7, .9)
    for _ in range(9): a, q = rng.uniform(0, 6.28), rng.uniform(6.2, 10.5); put(heart[0] + math.sin(a) * q, heart[1] + math.cos(a) * q, BRICKS, rng.uniform(0, 6.28), rng.uniform(.8, 1.1), -.02)
    for u, v, y in ((-7.6, 4.1, .9), (-6.9, 6.2, 1.7), (5.6, 5.4, .3), (-8.6, .5, 2.4)): put(*k(u, v), BEAM, y, rng.uniform(.8, 1.1), .02, rng.normal() * .06)
    fence(w(-6.6, -5.2), w(-6.2, 6.0), 1.); fence(w(-5.6, 7.0), w(4.0, 8.2), 1.); fence(k(8.4, -5), k(8.8, 6.5), 1.); fence(k(-6.5, -8.6), k(6.5, -8.4), 1.); put(*w(8.4, 5.2), LOGS, .3); put(*w(9.2, -5.4), LOGS, 1.9)
    # A yard for each house: its own timbers, a little of what was in it. One door has outlived its house.
    for i, h in enumerate(T.houses):
        if h['plan'] in (12, 13, 20, 21): continue
        for _ in range(int(rng.integers(2, 5))): u, v = rng.uniform(-6, 6), rng.choice([-1, 1]) * rng.uniform(4., 6.5); put(*turned((h['x'], h['z']), h['yaw'], u, v), BEAM, rng.uniform(0, 6.28), rng.uniform(.6, 1.1), .0, rng.normal() * .05)
        if rng.random() < .7: bones(*turned((h['x'], h['z']), h['yaw'], rng.uniform(-4, 4), rng.uniform(4.2, 6.5)), .6)
        if rng.random() < .4: put(*turned((h['x'], h['z']), h['yaw'], rng.uniform(-3, 3), 5.0), rng.choice([SACK, STOOL, CRATE, JUG, BROOM]), rng.uniform(0, 6.28), 1., 0., rng.choice([0., 1.45]) * 0)
    for a in np.linspace(0, 6.28, 40):
        p = T.c + np.array([math.sin(a), math.cos(a)]) * 25
        if clear(*p, 9) and T.free(T.corners(*p, 0, 3, 3), .5): put(*p, DOORWAY, math.atan2(*(T.c - p)), 1., -.03); break
    # A field that was bound in sheaves and left to rot.
    for a in np.linspace(.4, 6.6, 50):
        c = T.c + np.array([math.sin(a), math.cos(a)]) * 78
        if clear(*c, 24) and T.free(T.corners(*c, 0, 26, 20), .5):
            for i in range(5):
                for j in range(4):
                    if rng.random() < .8: put(c[0] + (i - 2) * 5 + rng.normal() * .5, c[1] + (j - 1.5) * 5 + rng.normal() * .5, STOOK, rng.uniform(0, 6), rng.uniform(.8, 1.05), -.03, (rng.random() < .35) * rng.uniform(.3, 1.3) + rng.uniform(0, .12))
            fence(c + [-14, -11], c + [14, -11], .8); fence(c + [14, -11], c + [14, 11], .8); break
    print('  the Pall:', len(T.props) - n0, 'remains')
