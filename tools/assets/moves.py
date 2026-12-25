"""Motion capture clips, cut, turned to face forward, looped and packed.

Everything is stored as turns of one neutral skeleton (standing, arms out), so
the same clip fits a tall magus and a stout miller alike. Heights and speeds
are in leg lengths.
"""
import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import mocap as M

BONES = ["hips", "spine", "mid", "chest", "neck", "head"] + [b + s for s in "LR" for b in ("clav", "arm", "fore", "hand", "thigh", "shin", "foot", "toe")]
FROM = dict(hips="Hips", spine="LowerBack", mid="Spine", chest="Spine1", neck="Neck1", head="Head")
for s, S in (("L", "Left"), ("R", "Right")): FROM.update({"clav" + s: S + "Shoulder", "arm" + s: S + "Arm", "fore" + s: S + "ForeArm", "hand" + s: S + "Hand", "thigh" + s: S + "UpLeg", "shin" + s: S + "Leg", "foot" + s: S + "Foot", "toe" + s: S + "ToeBase"})
PARENT = dict(hips=None, spine="hips", mid="spine", chest="mid", neck="chest", head="neck")
for s in "LR": PARENT.update({"clav" + s: "chest", "arm" + s: "clav" + s, "fore" + s: "arm" + s, "hand" + s: "fore" + s, "thigh" + s: "hips", "shin" + s: "thigh" + s, "foot" + s: "shin" + s, "toe" + s: "foot" + s})

# name: (clip, from, to, kind). A stride is cut to one whole cycle; a loop has
# its end melted into its start; a gesture plays through once.
CLIPS = {
    "idle": ("77_02", .6, 7.6, "loop"), "stroll": ("12_02", 0, 0, "stride"), "walk": ("08_02", 0, 0, "stride"), "jog": ("16_36", 0, 0, "stride"), "run": ("16_46", 0, 0, "stride"),
    "throw": ("13_28", 18.5, 21.7, "once"), "raise": ("14_26", 9.7, 13.0, "once"), "circle": ("13_26", 9.35, 11.9, "once"), "call": ("14_26", 7.6, 10.0, "once"),
    # what villagers do all day
    "sweep": ("13_23", 4.5, 10.5, "loop"), "chop": ("79_01", .45, 2.95, "loop"), "rake": ("80_34", 7.5, 12.4, "loop"), "sit": ("13_04", 23.2, 27.6, "loop"), "rest": ("82_05", 1.2, 7.0, "loop"), "talk": ("19_08", 1.2, 10.4, "loop"), "listen": ("18_08", 1.2, 9.3, "loop"),
    "cower": ("79_73", 2.9, 5.9, "loop"), "pick": ("80_08", 1.0, 6.3, "once"), "hammer": ("62_07", 2.6, 6.7, "loop"), "reach": ("13_20", 22.0, 31.0, "loop"), "hop": ("118_01", .8, 4.6, "once"),
    # their trades
    "dig": ("79_04", 1.0, 5.1, "loop"), "saw": ("62_03", 4.6, 8.9, "loop"), "knead": ("79_14", .8, 4.9, "loop"), "stir": ("79_13", 1.2, 4.5, "loop"), "slice": ("79_10", 1.0, 5.0, "loop"), "sew": ("79_05", 1.4, 7.1, "loop"), "scrub": ("79_44", 2.4, 6.0, "loop"), "weed": ("80_09", 6.8, 11.2, "loop"), "strew": ("80_20", 5.9, 13.0, "loop"), "fiddle": ("80_36", 3.0, 11.4, "loop"), "drum": ("79_18", 1.1, 5.4, "loop"), "hawk": ("80_14", 1.6, 12.6, "loop"), "deal": ("79_16", 1.4, 5.0, "loop"), "pay": ("80_06", 1.2, 6.9, "once"),
    # meals, moods and manners
    "eat": ("79_42", .5, 5.7, "loop"), "drink": ("79_33", 1.5, 4.5, "once"), "yawn": ("113_23", .6, 6.7, "once"), "laugh": ("79_70", .8, 6.0, "once"), "cheer": ("79_69", .9, 6.4, "once"), "weep": ("79_72", .9, 7.3, "loop"), "bow_": ("113_02", .3, 2.9, "once"), "curtsey": ("113_03", .3, 2.6, "once"), "wave": ("143_25", .4, 3.1, "once"),
    # children's games
    "wings": ("143_36", 1.5, 5.4, "loop"), "peep": ("143_33", .5, 2.5, "once"), "caper": ("113_04", .5, 6.7, "loop"), "ape": ("28_15", 8.4, 18.0, "loop"),
}

