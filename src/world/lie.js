// How a piece of a house lies: needed where houses fall, and where ruins are made.
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';

// The main directions of a cloud of points: a box that lies along the piece.
export function lie(P, list, mid) {
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (const i of list) { const x = P[i * 3] - mid[0], y = P[i * 3 + 1] - mid[1], z = P[i * 3 + 2] - mid[2]; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
  const S = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let s = 0; s < 12; s++) for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) { if (Math.abs(S[i][j]) < 1e-9) continue; const t = 0.5 * Math.atan2(2 * S[i][j], S[j][j] - S[i][i]), c = Math.cos(t), n = Math.sin(t); for (let k = 0; k < 3; k++) { const u = S[k][i], w = S[k][j]; S[k][i] = c * u - n * w; S[k][j] = n * u + c * w; } for (let k = 0; k < 3; k++) { const u = S[i][k], w = S[j][k]; S[i][k] = c * u - n * w; S[j][k] = n * u + c * w; } for (let k = 0; k < 3; k++) { const u = V[k][i], w = V[k][j]; V[k][i] = c * u - n * w; V[k][j] = n * u + c * w; } }
  const X = new Vector3(V[0][0], V[1][0], V[2][0]), Y = new Vector3(V[0][1], V[1][1], V[2][1]), Z = new Vector3().crossVectors(X, Y), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], p = new Vector3();
  for (const i of list) { p.set(P[i * 3] - mid[0], P[i * 3 + 1] - mid[1], P[i * 3 + 2] - mid[2]); [X, Y, Z].forEach((e, k) => { const d = p.dot(e); lo[k] = Math.min(lo[k], d); hi[k] = Math.max(hi[k], d); }); }
  const c = new Vector3().addScaledVector(X, (lo[0] + hi[0]) / 2).addScaledVector(Y, (lo[1] + hi[1]) / 2).addScaledVector(Z, (lo[2] + hi[2]) / 2); return { half: lo.map((l, k) => Math.max(0.015, (hi[k] - l) / 2)), q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, Z)), at: c.toArray() };
}
