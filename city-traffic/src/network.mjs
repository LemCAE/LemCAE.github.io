export const COLS = 9;
export const ROWS = 7;
export const MIN_CELLS = 6;
export const MAX_CELLS = 24;
export const nodeId = (x, y) => y * COLS + x;
export const coordinates = id => ({ x: id % COLS, y: Math.floor(id / COLS) });
export const edgeId = (from, to) => `${from}>${to}`;

export function adjacent(a, b) {
  if (![a, b].every(id => Number.isInteger(id) && id >= 0 && id < COLS * ROWS)) return false;
  const from = coordinates(a);
  const to = coordinates(b);
  return Math.abs(from.x - to.x) + Math.abs(from.y - to.y) === 1;
}

export function signalPhase(signal, tick) {
  if (!signal) return "all";
  const phase = (tick + signal.offset) % (signal.ns + signal.ew + signal.buffer * 2);
  if (phase < signal.ns) return "ns";
  if (phase >= signal.ns + signal.buffer && phase < signal.ns + signal.buffer + signal.ew) return "ew";
  return "hold";
}

export class Network {
  nodes = new Map();
  edges = new Map();

  addRoad(from, to, { cells = 12, limit = 4, direction = "both" } = {}) {
    if (!adjacent(from, to)) throw new RangeError("道路需要连接相邻的正交网格点。");
    if (!Number.isInteger(cells) || cells < MIN_CELLS || cells > MAX_CELLS ||
        !Number.isInteger(limit) || limit < 1 || limit > 6 ||
        !["both", "forward", "reverse"].includes(direction)) throw new RangeError("道路参数超出范围。");
    this.removeRoad(from, to);
    for (const id of [from, to]) {
      if (!this.nodes.has(id)) this.nodes.set(id, { id, outgoing: new Map(), signal: null, zone: null });
    }
    const add = (a, b) => {
      const id = edgeId(a, b);
      const axis = Math.abs(a - b) === 1 ? "ew" : "ns";
      const edge = { id, from: a, to: b, cells, limit, axis };
      this.edges.set(id, edge);
      this.nodes.get(a).outgoing.set(b, edge);
    };
    if (direction !== "reverse") add(from, to);
    if (direction !== "forward") add(to, from);
  }

  removeRoad(a, b) {
    this.edges.delete(edgeId(a, b));
    this.edges.delete(edgeId(b, a));
    this.nodes.get(a)?.outgoing.delete(b);
    this.nodes.get(b)?.outgoing.delete(a);
  }

  setSignal(node, signal) {
    if (!this.nodes.has(node)) throw new RangeError("请选择道路节点。");
    if (signal && (!Number.isInteger(signal.ns) || !Number.isInteger(signal.ew) ||
        signal.ns < 1 || signal.ew < 1 || !Number.isInteger(signal.buffer) || signal.buffer < 1 ||
        !Number.isInteger(signal.offset) || signal.offset < 0)) throw new RangeError("信号时间须为有效整数。");
    this.nodes.get(node).signal = signal;
  }

  route(origin, destination, maxSpeed) {
    if (!this.nodes.has(origin) || !this.nodes.has(destination)) return null;
    if (origin === destination) return [];
    const distance = new Map([[origin, 0]]);
    const previous = new Map();
    const settled = new Set();
    // The entire lattice has only 63 nodes. A linear minimum scan keeps the implementation small.
    while (true) {
      let next;
      let best = Infinity;
      for (const [node, cost] of distance) {
        if (!settled.has(node) && cost < best) { next = node; best = cost; }
      }
      if (next === undefined) return null;
      if (next === destination) break;
      settled.add(next);
      for (const edge of this.nodes.get(next).outgoing.values()) {
        const cost = best + edge.cells / Math.min(maxSpeed, edge.limit) + 1;
        if (cost < (distance.get(edge.to) ?? Infinity)) {
          distance.set(edge.to, cost);
          previous.set(edge.to, edge);
        }
      }
    }
    const path = [];
    for (let node = destination; node !== origin;) {
      const edge = previous.get(node);
      path.push(edge.id);
      node = edge.from;
    }
    return path.reverse();
  }
}