# Two people moving together. Both halves keep the same floor, so hands that
# met in the studio meet in the game.
DUETS = {
    "dance": ("60_12", "61_12", 1.9, 8.9), "jig": ("93_04", "93_05", .6, 4.2), "hold": ("22_05", "23_05", 1.2, 3.4), "kiss": ("22_04", "23_04", 2.6, 3.7), "ring": ("20_09", "21_09", .9, 5.0), "bench": ("18_12", "19_12", 4.2, 9.3), "quarrel": ("18_10", "19_10", 1.0, 13.0),
}

# What the magus does with his hands: a move of its own for every spell. The
# last number is when, in the clip, the power leaves them.
SPELLS = {
    # wind: pushed away, hauled in, fanned aside, wheeled round, swum through, held off with both arms
    "push": ("80_21", 3.35, 4.9, "once", .38), "haul": ("80_12", 2.95, 4.05, "once", .3), "fan": ("79_92", 3.1, 4.4, "once", .28), "wheel": ("15_08", 1.6, 6.2, "loop", 0), "crawl": ("79_02", 1.1, 5.5, "loop", 0), "brace": ("81_10", 4.1, 7.5, "loop", 0),
    # storm: a dart from one hand, a great cast from both, a blow from above, a lash aside, a crown of arms, thrown wide again and again, a beam from the palm
    "dart": ("55_22", 18.75, 20.9, "once", .3), "cast": ("120_03", 2.8, 3.75, "once", .3), "smite": ("56_08", 4.35, 5.5, "once", .4), "lash": ("124_07", 2.65, 4.0, "once", .35), "crown": ("13_27", 19.7, 22.7, "loop", 0), "staccato": ("120_04", 17.3, 20.0, "loop", 0), "beam": ("54_16", 10.5, 12.7, "once", .35),
    # gravity: up out of a crouch, slammed down into one, hewn aside, turned about, stamped, raised wide, hurled
    "hoist": ("120_04", 48.0, 49.7, "once", .35), "slam": ("120_04", 29.5, 31.0, "once", .45), "hew": ("02_07", 7.0, 8.4, "once", .4), "orbit": ("55_03", 3.9, 6.6, "loop", 0), "pound": ("80_71", 1.1, 4.4, "loop", 0), "hover": ("56_03", 9.2, 11.6, "once", .5), "hurl": ("124_01", 3.15, 4.8, "once", .45),
    # water: bowled, drawn up, poured out, sent as a tide, jabbed, clutched
    "pitch": ("124_13", 4.9, 6.3, "once", .38), "well": ("120_04", 32.9, 34.7, "once", .6), "pour": ("120_04", 34.0, 36.2, "once", .6), "tide": ("120_04", 49.9, 52.1, "once", .5), "jabs": ("143_23", .3, 4.5, "loop", 0), "clutch": ("55_23", 10.8, 13.9, "once", .5),
    # time: both palms up, pressed to rest, drawn like a bow, waved on, turned like the hands of a clock, all a-flutter
    "halt": ("13_27", 5.9, 7.8, "once", .3), "still": ("12_04", 10.4, 15.0, "once", .8), "bow": ("79_86", 2.2, 4.7, "once", .4), "usher": ("13_27", 9.3, 11.3, "loop", 0), "clock": ("14_25", 17.5, 20.0, "loop", 0), "flutter": ("54_24", 1.6, 3.9, "loop", 0),
    # space: a stride out of the world, reeled in, whisked aside, torn open, woven, burst
    "stride": ("120_04", 26.2, 28.5, "once", .35), "reel": ("62_21", 1.4, 3.9, "loop", 0), "whisk": ("05_12", 9.2, 11.2, "once", .4), "tear": ("80_72", 5.5, 6.5, "once", .35), "weave": ("55_03", 7.5, 10.3, "loop", 0), "burst": ("13_27", 4.2, 5.4, "once", .28),
}


