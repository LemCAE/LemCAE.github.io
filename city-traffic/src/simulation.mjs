import { signalPhase } from "./network.mjs";

export const defaults = { rate: 42, intensity: 1, maxSpeed: 5, slowdown: .17 };
const WINDOW = 60;
const QUEUE_LIMIT = 120;

function generator(seed) {
  let n = 2166136261;
  for (const char of seed) n = Math.imul(n ^ char.codePointAt(0), 16777619);
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let mixed = Math.imul(n ^ n >>> 15, n | 1);
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}

function weighted(items, random, exclude = null) {
  let total = 0;
  for (const item of items) if (item !== exclude) total += item.zone.weight;
  let remaining = random() * total;
  for (const item of items) {
    if (item === exclude) continue;
    remaining -= item.zone.weight;
    if (remaining < 0) return item;
  }
}

export function nasch(speed, limit, gap, slow) {
  const next = Math.min(speed + 1, limit, gap);
  return slow ? Math.max(0, next - 1) : next;
}

function entryFree(lane) { return !lane.cars.length || lane.cars.at(-1).pos > 0; }

function queueLength(lane) {
  let length = 0;
  for (const car of lane.cars) {
    if (car.speed || car.pos !== lane.edge.cells - 1 - length) break;
    length++;
  }
  return length;
}

export class Traffic {
  constructor(network, config = {}, seed = "harbor") {
    this.network = network;
    this.config = { ...defaults, ...config };
    this.random = generator(seed);
    this.lanes = new Map(Array.from(network.edges, ([id, edge]) => [id, { edge, cars: [], queue: 0, congestion: 0 }]));
    this.junctions = new Map();
    this.paths = new Map();
    this.zones = [...network.nodes.values()].filter(node => node.zone);
    this.pending = [];
    this.tick = 0;
    this.serial = 0;
    this.completed = 0;
    this.tripTime = 0;
    this.tripWaiting = 0;
    this.unreachable = 0;
    this.rejected = 0;
    this.demand = 0;
    this.departures = new Uint16Array(WINDOW);
    this.queues = new Float64Array(WINDOW);
    this.stats = this.measure();
  }

  setMaxSpeed(value) {
    this.config.maxSpeed = value;
    this.paths.clear();
    for (const lane of this.lanes.values()) for (const car of lane.cars) car.maxSpeed = value;
    for (const car of this.junctions.values()) car.maxSpeed = value;
  }

  route(origin, destination) {
    const id = `${origin}:${destination}`;
    if (!this.paths.has(id)) this.paths.set(id, this.network.route(origin, destination, this.config.maxSpeed));
    return this.paths.get(id);
  }

  request(origin, destination) {
    const path = this.route(origin, destination);
    if (!path?.length) { this.unreachable++; return false; }
    if (this.pending.length >= QUEUE_LIMIT) { this.rejected++; return false; }
    this.pending.push({ origin, destination, path });
    return true;
  }

  step() {
    const grants = new Map();
    const plans = new Map();
    const transfers = new Map();
    const nextJunctions = new Map();
    const t = this.tick + 1;
    let arrivals = 0;

    // Occupancy, gaps and entry permissions all refer to the pre-step state.
    for (const [node, car] of this.junctions) {
      const next = car.path[car.segment + 1];
      if (!next) {
        arrivals++;
        this.completed++;
        this.tripTime += t - car.born;
        this.tripWaiting += car.wait;
      } else if (entryFree(this.lanes.get(next))) {
        transfers.set(next, car);
      } else {
        car.speed = 0;
        car.wait++;
        nextJunctions.set(node, car);
      }
    }

    for (const lane of this.lanes.values()) {
      const { edge, cars } = lane;
      const { signal } = this.network.nodes.get(edge.to);
      const phase = signalPhase(signal, this.tick);
      const canEnter = !this.junctions.has(edge.to) && (phase === "all" || phase === edge.axis);
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        const gap = (i ? cars[i - 1].pos : edge.cells) - car.pos - 1;
        const limit = Math.min(edge.limit, car.maxSpeed);
        const slow = this.random() < this.config.slowdown;
        plans.set(car, nasch(car.speed, limit, gap, slow));
        if (i || !canEnter || nasch(car.speed, limit, gap + 1, slow) !== gap + 1) continue;
        const next = car.path[car.segment + 1];
        if (next && !entryFree(this.lanes.get(next))) continue;
        const current = grants.get(edge.to);
        if (!current || car.wait > current.wait || (car.wait === current.wait && car.id < current.id)) grants.set(edge.to, car);
      }
    }

