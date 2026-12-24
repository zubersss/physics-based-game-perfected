"""Turns a Poly Haven sky into a small compressed picture: square root of light, top half only.

Usage: sky.py <ktx program> <hdri name> <output name>
"""
import subprocess, tempfile
from blend import *
from PIL import Image
KTX, src, name = sys.argv[1:4]; PEAK = 6.0
im = load(f"{RAW}/hdri/{src}.exr", False); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3]
row, column = np.unravel_index(np.argmax(a.sum(2)), a.shape[:2])
print(src, "sun at column", round(column / w, 3), "height", round(90 - row / h * 180, 1), "mean sky", a[: h // 2].mean((0, 1)).round(3), "horizon", a[h // 2 - 30:h // 2 - 8].mean((0, 1)).round(3))
top = np.sqrt(np.clip(a[: h // 2], 0, PEAK) / PEAK)
with tempfile.TemporaryDirectory() as t:
    Image.fromarray((top * 255 + .5).astype(np.uint8)).save(f"{t}/s.png")
    Image.fromarray((np.clip(a[: h // 2] / (1 + a[: h // 2]), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f"{ROOT}/.cache/s1/sky_{name}.png")
    subprocess.run([KTX, "create", "--format", "R8G8B8_UNORM", "--assign-tf", "linear", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--zstd", "19", f"{t}/s.png", f"{OUT}/{name}.ktx2"], check=True)
