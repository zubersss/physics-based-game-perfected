"""Five timber-framed houses, put together from scans and broken before they are ever hit.

Every beam, plaster shard, roof section, plank and stone is its own piece with its own number, cut where
such things really fail: beams across the grain with splintered ends, plaster in shards, thatch in bundles.
Surfaces are shaped by the height maps of the scans; planks, stones and the doors are scanned objects.
Writes work/houses.npz: for each house and detail level v n u f y(sheet) p(piece), and for each piece its middle, size and stuff.
"""
from blend import *
import bmesh
from mathutils import Vector
from PIL import Image

TEX = f"{RAW}/polyhaven_tex"; rng = np.random.default_rng(3)
LOG, PLASTER, THATCH, SHINGLE, STONE, PLANK, DOOR, MOSSY, POLE, PANE = range(10)          # sheets of build_c
WOOD, CLAY, STRAW, ROCK = 0, 1, 2, 3                               # what a piece is made of, for weight, dust and sound
rot = lambda a: np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1.]])


def relief(name):
    a = np.asarray(Image.open(f"{TEX}/{name}/disp.jpg").convert("L").resize((512, 512)), np.float32) / 255; a = (a - a.mean()) / max(a.std(), 1e-3)
    def at(u, v): return np.clip(a[(np.floor((1 - v) * 512).astype(int)) % 512, np.floor(u * 512).astype(int) % 512], -2.5, 2.5)
    return at


R_LOG, R_PLASTER, R_THATCH, R_STONE = relief("beam_wall_01"), relief("worn_mossy_plasterwall"), relief("reed_roof_03"), relief("medieval_blocks_02")


def parts_of(blend, want, tris):
    """The loose parts of a scanned object, thinned, each lying along its own longest side."""
    out = []; objs = append(f"{RAW}/polyhaven/{blend}/{blend}.blend", want)
    for o in objs:
        bpy.context.scene.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); seen = set()
        for v in bm.verts:
            if v.index in seen: continue
            stack, isle = [v], set()
            while stack:
                q = stack.pop()
                if q.index in isle: continue
                isle.add(q.index); stack += [e.other_vert(q) for e in q.link_edges]
            seen |= isle
            if len(isle) > 30: out.append(cut_out(o, isle, tris))
        bm.free()
    return out


def cut_out(o, keep, tris):
    d = o.data.copy(); q = bpy.data.objects.new("part", d); bpy.context.scene.collection.objects.link(q); bm = bmesh.new(); bm.from_mesh(d); bm.verts.ensure_lookup_table()
    if keep is not None: bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context="VERTS")
    bm.to_mesh(d); bm.free()
    r = [read(q, t) for t in tris]; bpy.data.objects.remove(q); return r


def read(o, tris):
    o.modifiers.clear(); o.modifiers.new("t", "TRIANGULATE"); n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris < n: o.modifiers.new("d", "DECIMATE").ratio = tris / n
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles(); nl = len(me.loops)
    vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi); uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    co = np.array([v.co for v in me.vertices]); no = np.array([v.normal for v in me.vertices])
    _, first, inv = np.unique(np.column_stack([vi, np.round(uv * 4096).astype(int)]), axis=0, return_index=True, return_inverse=True)
    return dict(v=co[vi[first]], n=no[vi[first]], u=uv[first], f=inv.ravel()[np.array([t.loops for t in me.loop_triangles])])


def normals(V, F, weld=True):
    key = np.unique(np.round(V, 4), axis=0, return_inverse=True)[1].ravel() if weld else np.arange(len(V)); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros((key.max() + 1, 3))
    for k in range(3): np.add.at(N, key[F[:, k]], f)
    N = N[key]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)


