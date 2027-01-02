"""Split Crown, taken from the picture 03_Split_Crown.

The picture is read as a view from one place on the mountain's south-west spur. Every
ledge, foot of a cliff and piece of skyline in it is written down here as it runs across
the picture (x, y in points), together with how far off it is (x, metres). Straight lines
between them, column by column, are the mountain. So from that place it has the very
outline of the picture, and from anywhere else it is a whole mountain of rock.

r: metres to the right of the line of sight, d: metres along it, h: metres above the eye.
"""
import numpy as np
from ground import noise, fbm, ridged, fill, smooth, take, along, tiers

F, CX, Y0, WIDE, TALL = 1355.0, 836.0, 290.0, 1672, 941      # the lens of the picture: 38.3 degrees, as in the game, and where its horizon lies
FOG = [300, 400, 480, 560, 640, 720, 760, 900, 1672], [500, 560, 590, 620, 655, 700, 790, 800, 830]      # below this line the picture's mountain is lost in the mist
SUMMIT = (3.1, 300.0)                                         # r, d of the highest point
EYE = 260.0                                                   # how high the eye is above the foot of the mountain; the summit is 55 m higher still


def line(y, d, lit=None):
    """One edge: where it runs in the picture, and how far away it is. Straight in plan between the given distances."""
    y = np.array(y, float); d = np.array(d, float)
    return {'x0': y[0, 0], 'x1': y[-1, 0], 'y': lambda x: np.interp(x, y[:, 0], y[:, 1]), 'd': lambda x: 1 / np.interp(x, d[:, 0], 1 / d[:, 1]), 'lit': lit}


SKY = line([(300, 452), (330, 445), (360, 434), (400, 418), (440, 398), (478, 381), (484, 374), (520, 362), (545, 350), (560, 332), (570, 315), (580, 285), (590, 265), (597, 232), (605, 222), (620, 217), (640, 205), (655, 198), (662, 180), (668, 165), (673, 150), (690, 140), (697, 128), (702, 118), (720, 112), (735, 100), (750, 92), (752, 80), (757, 66), (765, 62), (780, 64), (795, 58), (805, 53), (822, 56), (835, 50), (845, 43), (850, 42), (860, 50), (872, 59), (890, 62), (900, 75), (910, 95), (917, 105), (922, 125), (928, 138), (940, 152), (945, 160), (955, 177), (978, 183), (988, 195), (989, 220), (995, 235), (1005, 255), (1020, 262), (1045, 272), (1070, 285), (1100, 291), (1130, 296), (1150, 295), (1180, 288), (1200, 280), (1230, 265), (1248, 253), (1251, 245), (1258, 236), (1275, 226), (1280, 213), (1290, 211), (1310, 212), (1330, 200), (1340, 178), (1352, 163), (1358, 150), (1365, 146), (1373, 150), (1380, 165), (1395, 175), (1405, 190), (1418, 205), (1425, 215), (1438, 225), (1443, 240), (1455, 250), (1462, 262), (1475, 274), (1490, 283), (1520, 295), (1545, 306), (1590, 322), (1620, 338), (1672, 352)],
           [(300, 338), (480, 304), (570, 304), (597, 301), (655, 302), (700, 291), (752, 279), (765, 283), (805, 295), (850, 300), (890, 300), (955, 299), (988, 300), (1020, 305), (1070, 316), (1130, 330), (1200, 342), (1250, 351), (1330, 350), (1365, 347), (1400, 349), (1460, 351), (1520, 340), (1672, 345)])

