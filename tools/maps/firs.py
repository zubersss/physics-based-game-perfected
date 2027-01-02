"""The trees of the winter country that stand where somebody put them: The Overlook's own,
each in its own place, and every fir that can be told apart in the picture of Split Crown.

A row is a tree: where it stands on the map (x, z), which way it is turned, how tall it is
beside its model, a tone between 0 and 1, and which model: 0 fir, 1 small fir, 2 ash, 3 oak,
4 maple; and 10 more where it stands whatever the map says of the ground there."""
import json, math, os
import numpy as np
from ground import take

KINDS = ['fir', 'fir2', 'ash', 'oak', 'maple']; TALL = [18.1, 12.1]

# In the picture's points: across, top, foot.
FIRS = np.array([
    # the shelf with the two bluffs, and the snowfield beside it
    (862, 595, 655), (834, 639, 665), (907, 581, 697), (932, 572, 675), (952, 570, 660), (951, 605, 672), (969, 560, 650), (997, 555, 620), (1009, 571, 617), (987, 602, 695), (1023, 609, 695), (1042, 594, 652), (1054, 620, 652), (1079, 627, 700), (1105, 645, 730), (1125, 660, 740), (1154, 641, 715), (1172, 647, 720), (1196, 695, 742), (1224, 702, 770), (1212, 717, 765), (1154, 720, 820), (1109, 727, 780), (1255, 757, 815),
    (1184, 617, 637), (1206, 594, 640), (1225, 595, 640), (1215, 615, 665), (1226, 645, 676), (1241, 547, 595), (1255, 582, 657), (1275, 575, 652), (1291, 590, 650), (1277, 632, 657), (1299, 562, 607), (1314, 594, 649), (1336, 570, 609), (1364, 551, 600),
    # under the pointed peak, and along the bluffs beside it
    (1186, 312, 335), (1195, 316, 337), (1205, 311, 340), (1217, 312, 337), (1224, 325, 335), (1219, 332, 360), (1234, 322, 352), (1240, 327, 350), (1256, 310, 349), (1262, 325, 347), (1272, 327, 345), (1280, 315, 335), (1201, 345, 360), (1311, 299, 315), (1322, 292, 317), (1348, 284, 319), (1344, 300, 319), (1364, 301, 315), (1374, 309, 337),
    (1389, 277, 300), (1406, 271, 297), (1397, 282, 299), (1426, 272, 300), (1415, 282, 299), (1445, 269, 295), (1435, 282, 300), (1452, 285, 300), (1470, 281, 305), (1467, 262, 277), (1476, 272, 282), (1484, 270, 285), (1492, 270, 287), (1504, 274, 297), (1511, 277, 297), (1520, 276, 305), (1530, 285, 306), (1546, 300, 312), (1540, 300, 311), (1560, 300, 315), (1569, 305, 317), (1581, 307, 320), (1590, 312, 325),
    (1607, 304, 350), (1599, 316, 352), (1619, 311, 355), (1627, 310, 357), (1641, 319, 360), (1651, 320, 362), (1667, 331, 360), (1660, 332, 367),
    # along the switchbacks
    (1407, 369, 410), (1429, 380, 412), (1445, 360, 422), (1470, 379, 422), (1489, 397, 430), (1512, 390, 440), (1416, 402, 417), (1521, 424, 467), (1539, 409, 475), (1560, 399, 457), (1562, 420, 475), (1573, 412, 467), (1588, 385, 450), (1601, 397, 462), (1615, 410, 470), (1624, 386, 450), (1640, 377, 457), (1630, 425, 500), (1669, 410, 475), (1667, 450, 525), (1652, 445, 512), (1497, 454, 507), (1520, 455, 505), (1540, 442, 490), (1541, 482, 515), (1565, 474, 522), (1599, 449, 530), (1634, 486, 547), (1477, 490, 500),
    (1300, 422, 502), (1276, 467, 515), (1335, 426, 492), (1354, 462, 485), (1333, 482, 520), (1356, 475, 502), (1255, 502, 522), (1246, 507, 525), (1182, 489, 528), (1191, 500, 539), (1412, 517, 586), (1452, 502, 575), (1159, 490, 510), (1166, 495, 532),
    # the lower wood, half in the mist
    (1430, 609, 717), (1496, 574, 706), (1454, 655, 710), (1534, 645, 727), (1540, 602, 665), (1562, 615, 695), (1592, 627, 680), (1340, 677, 787), (1359, 690, 780), (1312, 719, 777), (1296, 747, 790), (1270, 715, 780), (1195, 695, 765), (1254, 756, 792), (1398, 729, 792), (1427, 737, 792), (1448, 750, 792), (1474, 747, 802), (1516, 717, 792), (1540, 724, 785), (1337, 817, 955), (1390, 854, 925), (1664, 627, 900),
    # the saddle and the crown's own shelf
    (815, 265, 287), (825, 269, 287), (833, 266, 292), (845, 284, 294), (809, 290, 314), (826, 295, 316), (856, 279, 321), (876, 277, 325), (884, 287, 325), (890, 285, 326), (906, 300, 322), (902, 320, 332), (943, 299, 327), (957, 302, 337), (929, 315, 327), (971, 332, 345), (988, 322, 340), (995, 315, 342), (1005, 322, 345), (1014, 324, 346), (1021, 330, 346), (1031, 335, 347), (974, 325, 336), (1058, 322, 367), (1075, 346, 374), (1094, 320, 367), (1111, 347, 359), (1119, 337, 359), (1132, 330, 355), (1141, 334, 355), (1157, 314, 345), (1168, 325, 340), (1176, 320, 335), (1162, 337, 372), (1002, 362, 382), (1010, 370, 386), (1022, 382, 405), (1035, 400, 430), (1052, 422, 445),
    # the long ridge on the left
    (556, 318, 349), (533, 336, 364), (564, 327, 345), (547, 331, 353), (541, 344, 360), (637, 294, 309), (574, 327, 347), (584, 323, 346), (374, 410, 433), (361, 420, 441), (390, 407, 430), (404, 407, 419), (367, 421, 441), (344, 439, 464), (350, 439, 467), (317, 454, 484), (301, 460, 487), (327, 456, 483), (279, 466, 493), (360, 439, 464), (376, 433, 456), (383, 419, 439), (336, 453, 476), (293, 467, 491), (639, 449, 464),
], float)


