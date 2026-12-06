import { CELL, HEIGHT, idx, lerp, SIZE, TILE_SIZE, toCelsius, WIDTH, xy } from "./shared";
import {PriorityQueue} from "@datastructures-js/priority-queue";
export class SharedState {
  thermalMap: Float32Array;
  confidence: Float32Array;
  mask: Uint32Array;
  tiles: Float32Array;
  gradients: Float32Array;
  tilesMapped: number;
  order: PriorityQueue<[number, number]>;
    infobox: HTMLDivElement;
  constructor(mask: Uint32Array, infobox: HTMLDivElement) {
    this.mask = mask;
    this.thermalMap = new Float32Array(SIZE);
    this.confidence = new Float32Array(SIZE);
    this.tiles = new Float32Array(SIZE / TILE_SIZE / TILE_SIZE);
    this.gradients = new Float32Array(SIZE / TILE_SIZE / TILE_SIZE);
    this.thermalMap.fill(0.5)
    this.confidence.fill(0)
    this.infobox = infobox;
    console.log(this);
  }

  indexToTile(i: number) {
    const [x, y] = xy(i)
    return Math.floor(y / TILE_SIZE) * (WIDTH / TILE_SIZE) + Math.floor(x/TILE_SIZE)
  }

  step(dt: number) {
    const USELESS_TIME = 5 * 60;
    const STEP = 1 / USELESS_TIME;
    this.tiles.fill(0);
    this.gradients.fill(0);
    for (let k = 0; k < this.confidence.length; k++) {
      if (this.mask[k] !== CELL.AIR) continue;
      this.confidence[k] = Math.max(0, this.confidence[k] - dt * STEP);
      const tile = this.indexToTile(k);
      this.tiles[tile] += this.confidence[k];
      this.gradients[tile] += this.thermalMap[k] * this.confidence[k];
    }
    this.tilesMapped = 0;
    for (let i = 0; i < this.gradients.length; i++) {
      if (this.tiles[i] > TILE_SIZE) {
        this.tilesMapped++;
      }
      if (this.tiles[i] === 0)  {
        this.gradients[i] = 0.5;
      } else {
        this.gradients[i] /= this.tiles[i];
      }
    }
    for (let i = 0; i < this.gradients.length; i++) {

    }
    this.order = new PriorityQueue((a, b) => {
      return a[1] - b[1];
    }, Array.from(this.tiles).map((value, i) => [i, value]));

    this.infobox.textContent = `Mapped Tiles: ${this.tilesMapped} (${(this.tilesMapped / this.tiles.length * 100).toFixed(2)}%)`
  }
  update(temperature: number, x: number, y: number) {
    const ux = Math.round(x);
    const uy = Math.round(y);
    const radius = 2;
    for (let iy = uy - radius; iy <= uy + radius; iy++) {
      if (iy < 0 || iy > HEIGHT - 1) continue;
      for (let ix = ux - radius; ix <= ux + radius; ix++) {
        const i = idx(ix, iy);
        if (ix < 0 || ix > WIDTH - 1) continue;
        if (this.mask[i] !== CELL.AIR) continue;

        const linear = lerp(0.25, 1.0, 1 - Math.abs(ix - x)/radius) * lerp(0.25, 1.0, 1 - Math.abs(iy - y)/radius);
        this.thermalMap[i] = (temperature * linear + this.thermalMap[i] * this.confidence[i]) / (linear + this.confidence[i]);
        const update = (1 - this.confidence[i]) * linear
        this.confidence[i] += update;
        this.tiles[this.indexToTile(i)] += update;
      }
    }
  }
}

const STATE = {
  EXPLORE: 0,
  TILE: 1,
  GRADIENT: 2,
  CONDITION: 3,
};

type STATE = (typeof STATE)[keyof typeof STATE];

class Robot {
  x: number;
  y: number;
  temperature: number;
  infobox: HTMLSpanElement;
  mask: Uint32Array;
  shared: SharedState;
  velocity: number;
  index: number;
  candidate: null | number;
  radius: number;
  path: number[];
  pathIndex: number;
  state: STATE;
  condition: number;

