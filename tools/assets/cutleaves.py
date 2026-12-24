"""Finds every single leaf in the ambientCG leaf sheets.

Writes assets/raw/leaves.json: for each leaf its sheet, its box in the sheet,
which way its stem points, its mean colour and its colour group.
"""
import colorsys, json, os
import numpy as np
from PIL import Image
from scipy import ndimage

RAW = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "raw")
STEM = {"LeafSet027": "down", "LeafSet028": "left", "LeafSet021": "down", "LeafSet007": "left"}
out = []
for name, stem in STEM.items():
    d = f"{RAW}/ambientcg/{name}/{name}_2K-JPG"
    rgb = np.asarray(Image.open(d + "_Color.jpg").convert("RGB")) / 255
    a = np.asarray(Image.open(d + "_Opacity.jpg").convert("L")) / 255
    H, W = a.shape
    lab, n = ndimage.label(ndimage.binary_dilation(a > .5, iterations=2))
    for i, box in enumerate(ndimage.find_objects(lab)):
        m = (lab[box] == i + 1) & (a[box] > .5)
        if m.sum() < 4000: continue
        c = np.median(rgb[box][m], 0)
        h, s, v = colorsys.rgb_to_hsv(*c); h *= 360
        group = "red" if h < 30 else "orange" if h < 42 else "gold" if h < 56 else "green"
        y, x = box
        out.append(dict(sheet=name, stem=stem, box=[x.start / W, 1 - y.stop / H, x.stop / W, 1 - y.start / H],
                        px=[x.stop - x.start, y.stop - y.start], rgb=[round(float(k), 3) for k in c], hue=round(h), group=group))
json.dump(out, open(f"{RAW}/leaves.json", "w"), indent=0)
from collections import Counter
print(len(out), Counter(o["group"] for o in out)); 
for o in out: print(o["sheet"], o["hue"], o["group"], o["rgb"], o["px"])
