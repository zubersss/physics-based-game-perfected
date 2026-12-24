"""Reads the CC0 MakeHuman people data: body, shapes, skins, hair, clothes.

Every file is one block of JSON followed by plain arrays. Clothes and hair
are tied to three points of the body each, so they follow whatever shape the
body is given.
"""
import gzip, json, struct, sys, os
import numpy as np
ROOT = os.environ.get("HUMAN_DATA", "/tmp/claude-0/s/535143340120/scratchpad/npm/ara3d-data/package/assets")
SHAPES = os.environ.get("HUMAN_SHAPES", "/home/user/makehumancommunity/mpfb2/src/mpfb/data/targets")
KIND = {"Uint32Array": "<u4", "Float32Array": "<f4", "Uint8Array": "u1", "Uint16Array": "<u2", "Int16Array": "<i2", "Int8Array": "i1", "Int32Array": "<i4"}


def pack(name):
    b = gzip.decompress(open(f"{ROOT}/{name}.pack", "rb").read()); assert b[:4] == b"MHP1", name
    n = struct.unpack("<I", b[4:8])[0]; head = json.loads(b[8:8 + n]); at = 8 + n
    return head["meta"], {a["name"]: np.frombuffer(b, KIND[a["type"]], a["length"], at + a["offset"]).copy() for a in head["arrays"]}


class Body:
    """The base body with any mix of MakeHuman's shape targets applied."""
    def __init__(self):
        self.meta, self.arrays = pack("base"); self.rest = self.arrays["positions"].reshape(-1, 3).astype(np.float64); self.seen = {}

    def shape(self, mix):
        p = self.rest.copy()
        for name, w in mix.items():
            if abs(w) > 1e-4: i, d = self.target(name); p[i] += d * w
        return p

    def target(self, name):
        if name not in self.seen:
            rows = [l.split()[:4] for l in gzip.open(f"{SHAPES}/{name}.target.gz", "rt") if l[:1].isdigit()]
            self.seen[name] = (np.array([int(r[0]) for r in rows], np.int64), np.array([[float(v) for v in r[1:]] for r in rows]).reshape(-1, 3))
        return self.seen[name]


def person(gender=1, age=.5, muscle=.5, weight=.5, height=.5, race=(1, 0, 0), more={}):
    """MakeHuman's main sliders, each 0 to 1, as a mix of targets. Age .5 is 25 years, 1 is 90."""
    mix = {}; g = [("female", 1 - gender), ("male", gender)]; a = [("child", max(0, 1 - (age - .1875) / .3125)), ("young", 1 - abs(age - .5) / (.3125 if age < .5 else .5)), ("old", max(0, (age - .5) / .5))]
    three = lambda v, w: [("min" + w, max(0, 1 - 2 * v)), ("average" + w, 1 - abs(2 * v - 1)), ("max" + w, max(0, 2 * v - 1))]
    for gn, gw in g:
        for an, aw in a:
            for r, rw in zip(("caucasian", "african", "asian"), race): mix[f"macrodetails/{r}-{gn}-{an}"] = gw * aw * rw
            for mn, mw in three(muscle, "muscle"):
                for wn, ww in three(weight, "weight"):
                    w = gw * aw * mw * ww; mix[f"macrodetails/universal-{gn}-{an}-{mn}-{wn}"] = w; h = abs(height * 2 - 1); mix[f"macrodetails/height/{gn}-{an}-{mn}-{wn}-{'max' if height > .5 else 'min'}height"] = w * h
    return {k: v for k, v in {**mix, **more}.items() if abs(v) > 1e-4}


def worn(body_p, name):
    """A piece of clothing or hair set onto a body: points, faces, picture places."""
    meta, a = pack(f"proxies/{name}"); n = meta["vertexCount"]; ref = a["refs"].reshape(n, 3).astype(np.int64); w = a["weights"].reshape(n, 3); off = a["offsets"].reshape(n, 3).astype(np.float64)
    s = [abs(body_p[i, k] - body_p[j, k]) / d if d else 1 for k, (i, j, d) in enumerate(meta["scale"])]
    return meta, a, (body_p[ref] * w[..., None]).sum(1) + off * np.array(s), ref, w