# The cliffs: top edge and foot of each, from the summit down. What lies between a foot and the next top is snow.
CLIFFS = {
    'crown left': (line([(656, 199), (662, 181), (668, 166), (674, 151), (690, 141), (697, 129), (702, 119), (720, 113), (735, 101), (750, 93), (753, 81), (758, 67), (766, 64), (778, 72)], [(656, 302), (700, 290.5), (752, 278.5), (778, 281)]),
                   line([(656, 200), (680, 186), (700, 173), (715, 152), (740, 139), (760, 121), (778, 104)], [(656, 301.5), (700, 287.5), (752, 275), (778, 276)])),
    'crown front': (line([(778, 96), (800, 88), (825, 95), (840, 108), (865, 106), (890, 112), (910, 130), (930, 145), (950, 172)], [(778, 277), (800, 274), (950, 298)]),
                    line([(778, 112), (800, 119), (830, 117), (850, 123), (875, 131), (885, 146), (905, 153), (930, 163), (950, 175)], [(778, 274.5), (800, 271), (950, 296.5)])),
    'neck': (line([(598, 232), (606, 224), (620, 219), (640, 213), (660, 207), (680, 203), (700, 198), (715, 192), (725, 180), (735, 172), (745, 168), (790, 168), (805, 172), (870, 177), (900, 183), (930, 187), (960, 193), (988, 197)], [(598, 300.5), (745, 258), (988, 299)]),
             line([(598, 302), (620, 290), (640, 273), (660, 263), (690, 250), (715, 243), (745, 226), (770, 222), (800, 232), (820, 241), (840, 258), (870, 265), (890, 275), (920, 285), (950, 296), (988, 290)], [(598, 297), (745, 253), (988, 296)])),
    'great wall': (line([(592, 320), (600, 315), (625, 314), (650, 322), (680, 326), (700, 320), (740, 321), (760, 330), (790, 326), (820, 319), (840, 328), (870, 340), (900, 342), (940, 345), (975, 356), (990, 366), (1003, 400)], [(592, 263), (760, 222), (1003, 260)]),
                   line([(592, 428), (620, 438), (650, 420), (665, 407), (690, 470), (700, 478), (730, 456), (750, 436), (770, 420), (800, 387), (830, 396), (860, 393), (900, 377), (920, 374), (945, 381), (960, 400), (985, 438), (1003, 442)], [(592, 257), (760, 216.5), (1003, 255)])),
    'lower wall': (line([(585, 458), (600, 460), (640, 460), (665, 446), (682, 441), (692, 486), (700, 500), (760, 498), (785, 476), (790, 442), (800, 422), (850, 415), (900, 420), (930, 430), (960, 440), (985, 448), (1000, 475), (1030, 488), (1050, 500), (1060, 524)], [(585, 245), (685, 223), (700, 205), (800, 196), (985, 237), (1060, 224)]),
                   line([(585, 640), (640, 650), (700, 662), (790, 655), (800, 622), (830, 576), (860, 514), (890, 507), (930, 522), (960, 535), (1000, 536), (1050, 541), (1060, 538)], [(585, 236), (685, 214), (700, 197), (800, 189), (860, 199), (985, 229), (1060, 219)])),
    'left wall': (line([(300, 456), (330, 448), (360, 440), (400, 422), (430, 406), (475, 384), (482, 379), (515, 380), (522, 384), (560, 380), (590, 376)], [(300, 334), (480, 297), (590, 268)]),
                  line([(300, 560), (440, 545), (474, 500), (484, 470), (510, 462), (540, 449), (560, 440), (585, 424), (590, 420)], [(300, 326), (480, 289), (590, 259)])),
    'left wall, lower': (line([(470, 492), (485, 481), (500, 472), (530, 474), (540, 491), (560, 482), (584, 463)], [(470, 281), (584, 246)]),
                         line([(470, 570), (500, 610), (545, 640), (584, 640)], [(470, 272), (584, 237)])),
    'horn': (line([(1252, 246), (1259, 237), (1276, 227), (1281, 214), (1311, 213), (1331, 201), (1341, 179), (1353, 164), (1365, 150), (1381, 167), (1396, 177), (1406, 192), (1419, 207), (1439, 227), (1444, 242), (1456, 252)], [(1252, 350.5), (1330, 348.5), (1365, 345.5), (1400, 347.5), (1456, 350)]),
             line([(1252, 247), (1260, 240), (1300, 237), (1345, 223), (1372, 204), (1395, 223), (1420, 237), (1444, 246), (1456, 254)], [(1252, 350), (1300, 346), (1372, 337), (1444, 346.5), (1456, 349)])),
    'horn foot': (line([(1244, 254), (1260, 241), (1300, 240), (1345, 228), (1372, 212), (1395, 230), (1420, 242), (1444, 250), (1462, 265)], [(1244, 350), (1300, 345), (1372, 335.5), (1444, 345.5), (1462, 350)]),
                  line([(1244, 276), (1262, 280), (1290, 270), (1320, 262), (1340, 268), (1346, 278), (1376, 270), (1386, 256), (1420, 262), (1444, 270), (1462, 276)], [(1244, 345), (1300, 340.5), (1376, 330), (1444, 341.5), (1462, 347)])),
    'gully wall': (line([(1100, 400), (1125, 390), (1140, 380), (1160, 378), (1190, 374), (1215, 373), (1240, 380), (1265, 385), (1290, 392), (1315, 396), (1330, 405), (1342, 412)], [(1100, 296), (1190, 286), (1342, 262)]),
                   line([(1100, 406), (1135, 416), (1160, 425), (1180, 431), (1200, 441), (1220, 448), (1235, 462), (1260, 455), (1285, 441), (1300, 435), (1320, 421), (1342, 415)], [(1100, 293), (1190, 280.5), (1235, 274), (1342, 259)])),
    'wood wall': (line([(1255, 356), (1300, 347), (1340, 340), (1370, 333), (1385, 312), (1400, 304), (1430, 302), (1480, 303), (1510, 308), (1540, 320), (1550, 332), (1562, 348), (1590, 356), (1672, 372)], [(1255, 318), (1370, 300), (1400, 302), (1480, 306), (1562, 318), (1672, 330)]),
                  line([(1255, 361), (1300, 372), (1330, 380), (1360, 381), (1390, 392), (1420, 386), (1440, 380), (1480, 390), (1520, 395), (1562, 388), (1590, 372), (1672, 384)], [(1255, 315), (1370, 294), (1480, 299), (1562, 313), (1672, 327)])),
    'path wall': (line([(1310, 430), (1340, 424), (1370, 425), (1400, 426), (1440, 432), (1470, 440), (1482, 449)], [(1310, 250), (1482, 262)]),
                  line([(1310, 436), (1340, 455), (1380, 463), (1420, 468), (1450, 462), (1470, 455), (1482, 451)], [(1310, 248), (1482, 259)])),
    'shelf wall': (line([(1240, 542), (1260, 530), (1300, 520), (1350, 505), (1370, 496), (1390, 495), (1410, 500), (1430, 510), (1460, 515), (1500, 521), (1540, 529), (1575, 536), (1592, 541)], [(1240, 216), (1380, 212), (1592, 232)]),
                   line([(1240, 556), (1280, 590), (1330, 600), (1380, 590), (1440, 571), (1500, 557), (1540, 551), (1592, 545)], [(1240, 212), (1380, 206), (1592, 229)])),
    'path foot': (line([(1350, 613), (1380, 598), (1430, 585), (1480, 575), (1530, 565), (1570, 560), (1620, 556), (1672, 560)], [(1350, 177), (1530, 181), (1672, 187)]),
                  line([(1350, 622), (1380, 634), (1420, 640), (1460, 640), (1500, 632), (1560, 652), (1600, 670), (1672, 682)], [(1350, 174), (1530, 175.5), (1672, 180)])),
    'bluffs': (line([(730, 692), (760, 686), (800, 669), (820, 669), (850, 680), (890, 690), (910, 705), (948, 716), (957, 700), (970, 698), (1000, 700), (1020, 705), (1050, 718), (1065, 735), (1080, 745), (1110, 751), (1150, 761)], [(730, 151), (800, 138), (946, 147), (957, 125), (1060, 128), (1110, 136), (1150, 138)]),
               line([(730, 790), (800, 830), (890, 815), (948, 790), (957, 880), (1100, 860), (1150, 790)], [(730, 143), (800, 130), (946, 140), (957, 117.5), (1100, 127), (1150, 134)])),
}
# Snow between the cliffs, where it does not simply run straight from a foot to the next edge.
SNOW = [
    line([(1003, 345), (1030, 350), (1060, 356), (1095, 357), (1130, 352), (1150, 350), (1200, 344), (1255, 340)], [(1003, 286), (1095, 303), (1150, 311), (1255, 322)]),
    line([(1003, 447), (1040, 440), (1070, 432), (1098, 428)], [(1003, 250), (1098, 268)]),
    line([(1060, 545), (1100, 552), (1150, 556), (1200, 560), (1238, 566)], [(1060, 218), (1150, 223), (1238, 209)]),
    line([(800, 640), (850, 615), (900, 605), (960, 604), (1050, 612), (1100, 618), (1200, 620), (1300, 625), (1348, 630)], [(800, 180), (900, 184), (960, 190), (1100, 192), (1348, 171)]),
    line([(800, 668), (850, 674), (900, 682), (956, 690), (1050, 700), (1200, 706), (1350, 706), (1500, 712), (1672, 718)], [(800, 140), (900, 148), (956, 156), (1100, 159), (1350, 158), (1672, 166)]),
    line([(1345, 418), (1400, 424), (1450, 432), (1500, 445), (1520, 452), (1560, 462), (1672, 480)], [(1345, 258), (1450, 266), (1520, 262), (1672, 262)]),
    line([(1490, 462), (1530, 472), (1600, 490), (1672, 500)], [(1490, 256), (1600, 250), (1672, 248)]),
    line([(1596, 535), (1672, 550)], [(1596, 224), (1672, 220)]),
    line([(1151, 764), (1200, 775), (1300, 781), (1480, 772), (1672, 760)], [(1151, 137), (1300, 139), (1672, 148)]),
    line([(1151, 880), (1300, 884), (1672, 870)], [(1151, 116), (1300, 117), (1672, 118)]),
    # below the picture: the wood runs on toward us, and the bluffs go down into the mist
    line([(1153, 1060), (1220, 1010), (1672, 990)], [(1153, 93), (1300, 92), (1672, 92)]), line([(730, 1420), (1146, 1420)], [(730, 94), (1146, 94)]),
]


