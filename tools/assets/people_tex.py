"""The picture sheets people are painted with: skins, hair, eyes, boots and scanned weaves."""
import sys, os, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageFilter
import human as H
from sheets import SHEETS
N, OUT, T, P = 2048, "assets/raw/work/people_tex/", H.ROOT + "/textures/", "assets/raw/polyhaven_tex/"; K = N // 1024
os.makedirs(OUT, exist_ok=True)
im = lambda f, m="RGB": Image.open(f).convert(m)
arr = lambda i: np.asarray(i, np.float32) / 255
pic = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


def relief(col, k=1.6):
    """Fine slopes read from a photograph's own light and dark."""
    g = arr(pic(col[..., :3]).convert("L")); f = g - arr(pic(col[..., :3]).convert("L").filter(ImageFilter.GaussianBlur(9 * K))); f = arr(pic(f + .5).filter(ImageFilter.GaussianBlur(.7 * K ** .5))) - .5; dx = np.roll(f, 1, 1) - np.roll(f, -1, 1); dy = np.roll(f, -1, 0) - np.roll(f, 1, 0); n = np.stack([dx * k * 4 * K, dy * k * 4 * K, np.ones_like(f)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def save(name, col, nor, rough):
    i = SHEETS.index(name); a = np.ones((N, N, 4), np.float32); a[..., :col.shape[2]] = col; pic(a).save(f"{OUT}c{i}.png"); n = np.ones((N, N, 4), np.float32); n[..., :2] = nor[..., :2]; n[..., 2] = rough; pic(n).save(f"{OUT}n{i}.png"); print(name, col[..., :3].mean((0, 1)).round(2), flush=True)


for name, f in (("oldman", "skin_old_caucasian_male"), ("youngman", "skin_young_caucasian_male"), ("youngwoman", "skin_young_caucasian_female"), ("oldwoman", "skin_old_caucasian_female")):
    s = im(T + f + ".jpg"); W = s.width; box = lambda u0, v0, u1, v1, w, h: s.crop((int(u0 * W), int((1 - v1) * W), int(u1 * W), int((1 - v0) * W))).resize((w, h), Image.LANCZOS); a = np.concatenate([arr(box(.64, .10, 1, .90, N // 2, N)), arr(box(0, 0, .64, 1, N // 2, N))], 1); save(name, a, relief(a, 1.4), .52)

a = np.zeros((N, N, 4), np.float32); h = im(T + "hair_long01_dye.png", "RGBA"); w = h.width; k = arr(h.crop((0, 0, int(w * .625), w)).resize((int(N * .46), int(N * .96)), Image.LANCZOS)); y, x = int(N * .02), int(N * .02); a[y:y + k.shape[0], x:x + k.shape[1]] = k
for f, bx in (("eyebrows_eyebrow009", (.5, .25)), ("eyelashes_eyelashes01", (.75, .25))): k = arr(im(T + f + ".png", "RGBA").resize((N // 4, N // 4), Image.LANCZOS)).copy(); k[..., :3] = .85; a[int(bx[1] * N):int(bx[1] * N) + N // 4, int(bx[0] * N):int(bx[0] * N) + N // 4] = k
k = arr(im(T + "hair_short02_dye.png", "RGBA").resize((N // 2, N // 2), Image.LANCZOS)); a[N // 2:, N // 2:] = k
for f, x0 in (("hair_elvs_reverse_french_braid_bun_dye", .5), ("hair_short04_dye", .75)): k = arr(im(T + f + ".png", "RGBA").resize((N // 4, N // 4), Image.LANCZOS)); a[:N // 4, int(x0 * N):int(x0 * N) + N // 4] = k; print(f, "covers", k[..., 3].mean().round(2))
rs = np.random.default_rng(4); half = int(N * .5); yy = np.linspace(0, 1, N)[:, None]                                          # single hairs: light and dark, and gaps that open toward the tips
def hairs(step, bend): c = rs.random(half // step + 4); x = np.arange(half)[None] / step + 1 + bend * np.sin(yy * 5 + np.arange(half)[None] * .013); i = np.floor(x).astype(int) % len(c); f = x - np.floor(x); f = f * f * (3 - 2 * f); return c[i] * (1 - f) + c[(i + 1) % len(c)] * f
fine = hairs(4, 1.2) * .42 + hairs(9, .8) * .33 + hairs(26, .5) * .25; a[:, :half, :3] = (.55 + fine * .9)[..., None]; a[:, :half, 3] = (fine > (np.clip(yy - .42, 0, 1) * 1.15 + .10)) * np.clip((1 - yy) * 40, 0, 1)
sol = a[..., 3:] > .2; g = a[..., :3].mean(-1, keepdims=True); g = np.where(sol, np.clip((g - arr(pic(np.repeat(g, 3, 2)).filter(ImageFilter.GaussianBlur(14 * K))).mean(-1, keepdims=True)) * 1.5 + .62, .12, 1), .6); save("hair", np.concatenate([np.repeat(g, 3, 2), a[..., 3:]], 2), relief(g.repeat(3, 2), 1.2), .42)
a = np.full((N, N, 3), .5, np.float32); h = N // 2; a[:h, :h] = arr(im(T + "eyes_grey.png", "RGBA").convert("RGB").resize((h, h), Image.LANCZOS)); a[:h, h:] = arr(im(T + "eyes_brownlight.png", "RGBA").convert("RGB").resize((h, h), Image.LANCZOS)); a[h:, h:] = arr(im(T + "outfit_shoes02.jpg").resize((h, h), Image.LANCZOS)); a[h:, :h] = arr(im(T + "outfit_shoes04.jpg").resize((h, h), Image.LANCZOS)); r = np.full((N, N), .5, np.float32); r[:h] = .08; n = relief(a); n[:h, :, :2] = .5; save("eyes", a, n, r)
# Weaves are kept light and grey, so one cloth can be dyed any colour.
for name, f, spread in (("velvet", "velour_velvet", 1.), ("jacquard", "quatrefoil_jacquard_fabric", 3.2), ("linen", "rough_linen", 1.), ("wool", "poly_wool_herringbone", 1.), ("leather", "brown_leather", 1.), ("floral", "floral_jacquard", 2.6), ("satin", "crepe_satin", 1.), ("hessian", "hessian_230", 1.)):
    d = P + f + "/"; more = lambda s, was: next(iter(glob.glob(f"assets/raw/finer/{f}/*_{s}_2k.jpg")), d + was); c = arr(im(more("diff", "col.jpg")).resize((N, N), Image.LANCZOS)); g = c.mean(-1, keepdims=True); g = np.clip((g - g.mean()) * spread / max(g.mean(), .12) * .55 + .72, .05, 1); r = arr(im(more("rough", "rough.jpg"), "L").resize((N, N), Image.LANCZOS)) if os.path.exists(d + "rough.jpg") else .8; save(name, np.repeat(g, 3, 2), arr(im(more("nor_gl", "nor.jpg")).resize((N, N), Image.LANCZOS)), r)

# things people carry, nine to a sheet
import json
I = {i["name"]: i for f in ("props", "hands") for i in json.load(open(f"assets/raw/work/{f}.json"))}; c, n, r = np.zeros((N, N, 3), np.float32), np.full((N, N, 3), .5, np.float32), np.full((N, N), .8, np.float32); h = N // 3
for k, name in enumerate(("wooden_axe", "wooden_broom", "wooden_bucket_01", "wicker_basket_02", "wooden_hammer_01", "handsaw_wood", "rusted_spade_01", "Ukulele_01", "wooden_bowl_02")): y, x = k // 3 * h, k % 3 * h; a = arr(im(I[name]["diff"]).resize((h, h), Image.LANCZOS)); c[y:y + h, x:x + h] = a; n[y:y + h, x:x + h] = relief(a, 1.6)
save("tools", c, n, r)
