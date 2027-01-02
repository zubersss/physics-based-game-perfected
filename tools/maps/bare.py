# Pictures of the game's own maple and great tree with no leaf on them, for the Pall:
# four sides of each, drawn from their wood alone. Far off every dead tree is one of these.
#   python3 tools/maps/bare.py      -> public/maps/kingdom/bare.webp
# Red and green: how the wood leans. Blue: how light the bark is there. Alpha: wood or sky.
import gzip, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parents[2] / 'public/maps'
BIG, CELL = 1536, 256
land = json.loads((HERE / 'autumn/map.json').read_text()); blob = gzip.decompress((HERE / 'autumn/map.bin').read_bytes())
def array(name):
    at, n, _, kind = land['index'][name]; return np.frombuffer(blob, dict(f32=np.float32, i8=np.int8, u8=np.uint8, u16=np.uint16, u32=np.uint32)[kind], n, at)

rng = np.random.default_rng(7); sheet = np.zeros((CELL * 2, CELL * 4, 4), np.uint8)
for row, kind in enumerate(('maple', 'spread')):
    span = land['info'][kind]['span']; p = array(f'{kind}0.p').reshape(-1, 3).astype(float); n = array(f'{kind}0.n').reshape(-1, 4).astype(float) / 127; i = array(f'{kind}0.i').reshape(-1, 3)
    a, b, c = p[i[:, 0]], p[i[:, 1]], p[i[:, 2]]; area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; much = np.minimum(4000, np.ceil(area / (span / BIG) ** 2 * 3) + 2).astype(int); who = np.repeat(np.arange(len(i)), much)
    u, v = rng.random(len(who)), rng.random(len(who)); flip = u + v > 1; u[flip], v[flip] = 1 - u[flip], 1 - v[flip]; w = np.stack([1 - u - v, u, v], 1)
    P = sum(p[i[who, k]] * w[:, k:k + 1] for k in range(3)); N = sum(n[i[who, k]] * w[:, k:k + 1] for k in range(3)); N[:, :3] /= np.maximum(1e-6, np.linalg.norm(N[:, :3], axis=1, keepdims=True))
    for view in range(4):
        # The eye stands where `turn` is view * 90 degrees: it looks along minus (sin, cos) of that. See trees.js.
        t = view * np.pi / 2; to = np.array([np.sin(t), 0, np.cos(t)]); right = np.array([np.cos(t), 0, -np.sin(t)])
        x = np.floor((P @ right / span + 0.5) * BIG).astype(int); y = np.floor((1 - (P[:, 1] / span + 0.02)) * BIG).astype(int); near = P @ to; ok = (x >= 0) & (x < BIG) & (y >= 0) & (y < BIG)
        order = np.argsort(near[ok]); o = (y * BIG + x)[ok][order]; pic = np.zeros((BIG * BIG, 4)); front = np.where(((N[:, :3] @ to) < 0)[ok][order, None], -1, 1); m = N[ok][order]
        pic[o] = np.concatenate([m[:, [0]] * front * 0.5 + 0.5, m[:, [2]] * front * -0.5 + 0.5, m[:, [3]] * 0.65 + 0.35, np.ones((len(o), 1))], 1)
        f = BIG // CELL; q = pic.reshape(CELL, f, CELL, f, 4); cover = q[..., 3].sum((1, 3)); small = q.sum((1, 3)) / np.maximum(cover, 1)[..., None]; small[..., 3] = np.minimum(1, cover / f ** 2 * 2.1)      # a twig thinner than a dot still counts
        # Bark runs on past its edge, so no sky colour bleeds in.
        for _ in range(6):
            gap = small[..., 2] == 0; nb = sum(np.roll(small, s, ax) for s in (1, -1) for ax in (0, 1)); k = sum(np.roll(small[..., 2] > 0, s, ax) for s in (1, -1) for ax in (0, 1)); fill = gap & (k > 0); small[fill, :3] = nb[fill, :3] / k[fill, None]
        sheet[row * CELL:(row + 1) * CELL, view * CELL:(view + 1) * CELL] = np.clip(small * 255 + 0.5, 0, 255)
out = HERE / 'kingdom/bare.webp'; Image.fromarray(sheet, 'RGBA').save(out, quality=88, method=6, exact=True); print(out.name, out.stat().st_size // 1024, 'KB')
if len(sys.argv) > 1: Image.fromarray(np.where(sheet[..., 3:] > 110, sheet[..., [2, 2, 2]], 200).astype(np.uint8)).save(sys.argv[1])