  constructor(x: number, y: number, infobox: HTMLSpanElement, mask: Uint32Array, shared: SharedState, index: number) {
    this.x = x;
    this.y = y;
    this.radius = 2;
    this.infobox = infobox;
    this.mask = mask;
    this.shared = shared;
    this.velocity = 8;
    this.index = index;
    this.candidate = null;
    this.state = STATE.EXPLORE;
    this.condition = -1;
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
    this.shared.update(temperature, x, y);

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
        const newCost = cost.get(current) + 1 + this.shared.confidence[next];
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
    return [path.reverse(), cost.get(goal)] as const;
  }
  pathInformation(xTarget: number, yTarget: number) {
    const xDist = xTarget - this.x;
    const yDist = yTarget - this.y;
    const distance = Math.hypot(xDist, yDist);
    let info = 0;
    for (let d = 0; d <= distance; d++) {
      const i = idx(this.x + xDist / distance * d, this.y + yDist / distance * d);
      info += 1 - this.shared.confidence[i];
    }
    return info / distance;
  }

  tileXY(tile: number) {
    const x = tile % (WIDTH / TILE_SIZE);
    const y = Math.floor(tile / (WIDTH / TILE_SIZE));
    return [x, y] as const;
  }

  tileIdx(x: number, y: number) {
    return y * WIDTH / TILE_SIZE + x;
  }

  tileCenter(x: number, y: number) {
    return [x * TILE_SIZE + TILE_SIZE / 2, (y * TILE_SIZE + TILE_SIZE / 2)] as const;
  }

  planTile() {
    if (this.candidate === null) {
      const [tileX, tileY] = [Math.floor(this.x / TILE_SIZE), Math.floor(this.y / TILE_SIZE)];
      const goClose = Math.random() < 0.7;

      const CLOSE_TILE = 3;
      let tile: number;
      if (goClose) {
        let minInfo = Infinity;
        for (let dy = Math.max(0, tileY - CLOSE_TILE); dy <= Math.min((HEIGHT / TILE_SIZE) - 1, tileY + CLOSE_TILE); dy++) {
          for (let dx = Math.max(0, tileX - CLOSE_TILE); dx <= Math.min((WIDTH / TILE_SIZE) - 1, tileX + CLOSE_TILE); dx++) {
            if (Math.abs(dy - tileY) !== CLOSE_TILE && Math.abs(dx - tileX) !== CLOSE_TILE) continue;
            if (!this.canMove(...this.tileCenter(dx, dy))) continue;
            const t = this.tileIdx(dx, dy);
            if (this.shared.tiles[t] < minInfo) {
              tile = t;
              minInfo = this.shared.tiles[t];
            }
          }
        }
      } else {
        const amount = Math.floor(Math.random() * 10);
        for (let i = 0; i < amount; i++) {this.shared.order.pop()}
        [tile, ] = this.shared.order.pop();
        while (!this.canMove(...this.tileCenter(...this.tileXY(tile)))) {
          [tile, ] = this.shared.order.pop();
        }
      }

      const [x, y] = this.tileCenter(...this.tileXY(tile));
      const [path,] = this.search(x, y);
      this.path = path;
      this.pathIndex = 0;
      this.candidate = tile;
    }
  }

  planRandom() {
    if (this.candidate === null) {
      const randomSamples = [[1, 1, Math.random(), Math.random()], [1, -1, Math.random(), Math.random()], [-1, -1, Math.random(), Math.random()], [-1, 1, Math.random(), Math.random()]] as const;
      let lowestInformation = Infinity;
      let i = 0;
      let currentPath: number[] = [];
      for (const [dx, dy, xDist, yDist] of randomSamples) {
        const x = Math.round(Math.max(1, Math.min(WIDTH - 2, this.x + xDist * dx * 40)));
        const y = Math.round(Math.max(1, Math.min(HEIGHT - 2, this.y + yDist * dy * 40)));
        if (!this.canMove(x, y)) continue;
        const [path, cost] = this.search(x, y);
        const information = (cost - path.length) / (path.length);
        if (information < lowestInformation) {
          lowestInformation = information;
          currentPath = path;
          i = idx(x, y);
        }
      }
      this.candidate = i;
      this.path = currentPath;
      this.pathIndex = 0;
    }
  }

