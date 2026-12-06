import { CELL, HEIGHT, idx, lerp, SIZE, toNormalized, WIDTH } from "./shared"

function rect(mask: Uint32Array, x0: number, y0: number, x1: number, y1: number, cell: CELL) {
  for (let y = Math.max(0, y0); y <= Math.min(HEIGHT - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(WIDTH - 1, x1); x++) {
      mask[idx(x, y)] = cell;
    }
  }
}

function circle(mask: Uint32Array, cx: number, cy: number, r: number, type: CELL) {
  for (let y = Math.max(0, cy - r); y <= Math.min(HEIGHT - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(WIDTH - 1, cx + y); x++) {
      // equation of circle
      if ((x - cx)**2 + (y - cy)**2 <= r**2) {
        mask[idx(x, y)] = type;
      }
    }
  }
}


function addTemperature(temperature: Float32Array, celsius: number, cx: number, cy: number, width: number) {
  const half = width / 2;
  const percent = toNormalized(celsius);
  for (let y = Math.max(0, cy - half); y <= Math.min(HEIGHT - 1, cy + half); y++) {
    for (let x = Math.max(0, cx - half); x <= Math.min(WIDTH - 1, cx + half); x++) {
      const value = lerp(0.5, percent, (1 - Math.abs(y - cy) / width * 1 - Math.abs(x - cx) / width));
      temperature[y * WIDTH * 4 + x * 4] = value;
      temperature[y * WIDTH * 4 + x * 4 + 1] = value;
      temperature[y * WIDTH * 4 + x * 4 + 2] = value;
    } 
  }
}

function temperatureRect(temperature: Float32Array, x0: number, y0: number, x1: number, y1: number, celsius: number) {
  const percent = toNormalized(celsius);
  for (let y = Math.max(0, y0); y <= Math.min(HEIGHT - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(WIDTH - 1, x1); x++) {
      temperature[y * WIDTH * 4 + x * 4] = percent;
      temperature[y * WIDTH * 4 + x * 4 + 1] = percent;
      temperature[y * WIDTH * 4 + x * 4 + 2] = percent;
    } 
  }
}

function velocityLine(velocity: Float32Array, speed: number, sx: number, sy: number, ex: number, ey: number) {
  for (let y = Math.max(0, sy); y <= Math.min(HEIGHT - 1, ey); y++) {
    for (let x = Math.max(0, sx); x <= Math.min(WIDTH - 1, ex); x++) {
      velocity[y * WIDTH * 2 + x * 2 + 1] = speed;
    }
  }
}

function addSource(mask: Uint32Array, temperature: Float32Array, x0: number, y0: number, x1: number, y1: number, celsius: number) {
  rect(mask, x0, y0, x1, y1, CELL.SOURCE);
  temperatureRect(temperature, x0, y0, x1, y1, celsius);
}

export function buildRoom() {
  const mask = new Uint32Array(SIZE);
  const temperature = new Float32Array(SIZE * 4);
  const velocity = new Float32Array(SIZE * 2);
  mask.fill(CELL.AIR);
  temperature.fill(0.5);
  velocity.fill(0.0);

  // walls around edges
  rect(mask, 0, 0, WIDTH - 1, 0, CELL.WALL);
  rect(mask, 0, HEIGHT - 1, WIDTH - 1, HEIGHT - 1, CELL.WALL);
  rect(mask, 0, 0, 0, HEIGHT - 1, CELL.WALL);
  rect(mask, WIDTH - 1, 0, WIDTH - 1, HEIGHT - 1, CELL.WALL);

  circle(mask, 138, 86, 6, CELL.FURNITURE);
  circle(mask, 138, 20, 6, CELL.FURNITURE);

  addTemperature(temperature, 26, 128, 64, 100);

  addSource(mask, temperature, 80, 0, 90, 0, 27);

  addSource(mask, temperature, 150, 50, 160, 60, 30);

  addSource(mask, temperature, 80, HEIGHT - 1, 90, HEIGHT - 1, 18);

  velocityLine(velocity, -0.05, 80, 0, 90, HEIGHT - 1);

  return {
    mask,
    temperature,
    velocity,
  };
}
