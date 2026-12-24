"""Reads CMU motion capture (BVH) and turns it to fit our people."""
import numpy as np, os
CMU = os.environ.get("CMU_DATA", "/home/user/una-dinosauria/cmu-mocap/data")


def qmul(a, b): x, y, z, w = np.moveaxis(a, -1, 0); X, Y, Z, W = np.moveaxis(b, -1, 0); return np.stack([w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z], -1)
def qinv(q): return q * np.array([-1, -1, -1, 1.])
def qrot(q, v): t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:] * t + np.cross(q[..., :3], t)
def qaxis(axis, a): s = np.sin(a / 2); return np.stack([axis[0] * s, axis[1] * s, axis[2] * s, np.cos(a / 2)], -1)
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def between(a, b):
    """The smallest turn that takes direction a to direction b."""
    a, b = unit(np.asarray(a, float)), unit(np.asarray(b, float)); q = np.concatenate([np.cross(a, b), (1 + (a * b).sum(-1))[..., None]], -1); return unit(q)
def nlerp(a, b, t): return unit(a * (1 - t) + np.where((a * b).sum(-1, keepdims=True) < 0, -b, b) * t)
def smooth(q, k):
    """Keeps neighbouring turns on the same side, then averages a few frames."""
    for i in range(1, len(q)): q[i] = np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -q[i], q[i])
    if k < 2: return q
    w = np.hanning(k + 2)[1:-1]; w /= w.sum(); p = np.concatenate([np.repeat(q[:1], k // 2, 0), q, np.repeat(q[-1:], k // 2, 0)]); return unit(sum(p[i:i + len(q)] * w[i] for i in range(k)))


def read(clip, rate=30):
    """names, parents, rest offsets, root path and every joint's own turn, at so many frames a second; metres."""
    s = clip.split("_")[0].zfill(3); names, par, off, chan, stack = [], [], [], [], []; lines = open(f"{CMU}/{s}/{clip}.bvh").read().split("\n"); i = 0
    while not lines[i].startswith("MOTION"):
        t = lines[i].split(); i += 1
        if not t: continue
        if t[0] in ("ROOT", "JOINT"): names.append(t[1]); par.append(stack[-1] if stack else -1); off.append([0, 0, 0]); cur = len(names) - 1
        elif t[0] == "End": names.append(names[stack[-1]] + "End"); par.append(stack[-1]); off.append([0, 0, 0]); chan.append((len(names) - 1, [])); cur = len(names) - 1
        elif t[0] == "{": stack.append(cur)
        elif t[0] == "}": stack.pop()
        elif t[0] == "OFFSET": off[cur] = [float(v) for v in t[1:4]]
        elif t[0] == "CHANNELS": chan.append((cur, t[2:]))
    n = int(lines[i + 1].split()[1]); dt = float(lines[i + 2].split()[-1]); D = np.array([l.split() for l in lines[i + 3:i + 3 + n]], float)
    step = max(1, round(1 / rate / dt)); D = D[::step]; k = 0; q = np.zeros((len(D), len(names), 4)); q[..., 3] = 1; root = np.zeros((len(D), 3)); scale = .056444      # their unit in metres
    for j, ch in chan:
        for c in ch:
            v = D[:, k]; k += 1
            if c.endswith("position"): root[:, "XYZ".index(c[0])] = v * scale
            else: q[:, j] = qmul(q[:, j], qaxis(np.eye(3)["XYZ".index(c[0])], np.radians(v)))
    return names, np.array(par), np.array(off) * scale, root, q


def world(par, off, root, q):
    g = q.copy(); p = np.zeros(q.shape[:2] + (3,)); p[:, 0] = root + off[0]
    for j in range(1, len(par)): g[:, j] = qmul(g[:, par[j]], q[:, j]); p[:, j] = p[:, par[j]] + qrot(g[:, par[j]], off[j])
    return g, p
