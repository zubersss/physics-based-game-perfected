"""Downloads Poly Haven surface scans. Usage: phtex.py <size> <name>...   Writes assets/raw/polyhaven_tex/<name>/{col,nor,rough,disp,ao}.jpg"""
import json, os, subprocess, sys, concurrent.futures as cf
from phget import files, get
S = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "raw", "polyhaven_tex")
WANT = dict(col=("Diffuse", "diffuse", "Color", "col1", "coll1", "diff"), nor=("nor_gl",), rough=("Rough",), disp=("Displacement",), ao=("AO",))
jobs = []
for a in sys.argv[2:]:
    f = files(a)
    for out, names in WANT.items():
        k = next((n for n in names if n in f), None)
        if not k: print(a, "has no", out, list(f)[:12]); continue
        r = sys.argv[1] if sys.argv[1] in f[k] else sorted(f[k])[0]; t = f[k][r]; e = "jpg" if "jpg" in t else "png"
        jobs.append((t[e]["url"], f"{S}/{a}/{out}.{e}"))
with cf.ThreadPoolExecutor(6) as ex: list(ex.map(lambda j: get(*j), jobs))
print(len(jobs), "files")
