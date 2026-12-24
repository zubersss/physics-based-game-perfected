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
    "idle": ("77_02", .6, 7.6, "loop"), "walk": ("07_01", .3, 9, "stride"), "stroll": ("07_04", .3, 9, "stride"), "jog": ("02_03", .15, 9, "stride"), "run": ("35_22", .1, 9, "stride"),
    "throw": ("13_28", 18.5, 21.7, "once"), "raise": ("14_26", 9.7, 13.0, "once"), "circle": ("13_26", 9.35, 11.9, "once"), "call": ("14_26", 7.6, 10.0, "once"),
    # what villagers do all day
    "sweep": ("13_23", 4.5, 10.5, "loop"), "chop": ("79_01", .45, 2.95, "loop"), "rake": ("79_04", 1.0, 5.1, "loop"), "sit": ("13_04", 23.2, 27.6, "loop"), "rest": ("82_05", 1.2, 7.0, "loop"), "talk": ("19_08", 1.2, 10.4, "loop"), "listen": ("18_08", 1.2, 9.3, "loop"),
    "cower": ("79_73", 2.9, 5.9, "loop"), "pick": ("80_08", 1.0, 6.3, "once"), "hammer": ("62_07", 2.6, 6.7, "loop"), "reach": ("13_20", 22.0, 31.0, "loop"), "hop": ("118_01", .8, 4.6, "once"),
}


def cut(name, clip, a, b, kind):
    n, par, off, root, q = M.read(clip); g, p = M.world(par, off, root, q); at = {k: n.index(v) for k, v in FROM.items()}; f0, f1 = round(a * 30), min(round(b * 30), len(q) - 1)
    leg = np.linalg.norm(off[at["shinL"]]) + np.linalg.norm(off[at["footL"]]); ground = np.percentile(p[2:, [at["toeL"], at["toeR"]], 1], 4)
    stand = p[0, 0, 1] - p[0, [at["toeL"], at["toeR"]], 1].mean() + ground      # hips when standing straight
    G = np.stack([g[:, at[k]] for k in BONES], 1)[f0:f1 + 1]; hip = p[f0:f1 + 1, 0].copy(); foot = p[f0:f1 + 1][:, [at["toeL"], at["toeR"]]]
    go = hip[-1] - hip[0]; face = M.qrot(G[:, 0], np.array([0, 0, 1.])).mean(0); d = go if kind == "stride" else face; turn = M.qaxis([0, 1, 0], np.array(-np.arctan2(d[0], d[2])))
    G = M.qmul(turn[None, None], G); hip = M.qrot(turn[None], hip); foot = M.qrot(turn[None, None], foot)
    if kind == "stride":
        # One cycle, from left foot farthest forward to the next time it is.
        z = foot[:, 0, 2] - hip[:, 2]; tops = [i for i in range(3, len(z) - 3) if z[i] == z[i - 3:i + 4].max() and z[i] > z.mean()]; best = None
        for i in tops:
            for j in tops:
                if 14 <= j - i <= 60: e = 1 - np.abs((G[i] * G[j]).sum(-1)).mean(); best = min(best or (9, 0, 0), (e, i, j))
        _, i, j = best; v = (hip[j, 2] - hip[i, 2]) / (j - i) * 30
    else: i, j, v = 0, len(G) - 1, 0
    L = np.stack([M.qmul(M.qinv(G[:, BONES.index(PARENT[k])]), G[:, x]) if PARENT[k] else G[:, x] for x, k in enumerate(BONES)], 1); L = M.smooth(L, 3)
    n = j - i; Q, H = L[i:j].copy(), hip[i:j].copy(); H[:, 1] -= stand
    if kind == "stride":
        drift = np.linspace(0, 1, n + 1)[:-1, None]; H -= (hip[j] - hip[i]) * drift; H[:, [0, 2]] -= H[:, [0, 2]].mean(0); m = max(3, n // 5)
        gap = M.qmul(L[j], M.qinv(L[i])); one = np.array([0, 0, 0, 1.])
        for k in range(n): Q[k] = M.qmul(M.nlerp(np.broadcast_to(one, gap.shape), M.qinv(gap), k / n), L[i + k])         # spread the mismatch over the whole step
    elif kind == "loop":
        H[:, [0, 2]] -= H[:, [0, 2]].mean(0); m = min(20, n // 4); Q, H = Q[:n - m].copy(), H[:n - m].copy(); T, U = L[i + n - m:i + n], hip[i + n - m:i + n].copy(); U[:, 1] -= stand; U[:, [0, 2]] -= hip[i:j][:, [0, 2]].mean(0)
        for k in range(m): w = (k + 1) / (m + 1); w = w * w * (3 - 2 * w); Q[k] = M.nlerp(T[k], Q[k], w); H[k] = U[k] * (1 - w) + H[k] * w
    else: H[:, [0, 2]] -= H[0, [0, 2]]
    if name == "idle":                                                     # he was reading the floor; lift his eyes
        for b in ("neck", "head"): k = BONES.index(b); one = np.broadcast_to(np.array([0, 0, 0, 1.]), Q[:, k].shape); Q[:, k] = M.nlerp(Q[:, k], one, .72)
    fv = np.linalg.norm(np.gradient(foot, axis=0), axis=-1)[i:i + len(Q)] * 30; low = foot[i:i + len(Q), :, 1] - ground; hold = (low < .07) & (fv < (.9 if kind == "stride" else .35))
    return Q, H / leg, v / leg, hold


if __name__ == "__main__":
    out, info = {}, {}
    for name, (clip, a, b, kind) in CLIPS.items():
        Q, H, v, hold = cut(name, clip, a, b, kind); info[name] = dict(n=len(Q), speed=round(float(v), 3), loop=kind != "once", from_=clip); out[name + ".q"] = np.round(Q * 32767).astype("<i2"); out[name + ".h"] = np.concatenate([np.round(H * 16000), hold], 1).astype("<i2")
        jump = 1 - np.abs((Q[0] * Q[-1]).sum(-1)).mean() if kind != "once" else 0; print(f"{name:8s} {clip} {len(Q):4d} frames  {v:5.2f} legs/s  hips {H[:, 1].mean():.2f}  held L {hold[:, 0].mean():.2f} R {hold[:, 1].mean():.2f}  seam {jump:.4f}")
    np.savez("assets/raw/work/moves.npz", **out); json.dump(dict(bones=BONES, parent=PARENT, clips=info), open("assets/raw/work/moves.json", "w"))
    print(sum(v.nbytes for v in out.values()) // 1024, "KB")
