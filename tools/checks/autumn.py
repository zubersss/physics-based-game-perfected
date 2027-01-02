"""How far four pictures of the autumn map are from those of the untouched game (0 to 255).
Take both with `node tools/check.mjs scene <folder>`, one at a time: a busy machine changes them.
    python3 tools/checks/autumn.py .cache/base .cache/after"""
import sys
import numpy as np
from PIL import Image
for n in ('start', 'scene', 'moving', 'panel'): a, b = [np.asarray(Image.open(f'{d}/{n}.png').convert('RGB')).astype(float) for d in sys.argv[1:3]]; print(n, abs(a - b).mean().round(3))
