"""Makes the speed test's three stand-in textures and compresses them to KTX2.

These are measuring weights, not game art: noise with the same size, format and
mip chain as the scanned textures that replace them in stage 2.

  python tools/make_speedtest_textures.py <path to ktx binary>
"""
import os, subprocess, sys, tempfile
import bpy
import numpy as np

SIZE = 1024
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "speedtest")
KTX = sys.argv[1]
rng = np.random.default_rng(7)


def noise(octaves, roll):
    """Tiling 1/f noise, 0..1, built in frequency space."""
    f = np.fft.fftfreq(SIZE)[:, None], np.fft.fftfreq(SIZE)[None, :]
    r = np.sqrt(f[0] ** 2 + f[1] ** 2)
    r[0, 0] = 1
    amp = r ** -roll
    amp[r < 2 ** -octaves] = 0
    n = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((SIZE, SIZE)))).real
    lo, hi = np.percentile(n, [0.5, 99.5])
    return np.clip((n - lo) / (hi - lo), 0, 1)


def save(name, rgb, srgb):
    img = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    px = np.ones((SIZE, SIZE, 4), np.float32)
    px[..., :3] = rgb
    img.pixels.foreach_set(px.ravel())
    with tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, name + ".png")
        img.filepath_raw, img.file_format = png, "PNG"
        img.save()
        dst = os.path.join(OUT, name + ".ktx2")
        subprocess.run([
            KTX, "create", "--format", "R8G8B8_SRGB" if srgb else "R8G8B8_UNORM",
            "--assign-tf", "srgb" if srgb else "linear",
            "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2",
            "--uastc-rdo", "--uastc-rdo-l", "1.5", "--zstd", "18", png, dst], check=True)
        print(name, os.path.getsize(dst) // 1024, "KB")


os.makedirs(OUT, exist_ok=True)
h = noise(9, 1.7)
tint = noise(8, 1.9)[..., None]
grey = (0.30 + 0.32 * h)[..., None]
save("colour", grey * (np.array([1.0, 0.93, 0.82]) * tint + np.array([0.86, 0.9, 0.95]) * (1 - tint)), True)

dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 14
dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 14
n = np.stack([-dx, -dy, np.ones_like(h)], -1)
n /= np.linalg.norm(n, axis=-1, keepdims=True)
save("normal", n * 0.5 + 0.5, False)
save("surface", np.stack([0.55 + 0.45 * h, 0.95 - 0.35 * noise(8, 1.6), np.zeros_like(h)], -1), False)