def straight(clip, rate=30):
    """A capture as whole-body turns of our bones, its legs measured from hanging straight down."""
    n, par, off, root, q = M.read(clip, rate); g, p = M.world(par, off, root, q); at = {k: n.index(v) for k, v in FROM.items()}
    # The capture's own resting figure stands with its legs spread some twenty
    # degrees. Our turns are measured from legs hanging straight down, so that
    # spread is put into them; left out, he walks with his legs crossed.
    for S in "LR":
        for up, low in (("thigh", "shin"), ("shin", "foot")): j = at[up + S]; g[:, j] = M.qmul(g[:, j], M.between([0, -1., 0], off[at[low + S]])[None])
    leg = np.linalg.norm(off[at["shinL"]]) + np.linalg.norm(off[at["footL"]]); ground = np.percentile(p[2:, [at["toeL"], at["toeR"]], 1], 4); stand = p[0, 0, 1] - p[0, [at["toeL"], at["toeR"]], 1].mean() + ground      # hips when standing straight
    return at, g, p, leg, ground, stand


def local(G): return np.stack([M.qmul(M.qinv(G[:, BONES.index(PARENT[k])]), G[:, x]) if PARENT[k] else G[:, x] for x, k in enumerate(BONES)], 1)


OTHER = [BONES.index(b[:-1] + "LR"["RL".index(b[-1])]) if b[-1] in "LR" and b != "hipsL" else i for i, b in enumerate(BONES)]
STEPS = 32


