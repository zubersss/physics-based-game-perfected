"""How much of its own crown lies over each twig of a tree."""
import numpy as np


def openness(P, S):
    """0 deep inside and beneath, 1 on top and outside: evenly spread, so that every clump of leaves has
    a light top and a dark underside."""
    P, S = np.asarray(P, float), np.asarray(S, float).ravel(); D = P[None] - P[:, None]; d = np.linalg.norm(D, axis=2) + 1e-6; up = np.clip(D[..., 2] / d + .15, 0, 1)
    over = (up ** 1.5 * (S[None] ** 2) / (d ** 2 + (.6 * S[None]) ** 2)).sum(1); inside = (S[None] ** 2 / (d ** 2 + (.8 * S[None]) ** 2)).sum(1)
    k = over / over.max() + .45 * inside / inside.max(); return 1 - np.argsort(np.argsort(k)) / max(len(k) - 1, 1)