  planCondition() {
    if (this.candidate === null) {
      const [tileX, tileY] = [Math.floor(this.x / TILE_SIZE), Math.floor(this.y / TILE_SIZE)];
      this.candidate = this.shared.gradients[this.tileIdx(tileX, tileY)];
      this.condition = 0.5;
      console.log(this.condition);
      let most = 0;
      let p;
      for (let dy = 0; dy < TILE_SIZE; dy++) {
        for (let dx = 0; dx < TILE_SIZE; dx++) {
          const x = tileX * TILE_SIZE + dx;
          const y = tileY * TILE_SIZE + dy;
          if (!this.canMove(x, y)) continue;
          const [path, cost] = this.search(x, y);
          if (path.length === 1) continue;
          const info = path.length - (cost - path.length);
          if (info > most) {
            most = info;
            p = path;
          }
        }
      }
      this.path = p;
      this.pathIndex = 0;
    }
  }

  planGradient() {
    if (this.candidate === null) {
      const [tileX, tileY] = [Math.floor(this.x / TILE_SIZE), Math.floor(this.y / TILE_SIZE)];
      let strongest = 0;
      let tile: number;
      const tileTemp = Math.abs(this.shared.gradients[this.tileIdx(tileX, tileY)] - 0.5);
      let sum = 0;
      for (let dy = tileY - 1; dy <= tileY + 1; dy++) {
        for (let dx = tileX - 1; dx <= tileX + 1; dx++) {
          if (dy === tileY && dx === tileX) continue;
          const t = this.tileIdx(dx, dy);
          sum += this.shared.tiles[t] / 5;
          if (!this.canMove(...this.tileCenter(dx, dy))) continue;
          const otherTemp = Math.abs(this.shared.gradients[t] - 0.5);
          const diff = otherTemp - tileTemp;
          if (diff > strongest) {
            strongest = diff;
            tile = t;
          }
        }
      }

      if (tile === undefined) {
        this.state = STATE.CONDITION;
        this.planCondition();
        return;
      } else if (sum < TILE_SIZE) {
        this.state = STATE.TILE;
        this.planTile();
        return;
      }
      console.log(strongest, tile);
      const [x, y] = this.tileCenter(...this.tileXY(tile));
      const [path,] = this.search(x, y);
      this.path = path;
      this.pathIndex = 0;
      this.candidate = tile;
      // if (this.shared.gradients[tile] < 0.5) {
      //   this.condition = 0.8;
      // } else {
      //   this.condition = 0.3;
      // }
    }
  }

  plan() {
    switch (this.state) {
      case STATE.EXPLORE: {
        this.planRandom();
        break;
      }
      case STATE.TILE: {
        this.planTile();
        break;
      }
      case STATE.GRADIENT: {
        this.planGradient();
        break;
      }
      case STATE.CONDITION: {
        this.planCondition();
        break;
      }
    }
  }

  checkEnd() {
    if (this.candidate === null) return;
    switch (this.state) {
      case STATE.EXPLORE: {
        if (this.shared.confidence[this.candidate] > 0.5) {
          this.candidate = null;
        }
        break;
      }
      case STATE.TILE: {
        if (this.shared.tiles[this.candidate] > (TILE_SIZE ** 2) / 4) {
          this.candidate = null;
        }
        break;
      }
      case STATE.GRADIENT: {
        break;
      }
      case STATE.CONDITION: {
        break;
      }
    }
  }

  finishPath() {
    if (this.state === STATE.CONDITION) return;
    const mappedPercent = this.shared.tilesMapped / this.shared.tiles.length;
    if (mappedPercent < 0.1) {
      this.state = STATE.EXPLORE;
    } else if (mappedPercent < 0.2) {
      this.state = STATE.TILE;
    } else {
      this.state = STATE.GRADIENT;
    }
    console.log(this.state);
  }

  step(dt: number) {
    this.plan();
    if (this.state === STATE.CONDITION) {
      const [tileX, tileY] = [Math.floor(this.x / TILE_SIZE), Math.floor(this.y / TILE_SIZE)];
      const t = this.tileIdx(tileX, tileY);
      if (Math.abs(this.shared.gradients[t] - 0.5) < 0.1) {
        this.candidate = null;
        this.condition = -1;
        this.state = STATE.TILE;
      }
    }
    const i = this.path[this.pathIndex];
    const [x, y] = xy(i);
    const dx = x - this.x;
    const dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    const movement = dt * this.velocity;
    this.move(this.x + dx / distance * movement, this.y + dy / distance * movement);
    if (distance <= movement) {
      if (this.pathIndex === this.path.length - 1) {
        this.candidate = null;
      } else {
        this.pathIndex++;
      }
    }
    this.checkEnd();
    if (this.candidate === null) {
      this.condition = -1;
      this.finishPath();
    }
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