class House:
    # Each part draws its own luck, so every detail level breaks into the same pieces.
    def luck(self):
        global rng
        self.tick += 1; rng = np.random.default_rng(self.seed * 1000 + self.tick)
    def __init__(self, level, seed): self.level = level; self.seed = seed; self.tick = 0; self.out = {k: [] for k in "vnufyp"}; self.nv = 0; self.pieces = []
    def piece(self, stuff): self.pieces.append(stuff); return len(self.pieces) - 1
    def add(self, V, N, U, F, sheet, piece):
        if not len(F): return
        for k, a in zip("vnufyp", (V, N, U, F + self.nv, np.full(len(V), sheet), np.full(len(V), piece))): self.out[k].append(np.asarray(a))
        self.nv += len(V)

    def beam(self, a, b, w=.17, d=.17, up=(0, 0, 1), sag=0):
        """A hewn log from a to b. It breaks across the middle, in long splinters."""
        self.luck()
        a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); X = (b - a) / L; Z = np.array(up, float); Z = Z - X * (Z @ X)
        if np.linalg.norm(Z) < .1: Z = np.array([0, 1., 0]) - X * X[1]
        Z /= np.linalg.norm(Z); Y = np.cross(Z, X); bow = rng.uniform(-.012, .012, 2) * min(L, 2.5) - [0, sag]; run = rng.random(); logs = rng.integers(0, 6, 4)
        M = [8, 4, 4, 4][self.level]; K = max(2 if self.level < 2 else 1, int(round(L / [.5, 1.6, 9, 9][self.level]))); cuts = [0, K, K] if self.level > 1 or L < .8 else [0, min(K - 1, max(1, int(round(K * rng.uniform(.35, .65))))), K]
        c = np.array([.86 if M > 4 else 1.0, 1.0]); per = M // 4
        ts = np.arange(K + 1) / K; tooth = rng.uniform(-.5, .5, M) * min(.36, L * .28) / L
        for half in range(1 if cuts[1] == K else 2):
            i0, i1 = (0, cuts[1]) if half == 0 else (cuts[1], K); p = self.piece(WOOD); V, U, F = [], [], []
            for side in range(4):
                base = len(V); cols = per + 1
                for k in range(i0, i1 + 1):
                    for j in range(cols):
                        s = j / per * 2 - 1; q = s * .92 if per > 1 else s; edge = 1 - .10 * max(0, abs(s) - .75) / .25 if per > 1 else 1
                        t = ts[k]; broken = cuts[1] != K and ((half == 0 and k == i1) or (half == 1 and k == i0))
                        if broken: t = np.clip(t + tooth[(side * per + j) % M], 0, 1)
                        u, v = run + t * L / 2.0, (logs[side] + .5 + q * .36) / 6; h = R_LOG(np.array(u), np.array(v)) * .006 if per > 1 else 0
                        e = (.5 * edge + h / w); y, z = [(q * .5, e), (e, -q * .5), (-q * .5, -e), (-e, q * .5)][side]
                        V.append(a + X * t * L + Y * (y * w) + Z * (z * d) + (Y * bow[0] + Z * bow[1]) * math.sin(math.pi * t)); U.append((u, v))
                n = i1 - i0
                for k in range(n):
                    for j in range(per):
                        q0 = base + k * cols + j; F += [(q0, q0 + 1, q0 + cols + 1), (q0, q0 + cols + 1, q0 + cols)]
            V, U, F = np.array(V), np.array(U), np.array(F); N = normals(V, F); mid = V.mean(0)
            if (np.einsum("ij,ij->i", N, V - mid - X * ((V - mid) @ X)[:, None]) < 0).mean() > .5: F = F[:, ::-1]; N = -N
            self.add(V, N, U, F, LOG, p)
            for end in ((0, half == 0), (1, half == 1 or cuts[1] == K)):               # end grain, or a splintered tip
                k = i0 if end[0] == 0 else i1; clean = end[1]; ring = []
                for side in range(4):
                    base = side * (i1 - i0 + 1) * (per + 1) + (k - i0) * (per + 1); ring += [base + j for j in range(per)]
                P = V[ring]; tip = P.mean(0) + (0 if clean else (X if end[0] else -X) * min(.22, L * .2)); VV = np.vstack([P, [tip]]); m = len(P)
                f = np.array([(j, (j + 1) % m, m) for j in range(m)]); nn = normals(VV, f, False)
                if (nn[-1] @ X) * (1 if end[0] else -1) < 0: f = f[:, ::-1]; nn = -nn
                self.add(VV, nn, np.column_stack([run + (VV - P.mean(0)) @ Y * .3, logs[0] / 6 + .08 + (VV - P.mean(0)) @ Z * .3]), f, LOG, p)

    def slab(self, corners, thick, sheet, stuff, shards, out, scale, bump=None, hole=None):
        """A flat panel between `corners` (a convex outline), broken into shards."""
        self.luck()
        C = np.array(corners, float); o = np.array(out, float); o /= np.linalg.norm(o); X = C[1] - C[0]; X /= np.linalg.norm(X); Y = np.cross(o, X); P2 = np.column_stack([(C - C[0]) @ X, (C - C[0]) @ Y])
        area = abs(np.sum(P2[:, 0] * np.roll(P2[:, 1], -1) - P2[:, 1] * np.roll(P2[:, 0], -1))) / 2; n = max(1, int(round(shards * area))) if self.level < 2 else 1
        lo, hi = P2.min(0), P2.max(0); seeds = rng.uniform(lo, hi, (n, 2)); shift = rng.random(2)
        inside = lambda s, poly: all(np.cross(poly[(i + 1) % len(poly)] - poly[i], s - poly[i]) * SG >= -1e-9 for i in range(len(poly)))
        SG = np.sign(np.sum(P2[:, 0] * np.roll(P2[:, 1], -1) - P2[:, 1] * np.roll(P2[:, 0], -1)))
        for i in range(n):
            poly = P2.copy()
            for j in range(n):
                if j == i: continue
                m, d = (seeds[i] + seeds[j]) / 2, seeds[j] - seeds[i]; poly = clip(poly, m, d)
                if len(poly) < 3: break
            p = self.piece(stuff); m = len(poly)
            if m < 3: continue
            W = C[0] + poly[:, :1] * X + poly[:, 1:] * Y; uv = poly / scale + shift
            face = np.array([(0, k, k + 1) for k in range(1, m - 1)]); face = face if SG > 0 else face[:, ::-1]
            puff = rng.uniform(-.004, .008)
            self.add(W + o * (thick / 2 + puff), np.repeat(o[None], m, 0), uv, face, sheet, p)
            if self.level == 0:
                self.add(W - o * thick / 2, np.repeat(-o[None], m, 0), uv, face[:, ::-1], sheet, p)
                V, N, U, F = [], [], [], []
                for k in range(m):
                    a, b = W[k], W[(k + 1) % m]; q = len(V); nn = np.cross(b - a, o) * SG; nn /= max(np.linalg.norm(nn), 1e-9); V += [a + o * thick / 2, b + o * thick / 2, b - o * thick / 2, a - o * thick / 2]; N += [nn] * 4
                    l = np.linalg.norm(b - a) / scale; U += [(0, 0), (l, 0), (l, thick / scale), (0, thick / scale)]; F += [(q, q + 2, q + 1), (q, q + 3, q + 2)] if SG > 0 else [(q, q + 1, q + 2), (q, q + 2, q + 3)]
                if self.level == 0: self.add(np.array(V), np.array(N), np.array(U), np.array(F), sheet, p)

    def roof(self, e0, e1, r0, r1, thick, sheet, stuff, chunks):
        """One slope of the roof, from eaves (e0-e1) to ridge (r0-r1): thick, uneven, rounded at the eaves."""
        self.luck()
        e0, e1, r0, r1 = (np.array(q, float) for q in (e0, e1, r0, r1)); up = np.cross(e1 - e0, r0 - e0); up /= np.linalg.norm(up); W, H = np.linalg.norm(e1 - e0), np.linalg.norm(r0 - e0); up = up if up[2] > 0 else -up
        nu, nv = [(int(W / .42), int(H / .42)), (int(W / .9), int(H / .9)), (5, 3), (2, 2)][self.level]; nu, nv = max(nu, 2), max(nv, 2); thatch = sheet == THATCH; run = rng.random(2); flow = 1.7 if thatch else 1.9
        s, t = np.meshgrid(np.arange(nu + 1) / nu, np.arange(nv + 1) / nv); s, t = s.ravel(), t.ravel(); wob = lambda k: sum(np.sin(s * W * f + t * H * g + run[0] * 40 * k) for f, g in ((.9, .4), (1.9, 1.1), (3.1, .7))) / 3
        P = (e0[None] * (1 - s)[:, None] + e1[None] * s[:, None]) * (1 - t)[:, None] + (r0[None] * (1 - s)[:, None] + r1[None] * s[:, None]) * t[:, None]
        sag = -.10 * np.sin(math.pi * s) * t - .05 * np.sin(math.pi * t); U = np.column_stack([s * W / flow + run[0], t * H / flow * (.7 if thatch else 1) + run[1] * 0 + .02]); Uv = U.copy()
        if thatch: Uv[:, 1] = .02 + (t * H / flow * .7) % .70 if H / flow * .7 < .7 else .02 + t * .68   # the lower part of the scan is clean reed
        rough = R_THATCH(Uv[:, 0], Uv[:, 1]) * .016 + wob(1) * .05 if thatch else wob(1) * .02
        rim = (np.minimum(np.minimum(s, 1 - s) * W, t * H) / (.34 if thatch else .05)).clip(0, 1); rnd = np.sqrt(np.clip(1 - (1 - rim) ** 2, 0, 1)); jag = wob(2) * .05 * (rim < .5)
        top = P + up * (thick * (rnd * .75 + .25) + rough * rim + 0)[:, None] + np.array([0, 0, 1.]) * sag[:, None] + (P - (r0 * (1 - s)[:, None] + r1 * s[:, None])) / H * jag[:, None]
        low = P + np.array([0, 0, 1.]) * sag[:, None]
        n = max(1, int(chunks)) if self.level < 2 else 1; seeds = rng.random((n, 2)) * [W, H]; q = np.arange((nu + 1) * nv).reshape(nv, nu + 1)[:, :-1].ravel(); quads = np.column_stack([q, q + 1, q + nu + 2, q + nu + 1])
        mid = np.column_stack([s[quads].mean(1) * W, t[quads].mean(1) * H]); own = np.argmin(((mid[:, None] - seeds[None]) ** 2 * [1.8, 1]).sum(-1), 1)
        flip = np.dot(np.cross(top[quads[0, 1]] - top[quads[0, 0]], top[quads[0, 3]] - top[quads[0, 0]]), up) < 0; tri = lambda qd, f: np.vstack([qd[:, [0, 1, 2]], qd[:, [0, 2, 3]]])[:, ::-1 if f else 1]
        Nt = normals(top, tri(quads, flip))
        for i in range(n):
            mine = quads[own == i]; p = self.piece(stuff)
            if not len(mine): continue
            used = np.unique(mine); back = np.full(len(top), -1); back[used] = np.arange(len(used)); f = tri(back[mine], flip)
            self.add(top[used], Nt[used], Uv[used], f, sheet, p); self.add(low[used], np.repeat(-up[None], len(used), 0), Uv[used], f[:, ::-1], sheet, p)
            E = {}
            for a, b, c, d in mine:
                for x, y in ((a, b), (b, c), (c, d), (d, a)):
                    if (y, x) in E: del E[(y, x)]
                    else: E[(x, y)] = 1
            V, UU, F = [], [], []
            for x, y in E:
                k = len(V); V += [top[x], top[y], low[y], low[x]]; h = thick / flow; UU += [Uv[x], Uv[y], Uv[y] - [0, h], Uv[x] - [0, h]]; F += [(k, k + 2, k + 1), (k, k + 3, k + 2)] if not flip else [(k, k + 1, k + 2), (k, k + 2, k + 3)]
            V, F = np.array(V), np.array(F); self.add(V, normals(V, F, False), np.array(UU), F, sheet, p)

    def scan(self, part, at, size, turn=0, lay=None, sheet=PLANK, stuff=WOOD, piece=None):
        """Sets a scanned part in place. `size` scales its three sides; `lay` stands it up."""
        self.luck()
        m = part[min(self.level, len(part) - 1)]; V = m["v"] - (m["v"].max(0) + m["v"].min(0)) / 2; ext = np.maximum(np.ptp(m["v"], axis=0), 1e-3); N = m["n"].copy()
        if size is not None: k = np.array(size) / ext; V = V * k; N = N / k; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        R = rot(turn) @ (lay if lay is not None else np.eye(3)); self.add(V @ R.T + at, N @ R.T, m["u"], m["f"] if np.linalg.det(R) > 0 else m["f"][:, ::-1], sheet, self.piece(stuff) if piece is None else piece)

    def chimney(self, x, y, z0, z1, w):
        n = max(1, int((z1 - z0) / .55)) if self.level < 2 else 1; seg = [5, 2, 1, 1][self.level]; run = rng.random()
        for i in range(n):
            a, b = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n; p = self.piece(ROCK); wide = lambda z: w * (1.12 - .22 * (z - z0) / (z1 - z0)) * (1.12 if z > z1 - .16 else 1); V, U, F = [], [], []; rows = 4 if self.level == 0 else 1
            for side in range(4):
                A = side * math.pi / 2; o, X = np.array([math.cos(A), math.sin(A), 0]), np.array([-math.sin(A), math.cos(A), 0]); base = len(V)
                for r in range(rows + 1):
                    for c in range(seg + 1):
                        z = a + (b - a) * r / rows; s = c / seg * 2 - 1; u, v = run + side * .37 + s * w / 3.0, z / 1.6; h = R_STONE(np.array(u), np.array(v)) * .018 * (abs(s) < .95) if self.level == 0 else 0
                        V.append(np.array([x, y, z]) + o * (wide(z) / 2 + h) + X * s * wide(z) / 2); U.append((u, v))
                for r in range(rows):
                    for c in range(seg): k = base + r * (seg + 1) + c; F += [(k, k + 1, k + seg + 2), (k, k + seg + 2, k + seg + 1)]
            V, F = np.array(V), np.array(F); self.add(V, normals(V, F, False), np.array(U), F, STONE, p)
            q = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]]) / 2
            for z, d in ((a, -1), (b, 1)): VV = np.array([x, y, z]) + q * wide(z); self.add(VV, np.repeat([[0, 0, d]], 4, 0), q[:, :2] / 1.6 + .5, np.array([(0, 1, 2), (0, 2, 3)])[:, ::d], STONE, p)


