"""Packs every scan into the valley's few shared textures and compresses them (KTX2, UASTC).

Usage: textures.py <path to the ktx program> <leaves|plants|far|wood|rock|ground|build|props|cliff|sky> [fine]
With `fine` it writes only the sharper top levels, from the scans finer.py fetched, for the game to lay over the first ones while you play.
Colour sheets are sRGB. Detail sheets hold normal x, normal y and one more thing (roughness or shade).
"""
import glob, subprocess, tempfile
from blend import *
from PIL import Image
from scipy import ndimage

KTX, WHAT = sys.argv[1], sys.argv[2]; FINE = "fine" in sys.argv[3:]
PH, AC = f"{RAW}/polyhaven", f"{RAW}/ambientcg"


def finer(path):
    """The same scan one or two sizes up, where there is one."""
    d, b = os.path.split(path); a = os.path.basename(d) if os.path.basename(d) != "textures" else os.path.basename(os.path.dirname(d)); b = os.path.splitext(b)[0]
    if b[:-2] == "bark_brown_02": a, b = "bark_brown_02", b[-1]
    kind = dict(col="diff", c="diff", nor="nor_gl", n="nor_gl", rough="rough", r="rough", disp="disp").get(b)
    stem = f"{a}_{kind}" if kind else b.rsplit("_", 1)[0]
    return next((p for r in ("4k", "2k") for p in [f"{RAW}/finer/{a}/{stem}_{r}.jpg"] if os.path.exists(p)), path)


def read(path, size=None, grey=False):
    if FINE and size: path = finer(path); size *= 4 if WHAT == "props" and "diff" in path else 2
    if path.endswith(".exr"):
        im = load(path, False); w, h = im.size; px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px)
        a = px.reshape(h, w, 4)[::-1, :, :3]; a = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    else: a = Image.open(path).convert("RGB") if Image.open(path).mode != "I;16" else Image.fromarray((np.asarray(Image.open(path)) >> 8).astype(np.uint8)).convert("RGB")
    if size: a = a.resize(size if isinstance(size, tuple) else (size, size), Image.LANCZOS)
    a = np.asarray(a, np.float32) / 255
    return a[..., 0] if grey else a


lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - .055)
half = lambda a: (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


def spread_colour(c, a):
    """Fill the see-through parts with the nearest leaf's colour, so edges never pick up black."""
    i = ndimage.distance_transform_edt(a < .5, return_distances=False, return_indices=True)
    return c[tuple(i)]


def mips(c, a=None, colour=True, cells=None, cut=.5):
    """All mip levels. With a cut-out, each level keeps the same share of leaf in every cell."""
    c = lin(c) if colour else c; out = []
    if a is not None:
        gx, gy = cells; H, W = a.shape; want = [[(a[y * H // gy:(y + 1) * H // gy, x * W // gx:(x + 1) * W // gx] > cut).mean() for x in range(gx)] for y in range(gy)]
    while True:
        if a is not None:
            al = a.copy(); H, W = al.shape
            if H >= gy * 2 and W >= gx * 2 and out:
                for y in range(gy):
                    for x in range(gx):
                        s = np.s_[y * H // gy:(y + 1) * H // gy, x * W // gx:(x + 1) * W // gx]
                        t = np.quantile(al[s], 1 - want[y][x]) if want[y][x] > 0 else 1
                        if want[y][x] > .9: t = min(t, cut)                # what is solid stays solid
                        al[s] = np.clip(al[s] * cut / max(t, 1e-3), 0, 1)
            px = np.dstack([srgb(c) if colour else c, al])
        else: px = srgb(c) if colour else c
        out.append((np.clip(px, 0, 1) * 255 + .5).astype(np.uint8))
        if min(c.shape[:2]) <= 4: return out
        if a is not None:
            w = np.maximum(a, 1e-3)[..., None]; c = half(c * w) / half(w); a = half(a)
        else: c = half(c)


# Colour comes in a format a quarter the size (ETC1S), which nobody can tell from the other by eye. What
# bends the light, has holes or runs smoothly over the whole sky loses too much in it and stays in UASTC.
SMALL = {"build_c", "people_c", "props_c", "cliff_c"}                                  # the sheets the game starts with
SMALL_FINE = SMALL | {"ground_c", "rock_c", "wood_c"}
ETC = ["--encode", "basis-lz", "--clevel", "2", "--qlevel", "255"]


def write(name, layers, colour, lam=1.0):
    """layers: a list with the mip chain of each layer."""
    if ("n" if colour else "c") in sys.argv[3:]: return                                 # `c` or `n` on the command line: only that half
    ch = layers[0][0].shape[2]; n = len(layers[0]); fmt = ("R8G8B8" + ("A8" if ch == 4 else "")) + ("_SRGB" if colour else "_UNORM")
    dst = f"{OUT}/{name}.ktx2"
    if FINE: return write_fine(name, layers, fmt, colour, lam)
    with tempfile.TemporaryDirectory() as t:
        fs = []
        for l in range(n):
            for k, L in enumerate(layers): p = f"{t}/{l}_{k}.png"; Image.fromarray(L[l]).save(p); fs.append(p)
        subprocess.run([KTX, "create", "--format", fmt, "--assign-tf", "srgb" if colour else "linear", "--levels", str(n), *(["--layers", str(len(layers))] if len(layers) > 1 else []),
                        *(ETC if name in SMALL else ["--encode", "uastc", "--uastc-quality", "1", "--uastc-rdo", "--uastc-rdo-l", str(lam), "--zstd", "19"]), *fs, dst], check=True)
    print(name, layers[0][0].shape, "x", len(layers), f"{os.path.getsize(dst) / 1e6:.2f} MB")


def write_fine(name, layers, fmt, colour, lam):
    """Only the levels the first sheet lacks, in files small enough to fetch one by one while you play."""
    h, w = layers[0][0].shape[:2]; base = dict(props_n=512, props_c=512, rock_c=2048, cliff_c=2048, sky=512).get(name, 1024); lv = round(math.log2(h / base)); per = max(1, int(26e6 // (w * h))); parts = []; os.makedirs(f"{OUT}/fine", exist_ok=True)
    for old in glob.glob(f"{OUT}/fine/{name}_*.ktx2"): os.remove(old)
    for a in range(0, len(layers), per):
        L = layers[a:a + per]; dst = f"{OUT}/fine/{name}_{len(parts)}.ktx2"
        with tempfile.TemporaryDirectory() as t:
            fs = []
            for l in range(lv):
                for k, m in enumerate(L): p = f"{t}/{l}_{k}.png"; Image.fromarray(m[l]).save(p, compress_level=1); fs.append(p)
            subprocess.run([KTX, "create", "--format", fmt, "--assign-tf", "srgb" if colour else "linear", "--levels", str(lv), *(["--layers", str(len(L))] if len(L) > 1 else []),
                            *(ETC if name in SMALL_FINE else ["--encode", "uastc", "--uastc-quality", "1", "--uastc-rdo", "--uastc-rdo-l", str(max(lam, 1.5) + .5), "--zstd", "19"]), *fs, dst], check=True)
        parts.append([len(L), os.path.getsize(dst)])
    f = f"{OUT}/fine/list.json"; J = json.load(open(f)) if os.path.exists(f) else {}; J[name] = dict(size=[w, h], levels=lv, parts=parts); json.dump(J, open(f, "w"), separators=(",", ":"))
    print(name, "fine", (h, w), "x", len(layers), "+", lv, "levels", f"{sum(b for _, b in parts) / 1e6:.1f} MB in {len(parts)}")


def atlas(kind, n, cols, w, h):
    rows = n // cols; C, A = np.zeros((rows * h, cols * w, 3), np.float32), np.zeros((rows * h, cols * w), np.float32); D = np.full_like(C, .5)
    for i in range(n):
        s = np.s_[(i // cols) * h:(i // cols + 1) * h, (i % cols) * w:(i % cols + 1) * w]
        rgba = np.asarray(Image.open(f"{WORK}/{kind}{i}_colour.png").convert("RGBA"), np.float32) / 255; a = rgba[..., 3]
        nn = np.asarray(Image.open(f"{WORK}/{kind}{i}_normal.png").convert("RGB"), np.float32) / 255
        ao = np.asarray(Image.open(f"{WORK}/{kind}{i}_ao.png").convert("RGB"), np.float32)[..., 0] / 255
        C[s] = spread_colour(rgba[..., :3], a); A[s] = a; D[s] = spread_colour(np.dstack([nn[..., :2], ao]), a)
    return mips(C, A, True, (cols, rows)), mips(D, None, False)


if WHAT == "leaves":
    c, d = atlas("twig", 8, 4, 512, 512); write("leaves_c", [c], True); write("leaves_n", [d], False, 1.5)
elif WHAT == "plants":
    c, d = atlas("plant", 8, 2, 1024, 512); write("plants_c", [c], True); write("plants_n", [d], False, 2)
elif WHAT == "far":
    c, d = atlas("far", 32, 8, 512, 512); write("far_c", [c], True); write("far_n", [d], False, 1.5)
elif WHAT == "fallen":                                              # sixteen single leaves for the ground and the stream
    L = json.load(open(f"{RAW}/leaves.json")); by = {g: [l for l in L if l["group"] == g] for g in ("gold", "orange", "red", "green")}
    pickd = by["gold"][:6] + by["orange"][:5] + by["red"][:4] + by["green"][:1]; C, A = np.zeros((1024, 1024, 3), np.float32), np.zeros((1024, 1024), np.float32)
    for i, l in enumerate(pickd):
        d = f"{AC}/{l['sheet']}/{l['sheet']}_2K-JPG"; b = l["box"]; im = Image.open(d + "_Color.jpg").convert("RGB"); w, h = im.size; box = (int(b[0] * w), int((1 - b[3]) * h), int(b[2] * w), int((1 - b[1]) * h))
        c, a = im.crop(box), Image.open(d + "_Opacity.jpg").convert("L").crop(box)
        if l["stem"] == "left": c, a = c.rotate(90, expand=True), a.rotate(90, expand=True)
        k = 244 / max(c.size); size = (round(c.width * k), round(c.height * k)); c, a = c.resize(size, Image.LANCZOS), a.resize(size, Image.LANCZOS)
        x, y = (i % 4) * 256 + (256 - size[0]) // 2, (i // 4) * 256 + (256 - size[1]) // 2; C[y:y + size[1], x:x + size[0]] = np.asarray(c, np.float32) / 255; A[y:y + size[1], x:x + size[0]] = np.asarray(a, np.float32) / 255
    write("fallen_c", [mips(spread_colour(C, A), A, True, (4, 4))], True)
elif WHAT == "wood":
    t = lambda s, f: f"{PH}/{s}/textures/{f}"
    sets = [("tree_small_02", "tree_small_02_diff_2k.jpg", "tree_small_02_nor_gl_2k.exr", "tree_small_02_rough_2k.exr"),
            ("tree_small_02", "tree_small_02_branch_diff_2k.png", "tree_small_02_branch_nor_gl_2k.png", "tree_small_02_branch_rough_2k.png"),
            ("jacaranda_tree", "jacaranda_tree_trunk_diff_2k.png", "jacaranda_tree_trunk_nor_gl_2k.png", "jacaranda_tree_trunk_rough_2k.png"),
            ("jacaranda_tree", "jacaranda_tree_branches_diff_2k.png", "jacaranda_tree_branches_nor_gl_2k.png", "jacaranda_tree_branches_rough_2k.png"),
            ("searsia_lucida", "searsia_lucida_diff_2k.jpg", "searsia_lucida_nor_gl_2k.exr", "searsia_lucida_rough_2k.exr")]
    C = [mips(read(t(s, c), 1024)) for s, c, _, _ in sets]
    D = [mips(np.dstack([read(t(s, n), 1024)[..., :2], read(t(s, r), 1024, True)]), None, False) for s, _, n, r in sets]
    m = f"{AC}/Moss002/Moss002_2K-JPG_"
    C.append(mips(read(m + "Color.jpg", 1024))); D.append(mips(np.dstack([read(m + "NormalGL.jpg", 1024)[..., :2], read(m + "Roughness.jpg", 1024, True)]), None, False))
    b = f"{PH}/bark/bark_brown_02_"                                  # a tiling bark that keeps big trunks sharp up close
    C.append(mips(read(b + "c.jpg", 1024))); D.append(mips(np.dstack([read(b + "n.jpg", 1024)[..., :2], read(b + "r.jpg", 1024, True)]), None, False))
    write("wood_c", C, True); write("wood_n", D, False, 1.5)
elif WHAT == "rock":
    f = lambda s, k: next(p for p in [f"{PH}/{s}/textures/{s}_{k}_2k.{e}" for e in ("jpg", "png", "exr")] if os.path.exists(p))
    S = ["rock_moss_set_01", "rock_moss_set_02"]
    write("rock_c", [mips(read(f(s, "diff"), 2048)) for s in S], True)
    write("rock_n", [mips(np.dstack([read(f(s, "nor_gl"), 1024)[..., :2], read(f(s, "rough"), 1024, True)]), None, False) for s in S], False, 1.5)
elif WHAT == "ground":
    g = f"{AC}/Grass004/Grass004_2K-JPG_"
    norm = lambda h: np.clip((h - np.percentile(h, 1)) / (np.percentile(h, 99) - np.percentile(h, 1)), 0, 1)
    sets = [(g + "Color.jpg", g + "NormalGL.jpg", g + "Displacement.jpg", g + "Roughness.jpg", None)]
    for s in ("leaves_forest_ground", "brown_mud_leaves_01", "ganges_river_pebbles"): sets.append((*[f"{PH}/{s}/{x}" for x in ("c.jpg", "n.png", "d.png", "a.jpg")], 1))
    k = f"{RAW}/polyhaven_tex/cobblestone_floor_04/"; ext = lambda n: next(k + n + e for e in (".jpg", ".png") if os.path.exists(k + n + e)); sets.append((ext("col"), ext("nor"), ext("disp"), ext("rough"), None))      # the streets
    C, D = [], []
    for c, n, h, r, arm in sets:
        n = next(p for p in (n, n[:-3] + "jpg") if os.path.exists(p)); h = next(p for p in (h, h[:-3] + "jpg") if os.path.exists(p))
        rough = read(r, 1024)[..., 1 if arm else 0]
        cc = mips(read(c, 1024)); hh = mips(np.repeat(norm(read(h, 1024, True))[..., None], 3, 2), None, False)
        C.append([np.dstack([a, b[..., 0]]) for a, b in zip(cc, hh)]); D.append(mips(np.dstack([read(n, 1024)[..., :2], rough]), None, False))
    write("ground_c", C, True); write("ground_n", D, False, 1.5)
elif WHAT == "build":                                             # what the houses and the bridge are made of; see houses.py for the order
    T = f"{RAW}/polyhaven_tex"; M = lambda s, k: next(p for p in [f"{PH}/{s}/textures/{q}_1k.{e}" for q in (f"{s}_{k}",) for e in ("jpg", "png", "exr")] if os.path.exists(p))
    scan = lambda n: (f"{T}/{n}/col.jpg", f"{T}/{n}/nor.jpg", f"{T}/{n}/rough.jpg"); pier = lambda n: tuple(M("modular_wooden_pier", f"{n}_{k}") for k in ("diff", "nor_gl", "rough"))
    r = lambda k: next(p for p in [f"{PH}/rock_moss_set_01/textures/rock_moss_set_01_{k}_2k.{e}" for e in ("jpg", "png", "exr")] if os.path.exists(p))
    sets = [scan("beam_wall_01"), scan("worn_mossy_plasterwall"), scan("reed_roof_03"), scan("roof_slates_02"), scan("medieval_blocks_02"), pier("planks"), tuple(M("large_castle_door", k) for k in ("diff", "nor_gl", "rough")), (r("diff"), r("nor_gl"), r("rough")), pier("poles"), None, tuple(f"{PH}/modular_fort_01/textures/modular_fort_01_wall_{k}_1k.png" for k in ("diff", "nor_gl", "rough")), scan("clay_roof_tiles_02"), scan("hessian_230")]
    blank = np.full((2048 if FINE else 1024,) * 2 + (3,), .5, np.float32)                # panes have no scan of their own
    if "n" not in sys.argv[3:]: write("build_c", [mips(read(q[0], 1024) if q else blank) for q in sets], True, 1.5)
    if "c" not in sys.argv[3:]: write("build_n", [mips(np.dstack([read(q[1], 1024)[..., :2], read(q[2], 1024, True)]) if q else blank, None, False) for q in sets], False, 2)
elif WHAT in ("props", "cliff"):
    first = read
    read = lambda f, size, grey=False: first(f, size, grey) if f else np.full((size * (2 if FINE else 1),) * 2, .75, np.float32)      # a few scans carry no roughness
    I = json.load(open(f"{WORK}/{WHAT}.json")); size = 512 if WHAT == "props" else 2048
    write(f"{WHAT}_c", [mips(read(i["diff"], size)) for i in I], True, 1.5); write(f"{WHAT}_n", [mips(np.dstack([read(i["nor"], size // (1 if WHAT == "props" else 2))[..., :2], read(i["rough"], size // (1 if WHAT == "props" else 2), True)]), None, False) for i in I], False, 2)
elif WHAT == "sky":                                               # the first one is made by sky.py; this is the same sky, eight thousand dots round
    im = load(f"{RAW}/finer/sky/sky_8k.exr", False); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3][: h // 2]
    top = np.sqrt(np.clip(a, 0, 6) / 6); chain = [(top * 255 + .5).astype(np.uint8)]
    while chain[-1].shape[0] > 1024: top = half(top); chain.append((top * 255 + .5).astype(np.uint8))
    write("sky", [chain], False, 1)
elif WHAT == "animals":
    OUT = "public/people"; a = np.asarray(Image.open(f"{WORK}/animals_c.png").convert("RGBA"), np.float32).copy() / 255
    for t in (0, 1, 3, 4):                                         # deer coats: brick red to autumn brown, and the stag's black mane opened up
        y, x = t // 4 * 512, t % 4 * 512; q = a[y:y + 512, x:x + 512, :3]; dark = (t < 2); q = q ** (.74 if dark else .95); l = q @ np.array([.35, .5, .15], np.float32)
        a[y:y + 512, x:x + 512, :3] = np.clip(q * .42 + l[..., None] * np.array([1.24, 1.0, .74], np.float32) * .58, 0, 1) * (.92 if dark else .90)
    a[1024:1536, 512:1024, :3] = np.array([.075, .048, .034], np.float32)    # dark eyes
    solid = [t for t in range(10) if t != 6]                       # only fur is cut out by its picture
    for t in solid: a[t // 4 * 512:t // 4 * 512 + 512, t % 4 * 512:t % 4 * 512 + 512, 3] = 1
    write("animals_c", [mips(a[..., :3], a[..., 3], True, (4, 4), .42)], True, 1.5)
elif WHAT == "people":                                            # skins, hair, eyes, boots and weaves; see people_tex.py for the order
    from sheets import SHEETS
    OUT = "public/people"; os.makedirs(OUT, exist_ok=True); D = f"{WORK}/people_tex/"; C, N, S = [], [], 2048 if FINE else 1024
    for i, s in enumerate(SHEETS):
        a = np.asarray(Image.open(f"{D}c{i}.png").convert("RGBA").resize((S, S), Image.LANCZOS), np.float32) / 255
        C.append(mips(a[..., :3], a[..., 3], True, (4, 4), .42) if s == "hair" else [np.dstack([m, np.full(m.shape[:2], 255, np.uint8)]) for m in mips(a[..., :3])]); N.append(mips(np.asarray(Image.open(f"{D}n{i}.png").convert("RGB").resize((S, S), Image.LANCZOS), np.float32) / 255, None, False))
    write("people_c", C, True, 1.5); write("people_n", N, False, 2)
