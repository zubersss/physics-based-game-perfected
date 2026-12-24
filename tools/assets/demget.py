"""Fetches real ground height (USGS and others, public domain, through the open Terrain Tiles set).

Usage: demget.py <name> <lat> <lon> [tiles each way]
Writes raw/elevation13/<name>.npy, about 13.8 m a sample at 44 degrees north.
"""
import io, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

name, lat, lon = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]); half = int(sys.argv[4]) if len(sys.argv) > 4 else 4; Z = 13
RAW = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "raw", "elevation13"); os.makedirs(RAW, exist_ok=True)
n = 2 ** Z; tx = int((lon + 180) / 360 * n); ty = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def get(p):
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{p[0]}/{p[1]}.png"
    a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=40).read())).convert("RGB")).astype(np.float32); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


want = [(tx + i, ty + j) for j in range(-half, half + 1) for i in range(-half, half + 1)]; w = 2 * half + 1
with ThreadPoolExecutor(8) as pool: got = list(pool.map(get, want))
out = np.concatenate([np.concatenate(got[r * w:(r + 1) * w], 1) for r in range(w)], 0)
np.save(f"{RAW}/{name}.npy", out); print(name, out.shape, out.min(), out.max(), "metres a sample", round(40075016 * math.cos(math.radians(lat)) / n / 256, 2))