def clip(poly, m, d):
    out = []; s = (poly - m) @ d
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        if s[i] <= 0: out.append(poly[i])
        if (s[i] < 0) != (s[j] < 0) and s[i] != s[j]: out.append(poly[i] + (poly[j] - poly[i]) * s[i] / (s[i] - s[j]))
    return np.array(out).reshape(-1, 2)


def build(level, W, D, H, pitch, roof, door, windows, chimney, seed, loft=0.0, lean=False):
    """W wide (x), D deep (y), walls H high; the door is in the front (-y). Loft pushes the upper storey out."""
    global rng
    rng = np.random.default_rng(seed); h = House(level, seed); w2, d2 = W / 2, D / 2; rise = d2 * math.tan(math.radians(pitch)); T = .17; stone = .32
    # Footing: scanned stones all the way round.
    step = [.46, .46, 1.4, 2.6][level]
    for (x0, y0), (x1, y1) in (((-w2, -d2), (w2, -d2)), ((w2, -d2), (w2, d2)), ((w2, d2), (-w2, d2)), ((-w2, d2), (-w2, -d2))):
        L = math.hypot(x1 - x0, y1 - y0); n = max(1, int(L / step))
        for i in range(n):
            t = (i + .5) / n; r = STONES[int(rng.integers(len(STONES)))]; s = L / n * rng.uniform(1.15, 1.5)
            h.scan(r, np.array([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, stone * .42 + rng.uniform(-.03, .03)]), (s, .5, stone * rng.uniform(1.1, 1.5)), math.atan2(y1 - y0, x1 - x0) + rng.uniform(-.1, .1), None, MOSSY, ROCK)
    z0, z1 = stone, stone + H
    def wall(p0, p1, out, kinds, gable):
        p0, p1 = np.array(p0, float), np.array(p1, float); L = np.linalg.norm(p1 - p0); X = (p1 - p0) / L; o = np.array(out, float); n = len(kinds); at = lambda s, z: np.array([*(p0 + X * s), z])
        h.beam(at(0, z0 + .06), at(L, z0 + .06), T * 1.25, T * 1.1); h.beam(at(0, z1), at(L, z1), T * 1.2, T * 1.2)
        for i in range(n + 1): h.beam(at(L * i / n, z0 + .1), at(L * i / n, z1 - .06), T * (1.15 if i in (0, n) else 1), T, up=[*o, 0])
        rail = z0 + H * .44; ins = T * .5
        for i, k in enumerate(kinds):
            a, b = L * i / n, L * (i + 1) / n; sheet, stuff = PLASTER, CLAY
            pan = lambda s0, s1, y0, y1: h.slab([at(s0, y0), at(s1, y0), at(s1, y1), at(s0, y1)], .11, sheet, stuff, 5.5, [*o, 0], 1.7)
            if k == "door":
                # The arched pair of scanned doors in its scanned frame, set on the wall.
                m = (a + b) / 2; hw = min((b - a) / 2 - .10, .74); tall = min(hw * 2.75, H - .14); pan(a, b, z0, z1); F0 = DOORS[0][0]["v"]; lo, hi = F0.min(0), F0.max(0); k = np.array([hw * 2 / (hi[0] - lo[0]), 1.0, tall / (hi[2] - lo[2])])
                for d_ in DOORS:
                    q = d_[min(h.level, 3)]; mid = ((d_[0]["v"].max(0) + d_[0]["v"].min(0)) / 2 - [(hi[0] + lo[0]) / 2, 0, lo[2]]) * k; e = np.ptp(d_[0]["v"], axis=0) * k
                    h.scan(d_, np.array([*(p0 + X * (m + mid[0])), z0 + .02 + mid[2]]) + np.array([*o, 0]) * (.09 if d_ is DOORS[0] else .10), e, math.atan2(X[1], X[0]), None, DOOR, WOOD)
                h.scan(STONES[2], np.array([*(p0 + X * m + o * .52), .10]), (1.5, .72, .30), math.atan2(X[1], X[0]), None, MOSSY, ROCK); continue
            h.beam(at(a, rail), at(b, rail), T * .9, T * .9); pan(a, b, z0, rail)
            if k == "window":
                m = (a + b) / 2; hw = min((b - a) / 2 - .2, .36); y0, y1 = rail + .09, min(rail + .85, z1 - .16)
                pan(a, m - hw, rail, z1); pan(m + hw, b, rail, z1)
                if z1 - y1 > .15: pan(m - hw, m + hw, y1, z1)
                for s in (m - hw, m + hw, m): h.beam(at(s, rail), at(s, y1), .075 if s != m else .05, .12, up=[*o, 0])
                h.beam(at(m - hw, y1), at(m + hw, y1), .08, .13); h.beam(at(m - hw, (rail + y1) / 2), at(m + hw, (rail + y1) / 2), .045, .10)
                V = np.array([at(m - hw, rail), at(m + hw, rail), at(m + hw, y1), at(m - hw, y1)]) - np.array([*o, 0]) * .03; f = np.array([(0, 1, 2), (0, 2, 3)]); nn = np.cross(V[1] - V[0], V[3] - V[0]); f = f if nn @ [*o, 0] > 0 else f[:, ::-1]
                h.add(V, np.repeat([[*o, 0]], 4, 0), np.array([(0, 0), (1, 0), (1, 1), (0, 1)]) * .98 + .01, f, PANE, h.piece(CLAY))        # horn pane, lit from inside at dusk
                if level < 3:
                    for sg in (-1, 1):                                          # shutters: two scanned planks each
                        for j in range(2): h.scan(PLANKS[int(rng.integers(len(PLANKS)))], np.array([*(p0 + X * (m + sg * (hw + .12 + j * .165)) + o * (.13 + rng.uniform(0, .015))), (rail + y1) / 2 + rng.uniform(-.02, .02)]), (y1 - rail + .1, .16, .035), 0, np.column_stack([[0, 0, 1], [*X, 0], [*o, 0]]) @ np.eye(3), PLANK, WOOD)
            elif k == "brace" and level < 3:
                pan(a, b, rail, z1); s0, s1 = (a, b) if i < n / 2 else (b, a); q = np.array([*o, 0]) * .012; h.beam(at(s0, z1 - .1) + q, at((s0 + s1 * 3) / 4, rail + .06) + q, T * .85, T * .8)
            else: pan(a, b, rail, z1)
        if gable:
            top = z1 + rise; mid = L / 2; z2 = z1 + rise * .48; hw = mid * (1 - .48)
            h.beam(at(mid, z1 + .05), at(mid, top - .12), T, T, up=[*o, 0]); h.beam(at(mid - hw, z2), at(mid + hw, z2), T * .95, T * .95)
            for sg in (-1, 1): h.beam(at(mid + sg * mid * .97, z1 + .02), at(mid, top - .06), T, T * .9); h.beam(at(mid + sg * mid * .45, z1 + .05), at(mid + sg * mid * .45, z2 - .05), T * .85, T * .85, up=[*o, 0])
            for s0, s1 in ((0, mid), (mid, L)):
                l = lambda s: z1 + rise * (1 - abs(s - mid) / mid)
                h.slab([at(s0, z1), at(s1, z1), at(s1, l(s1)), at(s0, l(s0) + 1e-3)] if s0 == 0 else [at(s0, z1), at(s1, z1), at(s1, l(s1) + 1e-3), at(s0, l(s0))], .10, PLASTER, CLAY, 4.5, [*o, 0], 1.7)
    front = ["brace"] + list(windows[0]) + ["brace"]; front[door] = "door"
    wall((-w2, -d2), (w2, -d2), (0, -1), front, False); wall((w2, d2), (-w2, d2), (0, 1), ["brace"] + list(windows[1]) + ["brace"], False)
    wall((w2, -d2), (w2, d2), (1, 0), list(windows[2]), True); wall((-w2, d2), (-w2, -d2), (-1, 0), list(windows[3]), True)
    if level < 2:                                                    # rafters, seen from below the eaves and once the roof is off
        for i in range(int(W / 1.1) + 1):
            x = -w2 + W * i / int(W / 1.1)
            for sg in (-1, 1): h.beam((x, sg * (d2 + .34), z1 - .34 * rise / d2 + .03), (x, sg * .03, z1 + rise - .02), .10, .13)
        h.beam((-w2 - .3, 0, z1 + rise - .08), (w2 + .3, 0, z1 + rise - .08), .15, .18)
    eave, side = (.52, .42) if roof == THATCH else (.40, .34); drop = eave * rise / d2; lift = .25; thick = .34 if roof == THATCH else .09; ridge = z1 + rise + lift
    for sg in (-1, 1): h.roof((-w2 - side, sg * (d2 + eave), z1 - drop + lift), (w2 + side, sg * (d2 + eave), z1 - drop + lift), (-w2 - side, sg * -.02, ridge), (w2 + side, sg * -.02, ridge), thick, roof, STRAW if roof == THATCH else WOOD, W * (d2 / math.cos(math.radians(pitch))) * .42)
    if roof == THATCH and level < 3:                                       # the ridge is capped with a roll of straw
        for sg in (-1, 1): h.roof((-w2 - side - .05, sg * .62, ridge - .62 * rise / d2 + .20), (w2 + side + .05, sg * .62, ridge - .62 * rise / d2 + .20), (-w2 - side - .05, 0, ridge + .24), (w2 + side + .05, 0, ridge + .24), .20, THATCH, STRAW, W * .5)
    elif level < 3: h.beam((-w2 - side, 0, ridge + thick - .02), (w2 + side, 0, ridge + thick - .02), .22, .14, sag=.10)
    cx, cy = chimney; h.chimney(cx * w2, cy * d2, 0, ridge + 1.0, .82)
    return h


