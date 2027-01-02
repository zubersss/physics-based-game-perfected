"""The bluff beside Split Crown's ledge: blocks of split rock with snow lying on them, as one shape in four degrees of fineness.

Each block is measured off the picture. They are worn round, cracked and covered with snow as distances to a surface, and the surface is then drawn over with small faces."""
import numpy as np
from ground import noise

F, CX, Y0 = 1355.0, 836.0, 290.0
# left and right edge across the picture, top at the left and right edge, foot, how far off its face is, how deep it goes
BLOCKS = [(84, 116, 166, 172, 690, 13.1, 2.2), (112, 142, 172, 188, 690, 12.9, 2.3), (138, 166, 192, 212, 700, 12.8, 2.0), (118, 164, 338, 368, 700, 12.2, 1.6),
          (-60, 44, 236, 252, 720, 10.9, 2.4), (40, 84, 262, 274, 720, 10.5, 2.2), (78, 122, 282, 318, 720, 10.3, 2.0), (-90, 52, 366, 394, 760, 9.3, 1.5), (46, 100, 450, 474, 760, 9.5, 1.4), (94, 148, 482, 516, 760, 9.7, 1.3), (-420, -80, 120, 180, 800, 10.4, 3.2), (-60, 110, 190, 190, 700, 13.2, 2.4)]
AT = (-6.3, 11.4)                                            # where its own middle is: right, along
FOOT = -3.35                                                 # how low it begins, against the eye


def field(x, y, z, seed=3):
    """How far each place is from the rock, and from the snow on it. x right, y up, z towards him."""
    wob = lambda s, k: noise(x * 7 + k * 31, (z + y * 0.35) * 7 + k * 17, s, seed + k); split = noise(x * 7 + 3, z * 7 + 9, 2.6, seed + 9) * 0.05 + noise((x + z) * 7, y * 3.1, 5.5, seed + 4) * 0.055 + noise((x - z) * 9, y * 9, 3.1, seed + 5) * 0.028; best = np.full(x.shape, 1e9); q = np.random.default_rng(seed)
    for u0, u1, t0, t1, foot, d, deep in BLOCKS:
        k = d / F; near = (d + 0.78 * (AT[1] - z - d)) / F; x0, x1 = (u0 - CX) * near - AT[0], (u1 - CX) * near - AT[0]; top = (Y0 - t0 - (t1 - t0) * np.clip((x - x0) / (x1 - x0), 0, 1)) * k;      # its sides run nearly along the line of sight
        low = FOOT - 0.6; z1 = AT[1] - d; z0 = z1 - deep; tilt = q.uniform(-0.05, 0.05, 2); mx, mz, my = (x0 + x1) / 2 + tilt[0] * (y + 1), (z0 + z1) / 2 + tilt[1] * (y + 1), (top + low) / 2
        # a narrower waist here, a wider lip there: a step in the wall at two heights
        step = 0.07 * np.sin(y * q.uniform(2.1, 3.4) + q.uniform(0, 6)) + 0.05 * np.sign(np.sin(y * q.uniform(1.3, 2.2) + q.uniform(0, 6))); ax, az, ay = np.abs(x - mx) - (x1 - x0) / 2 + step * 0.5, np.abs(z - mz) - deep / 2 + step, np.abs(y - my) - (top - low) / 2
        c = (ax + az) * 0.7071 + 0.10; m = np.maximum(np.maximum(ax, az), np.maximum(ay, np.maximum(c - 0.05, -9))); out = np.sqrt(np.maximum(ax, 0) ** 2 + np.maximum(ay, 0) ** 2 + np.maximum(az, 0) ** 2); best = np.minimum(best, np.where(m > 0, np.maximum(out, m), m))
    return best + split - 0.02