def stride(clip):
    """One perfect cycle of a gait: left foot down at 0, right foot down at a half,
    both sides alike, and no seam anywhere. Read at 120 frames a second."""
    R = 120; at, g, p, leg, ground, stand = straight(clip, R); G = np.stack([g[:, at[k]] for k in BONES], 1); hip = p[:, 0].copy(); ends = p[:, [[at["footL"], at["toeL"]], [at["footR"], at["toeR"]]]]; go = hip[-8] - hip[8]; turn = M.qaxis([0, 1, 0], np.array(-np.arctan2(go[0], go[2]))); G = M.qmul(turn[None, None], G); hip = M.qrot(turn[None], hip); ends = M.qrot(turn[None, None, None], ends); L = local(G)
    for i in range(1, len(L)): L[i] = np.where((L[i] * L[i - 1]).sum(-1, keepdims=True) < 0, -L[i], L[i])
    best = None                                                                # where it repeats itself best
    for lag in range(66, min(190, len(L) - 12)):
        a, b = L[6:len(L) - lag - 6], L[6 + lag:len(L) - 6]; e = (1 - np.abs((a * b).sum(-1)).mean(1)) + 1.5e-2 * np.abs(hip[6:len(L) - lag - 6, 1] - hip[6 + lag:len(L) - 6, 1]); e = np.convolve(e, np.ones(9) / 9, "same") if len(e) > 9 else e; k = int(np.argmin(e[4:-4])) + 4 if len(e) > 9 else int(np.argmin(e))
        if best is None or e[k] < best[0]: best = (e[k], k + 6, k + 6 + lag)
    _, i, j = best; n = j - i; v = (hip[j, 2] - hip[i, 2]) / n * R; t = np.arange(n)[:, None] / n; H = hip[i:j] - (hip[j] - hip[i]) * t; H[:, 1] -= stand; H[:, [0, 2]] -= H[:, [0, 2]].mean(0); gap = M.qmul(L[j], M.qinv(L[i])); one = np.broadcast_to([0, 0, 0, 1.], gap.shape); Q = np.stack([M.qmul(M.nlerp(one, M.qinv(gap), k / n), L[i + k]) for k in range(n)])
    # When each foot bears weight: low, and near enough standing still.
    rest = np.percentile(ends[..., 1], 6, 0); low = (ends[i:j + 1, ..., 1] - rest[None]).min(-1); slow = np.linalg.norm(np.gradient(ends[..., [0, 2]], axis=0), axis=-1).min(-1)[i:j + 1] * R; down = ((low < .045) & (slow < max(.45, .30 * v)))[:n]; marks = []
    for s in range(2):
        d = np.tile(down[:, s], 3); runs, k = [], 0
        while k < len(d):
            if d[k]:
                m = k
                while m < len(d) and d[m]: m += 1
                if n <= k < 2 * n: runs.append((m - k, k % n))
                k = m
            else: k += 1
        ln, k = max(runs); marks.append((k, ln / n))
    (sl, dl), (sr, dr) = marks; duty = (dl + dr) / 2; skew = ((sr - sl) / n) % 1 - .5; f = np.arange(64) / 64; tau = ((sl / n + f + skew * (1 - np.cos(2 * np.pi * f)) / 2) % 1) * n; a = np.floor(tau).astype(int) % n; b = (a + 1) % n; w = (tau - np.floor(tau))[:, None]; Q = M.nlerp(Q[a], Q[b], w[..., None]); H = H[a] * (1 - w) + H[b] * w
    # Both sides alike: averaged with its own mirror image, half a cycle on.
    half = np.roll(Q[:, OTHER] * [1, -1, -1, 1], -32, 0); Q = M.nlerp(Q, half, .5); H = (H + np.roll(H * [-1, 1, 1], -32, 0)) / 2; ref = Q.mean(0); Q = np.where((Q * ref).sum(-1, keepdims=True) < 0, -Q, Q)
    def clean(x, keep=9): F = np.fft.rfft(x, axis=0); F[keep:] = 0; return np.fft.irfft(F, len(x), axis=0)                    # nothing quicker than a joint can move
    Q, H = M.unit(clean(Q)), clean(H); Q, H = Q[::64 // STEPS], H[::64 // STEPS]; ph = np.arange(STEPS) / STEPS; hold = np.stack([ph < duty, (ph - .5) % 1 < duty], 1)
    return Q, H / leg, v / leg, hold, dict(beat=n / R, duty=round(float(duty), 3), sides=[round(dl, 2), round(dr, 2), round(float(skew), 3)], fit=float(best[0]))


def together(a, b, t0, t1):
    """The floor two people share: turned so the second stands to the +x of the first."""
    P = [straight(c)[2][round(t0 * 30):round(t1 * 30) + 1, 0] for c in (a, b)]; n = min(map(len, P)); p, q = (x[:n].mean(0) for x in P); d = q - p; return float(np.arctan2(d[2], d[0])), (p + q) / 2


def cut(name, clip, a, b, kind, floor_=None):
    if kind == "stride": return stride(clip)
    at, g, p, leg, ground, stand = straight(clip); f0, f1 = round(a * 30), min(round(b * 30), len(g) - 1); G = np.stack([g[:, at[k]] for k in BONES], 1)[f0:f1 + 1]; hip = p[f0:f1 + 1, 0].copy(); foot = p[f0:f1 + 1][:, [at["toeL"], at["toeR"]]]
    d = M.qrot(G[:, 0], np.array([0, 0, 1.])).mean(0); turn = M.qaxis([0, 1, 0], np.array(-np.arctan2(d[0], d[2]) if floor_ is None else floor_[0])); G = M.qmul(turn[None, None], G); hip = M.qrot(turn[None], hip); foot = M.qrot(turn[None, None], foot)
    i, j = 0, len(G) - 1; L = M.smooth(local(G), 3); n = j - i; Q, H = L[i:j].copy(), hip[i:j].copy(); H[:, 1] -= stand
    if kind == "loop":
        mid = H[:, [0, 2]].mean(0) if floor_ is None else M.qrot(turn, floor_[1])[[0, 2]]; H[:, [0, 2]] -= mid; m = min(20, n // 4); Q, H = Q[:n - m].copy(), H[:n - m].copy(); T, U = L[i + n - m:i + n], hip[i + n - m:i + n].copy(); U[:, 1] -= stand; U[:, [0, 2]] -= mid
        for k in range(m): w = (k + 1) / (m + 1); w = w * w * (3 - 2 * w); Q[k] = M.nlerp(T[k], Q[k], w); H[k] = U[k] * (1 - w) + H[k] * w
    else: H[:, [0, 2]] -= H[0, [0, 2]]
    if name == "idle":                                                     # he was reading the floor; lift his eyes
        for b in ("neck", "head"): k = BONES.index(b); one = np.broadcast_to(np.array([0, 0, 0, 1.]), Q[:, k].shape); Q[:, k] = M.nlerp(Q[:, k], one, .72)
    fv = np.linalg.norm(np.gradient(foot, axis=0), axis=-1)[i:i + len(Q)] * 30; floor = min(ground + .15 * leg, max(ground, np.percentile(foot[i:i + len(Q), :, 1].min(-1), 20))); low = foot[i:i + len(Q), :, 1] - floor; hold = (low < .07) & (fv < .35)
    return Q, H / leg, 0, hold, dict(beat=len(Q) / 30)


if __name__ == "__main__":
    out, info = {}, {}; every = {k: (*v[:4], None, *v[4:]) for k, v in {**CLIPS, **SPELLS}.items()}
    for k, (a, b, t0, t1) in DUETS.items(): f = together(a, b, t0, t1); every |= {f"{k}A": (a, t0, t1, "loop", f), f"{k}B": (b, t0, t1, "loop", f)}
    for name, (clip, a, b, kind, floor_, *cue) in every.items():
        Q, H, v, hold, more = cut(name, clip, a, b, kind, floor_); face = M.qrot(Q[:, 0], np.array([0, 0, 1.])); start = [round(float(H[0, 0]), 3), round(float(H[0, 2]), 3), round(float(np.arctan2(face[0, 0], face[0, 2])), 3)]; info[name] = dict(n=len(Q), speed=round(float(v), 3), loop=kind != "once", from_=clip, beat=round(more["beat"], 4), **({"duty": more["duty"]} if kind == "stride" else {}), **({"cue": cue[0]} if cue else {}), **({"start": start, "face": round(float(np.arctan2(*face.mean(0)[[0, 2]])), 3)} if floor_ else {})); out[name + ".q"] = np.round(Q * 32767).astype("<i2"); out[name + ".h"] = np.concatenate([np.round(H * 16000), hold], 1).astype("<i2")
        jump = 1 - np.abs((Q[0] * Q[-1]).sum(-1)).mean() if kind != "once" else 0; print(f"{name:8s} {clip} {len(Q):4d} frames  {v:5.2f} legs/s  hips {H[:, 1].mean():.2f}  held L {hold[:, 0].mean():.2f} R {hold[:, 1].mean():.2f}  seam {jump:.4f}", more if kind == "stride" else "")
    np.savez("assets/raw/work/moves.npz", **out); json.dump(dict(bones=BONES, parent=PARENT, clips=info), open("assets/raw/work/moves.json", "w"))
    print(sum(v.nbytes for v in out.values()) // 1024, "KB")