sc = fresh()
PLANKS = [p for p in parts_of("modular_wooden_pier", lambda n: n == "modular_wooden_pier_planks", [36, 12, 8, 8])]
for p in PLANKS:                                                     # longest side along x, thinnest along z
    ax = np.argsort(-np.ptp(p[0]["v"], axis=0))
    for m in p: m["v"], m["n"] = m["v"][:, ax], m["n"][:, ax]; s = np.linalg.det(np.eye(3)[:, ax]); m["f"] = m["f"] if s > 0 else m["f"][:, ::-1]
STONES = [cut_out(o, None, [44, 16, 8, 8]) for o in sorted(append(f"{RAW}/polyhaven/rock_moss_set_01/rock_moss_set_01.blend", lambda n: "_rock" in n), key=lambda o: o.name)]
def door_parts():
    """Frame and both leaves, closed, in one common space."""
    out = []
    for o in sorted(append(f"{RAW}/polyhaven/large_castle_door/large_castle_door.blend", lambda n: n.startswith("large_castle_door_")), key=lambda o: o.name):
        o.rotation_euler = (0, 0, 0); at = np.array(o.location); at[1] = 0; q = cut_out(o, None, [420 if "frame" in o.name else 700, 300, 60, 12])
        for m in q: m["v"] = m["v"] + at
        out.append(q)
    return out


