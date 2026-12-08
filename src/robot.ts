import { CELL, HEIGHT, idx, lerp, SIZE, TILE_AMOUNT, TILE_HEIGHT, TILE_SIZE, TILE_WIDTH, toCelsius, WIDTH, xy } from "./shared";
import {PriorityQueue} from "@datastructures-js/priority-queue";
export class SharedState {
  thermalMap: Float32Array;
  confidence: Float32Array;
  mask: Uint32Array;
  tileConfidence: Float32Array;
  tileError: Float32Array;
  gradientX: Float32Array;
  gradientY: Float32Array;
  tilesMapped: number;
  order: PriorityQueue<[number, number]>;
  infobox: HTMLDivElement;
  constructor(mask: Uint32Array, infobox: HTMLDivElement) {
    this.mask = mask;
    this.thermalMap = new Float32Array(SIZE);
    this.confidence = new Float32Array(SIZE);
    this.tileConfidence = new Float32Array(TILE_AMOUNT);
    this.tileError = new Float32Array(TILE_AMOUNT);
    this.gradientX = new Float32Array(TILE_AMOUNT);
    this.gradientY = new Float32Array(TILE_AMOUNT);

    this.thermalMap.fill(0.5)
    this.confidence.fill(0)
    this.tileConfidence.fill(0);
    this.tileError.fill(0.5);
    this.gradientX.fill(0);
    this.gradientY.fill(0);

    this.infobox = infobox;
    console.log(this);
  }

  indexToTile(i: number) {
    const [x, y] = xy(i)
    return Math.floor(y / TILE_SIZE) * (WIDTH / TILE_SIZE) + Math.floor(x/TILE_SIZE)
  }

  step(dt: number) {
    const USELESS_TIME = 10 * 60;
    const STEP = 1 / USELESS_TIME;

    const emptyCount = new Uint16Array(TILE_AMOUNT);
    this.tileConfidence.fill(0);
    this.tileError.fill(0);

    for (let k = 0; k < this.confidence.length; k++) {
      if (this.mask[k] !== CELL.AIR) continue;
      this.confidence[k] = Math.max(0, this.confidence[k] - dt * STEP);
      const tile = this.indexToTile(k);
      this.tileConfidence[tile] += this.confidence[k];
      const error = (this.thermalMap[k] - 0.5) * this.confidence[k];
      if (Math.abs(error) > Math.abs(this.tileError[tile])) {
        this.tileError[tile] = error;
      }
      emptyCount[tile]++;
    }
    this.tilesMapped = 0;
    for (let i = 0; i < TILE_AMOUNT; i++) {
      if (emptyCount[i] === 0 || this.tileConfidence[i] === 0)  {
        this.tileConfidence[i] = 0;
      } else {
        this.tileConfidence[i] = Math.min(1, this.tileConfidence[i] / emptyCount[i]);
      }
      if (this.tileConfidence[i] > 0.15) {
        this.tilesMapped++;
      }
    }

    for (let ty = 0; ty < TILE_HEIGHT; ty++) {
      for (let tx = 0; tx < TILE_WIDTH; tx++) {
        const t = ty * TILE_WIDTH + tx;

        const left = Math.abs(this.tileError[ty * TILE_WIDTH + Math.max(0, tx - 1)]);
        const right = Math.abs(this.tileError[ty * TILE_WIDTH + Math.min(TILE_WIDTH - 1, tx + 1)]);
        const bottom = Math.abs(this.tileError[Math.max(0, ty - 1) * TILE_WIDTH + tx]);
        const top = Math.abs(this.tileError[Math.min(TILE_HEIGHT - 1, ty + 1) * TILE_WIDTH + tx]);

        this.gradientX[t] = (right - left) / 2
        this.gradientY[t] = (top - bottom) / 2
      }
    }

    this.infobox.textContent = `Mapped Tiles: ${this.tilesMapped} (${(this.tilesMapped / TILE_AMOUNT * 100).toFixed(2)}%)`
  }
  update(temperature: number, x: number, y: number, condition: boolean) {
    const ux = Math.round(x);
    const uy = Math.round(y);
    const radius = 2;
    const lower = condition ? 0.15 : 1;
    for (let iy = uy - radius; iy <= uy + radius; iy++) {
      if (iy < 0 || iy > HEIGHT - 1) continue;
      for (let ix = ux - radius; ix <= ux + radius; ix++) {
        const i = idx(ix, iy);
        if (ix < 0 || ix > WIDTH - 1) continue;
        if (this.mask[i] !== CELL.AIR) continue;

        const linear = lerp(0.25, 1.0, 1 - Math.abs(ix - x)/radius) * lerp(0.25, 1.0, 1 - Math.abs(iy - y)/radius) * lower;
        this.thermalMap[i] = (temperature * linear + this.thermalMap[i] * this.confidence[i]) / (linear + this.confidence[i]);
        const update = (1 - this.confidence[i]) * linear
        this.confidence[i] += update;
      }
    }
  }
}

