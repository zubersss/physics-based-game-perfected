"""Makes the light of the portrait: for each point of the picture of Split Crown, by how much the
game's own view of its real rock and snow differs from it. Laid on the rock, it brings the two
together. What stands before the mountain in the picture is left out and filled in from around it.

    python3 tools/maps/likeness.py --new                    an empty one
    (build, and take the view: see likeness.js)
    python3 tools/maps/likeness.py .cache/likeness/bare.png     once, and again to close what is left"""
import os, sys
import numpy as np
from PIL import Image
import firs, portrait
from plan import ROOT

MAP = os.path.join(ROOT, 'public/maps/kingdom'); LIGHT = os.path.join(MAP, 'crown_light.webp'); WIDE, TALL = 1672, 941
SHADOW, BRIGHT, SAT, STEEP, VIGNETTE = np.array([0.190, 0.172, 0.236]), np.array([1.0, 0.99, 0.97]), 1.18, 1.2, 0.20      # how the evening's pictures are developed: DAY in src/world/winter.js
load = lambda f: np.asarray(Image.open(f).convert('RGB')).astype(float) / 255


def blur(a, r):
    """Twice the mean over a square reaching `r` points out."""
    for axis in (0, 1, 0, 1): p = np.pad(a, [(r + 1, r) if k == axis else (0, 0) for k in range(3)], mode='edge'); c = np.cumsum(p, axis, dtype=float); n = a.shape[axis]; a = (np.take(c, np.arange(n) + 2 * r + 1, axis) - np.take(c, np.arange(n), axis)) / (2 * r + 1)
    return a


def undeveloped(a, flat=False):
    """From the colours on the screen back to the light that made them."""
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]; d = ((x + 0.5) / WIDE - 0.5) ** 2 + ((y + 361.5) / 1302 - 0.5) ** 2; t = np.clip((a / (1 - 0 * d * VIGNETTE if flat else 1 - d * VIGNETTE)[..., None] - SHADOW) / (BRIGHT - SHADOW), 0.002, 0.985); g = (t @ [0.3, 0.59, 0.11])[..., None]; t = np.clip(g + (t - g) / SAT, 0.002, 0.985); return 0.19 * (t / (1 - t)) ** (1 / STEEP)


def standing_before():
    """Where firs hide the mountain."""
    m = np.zeros((TALL, WIDE)); y, x = np.mgrid[0:TALL, 0:WIDE]
    for u, top, foot in firs.FIRS: h = foot - top; w = (y - top) / h; m = np.maximum(m, (w > -0.06) & (w < 1.06) & (abs(x - u) < 2.5 + np.clip(w, 0, 1) * h * 0.27))
    return m


def filled(new, good, kinds):
    """What is hidden, filled in from around it: rock from rock and snow from snow, from nearby first."""
    out = np.zeros_like(new); all_ = np.zeros(new.shape[:2])[..., None]
    for kind in kinds:
        w = (good * kind)[..., None]; have = (w > 0.4).astype(float); a = new * have
        for r in (3, 7, 16, 40, 90): n, k = blur(a * have, r), blur(have, r); a = np.where(have > 0, a, np.where(k > 0.03, n / np.maximum(k, 1e-4), 0)); have = np.maximum(have, (k > 0.03) * 1.0)
        out += a * kind[..., None]; all_ += have * kind[..., None]
    return out, all_


if sys.argv[1] == '--new': Image.new('RGB', (WIDE, TALL), (128, 128, 128)).save(LIGHT, quality=92); sys.exit()
game = load(sys.argv[1]); game = game[361:361 + TALL]; picture = load(os.path.join(ROOT, 'assets/kingdom/03_Split_Crown.jpg')); sheet = load(os.path.join(MAP, 'crown.webp')); trust = sheet[..., 2]; old = (load(LIGHT) - 128 / 255) * 4; fresh = np.abs(old).max() < 0.05
a, b = undeveloped(picture, True), undeveloped(game); off = np.log2((a + 0.006) / (b + 0.006)); off = off if fresh else blur(off, 2)
top = portrait.crown_line(picture); inside = np.mgrid[0:TALL, 0:WIDE][0] > top + 2; fir = standing_before(); near = np.clip(blur(fir[..., None], 9)[..., 0] * 4, 0, 1); dark = np.clip((166 - picture[..., 2] * 255) / 20, 0, 1) * (sheet[..., 0] < 0.45) * near      # parts of a fir that stick out of its outline
hid = np.clip(blur(np.maximum(fir, dark)[..., None], 1)[..., 0] * 3, 0, 1); bare = trust * (1 - hid) * inside; print('off by', np.abs((game - picture) * 255)[bare > 0.8].mean().round(2), 'of 255 where the mountain shows, before this')
new = np.clip(old + off * (1 if fresh else 0.85), -2, 2); new, have = filled(new, np.where(bare > 0.5, 1.0, 0.0), [sheet[..., 0], 1 - sheet[..., 0]])
new *= np.clip(blur(have, 6) * 1.2, 0, 1); new = portrait.beyond(new, top); Image.fromarray((np.clip(new / 4 + 128 / 255, 0, 1) * 255).round().astype(np.uint8)).save(LIGHT, quality=92, method=6); print(round(os.path.getsize(LIGHT) / 1e3), 'kB')