DOORS = door_parts()
print("planks", len(PLANKS), "stones", len(STONES))
w, p_, b_ = "window", "plain", "brace"
PLANS = [dict(W=7.6, D=5.0, H=2.35, pitch=49, roof=THATCH, door=2, windows=[(w, p_, w), (w, p_, p_), (p_, w, p_), (p_, p_, p_)], chimney=(.62, .28), seed=11),
         dict(W=5.6, D=4.6, H=2.25, pitch=52, roof=THATCH, door=1, windows=[(p_, w), (p_, w), (w, p_), (p_, p_)], chimney=(-.55, -.2), seed=12),
         dict(W=9.4, D=5.4, H=2.5, pitch=46, roof=SHINGLE, door=3, windows=[(w, p_, p_, w), (w, p_, w, p_), (p_, w, p_), (p_, w, p_)], chimney=(.1, .3), seed=13),
         dict(W=6.4, D=4.8, H=3.3, pitch=50, roof=SHINGLE, door=2, windows=[(w, p_), (w, w), (w, p_), (p_, w)], chimney=(.6, .3), seed=14),
         dict(W=6.8, D=4.8, H=2.2, pitch=53, roof=THATCH, door=2, windows=[(w, p_, p_), (p_, w, p_), (p_, p_), (w, p_)], chimney=(-.6, .25), seed=15)]


