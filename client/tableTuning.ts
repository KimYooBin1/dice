export const DICE_SIZE = 0.52;
export const HELD_SLOT_SIZE = 0.72;
export const TRAY_HALF_WIDTH = 3.08;
export const TRAY_HALF_DEPTH = 1.88;
export const TRAY_WALL_HEIGHT = 0.9;
export const TRAY_FLOOR_Y = 0.42;

export type VectorTuple = [number, number, number];

export function getTrayDiePosition(index: number): VectorTuple {
  return [-1.05 + (index % 3) * 1.05, 1.1, -0.18 + Math.floor(index / 3) * 0.82];
}

export function getHeldDiePosition(index: number): VectorTuple {
  return [-2.15 + index * 1.08, 1.18, -1.54];
}

export function getPourStartPosition(index: number): VectorTuple {
  return [2.35 + Math.random() * 0.22, 1.35 + Math.random() * 0.35, -0.35 + index * 0.18];
}

export function getPourImpulse(index: number): VectorTuple {
  return [-2.7 - Math.random() * 0.9, 1.15 + Math.random() * 0.45, (index - 2) * 0.28];
}
