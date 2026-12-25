"""Movements the downloaded animals did not come with, made on their own rigs:
a walk with the real footfall of deer, lying down, resting, asleep, grooming,
sparring, calling; a rabbit washing; hens that scratch and roost; a raven at
its meal. Each is a set of places for the feet, the back and the head at one
moment t (0..1); the rig's own joints do the rest.
"""
import math, numpy as np
from mathutils import Matrix, Vector
pi2 = 2 * math.pi
smooth = lambda t: (lambda u: u * u * (3 - 2 * u))(min(1, max(0, t)))
wave = lambda t, k=1, p=0: math.sin(pi2 * (k * t + p))
hump = lambda t, a, b: math.sin(math.pi * min(1, max(0, (t - a) / (b - a))))      # up and down again between two moments

FEET = {"BL": "IK-Backleg_L", "BR": "IK-Backleg_R", "FL": "IK-Fronleg_L", "FR": "IK-Frontleg_R"}; HOOF = {"BL": "Backleg_L.002", "BR": "Backleg_R.002", "FL": "Frontleg_L.002", "FR": "Frontleg_R.002"}
PACE = dict(BL=0, FL=.25, BR=.5, FR=.75)                                       # hind foot, then the fore foot on that side
A, DUTY = .92, .62                                                             # half of how far a foot is carried along, and how long it stays down
STRIDE = 2 * A / DUTY


def deer(name, t):
    """Offsets for the rig: {control: (move, (pitch, roll, yaw))}; and how far each hoof is tipped."""
    P, hoof = {}, dict.fromkeys(FEET, 0.); s = lambda k, *v, r=(0, 0, 0): P.__setitem__(k, (v, r))
    if name == "walk":
        for k, c in FEET.items():
            q = (t + PACE[k]) % 1; back = k[0] == "B"; lift = .26 if back else .30
            if q < DUTY: u = q / DUTY; y, z = -A + 2 * A * u, .34 * smooth((u - .62) / .38) + (.10 * (1 - u / .12) if u < .12 else 0); hoof[k] = -.95 * smooth((u - .62) / .38)
            else: u = (q - DUTY) / (1 - DUTY); y, z = A - 2 * A * smooth(u), .34 * (1 - u) + .10 * u + lift * math.sin(math.pi * u) ** 1.2; hoof[k] = -.95 * (1 - u) - .55 * math.sin(math.pi * u) + .25 * smooth((u - .7) / .3)
            s(c, 0, y - (.22 if back else -.05), z)
        s("IK-Hip", .05 * wave(t, 1, .1), 0, -.17 + .045 * wave(t, 2, .05), r=(.015 * wave(t, 2), .035 * wave(t, 1, .1), .03 * wave(t))); s("IK-Backbone", .04 * wave(t, 1, .35), 0, -.17 + .045 * wave(t, 2, .55), r=(.015 * wave(t, 2, .5), .03 * wave(t, 1, .35), -.03 * wave(t))); s("IK-Head", .03 * wave(t, 1, .3), -.28 + .10 * wave(t, 2, .30), -.42 + .10 * wave(t, 2, .55), r=(.10 + .05 * wave(t, 2, .4), 0, 0))
        return P, hoof
    if name in ("kneel", "rise", "lie", "sleep"):
        g = {"kneel": t, "rise": 1 - t}.get(name, 1); f, b, legs = smooth(g / .6), smooth((g - .32) / .68), smooth((g - .1) / .7); DROP = 1.84; br = wave(t, 2) * .02 if name in ("lie", "sleep") else 0
        s("IK-Backbone", 0, -.10 * f + .25 * math.sin(math.pi * f) * -.4, -DROP * f * (1 + .0) + br, r=(.10 * (f - b), .05 * b, 0)); s("IK-Hip", .12 * b, .0, -DROP * .98 * b + br, r=(-.05 * (f - b), .08 * b, 0))
        s(FEET["FL"], -.10 * legs, .02 * f + .35 * hump(g, 0, .55), .14 * hump(g, 0, .55) - .20 * f); s(FEET["FR"], .08 * legs, -.16 * f + .35 * hump(g, .08, .6), .14 * hump(g, .08, .6) - .20 * f); s(FEET["BL"], .50 * b, -1.25 * b, .25 * hump(g, .4, 1) + .02); s(FEET["BR"], .62 * b, -1.45 * b, .25 * hump(g, .3, .9) + .02); hoof.update(FL=-1.85 * f, FR=-1.85 * f, BL=-.2 * b, BR=-.2 * b)
        if name == "sleep": s("IK-Head", 1.75, 1.35, -2.75 + br, r=(.35, -.35, 2.3))
        elif name == "lie": k = smooth(hump(t, .30, .62) * 1.6); s("IK-Head", -.55 * k, .15 + .05 * wave(t, 1), -1.72 + .03 * wave(t, 8), r=(.03 * wave(t, 8), 0, -.65 * k))
        else: s("IK-Head", 0, -.35 * math.sin(math.pi * f) + .15 * f, -1.72 * f - .35 * math.sin(math.pi * f), r=(.2 * math.sin(math.pi * f), 0, 0))
        return P, hoof
    if name == "groom": k = smooth(t / .16) * smooth((1 - t) / .16); lick = wave(t, 9) * k; s("IK-Head", 1.55 * k, 2.35 * k + .08 * lick, -1.30 * k + .13 * lick, r=(.25 * k + .10 * lick, -.25 * k, 2.35 * k)); s("IK-Backbone", -.10 * k, 0, -.05 * k, r=(0, 0, .16 * k)); return P, hoof
    if name == "spar":                                                       # head down, leaning into the other
        push = wave(t); twist = wave(t, 2, .2); s("IK-Head", .16 * twist, -.75 + .10 * push, -2.35 + .14 * wave(t, 2), r=(1.02 + .08 * push, .16 * twist, .12 * twist)); s("IK-Backbone", .05 * twist, -.20 + .16 * push, -.34 + .05 * wave(t, 2), r=(.12, 0, 0)); s("IK-Hip", 0, -.14 + .16 * push, -.16, r=(.05, 0, 0))
        s(FEET["FL"], .12, -.35 + .0, 0); s(FEET["FR"], -.12, .30, 0); s(FEET["BL"], .10, .55, .10); s(FEET["BR"], -.10, .05, 0); hoof.update(BL=-.35); return P, hoof
    if name == "call":                                                       # an autumn stag, neck stretched, roaring
        k = smooth(t / .2) * smooth((1 - t) / .2); r = wave(t, 5) * k; s("IK-Head", 0, -.55 * k + .05 * r, .10 * k + .05 * r, r=(-.62 * k + .05 * r, 0, 0)); s("IK-Backbone", 0, -.05 * k, -.10 * k + .02 * r); s("IK-Hip", 0, 0, -.02 * k); return P, hoof
    if name == "nuzzle": k = smooth(t / .2) * smooth((1 - t) / .2); s("IK-Head", .12 * wave(t, 2) * k, -.62 * k, -.55 * k + .06 * wave(t, 3) * k, r=(.22 * k, .28 * wave(t, 2) * k, 0)); s("IK-Backbone", 0, -.10 * k, -.03 * k); return P, hoof