def shade(V, F):
    """How open each corner is to the sky, worked out by Blender with the ground
    in place. Pieces fit tightly, so a corner itself always touches a neighbour:
    each triangle is felt out a little inside its corners and just off its face."""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; C = V[F]; mid = C.mean(1, keepdims=True); away = np.linalg.norm(mid - C, axis=2, keepdims=True)
    T = C + (mid - C) * np.clip(.16 / np.maximum(away, 1e-4), .3, .8) + n[:, None] * .02
    me = bpy.data.meshes.new("h"); me.from_pydata(V.tolist(), [], F.tolist()); sc.collection.objects.link(bpy.data.objects.new("h", me))
    me = bpy.data.meshes.new("t"); me.from_pydata(T.reshape(-1, 3).tolist(), [], np.arange(len(F) * 3).reshape(-1, 3).tolist()); o = bpy.data.objects.new("t", me); sc.collection.objects.link(o)
    g = bpy.data.meshes.new("g"); g.from_pydata([(-20, -20, .05), (20, -20, .05), (20, 20, .05), (-20, 20, .05)], [], [(0, 1, 2, 3)]); sc.collection.objects.link(bpy.data.objects.new("g", g))
    a = me.color_attributes.new("ao", "FLOAT_COLOR", "POINT"); me.color_attributes.active_color = a; sc.world.light_settings.distance = 1.6; sc.cycles.samples = 24
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    c = np.empty(len(F) * 12, np.float32); a.data.foreach_get("color", c); c = c[::4]; top = np.zeros(len(V)); num = np.zeros(len(V)); np.add.at(top, F.ravel(), c); np.add.at(num, F.ravel(), 1); return np.where(num > 0, top / np.maximum(num, 1), 1)


