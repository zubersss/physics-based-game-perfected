"""What all the map makers in this folder share: noise, filling in between what is known, and a quick look at a piece of land."""
import numpy as np


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def noise(x, z, size, seed=0):
    """Gradient noise, about -1 to 1, with hills `size` metres across."""
    u, v = np.asarray(x, float) / size, np.asarray(z, float) / size; i, j = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64); a, b = u - i, v - j
    def g(p, q, s, t):
        h = (p * 374761393 + q * 668265263 + seed * 2147483647) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; k = ((h ^ (h >> 16)) & 1023) * (2 * np.pi / 1024); return np.cos(k) * s + np.sin(k) * t
    f, e = a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10)
    return ((g(i, j, a, b) * (1 - f) + g(i + 1, j, a - 1, b) * f) * (1 - e) + (g(i, j + 1, a, b - 1) * (1 - f) + g(i + 1, j + 1, a - 1, b - 1) * f) * e) * 1.5


def fbm(x, z, size, n=4, seed=0, gain=0.5):
    s, k, w = 0, 1.0, 0.0
    for o in range(n): s = s + noise(x, z, size / 2 ** o, seed + o * 17) * k; w += k; k *= gain
    return s / w


def ridged(x, z, size, n=4, seed=0):
    """Sharp crests with round hollows between them, 0 to 1."""
    s, k, w = 0, 1.0, 0.0
    for o in range(n): s = s + (1 - np.abs(noise(x, z, size / 2 ** o, seed + o * 31))) ** 2 * k; w += k; k *= 0.5
    return s / w


def fill(known, mask, rounds=60):
    """A skin stretched over what is known (mask true) and as even as can be everywhere else. Coarse to fine."""
    h, w = known.shape
    if min(h, w) > 24:
        H, W = (h + 1) // 2, (w + 1) // 2; m = np.zeros((H * 2, W * 2)); k = np.zeros((H * 2, W * 2)); m[:h, :w] = mask; k[:h, :w] = np.where(mask, known, 0); ms = m.reshape(H, 2, W, 2).sum((1, 3)); ks = k.reshape(H, 2, W, 2).sum((1, 3)); c = fill(np.where(ms > 0, ks / np.maximum(ms, 1), 0), ms > 0, rounds)
        y, x = np.clip((np.arange(h) - 0.5) / 2, 0, H - 1), np.clip((np.arange(w) - 0.5) / 2, 0, W - 1); i, j = np.minimum(y.astype(int), H - 2), np.minimum(x.astype(int), W - 2); a, b = (y - i)[:, None], (x - j)[None]; f = (c[i][:, j] * (1 - b) + c[i][:, j + 1] * b) * (1 - a) + (c[i + 1][:, j] * (1 - b) + c[i + 1][:, j + 1] * b) * a
    else: f = np.full((h, w), known[mask].mean() if mask.any() else 0.0)
    f = np.where(mask, known, f)
    for _ in range(rounds): p = np.pad(f, 1, mode='edge'); f = np.where(mask, known, (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4)
    return f


def openness(h, cell, ways=12, far=420):
    """How much of the sky each place sees, 0 to 1: how high the land stands all round it."""
    j, i = np.mgrid[0:h.shape[0], 0:h.shape[1]].astype(np.float32); s = np.zeros(h.shape)
    for k in range(ways):
        a = (k + 0.5) / ways * 2 * np.pi; t = np.zeros(h.shape); d = 1.5 * cell
        while d < far: t = np.maximum(t, (take(h, i + np.cos(a) * d / cell, j + np.sin(a) * d / cell) - h) / d); d *= 1.45
        s += 1 / (1 + t * t)
    return s / ways


def blur(a, r):
    """A soft average over about r cells each way."""
    for _ in range(2):
        for ax in (0, 1): n = 2 * r + 1; p = np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in (0, 1)], mode='edge').cumsum(ax); a = (np.take(p, range(n, p.shape[ax]), ax) - np.take(p, range(0, p.shape[ax] - n), ax)) / n
    return a


def take(G, i, j):
    """G at column i, row j, between the points."""
    i, j = np.clip(i, 0, G.shape[1] - 1.001), np.clip(j, 0, G.shape[0] - 1.001); a, b = i.astype(int), j.astype(int); u, v = i - a, j - b; return (G[b, a] * (1 - u) + G[b, a + 1] * u) * (1 - v) + (G[b + 1, a] * (1 - u) + G[b + 1, a + 1] * u) * v


