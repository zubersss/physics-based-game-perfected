"""The ways people flee to Rookhold, and where its guards stand: along the plan's own roads to a
gate, and on by the lanes to the market.

    python3 tools/maps/routes.py      puts them into public/maps/kingdom/map.json (kingdom.py does so too)
"""
import heapq, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from plan import PLAN, line

ROADS = {r['id']: np.array(r['points'], float) for r in PLAN['roads']}; MARKET = np.array([490, 503.0])


def lanes(gate):
    """The shortest way by Rookhold's lanes from a gate to the market (plan units)."""
    P, near = [], {}
    for k, L in ROADS.items():
        if not k.startswith('Rookhold'): continue
        a = len(P); d = np.r_[0, np.hypot(*np.diff(L, axis=0).T).cumsum()]; t = np.linspace(0, d[-1], max(2, int(d[-1] / 1.5))); P += list(zip(np.interp(t, d, L[:, 0]), np.interp(t, d, L[:, 1])))
        for i in range(a, len(P) - 1): near.setdefault(i, []).append(i + 1); near.setdefault(i + 1, []).append(i)
    Q = np.array(P); D = np.hypot(*(Q[:, None] - Q[None]).transpose(2, 0, 1)); I, J = np.nonzero((D < 1.3) & (D > 1e-9))
    for i, j in zip(I, J): near.setdefault(int(i), []).append(int(j))
    ends = D_to(Q, MARKET); near_by = ends.min() + 1.5; first = int(D_to(Q, gate).argmin()); best = {first: 0.0}; back = {}; heap = [(0.0, first)]
    while heap:
        d, i = heapq.heappop(heap)
        if ends[i] < near_by: break
        if d > best[i]: continue
        for j in near.get(i, []):
            e = d + D[i, j]
            if e < best.get(j, 1e9): best[j] = e; back[j] = i; heapq.heappush(heap, (e, j))
    out = [i]
    while out[-1] in back: out.append(back[out[-1]])
    way = Q[out[::-1]]; return np.vstack([way[:-1:3], way[-1:], MARKET[None]])


def D_to(Q, p): return np.hypot(Q[:, 0] - p[0], Q[:, 1] - p[1])


def part(L, a=None, b=None):
    """A road from its point nearest a to the one nearest b."""
    i = 0 if a is None else int(D_to(L, a).argmin()); j = len(L) - 1 if b is None else int(D_to(L, b).argmin()); return L[i:j + 1] if i <= j else L[j:i + 1][::-1]


def routes():
    out = []
    # name, road, where they set out, gate, parties on the way at any time, seconds a party is given at the gate; `posts`: metres before the gate where guards hold the road
    for name, road, start, gate, flow, posts, bridge in (('Kingsway', 'Kingsway', (476, 688), (491, 567), 6, [230], None), ('West road', 'West road', (228, 506), (416, 510), 7, [150], None), ('East trade road', 'East trade road', (764, 381), (561, 495), 9, [150], (576, 495)), ('Old pass road', 'Old pass road', (398, 245), (497, 430), 0, [], None)):
        L = part(ROADS[road], start, gate); way = lanes(np.array(gate, float)); W = line(np.vstack([L, way]).tolist()); W = W[np.r_[True, np.hypot(*np.diff(W, axis=0).T) > 0.3]]; s = np.r_[0, np.hypot(*np.diff(W, axis=0).T).cumsum()]; g = line([gate])[0]; at = float(s[np.hypot(W[:, 0] - g[0], W[:, 1] - g[1]).argmin()])
        q = dict(name=name, line=[[round(float(a), 1), round(float(b), 1)] for a, b in W], gate=round(at, 1), flow=flow, posts=[round(at - p, 1) for p in posts])
        if bridge: b = line([bridge])[0]; q['bridge'] = round(float(s[np.hypot(W[:, 0] - b[0], W[:, 1] - b[1]).argmin()]), 1)
        out.append(q)
    return out


if __name__ == '__main__':
    f = os.path.join(HERE, '../../public/maps/kingdom/map.json'); m = json.load(open(f)); m['routes'] = routes(); json.dump(m, open(f, 'w'), separators=(',', ':'))
    for r in m['routes']: print(r['name'], len(r['line']), 'points, gate at', r['gate'], 'of', round(float(np.hypot(*np.diff(np.array(r['line']), axis=0).T).sum()), 1), r['posts'], r.get('bridge'))
