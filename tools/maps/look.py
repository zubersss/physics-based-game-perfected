"""Pictures of the map that kingdom.py last made, without the game: the whole land from above, and each mountain from four sides.

    python3 tools/maps/look.py <folder for the pictures> [land|crows_tooth|split_crown|white_watch ...]
"""
import os, sys, json
import numpy as np
from PIL import Image
from plan import *
from ground import shade, look, smooth, noise, take, blur

out = sys.argv[1]; want = sys.argv[2:] or ['land']; os.makedirs(out, exist_ok=True); m = json.load(open(os.path.join(ROOT, 'public/maps/kingdom/map.json'))); D = np.load(os.path.join(ROOT, '.cache/kingdom/land.npz')); save = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(out, n))
if 'land' in want:
    H, B = D['land'], D['biomes'] / 255.0; gz, gx = np.gradient(H, CELL); l = np.sqrt(gx * gx + gz * gz + 1); light = np.clip((gx * 0.5 + gz * 0.3 + 0.8) / l, 0, 1.3); w, p = B[..., :1], B[..., 1:]; C = np.array([0.50, 0.47, 0.22]) * (1 - w) * (1 - p) + np.array([0.86, 0.88, 0.94]) * w * (1 - p) + np.array([0.36, 0.33, 0.33]) * p; woods = D['cover'][..., :1] / 255.0; C = C * (1 - woods * 0.55) + np.array([0.45, 0.22, 0.06]) * woods * 0.4 * (1 - w) * (1 - p); C = C * light[..., None]; C[(H % 10) < 0.7] *= 0.82; C[D['shore'] < 0] = [0.25, 0.4, 0.5]; C[D['road'] < 5] = [0.85, 0.7, 0.45]; save(C, 'land.png')
for name in want:
    if name == 'land': continue
    q = m['peaks'][['split_crown', 'crows_tooth', 'white_watch', 'overlook'].index(name)]; b = gzip.open(os.path.join(ROOT, 'public/maps/kingdom/land.bin')).read(); k = ['split_crown', 'crows_tooth', 'white_watch', 'overlook'].index(name)
    def arr(n): a, l, _, _ = m['index'][n]; return np.frombuffer(b, 'u1', l, a)
    d = (arr(f'peak{k}.low').astype(np.int64) | (arr(f'peak{k}.high').astype(np.int64) << 8)).reshape(q['h'], q['w']).copy(); d[:, 0] = np.cumsum(d[:, 0]); H = -50 + (np.cumsum(d, 1) & 65535) * 655.35 / 65535; cell = 1.5625; gz, gx = np.gradient(H, cell); ny = 1 / np.sqrt(gx * gx + gz * gz + 1); j, i = np.mgrid[0:q['h'], 0:q['w']]; C = shade(H, cell, smooth(0.66, 0.50, ny + 0.05 * noise(i * cell, j * cell, 9, 3))); save(C, name + '_top.png'); o = []
    t = np.unravel_index(H.argmax(), H.shape); cx, cz = t[1] * cell, t[0] * cell; R = {'split_crown': 620, 'crows_tooth': 420, 'white_watch': 390}.get(name, 250); base = np.median(H[0])
    for yaw in (0, 90, 180, 270): a = np.radians(yaw); o.append(look(H, C, cell, (cx - np.sin(a) * R, cz + np.cos(a) * R, base + 110), yaw, (800, 420), f=560))
    save(np.vstack([np.hstack(o[:2]), np.hstack(o[2:])]), name + '_4.png')