def columns(picture=None, step=2, near=90.0, far=420.0, dd=0.5):
    """The mountain as the picture shows it: heights for every `step` points across and every `dd` metres away. With the picture given, the walls are folded as its light says."""
    xs = np.arange(0, WIDE + 1, step, float); ds = np.arange(near, far, dd); H = np.full((len(ds), len(xs)), np.nan); foldings = folds(picture, xs) if picture is not None else {}
    for c, x in enumerate(xs):
        pts = []
        def put(e, name=None, lift=0):
            if e['x0'] <= x <= e['x1']:
                y, d = float(e['y'](x)), float(e['d'](x)) + (foldings[name][c] if name in foldings else 0); pts.append((d, (Y0 - y) / F * d))
        put(SKY)
        for name, (t, b) in CLIFFS.items(): put(t, name); put(b, name)
        for s in SNOW: put(s)
        if len(pts) < 2: continue
        pts.sort(); p = np.array(pts); keep = np.ones(len(p), bool); keep[1:] = np.diff(p[:, 0]) > 0.05; p = p[keep]; h = np.interp(ds, p[:, 0], p[:, 1]); h[(ds < p[0, 0]) | (ds > p[-1, 0])] = np.nan; H[:, c] = h
    return xs, ds, H


def folds(picture, xs):
    """The upright folds of each wall, from its light: the evening comes from the left, so what is lit turns to the left, and the wall comes nearer there as the eye moves to the right."""
    a = picture.astype(float) / 255; lum = a.mean(2); warm = (a[..., 0] - a[..., 2]) + lum * 0.8; out = {}
    for name, (t, b) in CLIFFS.items():
        s = np.full(len(xs), np.nan)
        for c, x in enumerate(xs):
            if not max(t['x0'], b['x0']) <= x <= min(t['x1'], b['x1']): continue
            y0, y1 = sorted((float(t['y'](x)), float(b['y'](x)))); i = min(WIDE - 1, int(x)); s[c] = np.median(warm[int(y0) + 1:max(int(y0) + 3, int(y1)), i]) if y1 - y0 > 4 else np.nan
        on = ~np.isnan(s)
        if on.sum() < 8: continue
        s = np.interp(np.arange(len(xs)), np.flatnonzero(on), s[on]); s = np.convolve(np.pad(s, 2, mode='edge'), np.ones(5) / 5, 'valid'); k = np.ones(31) / 31; slow = np.convolve(np.pad(s, 15, mode='edge'), k, 'valid'); g = -np.cumsum(s - slow); g -= np.convolve(np.pad(g, 15, mode='edge'), k, 'valid'); amp = np.percentile(np.abs(g[on]), 92) + 1e-6; h = float(np.nanmean(np.abs(t['y'](xs[on]) - b['y'](xs[on])))) / F * 250; out[name] = np.clip(g / amp, -1.3, 1.3) * min(3.2, 0.9 + h * 0.10) * np.clip(np.minimum(xs - t['x0'], t['x1'] - xs) / 24, 0, 1)
    return out


