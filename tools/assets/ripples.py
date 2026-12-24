"""A tiling patch of small water ripples, summed from a wave spectrum. Usage: ripples.py <ktx program>"""
import os, subprocess, sys
import numpy as np
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); N = 512; g = np.random.default_rng(2)
k = np.fft.fftfreq(N, 1 / N); kx, ky = np.meshgrid(k, k); K = np.hypot(kx, ky); K[0, 0] = 1
amp = np.exp(-(3.0 / K) ** 4) * K ** -2.1 * np.exp(-(K / 90) ** 2) * (.35 + .65 * np.abs(ky / K) ** 1.5)      # longer crests across the stream
h = np.fft.fft2(g.normal(size=(N, N))) * amp
dx, dy = np.real(np.fft.ifft2(1j * kx * h)), np.real(np.fft.ifft2(1j * ky * h)); s = max(dx.std(), dy.std()) * 4; H = np.real(np.fft.ifft2(h)); H /= H.std() * 4
Image.fromarray((np.clip(np.dstack([dx / s, dy / s, H]) * .5 + .5, 0, 1) * 255 + .5).astype(np.uint8)).save(f"{ROOT}/assets/raw/work/ripples.png")
subprocess.run([sys.argv[1], "create", "--format", "R8G8B8_UNORM", "--assign-tf", "linear", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "1", "--zstd", "19", f"{ROOT}/assets/raw/work/ripples.png", f"{ROOT}/public/maps/autumn/ripples.ktx2"], check=True)
