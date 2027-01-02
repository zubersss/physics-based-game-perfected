"""The plan of the kingdom (assets/kingdom/Green_Magus_World.json) in the game's own metres, and the two patches of land that are taken over unchanged from the original games."""
import gzip, json, os
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
UNIT, SX, SZ = 8.04672, -29.85376, 63.69984                   # metres in one unit of the plan, and how far the plan is moved so that the autumn patch falls on whole tiles
SIZE, N, CELL = 8192, 1024, 8.0
PLAN = json.load(open(os.path.join(ROOT, 'assets/kingdom/Green_Magus_World.json')))


def wx(x): return (np.asarray(x, float) - 500) * UNIT + SX
def wz(y): return (np.asarray(y, float) - 500) * UNIT + SZ
def line(P): P = np.array(P, float); return np.stack([wx(P[:, 0]), wz(P[:, 1])], 1)


class Kit:
    """Reads a packed map file."""
    KIND = dict(f32='<f4', u32='<u4', u16='<u2', i8='i1', u8='u1', f16='<f2')
    def __init__(self, folder): self.m = json.load(open(os.path.join(folder, 'map.json'))); self.b = gzip.open(os.path.join(folder, 'map.bin')).read()
    def arr(self, n): a, l, w, k = self.m['index'][n]; return np.frombuffer(self.b, self.KIND[k], l, a)
    def heights(self, n, w, rows, low, high): d = (self.arr(n + '.low').astype(np.int64) | (self.arr(n + '.high').astype(np.int64) << 8)).reshape(rows, w).copy(); d[:, 0] = np.cumsum(d[:, 0]); return low + (np.cumsum(d, 1) & 65535) * (high - low) / 65535


class Autumn:
    """640 m of the autumn valley round Magus Green, tile for tile."""
    DX, DZ, TILES, UP = -2944.0, -896.0, (-3, 2), 57.0         # from its own metres to these; which tiles; and how much higher it lies
    def __init__(self):
        k = self.kit = Kit(os.path.join(ROOT, 'public/maps/autumn')); m = k.m; self.H = k.heights('top', 1280, 1280, m['low'], m['high']) + self.UP; self.lo, self.hi = self.TILES[0] * 128.0, self.TILES[1] * 128.0
        self.rivers = [k.arr(f'river{i}').reshape(-1, 4).astype(float) for i in range(m['rivers'])]; self.ways = [k.arr(f'way{i}').reshape(-1, 2).astype(float) for i in range(m['ways'])]; self.cover = k.arr('cover').reshape(640, 640, 4)
    def cells(self): i0 = int((self.lo + self.DX + SIZE / 2) / CELL); j0 = int((self.lo + self.DZ + SIZE / 2) / CELL); n = int((self.hi - self.lo) / CELL); a = int((self.lo + 5120) / CELL); return i0, j0, n, a


class Overlook:
    """The whole of the original winter scene: 352 m square, turned as the plan says."""
    HOME, AT, UP = (-109.0, 4.2), (448.0, 771.0), 28.0
    M = np.array([[0.02251060176082779, 0.12221848939527623], [-0.12221848939527623, 0.02251060176082779]]) * UNIT
    def __init__(self, folder):
        j = json.load(open(os.path.join(folder, 'land/height.json'))); a = np.fromfile(os.path.join(folder, 'land/height.bin'), '<u2').reshape(j['size'], j['size'], 2); self.n = j['size']; self.half = j['half']; self.H = a[..., 0] / 65535 * (j['hi'] - j['lo']) + j['lo']; self.D = a[..., 1].astype(float)
    def out(self, X, Z): x, z = np.subtract(X, self.HOME[0]), np.subtract(Z, self.HOME[1]); return wx(self.AT[0]) + self.M[0, 0] * x + self.M[0, 1] * z, wz(self.AT[1]) + self.M[1, 0] * x + self.M[1, 1] * z      # its own metres to the map's
    def into(self, x, z): a, b = np.subtract(x, wx(self.AT[0])), np.subtract(z, wz(self.AT[1])); return self.M[0, 0] * a + self.M[1, 0] * b + self.HOME[0], self.M[0, 1] * a + self.M[1, 1] * b + self.HOME[1]
    def height(self, x, z):
        """Height at places of the map, and how far inside the scene they are (below 0 outside)."""
        from ground import take
        X, Z = self.into(x, z); return take(self.H, X + self.half, Z + self.half) + self.UP, self.half - np.maximum(np.abs(X), np.abs(Z))


def pack(folder, layout, parts, heights):
    """One file of numbers (land.bin) and one of text (map.json), as the game's loader reads them."""
    index, blob = {}, []; at = 0; kind = {'float32': 'f32', 'uint32': 'u32', 'uint16': 'u16', 'int8': 'i8', 'uint8': 'u8'}
    def put(n, a, w):
        nonlocal at; b = np.ascontiguousarray(a).tobytes(); pad = -len(b) % 4; index[n] = [at, int(a.size), w, kind[a.dtype.name]]; blob.append(b + b'\0' * pad); at += len(b) + pad
    for n, (H, low, high) in heights.items(): q = np.clip(np.round((H - low) * 65535 / (high - low)), 0, 65535).astype(np.int64); d = q.copy(); d[:, 1:] = q[:, 1:] - q[:, :-1]; d[1:, 0] = q[1:, 0] - q[:-1, 0]; d &= 65535; put(n + '.low', (d & 255).astype(np.uint8), 1); put(n + '.high', (d >> 8).astype(np.uint8), 1)
    for n, (a, w) in parts.items(): put(n, a, w)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, 'land.bin'), 'wb') as f: f.write(gzip.compress(b''.join(blob), 9, mtime=0))
    with open(os.path.join(folder, 'map.json'), 'w') as f: json.dump({**layout, 'index': index}, f, separators=(',', ':'))
    return sum(os.path.getsize(os.path.join(folder, n)) for n in ('land.bin', 'map.json'))