if "--shade" in sys.argv:                                                     # only the shading again, for houses already built
    z = dict(np.load(f"{WORK}/houses.npz"))
    for i in range(int(z["n"]) - 1):
        for L in range(4): z[f"h{i}a{L}"] = shade(z[f"h{i}v{L}"].astype(float), z[f"h{i}f{L}"]).astype(np.float32)
    np.savez_compressed(f"{WORK}/houses.npz", **z); y = z["h0y0"]; print("shade of walls", [round(float(z[f"h0a{L}"][z[f"h0y{L}"] == 1].mean()), 2) for L in range(4)]); sys.exit()

res = {}; summary = []
for i, plan in enumerate(PLANS):
    for L in range(4):
        h = build(L, **plan); a = {k: np.concatenate(v) for k, v in h.out.items()}
        res |= {f"h{i}{k}{L}": a[k].astype(np.float32 if k in "vnu" else np.int32) for k in "vnufyp"}
        if L == 0:
            mids, half = np.zeros((len(h.pieces), 3)), np.zeros((len(h.pieces), 3))
            for q in range(len(h.pieces)): P = a["v"][a["p"] == q]; P = P if len(P) else np.zeros((1, 3)); mids[q] = (P.max(0) + P.min(0)) / 2; half[q] = np.ptp(P, axis=0) / 2
            res |= {f"h{i}mid": mids.astype(np.float32), f"h{i}half": half.astype(np.float32), f"h{i}stuff": np.array(h.pieces, np.int32)}; count = len(h.pieces)
        if L == 1: assert len(h.pieces) == count, "the first two levels must break alike"
        summary.append((i, L, len(a["f"]), len(h.pieces)))

