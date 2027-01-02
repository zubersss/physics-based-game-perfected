// The net that mountains are kept on, for the game and for the map makers alike.
export const CELL = 1.5625;
// One sample of the coarse map stands for eight metres of land.
export function wideHeight(at, x, z) { let s = 0; for (const u of [-2.5, 0, 2.5]) for (const v of [-2.5, 0, 2.5]) s += at(x + u, z + v); return s / 9; }