class Robot {
  x: number;
  y: number;
  temperature: number;
  infobox: HTMLSpanElement;
  mask: Uint32Array;
  shared: SharedState;
  maxVelocity: number;
  velocity: number;
  index: number;
  candidate: null | number;
  radius: number;
  path: number[];
  pathIndex: number;
  output: number;


  constructor(x: number, y: number, infobox: HTMLSpanElement, mask: Uint32Array, shared: SharedState, index: number) {
    this.x = x;
    this.y = y;
    this.radius = 2;
    this.infobox = infobox;
    this.mask = mask;
    this.shared = shared;
    this.maxVelocity = 8;
    this.velocity = this.maxVelocity;
    this.index = index;
    this.output = -1;
    this.path = [];
    this.move(x, y);
  }

  canMove(x: number, y: number) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x > WIDTH - 1 || y < 0 || y > HEIGHT - 1) return false;
    for (let iy = Math.max(0, y - this.radius); iy <= Math.min(HEIGHT - 1, y + this.radius); iy++) {
      for (let ix = Math.max(0, x - this.radius); ix <= Math.min(WIDTH - 1, x + this.radius); ix++) {
        if (this.mask[idx(ix, iy)] !== CELL.AIR) {
          return false;
        }
      }
    }
    return true;
  }
  move(x: number, y: number) {
    if (!this.canMove(x, y)) return;
    this.x = x;
    this.y = y;
    this.infobox.style.top = `${(1 - this.y / (HEIGHT - 1)) * 100}%`;
    this.infobox.style.left = `${this.x / (WIDTH - 1) * 100}%`;
  }

  updateSensor(temperature: number, x: number, y: number) {
    this.shared.update(temperature, x, y, this.output !== -1);

    if (temperature !== this.temperature) {
      this.infobox.textContent = `${toCelsius(temperature).toFixed(2)}C`;
    }
    this.temperature = temperature
  }

  search(xTarget: number, yTarget: number) {
    const goal = idx(xTarget, yTarget);

    const pq = new PriorityQueue<[number, number]>((a, b) => {
      return a[1] - b[1];
    });
    const cameFrom = new Map<number, number>();
    const cost = new Map<number, number>();

    pq.push([idx(this.x, this.y), 0]);
    cost.set(idx(this.x, this.y), 0)

    while (!pq.isEmpty()) {
      const [current,] = pq.pop();
      if (current == goal) break;
      const [x, y] = xy(current);
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        if (!this.canMove(x+dx, y+dy)) continue;
        const next = idx(x+dx, y+dy);
        const error = (this.shared.thermalMap[next] - 0.5) ** 2;
        const heatDiscount = Math.min(0.5, error * 2.0); 

        const stepCost = 1.0 + this.shared.confidence[next] - heatDiscount;
        const newCost = cost.get(current) + stepCost;
        if (!cost.has(next) || newCost < cost.get(next)) {
          cost.set(next, newCost);
          pq.push([next, newCost + Math.abs(x+dx - xTarget) + Math.abs(y+dy-yTarget)]);
          cameFrom.set(next, current);
        }
      }
    }

    const path = [goal];
    while (cameFrom.has(path.at(-1)) && cameFrom.get(path.at(-1)) !== idx(this.x, this.y)) {
      path.push(cameFrom.get(path.at(-1)));
    }
    return path.reverse();
  }

  tileCenter(x: number, y: number) {
    return [x * TILE_SIZE + TILE_SIZE / 2, (y * TILE_SIZE + TILE_SIZE / 2)] as const;
  }

  getEmptyInTile(tx: number, ty: number) {
    const center = this.tileCenter(tx, ty)
    if (this.canMove(...center)) return center;
    for (let dy = 0; dy < TILE_SIZE; dy++) {
      for (let dx = 0; dx < TILE_SIZE; dx++) {
        const pos = [tx * TILE_SIZE + dx, ty * TILE_SIZE + dy] as const;
        if (this.canMove(...pos)) return pos;
      }
    }
    return null;
  }

  getGoal() {
    const myTile = this.shared.indexToTile(idx(this.x, this.y));
    let tile = -1;
    let pos: readonly [number, number] | null = null;
    let mostScore = -Infinity;
    for (let t = 0; t < TILE_AMOUNT; t++) {
      if (t === myTile) continue;
      const tx = t % TILE_WIDTH;
      const ty = Math.floor(t / TILE_WIDTH)
      const center = this.tileCenter(tx, ty);

      const information = (1 - this.shared.tileConfidence[t])**2;
      const temperatureOpportunity = (this.shared.tileError[t]**2);

      const s = information + temperatureOpportunity * 10;

      const distance = Math.max(1, Math.hypot(center[0] - this.x, center[1] - this.y) - TILE_SIZE);
      const score = s / distance * (0.95 + 0.1 * Math.random());

      if (score > mostScore) {
        const newPos = this.getEmptyInTile(tx, ty);
        if (newPos === null) continue;
        mostScore = score;
        pos = newPos;
        tile = t;
      }
    }
    if (pos == null) {
      return null;
    }
    return [tile, pos] as const;
  }

  plan() {
    if (this.path.length > 0 && this.pathIndex < this.path.length) return;
    const goal = this.getGoal();
    if (goal == null) return;

    const [tile, [x, y]] = goal;
    const path = this.search(x, y);
    this.path = path;
    this.pathIndex = 0;

  }

  condition() {
    const t = this.shared.indexToTile(idx(this.x, this.y));
    const confidence = this.shared.tileConfidence[t];
    const error = this.shared.tileError[t];

    if (confidence < 0.1 || Math.abs(error) < 0.01) {
      this.output = -1;
      this.velocity = this.maxVelocity;
      return;
    }

    this.output = Math.max(0, Math.min(1, 0.5 - 20 * error));
    this.velocity = this.maxVelocity * (1 - Math.min(0.5, Math.abs(error) * 0.5));
  }

  step(dt: number) {
    this.plan();

    const i = this.path[this.pathIndex];
    const [x, y] = xy(i);
    const dx = x - this.x;
    const dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    const movement = dt * this.velocity;

    if (distance > 0) {
      const clampedMove = Math.min(movement, distance);
      this.move(this.x + dx / distance * clampedMove, this.y + dy / distance * clampedMove);
    }
    if (distance <= movement) {
        this.pathIndex++;
    }

    this.condition();
  }
}

export function createRobots(shared: SharedState, mask: Uint32Array) {
  const container = document.getElementById("container");
  const robots = [
    [100, 100, container.appendChild(document.createElement("div"))],
    [200, 55, container.appendChild(document.createElement("div"))],
  ] as const;
  for (const [,,infobox] of robots) {
    infobox.className = "infobox";
  }

  return robots.map(([x, y, infobox], i) => new Robot(x, y, infobox, mask, shared, i));
}