def along(x, z, P):
    """The nearest place on a line of points (x, z, h): how far it is, its height, and how far along the line."""
    best = np.full(np.shape(x), 1e9); high = np.zeros(np.shape(x)); way = np.zeros(np.shape(x)); run = 0
    for a, b in zip(P, P[1:]):
        ux, uz = b[0] - a[0], b[1] - a[1]; l = np.hypot(ux, uz) + 1e-9; t = np.clip(((x - a[0]) * ux + (z - a[1]) * uz) / (l * l), 0, 1); q = np.hypot(x - a[0] - ux * t, z - a[1] - uz * t); m = q < best; best = np.where(m, q, best); way = np.where(m, run + l * t, way); run += l
        if len(a) > 2: high = np.where(m, a[2] + (b[2] - a[2]) * t, high)
    return best, high, way


def tiers(h, x, z, T, k):
    """Draws a smooth slope together into walls of upright rock, each from its foot to its top, with easier ground between them."""
    w = h + noise(x, z, 330, 5) * 24 + noise(x, z, 95, 8) * 12 + noise(x, z, 26, 6) * 3.5; tops = sorted(((b, a) for a, b in T)); xs, ys = [-9e3], [-9e3]
    for b, a in tops: m = (a + b) / 2; g = (a - b) * 0.16; xs += [m - g, m + g]; ys += [b, a]
    xs.append(9e3); ys.append(9e3); xs[0] = ys[0] = xs[1] - 9e3 + (ys[1] - xs[1]); xs[-1] = xs[-2] + 9e3; ys[-1] = ys[-2] + 9e3; return h + (np.interp(w, xs, ys) - w) * k


