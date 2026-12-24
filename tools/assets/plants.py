"""Ground plants: tufts of scanned grass, celandine and weeds seen from the side, in 8 cells of 2:1.

Usage: plants.py <cell 0..7>
"""
from blend import *
from mathutils import Euler

cell = int(sys.argv[1]); random.seed(7 + cell)
W, H, SPAN = 1024, 512, 1.0                # a cell is 1.0 m wide, 0.5 m tall
P = f"{RAW}/polyhaven/"
G1, G2, CE, S1, WE, DA, NE, FE = "grass_medium_01", "grass_medium_02", "celandine_01", "shrub_01", "weed_plant_02", "dandelion_01", "nettle_plant", "fern_02"
# source, which objects, how many, size, how far across they spread
grass = (G1, lambda n: "_geonodes_large" in n and n.endswith("LOD0"), 9, 1.9, .40)
mid = (G1, lambda n: "_geonodes_mid" in n and n.endswith("LOD0"), 7, 1.8, .40)
tall = (G2, lambda n: n in (G2 + "_e", G2 + "_d"), 6, 1.15, .34)
cel = (CE, lambda n: n[-7:] in ("_a_LOD0", "_b_LOD0", "_c_LOD0", "_d_LOD0") and "geonodes" not in n, 8, 1.35, .38)
leafy = (S1, lambda n: n.endswith("LOD0") or n.endswith("LOD1"), 7, .95, .34)
RECIPES = [
    [grass, mid], [grass, tall], [mid, (*cel[:2], 5, 1.3, .38)], [tall, (*grass[:2], 5, 1.7, .40)],
    [cel, (*mid[:2], 3, 1.4, .38)], [leafy, (*grass[:2], 4, 1.5, .38)], [(DA, lambda n: n.endswith("LOD1") and n[-6] in "abcd", 6, 1.7, .36), (*grass[:2], 4, 1.4, .38)],
    [(FE, lambda n: "LOD0" in n or "LOD" not in n, 3, .62, .16), (*cel[:2], 4, 1.2, .36)],
]
sc = fresh(); placed = []
for src, pick, n, size, spread in RECIPES[cell]:
    parts = [o for o in append(f"{P}{src}/{src}.blend", pick) if o and o.type == "MESH"]
    assert parts, src
    for i in range(n):
        p = random.choice(parts); o = bpy.data.objects.new("p", p.data); sc.collection.objects.link(o)
        o.location = ((i + .5) / n * 2 * spread - spread + random.uniform(-.03, .03), random.uniform(-.14, .14), -.008)
        o.rotation_euler = Euler((0, 0, random.uniform(0, 6.3))); s = size * random.uniform(.8, 1.15); o.scale = (s, s, s)
        placed.append((o, p.data.materials[0]))
tilt = math.radians(14)                    # a little from above, as a walker sees them
ortho(sc, SPAN, W, H, (0, -20 * math.cos(tilt), .243 + 20 * math.sin(tilt)), (math.pi / 2 - tilt, 0, 0))
mats = {m.name: m for _, m in placed}
for what, samples in (("colour", 24), ("normal", 24), ("ao", 32)):
    flat = {n: flat_material(n + what, what, image_of(m, ["diff", "_col"]), image_of(m, ["alpha", "opac"]), image_of(m, ["nor"])) for n, m in mats.items()}
    for me in {o.data for o, _ in placed}: me["_m"] = me.get("_m") or me.materials[0].name
    for me in {o.data for o, _ in placed}:
        me.materials[0] = flat[me["_m"]]
    shoot(sc, f"{WORK}/plant{cell}_{what}.png", samples, what == "colour")