def rabbit(name, t):
    P = {}; s = lambda k, *v, r=(0, 0, 0): P.__setitem__(k, (v, r))
    if name == "graze": n = wave(t, 10) * .12; k = 1 - .55 * hump(t, .72, .95); s("IK_Spine.001", 0, -.1 * k, -4.3 * k, r=(.55 * k, 0, 0)); s("IK_Head", .6 * wave(t), -1.0 * k, -7.7 * k + n, r=(.42 * k + n * .2, 0, .15 * wave(t)))
    if name == "groom":
        k = smooth(t / .12) * smooth((1 - t) / .12); w = wave(t, 7) * k; s("IK_Spine.001", 0, .7 * k, 1.1 * k, r=(-.25 * k, 0, 0)); s("IK_Head", .35 * wave(t, 2) * k, .5 * k, .2 * k - .3 * w, r=(.35 * k + .10 * w, .12 * wave(t, 2) * k, 0))
        for S, x in (("L", 1), ("R", -1)): s(f"IK_FrontPaw_{S}", -.75 * x * k, -3.4 * k, 7.0 * k + .95 * w, r=(-1.1 * k, 0, 0))
    if name == "lie": b = wave(t, 2) * .10; s("IK_Spine.001", 0, -.7, -3.5 + b, r=(.12, 0, 0)); s("IK_Head", .1 * wave(t), -1.2, -4.0 + b, r=(.05, 0, .10 * wave(t))); s("IK_FrontPaw_L", 0, -2.6, 0); s("IK_FrontPaw_R", 0, -2.2, 0)
    return P, {}


def hen(name, t):
    P = {}; s = lambda k, *v, r=(0, 0, 0): P.__setitem__(k, (v, r))
    if name == "scratch":                                                    # one foot, the other foot, then a look at what turned up
        for S, a in (("L", 0), ("L", .13), ("R", .32), ("R", .45)):
            if a <= t < a + .13: u = (t - a) / .13; s(f"IK-Leg_{S}", 0, (-1.1 * smooth(u / .35) if u < .35 else -1.1 + 2.9 * smooth((u - .35) / .35) if u < .7 else 1.8 * (1 - smooth((u - .7) / .3))), .9 * math.sin(math.pi * u) ** .8, r=(-.5 * math.sin(math.pi * u), 0, 0))
        k = smooth((t - .58) / .08) * smooth((.98 - t) / .08); j = max(0, wave(t, 11)) * k; q = 1 - k; e = smooth(t / .05) * smooth((1 - t) / .02) if t > .98 else smooth(t / .05); s("Hip", .25 * wave(t, 2) * q, 0, -.35, r=(.16 * e + .14 * k, 0, 0)); s("IK-Head", 0, -.9 * k - .3 * q * e, -6.6 * k - 1.5 * j - 1.2 * q * e, r=(.75 * k + .3 * j, 0, 0))
    if name == "roost": b = wave(t, 3) * .05; s("Hip", 0, .2, -2.45 + b, r=(-.06, 0, 0)); s("IK-Head", 0, .75, -3.9 + b + .2 * wave(t), r=(.05, 0, .25 * wave(t))); s("IK-Leg_L", -.2, -.6, 0); s("IK-Leg_R", .2, -.6, 0)
    return P, {}