def way(h, cell, a, b, steep=0.34, step=3, shun=None):
    """A footpath from one place to another (column, row), turning back and forth where the slope is too steep to go straight up."""
    import heapq
    g = h[::step, ::step]; n, m = g.shape; s = (min(n - 1, round(a[1] / step)), min(m - 1, round(a[0] / step))); e = (min(n - 1, round(b[1] / step)), min(m - 1, round(b[0] / step))); N = [(i, j) for i in range(-3, 4) for j in range(-3, 4) if (i or j) and np.gcd(i, j) == 1]; c = step * cell; best = {s: 0.0}; frm = {}; Q = [(0.0, s)]; av = None if shun is None else shun[::step, ::step]
    while Q:
        f, p = heapq.heappop(Q)
        if p == e: break
        if f - np.hypot(p[0] - e[0], p[1] - e[1]) * c > best[p] + 1e-6: continue
        for i, j in N:
            q = (p[0] + i, p[1] + j)
            if not (0 <= q[0] < n and 0 <= q[1] < m): continue
            l = np.hypot(i, j) * c; k = abs(g[q] - g[p]) / l; mid = g[p[0] + i // 2, p[1] + j // 2]; k = max(k, abs(mid - (g[p] + g[q]) / 2) / l * 1.5); w = best[p] + l * (1 + (k / steep) ** 4 * 2 + (0 if av is None else av[q]))
            if w < best.get(q, 1e18): best[q] = w; frm[q] = p; heapq.heappush(Q, (w + np.hypot(q[0] - e[0], q[1] - e[1]) * c, q))
    P = [e]
    while P[-1] in frm: P.append(frm[P[-1]])
    return [(float(a[0]), float(a[1]))] + [(j * step, i * step) for i, j in P[::-1][1:-1]] + [(float(b[0]), float(b[1]))]


def tread(h, cell, P, half=1.6, soft=5.0, most=0.42):
    """Lays a path along P (column, row): level across, no steeper than `most`, dug in on one side and built up on the other. Gives the new heights and how near each place is to it."""
    P = np.array(P, float)
    for _ in range(2): q = np.empty((len(P) * 2 - 2, 2)); q[0::2] = P[:-1] * 0.75 + P[1:] * 0.25; q[1::2] = P[:-1] * 0.25 + P[1:] * 0.75; P = np.vstack([P[:1], q, P[-1:]])
    l = np.r_[0, np.hypot(*np.diff(P, axis=0).T).cumsum()] * cell; n = max(2, int(l[-1] / 1.0)); t = np.linspace(0, l[-1], n); x, z = np.interp(t, l, P[:, 0]), np.interp(t, l, P[:, 1]); y = take(h, x, z); w = np.ones(11) / 11
    for _ in range(3): y = np.convolve(np.pad(y, 5, mode='edge'), w, 'valid')
    lim = most * (t[1] - t[0]); lo, hi = y.copy(), y.copy()
    for i in range(1, n): lo[i] = min(lo[i], lo[i - 1] + lim); hi[i] = max(hi[i], hi[i - 1] - lim)
    for i in range(n - 2, -1, -1): lo[i] = min(lo[i], lo[i + 1] + lim); hi[i] = max(hi[i], hi[i + 1] - lim)
    y = (lo + hi) / 2; near = np.full(h.shape, 1e9); high = np.zeros(h.shape); R = int((half + soft) / cell) + 2
    for a, b, v in zip(x, z, y):
        i0, i1, j0, j1 = max(0, int(a) - R), min(h.shape[1], int(a) + R + 1), max(0, int(b) - R), min(h.shape[0], int(b) + R + 1)
        if i0 >= i1 or j0 >= j1: continue
        jj, ii = np.mgrid[j0:j1, i0:i1]; q = np.hypot(ii - a, jj - b) * cell; s = near[j0:j1, i0:i1]; m = q < s; s[m] = q[m]; high[j0:j1, i0:i1][m] = v
    k = 1 - smooth(half, half + soft, near); return h + (high - h) * k, near, np.stack([x, z, y], 1)


def shade(H, cell, bare, sun=(-0.37, 0.5, -0.80)):
    """Colours for a quick look: snow and rock in the evening sun. H rows run south, columns east."""
    gz, gx = np.gradient(H, cell); l = np.sqrt(gx * gx + gz * gz + 1); n = np.stack([-gx / l, 1 / l, -gz / l]); s = np.array(sun) / np.linalg.norm(sun); light = np.clip(n[0] * s[0] + n[1] * s[1] + n[2] * s[2], 0, 1); steps = max(H.shape); far = np.full(H.shape, -1e9); lit = np.ones(H.shape); t = np.hypot(s[0], s[2]); j, i = np.mgrid[0:H.shape[0], 0:H.shape[1]].astype(float)
    for k in range(1, 150): m = k * 1.3 * (1 + k / 60); q = take(H, i + s[0] / t * m, j + s[2] / t * m) - H - m * cell * s[1] / t; lit = np.minimum(lit, np.clip(1 - q / (1.5 + m * 0.03), 0, 1))
    open_ = np.clip(1 - (blur(H, 6) - H) / 14, 0.45, 1.15); snow = np.array([0.80, 0.83, 0.93]); rock = np.array([0.36, 0.285, 0.27]); base = snow * (1 - bare[..., None]) + rock * bare[..., None]; return base * (np.array([1.25, 0.92, 0.66]) * (light * lit)[..., None] * 1.0 + np.array([0.52, 0.55, 0.70]) * (open_ * (0.55 + 0.45 * n[1]))[..., None])


def look(H, C, cell, at, yaw, size=(1254, 706), f=None, y0=None, near=3.0, far=1600.0):
    """A picture of the land from `at` (column metres, row metres, height) toward `yaw` (bearing in degrees, rows running south)."""
    w, h = size; f = f or h / 2 / np.tan(np.radians(19.15)); y0 = h / 2 if y0 is None else y0; out = np.zeros((h, w, 3)); out[:] = np.linspace(0.62, 0.86, h)[:, None, None] * np.array([0.9, 0.88, 1.0]); top = np.full(w, h); a = np.radians(yaw); fx, fz, rx, rz = np.sin(a), -np.cos(a), np.cos(a), np.sin(a); lat = (np.arange(w) + 0.5 - w / 2) / f; d = near
    while d < far:
        x, z = (at[0] + fx * d + rx * lat * d) / cell, (at[1] + fz * d + rz * lat * d) / cell; ok = (x > 0) & (z > 0) & (x < H.shape[1] - 1) & (z < H.shape[0] - 1); g = np.where(ok, take(H, x, z), -1e9); y = np.clip(y0 - (g - at[2]) / d * f, 0, h).astype(int); see = np.flatnonzero(y < top)
        if len(see):
            c = C[np.clip(z[see], 0, H.shape[0] - 1).astype(int), np.clip(x[see], 0, H.shape[1] - 1).astype(int)]; fog = 1 - np.exp(-d / 2600); c = c * (1 - fog) + np.array([0.74, 0.70, 0.82]) * fog
            for k, i in enumerate(see): out[y[i]:top[i], i] = c[k]
            top[see] = y[see]
        d += max(0.35, d * 0.0035)
    return out
