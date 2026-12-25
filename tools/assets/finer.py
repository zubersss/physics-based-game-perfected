"""Fetches the same scans the sheets are made of, at the next sizes up, for the finer sheets of fine.py.

Usage: finer.py      Writes assets/raw/finer/<scan>/<file>
"""
import concurrent.futures as cf, json, os
from phget import files, get
RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "raw"); S = f"{RAW}/finer"
WEAVES = ["velour_velvet", "quatrefoil_jacquard_fabric", "rough_linen", "poly_wool_herringbone", "brown_leather", "floral_jacquard", "crepe_satin", "hessian_230"]

SURFACES = ["beam_wall_01", "worn_mossy_plasterwall", "reed_roof_03", "roof_slates_02", "medieval_blocks_02", "clay_roof_tiles_02", "hessian_230", "cobblestone_floor_04", "bark_brown_02"]
MODELS = [("modular_wooden_pier", "2k", ("diff", "nor_gl", "rough")), ("large_castle_door", "2k", ("diff", "nor_gl", "rough")), ("modular_fort_01", "2k", ("wall_diff", "wall_nor_gl", "wall_rough")),
          ("rock_moss_set_01", "4k", ("diff",)), ("rock_moss_set_02", "4k", ("diff",)), ("namaqualand_cliff_01", "4k", ("diff",)), ("namaqualand_cliff_02", "4k", ("diff",))]
MODELS += [(i["name"], "2k", ("barrel01_diff" if i["name"] == "wooden_barrels_01" else "diff",)) for i in json.load(open(f"{RAW}/work/props.json"))]


def urls(node):
    if isinstance(node, dict):
        if isinstance(node.get("url"), str): yield node["url"]
        for v in node.values(): yield from urls(v)


def wanted(job):
    name, size, parts = job; every = sorted(set(urls(files(name)))); out = []
    for p in parts:
        hits = [u for u in every if os.path.splitext(os.path.basename(u))[0].endswith(f"_{p}_{size}") and u.startswith("https://dl.polyhaven.org/")]
        hits.sort(key=lambda u: ("jpg", "png", "exr").index(u.rsplit(".", 1)[1]) if u.rsplit(".", 1)[1] in ("jpg", "png", "exr") else 9)
        if not hits: print(name, "has no", p, size); continue
        out += [(u, f"{S}/{name}/{os.path.basename(u)}") for u in {os.path.splitext(os.path.basename(h))[0]: h for h in hits[::-1]}.values()]
    return out


if __name__ == "__main__":
    jobs = []
    with cf.ThreadPoolExecutor(6) as ex:
        for r in ex.map(wanted, [(n, "2k", ("diff", "nor_gl", "rough", "disp")) for n in SURFACES] + [(n, "2k", ("diff", "nor_gl", "rough")) for n in WEAVES] + MODELS): jobs += r
    sky = files("kloppenheim_06_puresky")["hdri"]; jobs.append((sky["8k"]["exr"]["url"], f"{S}/sky/sky_8k.exr"))
    print(len(jobs), "files")
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(lambda j: get(*j), jobs))
    print("done")