def rocks(picture):
    """Where the picture shows bare rock, 0 to 1. Rock is darker in blue than any snow, lit or not; what is dark outside the walls is a tree."""
    from PIL import Image, ImageFilter
    a = np.asarray(Image.fromarray(picture).filter(ImageFilter.GaussianBlur(1.2))).astype(float); dark = np.clip((172 - a[..., 2]) / 34, 0, 1); xs = np.arange(a.shape[1], dtype=float); y = np.arange(a.shape[0])[:, None]; wall = np.zeros(dark.shape); sure = np.zeros(dark.shape)
    for t, b in CLIFFS.values():
        on = (xs >= max(t['x0'], b['x0']) - 4) & (xs <= min(t['x1'], b['x1']) + 4); p, q = np.minimum(t['y'](xs), b['y'](xs)), np.maximum(t['y'](xs), b['y'](xs)); wall = np.maximum(wall, on * np.clip(1 - np.maximum(p - y, y - q) / 9, 0, 1)); sure = np.maximum(sure, on * np.clip(np.minimum(y - p, q - y) / 6, 0, 1))
    mist = smooth(600, 760, y); return np.maximum(dark * np.clip(wall * 1.6, 0, 1), sure * (0.55 * smooth(0.12, 0.5, dark) + 0.75 * mist))