def raven(name, t):
    """How far the whole bird is pitched forward over its feet, and its head turned."""
    if name == "peck": k = smooth(t / .14) * smooth((1 - t) / .14); return dict(pitch=(.86 + .20 * max(0, wave(t, 5))) * k, nod=.25 * k * max(0, wave(t, 5)), turn=.25 * wave(t, 2) * k)
    if name == "look": q = [0, .75, .75, -.6, -.6, .15, .9, 0]; u = t * 7; i = min(6, int(u)); a = q[i] + (q[i + 1] - q[i]) * smooth((u - i) * 4); return dict(pitch=.05 * wave(t), nod=-.08 * abs(a), turn=a)
    if name == "caw": k = smooth(t / .1) * smooth((1 - t) / .1); c = max(0, wave(t, 3)); return dict(pitch=(.34 + .18 * c) * k, nod=-.5 * c * k, turn=0)
    if name == "preen": k = smooth(t / .15) * smooth((1 - t) / .15); return dict(pitch=-.05 * k, nod=(.75 + .16 * wave(t, 8)) * k, turn=1.75 * k)


# kind: (rig's name for standing still, the frame, how to pose it, {clip: (frames, frames a second)})
MORE = {
    "stag": ("Stand", 0, deer, dict(walk=(26, 24), kneel=(34, 20), rise=(30, 20), lie=(96, 12), sleep=(48, 8), groom=(84, 20), spar=(44, 20), call=(60, 20), nuzzle=(54, 16))), "doe": ("Stand", 0, deer, dict(walk=(26, 24), kneel=(34, 20), rise=(30, 20), lie=(96, 12), sleep=(48, 8), groom=(84, 20), spar=(44, 20), nuzzle=(54, 16))),
    "rabbit": ("Sitting.000", 0, rabbit, dict(graze=(64, 20), groom=(64, 22), lie=(48, 10))), "hen": ("Stand", 1, hen, dict(scratch=(72, 22), roost=(48, 10))), "raven": ("stand", 0, raven, dict(peck=(50, 20), look=(70, 16), caw=(34, 20), preen=(60, 18))),
}


def pose(arm, base, P, hoof, update, tails=None):
    """Puts the rig's controls where P says, from where they are when it stands."""
    for k, (v, (rx, ry, rz)) in P.items(): foot = next((q for q, c in FEET.items() if c == k), None); k = k if k in base else k.replace("Fron", "Front"); m = base[k].copy(); m.translation = base[HOOF[foot]].translation if foot else m.translation; R = Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y"); arm.pose.bones[k].matrix = Matrix.Translation(m.translation + Vector(v)) @ R @ m.to_3x3().to_4x4()          # a foot starts from where it truly stands
    update()
    if hoof:
        for k, a in hoof.items(): b = arm.pose.bones[HOOF[k]]; b.matrix = Matrix.Translation(b.parent.tail) @ Matrix.Rotation(-a, 4, "X") @ base[HOOF[k]].to_3x3().to_4x4()
        update()
    for S in "LR":                                                          # a hen's toes stay flat whatever the shank does
        if f"Leg_{S}.002" in base:
            d = arm.pose.bones[f"Leg_{S}.002"].tail - tails[S]; a = P.get(f"IK-Leg_{S}", (0, (0, 0, 0)))[1][0]
            for q in "1234": b = f"Finger{q}_{S}"; m = base[b]; o = tails[S]; arm.pose.bones[b].matrix = Matrix.Translation(d + o) @ Matrix.Rotation(-a, 4, "X") @ Matrix.Translation(m.translation - o) @ m.to_3x3().to_4x4()
            update()


def bird(m, bones, P, hip, neck):
    """A raven has no controls: the finished turns are turned again, all but the legs."""
    def about(p, ax, a): c, s = math.cos(a), math.sin(a); R = np.eye(4); i, j = {"x": (1, 2), "y": (2, 0)}[ax]; R[i, i] = R[j, j] = c; R[i, j] = -s; R[j, i] = s; T = np.eye(4); T[:3, 3] = p; B = np.eye(4); B[:3, 3] = -np.array(p); return T @ R @ B
    body, head = about(hip, "x", P["pitch"]), about(neck, "y", P["turn"]) @ about(neck, "x", P["nod"])
    for i, b in enumerate(bones):
        if b.startswith(("leg", "toe")): continue
        q = np.eye(4); q[:3] = m[i]; m[i] = (body @ (head if b in ("Bone", "beak") else np.eye(4)) @ q)[:3]
    return m