# The footbridge: two bays of the scanned pier, end to end. Each plank and pole is a piece.
from scipy.spatial import cKDTree
o = append(f"{RAW}/polyhaven/modular_wooden_pier/modular_wooden_pier.blend", lambda n: n == "modular_wooden_pier_section_02")[0]; sc.collection.objects.link(o); o.location = (0, 0, 0)
bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); isle = np.full(len(bm.verts), -1); k = 0
for v in bm.verts:
    if isle[v.index] >= 0: continue
    stack = [v]; isle[v.index] = k
    while stack:
        q = stack.pop()
        for e in q.link_edges:
            w_ = e.other_vert(q)
            if isle[w_.index] < 0: isle[w_.index] = k; stack.append(w_)
    k += 1
co = np.array([v.co for v in bm.verts]); bm.free(); names = [m.name for m in o.data.materials]; mat_v = np.zeros(len(co), int)
for f_ in o.data.polygons: mat_v[list(f_.vertices)] = POLE if "poles" in names[f_.material_index] else PLANK
near = cKDTree(co); B = len(PLANS); lo, hi = co.min(0), co.max(0); span = 3.0; mid = (lo + hi) / 2
for L, t in enumerate((4200, 1500, 500, 180)):
    m = read(o, t); at = near.query(m["v"])[1]; parts = []
    for j in (-.5, .5): parts.append(dict(v=m["v"] - [mid[0], mid[1], 2.61] + [0, j * span * 1.02, 0], n=m["n"], u=m["u"], f=m["f"], y=mat_v[at], p=isle[at] + (k if j > 0 else 0)))
    off = len(m["v"]); g_ = lambda q: np.concatenate([parts[0][q], parts[1][q]])
    res |= {f"h{B}v{L}": g_("v").astype(np.float32), f"h{B}n{L}": g_("n").astype(np.float32), f"h{B}u{L}": g_("u").astype(np.float32), f"h{B}f{L}": np.concatenate([parts[0]["f"], parts[1]["f"] + off]).astype(np.int32), f"h{B}y{L}": g_("y").astype(np.int32), f"h{B}p{L}": g_("p").astype(np.int32)}
    summary.append((B, L, len(m["f"]) * 2, k * 2))
P, A = res[f"h{B}p0"], res[f"h{B}v0"]; mm = [(A[P == q].min(0), A[P == q].max(0)) if (P == q).any() else (np.zeros(3), np.zeros(3)) for q in range(k * 2)]
res |= {f"h{B}mid": np.array([(a + b) / 2 for a, b in mm], np.float32), f"h{B}half": np.array([(b - a) / 2 for a, b in mm], np.float32), f"h{B}stuff": np.zeros(k * 2, np.int32)}
for i in range(len(PLANS)):
    for L in range(4): res[f"h{i}a{L}"] = shade(res[f"h{i}v{L}"], res[f"h{i}f{L}"]).astype(np.float32)
for L in range(4): res[f"h{B}a{L}"] = np.ones(len(res[f"h{B}v{L}"]), np.float32)
np.savez_compressed(f"{WORK}/houses.npz", n=B + 1, size=np.array([(p["W"], p["D"]) for p in PLANS] + [(2.4, 6.2)]), **res)
for s in summary: print("house %d level %d: %d triangles, %d pieces" % s)
print("shade", res["h0a0"].min(), res["h0a0"].mean())
