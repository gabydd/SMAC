import { CELL, HEIGHT, idx, lerp, SIZE, toCelsius, WIDTH, xy } from "./shared";
import {PriorityQueue} from "@datastructures-js/priority-queue";
export class SharedState {
  thermalMap: Float32Array;
  confidence: Float32Array;
  mask: Uint32Array;
  constructor(mask: Uint32Array) {
    this.mask = mask;
    this.thermalMap = new Float32Array(SIZE);
    this.confidence = new Float32Array(SIZE);
    this.thermalMap.fill(0.5)
    this.confidence.fill(0)
    console.log(this);
  }
  step(dt: number) {
    const USELESS_TIME = 5 * 60;
    const STEP = 1 / USELESS_TIME;
    for (let k = 0; k < this.confidence.length; k++) {
      if (this.mask[k] !== CELL.AIR) continue;
      this.confidence[k] = Math.max(0, this.confidence[k] - dt * STEP);
    }
  }
  update(temperature: number, x: number, y: number) {
    const ux = Math.round(x);
    const uy = Math.round(y);
    const radius = 2;
    for (let iy = uy - radius; iy < uy + radius; iy++) {
      if (iy < 0 || iy > HEIGHT - 1) continue;
      for (let ix = ux - radius; ix < ux + radius; ix++) {
        const i = idx(ix, iy);
        if (ix < 0 || ix > WIDTH - 1) continue;
        if (this.mask[i] !== CELL.AIR) continue;

        const linear = lerp(0.25, 1.0, 1 - Math.abs(ix - x)/radius) * lerp(0.25, 1.0, 1 - Math.abs(iy - y)/radius);
        this.thermalMap[i] = (temperature * linear + this.thermalMap[i] * this.confidence[i]) / (linear + this.confidence[i]);
        this.confidence[i] += (1 - this.confidence[i]) * linear;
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
  velocity: number;
  index: number;
  candidate: null | number;
  radius: number;
  path: number[];
  pathIndex: number;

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
  plan() {
    if (this.candidate === null || this.shared.confidence[this.candidate] > 0.5) {
      const randomSamples = [[1, 1, Math.random(), Math.random()], [1, -1, Math.random(), Math.random()], [-1, -1, Math.random(), Math.random()], [-1, 1, Math.random(), Math.random()]] as const;
      let lowestInformation = Infinity;
      let i = 0;
      let currentPath: number[] = [];
      for (const [dx, dy, xDist, yDist] of randomSamples) {
        const x = Math.round(Math.max(1, Math.min(WIDTH - 2, this.x + xDist * dx * 40)));
        const y = Math.round(Math.max(1, Math.min(WIDTH - 2, this.y + yDist * dy * 40)));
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
  step(dt: number) {
    this.plan();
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
        return;
      } else {
        this.pathIndex++;
      }
    };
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