# --- the whole mountain -----------------------------------------------------------------------
YAW = 63.5                                                    # which way the picture looks: from the south-west, with the evening sun on the left
RADII = (82 * 8.04672, 64 * 8.04672)                          # half of its width, east and south
# A horseshoe of rock open to the south-east. The far arm is the crest in the picture; the near arm comes round on the left, outside the picture, and ends at the ledge it is seen from.
CREST = [(-133, 338, -40), (-62, 318, -38), (-40, 303, 18), (3, 300, 55), (30, 300, 18), (72, 330, -2), (101, 346, 3), (138, 347, 37), (160, 352, 5), (215, 372, -20), (330, 400, -75)]
ARM = [(-133, 338, -40), (-205, 300, -58), (-222, 215, -66), (-160, 120, -46), (-78, 46, -14), (-30, 8, 4), (-6, -16, 1), (40, -70, -40)]
BUTTRESS = [(-205, 300, -58), (-330, 360, -130)], [(-222, 215, -66), (-360, 190, -150)], [(-78, 46, -14), (-190, -70, -120)], [(40, -70, -40), (90, -190, -140)], [(138, 347, 37), (190, 480, -90)], [(3, 300, 55), (-20, 430, -60)]
TRAIL = [(1672, 551), (1600, 534), (1540, 521), (1480, 509), (1420, 496), (1385, 488), (1420, 474), (1480, 462), (1514, 452), (1500, 445), (1450, 431), (1400, 422), (1350, 410), (1310, 393), (1260, 375), (1234, 364), (1300, 343), (1362, 329), (1320, 320), (1250, 312)]      # the path in the picture, from the right edge up to the saddle
RUNOUT = [(0, 0), (113, -40), (274, -105), (483, -161)]       # where snow goes down in the east, metres east and south of the summit
LEDGE = (-112.65, 56.33)                                      # the nearer ledge to cast from
TIERS = [(50, 41), (34, 23), (4, -9), (-19, -52), (-66, -92), (-118, -140), (-170, -184)]      # the walls of the picture go on round the mountain: top and foot of each, above and below the eye