# The wood that is lost in the mist below the pictured slope: across, top, foot.
_r = np.random.default_rng(12); FIRS = np.concatenate([FIRS, [(u, f - h, f) for u, f, h in ((1165 + k * 13 + _r.uniform(-9, 9), 812 + _r.uniform(-22, 62), _r.uniform(62, 104)) for k in range(36))]])


def pictured(H, x0, z0, cell, lens):
    """Each fir of the picture, set down where the line of sight to its foot meets the mountain."""
    ex, ey, ez = lens['eye']; a = math.radians(lens['yaw']); f = lens['f']; cx, cy = lens['at']; rng = np.random.default_rng(7); rows = []; d = np.arange(24, 620, 0.5)
    for u, top, foot in FIRS:
        r = (u - cx) / f * d; y = ey - (foot - cy) / f * d; x = ex + math.sin(a) * d + math.cos(a) * r; z = ez - math.cos(a) * d + math.sin(a) * r
        i, j = (x - x0) / cell, (z - z0) / cell; on = (i > 0) & (j > 0) & (i < H.shape[1] - 1.01) & (j < H.shape[0] - 1.01); g = np.where(on, take(H, np.clip(i, 0, H.shape[1] - 1.01), np.clip(j, 0, H.shape[0] - 1.01)), -1e9); gap = y - g
        under = np.nonzero(gap < 0)[0]; k = under[0] if len(under) else int(np.argmin(np.where(on, gap, 1e9)))
        if not on[k] or gap[k] > 12: print('  a fir finds no ground', u, foot, round(float(gap[k]), 1)); continue
        tall = (foot - top) / f * d[k]; kind = 1 if tall < 8.5 or (tall < 11 and rng.random() < 0.5) else 0; rows.append((x[k], z[k], rng.random() * 6.283, np.clip(tall / TALL[kind], 0.22, 1.35), rng.random(), kind + 10))
    return np.array(rows, np.float32)


def overlook(folder, home, at, turn, half):
    """The Overlook's own trees, in the metres of this map."""
    place = json.load(open(os.path.join(folder, 'scene/place.json')))['items']; S = np.frombuffer(open(os.path.join(folder, 'scene/place.bin'), 'rb').read(), np.float32).reshape(-1, 6); T = np.ravel(turn); out = []
    for k, name in enumerate(KINDS):
        a, n = place[name]; q = S[a:a + n]; x, z = q[:, 0] - home[0], q[:, 2] - home[1]; own = np.maximum(abs(q[:, 0]), abs(q[:, 2])) < half
        out.append(np.stack([at[0] + T[0] * x + T[1] * z, at[1] + T[2] * x + T[3] * z, (q[:, 3] + math.atan2(T[1], T[0])) % 6.28319, q[:, 4], q[:, 5], k + own * 10], 1))
    return np.concatenate(out).astype(np.float32)