    for (const lane of this.lanes.values()) {
      const { edge, cars } = lane;
      const granted = grants.get(edge.to);
      if (cars.length && cars[0] === granted) {
        const car = cars.shift();
        car.speed = edge.cells - car.pos;
        car.pos = null;
        nextJunctions.set(edge.to, car);
      }
      for (const car of cars) {
        car.speed = plans.get(car);
        car.pos += car.speed;
        if (!car.speed) car.wait++;
      }
      const joining = transfers.get(edge.id);
      if (joining) {
        joining.segment++;
        joining.pos = 0;
        joining.speed = 1;
        cars.push(joining);
      }
    }
    this.junctions = nextJunctions;
    this.tick = t;
    this.departures[(t - 1) % WINDOW] = arrivals;
    this.feed();
    this.stats = this.measure();
    this.queues[(t - 1) % WINDOW] = this.stats.queue;
  }

  feed() {
    if (this.zones.length >= 2) {
      this.demand += this.config.rate / 60 * this.config.intensity;
      while (this.demand + 1e-9 >= 1) {
        this.demand = Math.max(0, this.demand - 1);
        const from = weighted(this.zones, this.random);
        const to = weighted(this.zones, this.random, from);
        this.request(from.id, to.id);
      }
    }
    const reserved = new Set([...this.junctions.values()].map(car => car.path[car.segment + 1]));
    let remaining = 0;
    for (const trip of this.pending) {
      const lane = this.lanes.get(trip.path[0]);
      if (reserved.has(lane.edge.id) || !entryFree(lane)) {
        this.pending[remaining++] = trip;
        continue;
      }
      lane.cars.push({
        ...trip, id: ++this.serial, segment: 0, pos: 0, speed: 0, maxSpeed: this.config.maxSpeed, born: this.tick, wait: 0
      });
    }
    this.pending.length = remaining;
  }

  measure() {
    let vehicles = this.junctions.size;
    let speed = 0;
    let queue = 0;
    let cells = 0;
    let occupied = 0;
    for (const car of this.junctions.values()) speed += car.speed;
    for (const lane of this.lanes.values()) {
      const count = lane.cars.length;
      vehicles += count;
      occupied += count;
      cells += lane.edge.cells;
      lane.queue = queueLength(lane);
      lane.congestion = Math.max(count / lane.edge.cells, lane.queue / Math.min(6, lane.edge.cells));
      queue += lane.queue;
      for (const car of lane.cars) speed += car.speed;
    }
    return {
      vehicles,
      completed: this.completed,
      speed: vehicles ? speed / vehicles : 0,
      tripTime: this.completed ? this.tripTime / this.completed : 0,
      waiting: this.completed ? this.tripWaiting / this.completed : 0,
      queue: this.lanes.size ? queue / this.lanes.size : 0,
      occupancy: cells ? occupied / cells : 0,
      throughput: this.departures.reduce((sum, n) => sum + n, 0),
      pending: this.pending.length,
      unreachable: this.unreachable,
      rejected: this.rejected
    };
  }

  averageRecentQueue() {
    const duration = Math.min(this.tick, WINDOW);
    return duration ? this.queues.reduce((sum, n) => sum + n, 0) / duration : 0;
  }
}

export class FixedClock {
  previous = null;
  remainder = 0;

  suspend() { this.previous = null; }
  reset() { this.suspend(); this.remainder = 0; }

  advance(time, rate, step) {
    if (this.previous !== null) {
      this.remainder += Math.min(time - this.previous, 250) * rate / 1000;
      while (this.remainder >= 1 - 1e-8) {
        this.remainder = Math.max(0, this.remainder - 1);
        if (step() === false) { this.suspend(); return; }
      }
    }
    this.previous = time;
  }
}