def surface(cell):
    """Corners, normals, shades and faces at one fineness."""
    lo, hi = np.array([-7.4, FOOT - 0.4, -5.0]), np.array([2.0, 2.0, 2.6]); n = np.ceil((hi - lo) / cell).astype(int); ax = [lo[i] + np.arange(n[i]) * cell for i in range(3)]; x, y, z = np.meshgrid(*ax, indexing='ij'); rock = field(x, y, z)
    # snow: the rock drawn upwards by a hand's breadth or two, and drawn in at the sides
    deep = 0.30; snow = rock.copy(); s = max(1, int(round(0.06 / cell)))
    for k in range(s, int(round(deep / cell)) + 1, s): up = np.full(rock.shape, 1e9); up[:, k:] = rock[:, :-k]; snow = np.minimum(snow, up)
    snow = snow + 0.055
    for _ in range(max(1, int(round((0.075 / cell) ** 2)))): p = np.pad(snow, 1, mode='edge'); snow = snow * 0.4 + 0.1 * (p[2:, 1:-1, 1:-1] + p[:-2, 1:-1, 1:-1] + p[1:-1, 2:, 1:-1] + p[1:-1, :-2, 1:-1] + p[1:-1, 1:-1, 2:] + p[1:-1, 1:-1, :-2])
    f = np.minimum(rock, snow); g = np.gradient(f, cell); inside = f < 0
    # one corner for every box the surface goes through, where its edges are crossed on average
    c = [inside[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]; many = sum(a.astype(int) for a in c); box = np.argwhere((many > 0) & (many < 8)); who = -np.ones(n - 1, int); who[tuple(box.T)] = np.arange(len(box)); pos = np.zeros((len(box), 3)); cnt = np.zeros(len(box))
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    for a in range(8):
        for b in range(a + 1, 8):
            if sum(abs(np.subtract(corners[a], corners[b]))) != 1: continue
            p, q = box + corners[a], box + corners[b]; fp, fq = f[tuple(p.T)], f[tuple(q.T)]; cut = (fp < 0) != (fq < 0); t = np.where(cut, fp / np.where(cut, fp - fq, 1), 0)[:, None]; pos += np.where(cut[:, None], p + (q - p) * t, 0); cnt += cut
    pos = pos / cnt[:, None]; near = np.clip(np.round(pos).astype(int), 0, n - 1); P = lo + pos * cell; N = np.stack([a[tuple(near.T)] for a in g], 1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; white = np.clip((rock - snow)[tuple(near.T)] / 0.05 + 0.5, 0, 1) * np.clip((N[:, 1] + 0.35) / 0.3, 0, 1)
    look = np.clip(((P + N * 0.4 - lo) / cell).round().astype(int), 0, n - 1); ao = np.clip(f[tuple(look.T)] / 0.4, 0.12, 1)
    faces = []
    for a in range(3):
        b, c_ = (a + 1) % 3, (a + 2) % 3; e = np.zeros(3, int); e[a] = 1; A = inside[tuple(slice(0, n[i] - e[i]) for i in range(3))]; B = inside[tuple(slice(e[i], n[i]) for i in range(3))]; X = np.argwhere(A != B); X = X[(X[:, b] > 0) & (X[:, c_] > 0) & (X[:, b] < n[b] - 1) & (X[:, c_] < n[c_] - 1)]; out = A[tuple(X.T)]; o = lambda i, j: (lambda Y: who[tuple(Y.T)])(X - np.eye(3, dtype=int)[b] * i - np.eye(3, dtype=int)[c_] * j); q = np.stack([o(1, 1), o(0, 1), o(0, 0), o(1, 0)], 1); q = np.where(out[:, None], q, q[:, ::-1]); faces.append(q)
    q = np.concatenate(faces); q = q[(q >= 0).all(1)]; tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); keep = P[tri][:, :, 1].min(1) > FOOT - 0.3; tri = tri[keep]; used, tri = np.unique(tri, return_inverse=True); return P[used] - [0, FOOT, 0], N[used], ao[used], white[used], tri.reshape(-1, 3)


def parts(k):
    """What the map keeps of it, under the names of the host's own cliffs; `k` is its number among them."""
    out = {}; mid = None
    for L, cell in enumerate((0.085, 0.14, 0.24, 0.42)):
        p, n, ao, white, tri = surface(cell); mid = (p.min(0) + p.max(0)) / 2 * [1, 0, 1] if mid is None else mid; p = p - mid; out[f'cliff{k}_{L}.p'] = (p.astype(np.float32), 3); out[f'cliff{k}_{L}.n'] = ((np.column_stack([n, ao]) * 127).astype(np.int8), 4); out[f'cliff{k}_{L}.u'] = (np.column_stack([white, white * 0]).astype(np.float32), 2); out[f'cliff{k}_{L}.i'] = (tri.ravel().astype(np.uint32 if len(p) > 65535 else np.uint16), 1); size = p.max(0) - p.min(0) if L == 0 else size
    return out, (AT[0] + float(mid[0]), AT[1] - float(mid[2])), [round(float(v), 2) for v in (size[0], size[2], size[1])]


if __name__ == '__main__':
    import time; t = time.time(); o, at, size = parts(2); print({k: v[0].shape for k, v in o.items()}, at, size, round(time.time() - t, 1), 's')