def turn(east, south):
    """Metres east and south of the summit, as r and d in the picture."""
    a = np.radians(YAW); n = -south; return east * np.cos(a) - n * np.sin(a) + SUMMIT[0], east * np.sin(a) + n * np.cos(a) + SUMMIT[1]


def shelf(H, east, south):
    """The shelf he stands on, as the picture measures it: how wide the snow is at each step, the bank on its left, the drop on its right, and a spur below for the white trees of the right corner."""
    r, d = turn(east, south); eye = H.max() - 54.9; y = H - eye; L = np.interp(d, [-10, 5.8, 8, 10, 12, 14.5, 17], [-3.6, -3.15, -4.2, -5.06, -5.9, -8.6, -13]); R = np.interp(d, [-10, 5.75, 7.9, 10, 12.3, 14.5, 17], [0.4, 0.0, -0.9, -1.9, -4.3, -7.0, -11]); deep = -2.8
    bank = deep + np.minimum(1.7 * np.maximum(L - r, 0), 1.3 + 0.10 * np.maximum(L - r - 2, 0)); fall = np.maximum(np.minimum(y, deep - 0.1), deep - 2.6 * np.maximum(r - R, 0)); s = np.where(r < L, bank, np.where(r > R, fall, deep))
    q, h, _ = along(r, d, [(4, 2, -10), (9, 12, -14.5), (14, 24, -18), (19, 32, -19.5)]); s = np.maximum(s, np.where(r > R, h - 1.6 * np.maximum(q - 4.5, 0), -1e9)); s = np.maximum(s, np.where(r < L - 0.3, -0.35 - 1.5 * np.maximum(np.hypot(r + 7.2, d - 10.9) - 1.3, 0), -1e9)); k = smooth(-9, -4, d) * smooth(-17, -12, r) * np.maximum(smooth(19, 15.5, d), smooth(3, 6, r)) * (r < 40) * (d < 46)
    return eye + y + (s - y) * k


def outline(H, east, south):
    """Nothing of the mountain may stand out over the edge it has in the picture."""
    r, d = turn(east, south); u = CX + F * r / np.maximum(d, 1); eye = H.max() - 54.9; xs = np.arange(300, WIDE, 2.0); edge = np.interp(u, xs, [SKY['y'](x) for x in xs]); return np.where((d > 90) & (u > 302) & (u < WIDE - 2), np.minimum(H, eye + (Y0 - edge + 1.0) / F * d), H)


def back(r, d):
    a = np.radians(YAW); r, d = np.subtract(r, SUMMIT[0]), np.subtract(d, SUMMIT[1]); return r * np.cos(a) + d * np.sin(a), -(-r * np.sin(a) + d * np.cos(a))


