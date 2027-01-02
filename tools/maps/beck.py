"""The middle of The Overlook's river, found in that game's own picture of its water: for each half metre, how far in from the bank it lies."""
import os, heapq
import numpy as np

SIDE, HALF = 706, 176


def course(folder, way_in, way_out, step=4.0):
    """Places down the middle of the stream, in the scene's own metres, and half its width there."""
    f = np.fromfile(os.path.join(folder, 'land/flow.bin'), 'u1').reshape(SIDE, SIDE, 4); deep = np.maximum((f[..., 3] / 255.0 - 0.5) * -16, 0)
    def near(x, z): i, j = (x + HALF + 0.25) * 2, (z + HALF + 0.25) * 2; J, I = np.nonzero(deep > 1); k = np.hypot(J - j, I - i).argmin(); return int(J[k]), int(I[k])
    a, b = near(*way_in), near(*way_out); cost = np.where(deep > 0, 1 / (deep + 0.15) ** 3, 1e4); best = np.full(deep.shape, np.inf); came = {}; best[a] = 0; heap = [(0.0, a)]
    while heap:
        c, (j, i) = heapq.heappop(heap)
        if (j, i) == b: break
        if c > best[j, i]: continue
        for v, u in ((j + dj, i + di) for dj in (-1, 0, 1) for di in (-1, 0, 1) if dj or di):
            if 0 <= v < SIDE and 0 <= u < SIDE and (e := c + cost[v, u] * np.hypot(v - j, u - i)) < best[v, u]: best[v, u] = e; came[v, u] = (j, i); heapq.heappush(heap, (e, (v, u)))
    p = [b]
    while p[-1] != a: p.append(came[p[-1]])
    p = np.array(p[::-1], float); w = np.array([deep[int(j), int(i)] for j, i in p]); q = np.column_stack([p[:, 1] / 2 - HALF - 0.25, p[:, 0] / 2 - HALF - 0.25, w]); k = np.exp(-0.5 * (np.arange(-14, 15) / 6.0) ** 2); k /= k.sum()
    q = np.column_stack([np.convolve(np.pad(c, 14, mode='edge'), k, mode='valid') for c in q.T]); s = np.r_[0, np.hypot(*np.diff(q[:, :2], axis=0).T).cumsum()]; t = np.linspace(0, s[-1], int(round(s[-1] / step)) + 1); return np.column_stack([np.interp(t, s, c) for c in q.T])
