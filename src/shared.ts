export const WIDTH = 256;
export const HEIGHT = 128;

export const SIZE = WIDTH * HEIGHT;
export const TILE_SIZE = 8;
export const TILE_AMOUNT = SIZE / TILE_SIZE / TILE_SIZE;
export const TILE_WIDTH = WIDTH / TILE_SIZE;
export const TILE_HEIGHT = HEIGHT / TILE_SIZE;

export function idx(x: number, y: number) {
  return Math.round(y) * WIDTH + Math.round(x);
}

export function xy(i: number) {
  return [Math.round(i) % WIDTH, Math.floor(i / WIDTH)];
}

export const TEMP_MIN_C = 10.0;
export const TEMP_MAX_C = 35.0;

export const CELL = {
  AIR: 0,
  WALL: 1,
  FURNITURE: 2,
  SOURCE: 3,
} as const;

export type CELL = (typeof CELL)[keyof typeof CELL];

export function toCelsius(normalized: number) {
  return TEMP_MIN_C + normalized * (TEMP_MAX_C - TEMP_MIN_C);
}

export function toNormalized(celsius: number) {
  return (celsius - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C);
}

export function lerp(start: number, end: number, pos: number) {
  return start + (end - start) * pos;
}

export const SUMS = SIZE / 256;
