"""What the picture of Split Crown shows too finely for the mountain's own net: every crack,
ledge and icicle. It is kept as a picture of its own and laid onto the real rock from the
place the picture is seen from, and only where the rock can be seen from there.

Two sheets, one under the other in the game. `crown.webp`, red: bare rock or snow; green: ice;
blue: how far to believe it. `crown_light.webp`: how much lighter, darker or warmer the picture is
there than the game would draw it by itself, two stops either way; made by likeness.py, which
compares the two."""
import numpy as np
from PIL import Image, ImageFilter
import split_crown as crown
from ground import smooth, take

ICE = [(526, 372, 582, 462), (905, 352, 1000, 540)]           # the two icefalls
MIST = [300, 400, 480, 560, 640, 720, 760, 900], [520, 580, 610, 640, 670, 710, 860, 941]      # below this line it is lost in the mist
BLUFF, RIGHT = 296, 1672                                      # left of this the picture shows what stands close by


def soft(a, r):
    """A blur of a single sheet, in points."""
    lo, hi = float(a.min()), float(a.max()); k = 65535 / max(hi - lo, 1e-9)
    n = np.pad(a, int(r * 3), mode='edge'); x = np.arange(-int(r * 3), int(r * 3) + 1); w = np.exp(-0.5 * (x / r) ** 2); w /= w.sum()
    n = np.apply_along_axis(lambda v: np.convolve(v, w, 'valid'), 0, n); return np.apply_along_axis(lambda v: np.convolve(v, w, 'valid'), 1, n)


def fast(a, r):
    """The same for a wide blur: worked out on a smaller sheet."""
    s = max(1, int(r / 4)); h, w = a.shape; small = np.asarray(Image.fromarray(a.astype(np.float32)).resize((w // s, h // s), Image.BOX)); return np.asarray(Image.fromarray(soft(small, r / s).astype(np.float32)).resize((w, h), Image.BICUBIC))


def make(picture):
    a = np.asarray(Image.fromarray(picture).filter(ImageFilter.GaussianBlur(0.6))).astype(float); h, w = a.shape[:2]; lum = a @ [0.3, 0.59, 0.11]; y, x = np.mgrid[0:h, 0:w].astype(float)
    wide = crown.rocks(picture); dark = np.clip((168 - a[..., 2]) / 26, 0, 1); rock = np.clip(wide * 1.5, 0, 1) * np.maximum(dark, smooth(620, 740, y) * 0.75)
    # a fir before the snow is no rock: what is dark there is taken for the snow behind it
    tree = (dark > 0.25) & (rock < 0.4); sure = 1 - np.clip(fast(tree.astype(float), 2) * 3, 0, 1)
    tone = np.ones((h, w))      # how much lighter than the wall around it
    for of, much in ((rock, 1.0), (1 - rock, 0.85)):
        m = np.clip(of * 1.6 - 0.3, 0, 1) * sure + 1e-4; mean = fast(lum * m, 26) / np.maximum(fast(m, 26), 1e-4); mean = mean if much == 1 else mean * 0.35 + 192 * 0.65      # snow keeps its broad light and shade
        tone = np.where(of > 0.5, 1 + (lum / np.maximum(mean, 20) - 1) * much * np.clip(m * 1.2, 0, 1), tone)
    rock *= 1 - np.clip((tone - 1.18) / 0.2, 0, 1)            # snow lying on a wall that the mist has made pale
    ice = np.zeros((h, w)); cold = np.clip((a[..., 2] - a[..., 0] - 14) / 16, 0, 1) * np.clip((a[..., 1] - a[..., 0] - 2) / 10, 0, 1)
    for x0, y0, x1, y1 in ICE: ice = np.maximum(ice, cold * np.clip(np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y)) / 6, 0, 1))
    ice = np.clip(fast(ice, 2.2) * 1.7, 0, 1); top = crown_line(a)
    rock, ice = beyond(rock, top), beyond(ice, top); trust = np.clip((y - top + 34) / 22, 0, 1) * smooth(BLUFF, BLUFF + 26, x) * smooth(RIGHT, RIGHT - 24, x) * smooth(880, 780, y); trust *= smooth(10, -70, y - np.interp(x, MIST[0], MIST[1]))
    q = lambda v, n: np.round(np.clip(v, 0, 1) * n) * (255 / n)
    return np.dstack([q(rock, 31), q(ice, 31), q(trust, 31)]).round().astype(np.uint8)


def beyond(a, top, reach=34):
    """The rock's own edge, mirrored a little way out over the sky, so that the rim of the real mountain wears it too."""
    h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w]; t = np.round(top).astype(int) + 2; up = np.clip(t - y, 0, reach); return a[np.clip(np.where(up > 0, t + (up * 0.6).astype(int), y), 0, h - 1), x]


def crown_line(a):
    """Where the sky ends, for every column: the mountain's own outline."""
    xs = np.arange(a.shape[1], dtype=float); tops = np.full(len(xs), 1e9)
    for line in crown.SNOW if isinstance(crown.SNOW, list) else crown.SNOW.values():
        on = (xs >= line['x0']) & (xs <= line['x1']); tops = np.where(on, np.minimum(tops, line['y'](xs)), tops)
    for t, _ in crown.CLIFFS.values(): on = (xs >= t['x0']) & (xs <= t['x1']); tops = np.where(on, np.minimum(tops, t['y'](xs)), tops)
    return np.where(tops > 1e8, 300, tops)[None, :]


def seen(H, x0, z0, cell, eye):
    """How well each place of a net is seen from one place, 0 to 1."""
    j, i = np.mgrid[0:H.shape[0], 0:H.shape[1]].astype(np.float32); ei, ej = (eye[0] - x0) / cell, (eye[2] - z0) / cell; di, dj = i - ei, j - ej; far = np.hypot(di, dj) * cell; clear = np.full(H.shape, 1e9, np.float32)
    for t in np.linspace(0.03, 1, 150)[:-1]:
        left = far * (1 - t); y = eye[1] + (H + 0.5 - eye[1]) * t; gap = y - take(H, np.clip(ei + di * t, 0, H.shape[1] - 1.01), np.clip(ej + dj * t, 0, H.shape[0] - 1.01)); clear = np.where((left > 3 * cell) & (far * t > 9), np.minimum(clear, gap), clear)
    return smooth(-2.2, -0.2, clear) * (far > 30)


def lens(eye):
    """How the picture looks, for the game."""
    return dict(eye=[round(float(v), 3) for v in eye], yaw=crown.YAW, f=crown.F, at=[crown.CX, crown.Y0], size=[crown.WIDE, crown.TALL], file='crown.webp', light='crown_light.webp')