def mountain(east, south, picture=None):
    """Heights above its foot for grids of metres east and south of the summit, how much of each comes straight from the picture, and how far out it is (1 at the rim)."""
    r, d = turn(east, south); xs, ds, H = columns(picture)
    bad = np.isnan(H); H = np.where(bad, 0, H); w = (~bad).astype(float); k = [1, 2, 3, 2, 1]; A = sum(np.roll(H * w, i - 2, 1) * v for i, v in enumerate(k)); B = sum(np.roll(w, i - 2, 1) * v for i, v in enumerate(k)); H = np.where(B > 0, A / np.maximum(B, 1e-6), 0); ok = B > 4
    u = np.where(d > 1, CX + F * r / np.maximum(d, 1), np.where(r > 0, 9e3, -9e3)); iu, jd = (u - xs[0]) / (xs[1] - xs[0]), (d - ds[0]) / (ds[1] - ds[0]); inside = (d > ds[0] + 1) & (d < ds[-1] - 1) & (iu > 1) & (iu < len(xs) - 2); seen = take(H, iu, jd); mine = inside & (take(ok.astype(float), iu, jd) > 0.98)
    # the rest: ridges with their heights, and the land falling away from them to the rim
    rho = np.hypot(east / RADII[0], south / RADII[1]) + 0.06 * fbm(east, south, 260, 2, 41); rim = np.maximum(1.03 - rho, 0); far = np.full(r.shape, 1e9); top = np.zeros(r.shape); sum_ = np.zeros(r.shape)
    wx, wz = r + 26 * noise(r, d, 150, 51) + 9 * noise(r, d, 48, 52), d + 26 * noise(r, d, 150, 53) + 9 * noise(r, d, 48, 54)
    for line_ in (CREST, ARM, *BUTTRESS): q, h_, _ = along(wx, wz, line_); k = 1 / (q + 6) ** 3; top += h_ * k; sum_ += k; far = np.minimum(far, q)
    top /= sum_; t = np.clip(rim / (rim + far / 620 + 1e-6), 0, 1); body = (top + EYE) * t ** 1.12; body = body + (ridged(wx, wz, 190, 3, 7) - 0.55) * 84 * np.clip(t * (1 - t) * 4, 0, 1) * smooth(10, 110, far)
    # the gap of mist before the ledge, the gully and the basin in the east
    gap = along(r, d, [(-95, 190, 0), (-50, 110, 0), (14, 66, 0), (60, 40, 0)]); body = body - 110 * np.exp(-(gap[0] / 40) ** 2) * smooth(0, 60, gap[2] + 20)
    q = along(east, south, [(a, b, 0) for a, b in RUNOUT]); body = body - 30 * np.exp(-(q[0] / 34) ** 2) * smooth(30, 120, q[2]); body = body + (20 - body) * 0.85 * np.exp(-(np.hypot(east - 483, south + 161) / 60) ** 2)
    body = np.maximum(body, 0); body = tiers(body - EYE, r, d, TIERS, 0.92 * smooth(0.12, 0.35, t) * smooth(-0.32, 0.18, fbm(r, d, 150, 2, 77))) + fbm(r, d, 22, 3, 31) * 2.0 * np.clip(t * 2.2, 0, 1)
    # his ledge: a shelf of snow that comes round from behind a bluff on the left, with a steep drop to its right
    q, wide, run = along(r, d, [(-30, 24, 1.8), (-17, 18.5, 1.6), (-10.5, 16.8, 1.3), (-6.9, 14.6, 1.1), (-5.3, 11.8, 1.1), (-4.2, 8.6, 1.6), (-2.7, 5, 2.2), (-1.9, 2, 2.3), (-1.3, -6, 2.3), (-5, -20, 2.3), (-20, -36, 2.3)]); edge = np.interp(d, [-36, -20, -6, 2, 5, 8.6, 11.8, 14.6, 16.8, 18.5, 24], [-20, -5, -1.3, -1.9, -2.7, -4.2, -5.3, -6.9, -10.5, -17, -30]); right = (r > edge) | (d > 19); flat = -2.75 - 0.05 * np.maximum(d - 9, 0) - 0.06 * np.maximum(-d - 8, 0); near = (d > -34) & (d < 44) & (r > -60)
    bluff = np.minimum(flat + 0.55 * np.maximum(q - wide, 0), -1.35 + 0.35 * noise(r, d, 5, 61) - 0.9 * np.maximum(d - 15.5, 0) - 0.05 * np.maximum(-edge + r - 9, 0)) * smooth(6.5, 9.5, d) + (1 - smooth(6.5, 9.5, d)) * np.minimum(flat + 0.50 * np.maximum(q - wide, 0), 3.5 - 0.3 * np.maximum(q - 14, 0))
    k = smooth(wide + 2.2, wide, q); drop = flat - 1.5 * np.maximum(q - wide, 0) * smooth(-34, -8, d); beside = np.where(right, np.minimum(body, drop), np.maximum(body * smooth(18, 40, q) + np.minimum(body, 0) * (1 - smooth(18, 40, q)), bluff) * smooth(40, 24, q) + body * smooth(24, 40, q)); body = np.where(near, beside + (flat - beside) * k, body)
    # the two are joined by spreading their difference over what the picture does not show
    hold = mine | (rho > 1.03); body = np.where(rho > 1.03, -EYE, body); h = body + fill(np.where(mine, seen - body, 0), hold, 40) * np.where(mine, 1, smooth(8, 60, d) * (1 - 0.0 * d))
    # nothing may stand in front of or behind what the picture shows
    off = np.maximum(np.maximum(300 - u, u - WIDE + 1), 0) / F; e = np.clip(u, 300, WIDE - 1); sky = (Y0 - np.interp(e, xs, [SKY['y'](x) for x in xs])) / F * d + off * d * 1.6; dsky = np.interp(e, xs, [SKY['d'](x) for x in xs]); past = d - dsky; h = np.where((d > 1) & (past > 0) & ~mine, np.minimum(h, sky - np.minimum(past * 0.55, 1.5 + past * 0.1)), h)
    low = np.interp(u, [-400, 40, 170, 200, 300, 430, 480, 540, 700, 1150, 1180, 1672, 2300], [200, 330, 430, 590, 610, 640, 700, 860, 960, 1000, 940, 930, 500]); h = np.where((d > 17) & (d < 330) & (u < 560) & ~mine, np.minimum(h, -(low - Y0) / F * d * smooth(12, 24, d)), h); h = np.where((d > 12) & (d < 142) & (u >= 560) & (u < 2300) & ~mine, np.minimum(h, -(low - Y0) / F * d * smooth(8, 22, d)), h)
    rock = np.zeros(h.shape)
    if picture is not None: k = rocks(picture); rock = np.where(mine, take(k, np.clip(u, 0, WIDE - 1), np.clip(Y0 - h / np.maximum(d, 1) * F, 0, TALL - 1)), 0); rock = np.where(mine & (Y0 - h / np.maximum(d, 1) * F > np.interp(u, *FOG)), -1, rock)      # what the mist hides is left for the slope to tell
    return np.maximum(h + EYE, 0), mine, rho, rock


def trail(h, cell, x0, z0):
    """The path of the picture, as places on the made mountain: (column, row) for each of its points."""
    out = []; ce, cs = back(0, 0)
    for x, y in TRAIL:
        best = None
        for d in np.arange(150, 360, 0.5):
            e, s = back((x - CX) / F * d, d); g = float(take(h, np.array([(e - x0) / cell]), np.array([(s - z0) / cell]))[0]) - EYE; v = Y0 - g / d * F
            if best is None or abs(v - y) < best[0]: best = (abs(v - y), (e - x0) / cell, (s - z0) / cell)
            if abs(v - y) < 2.0: break
        out.append(best[1:])
    return out
