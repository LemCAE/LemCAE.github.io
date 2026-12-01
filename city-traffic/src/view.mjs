import { COLS, ROWS, adjacent, coordinates, nodeId, signalPhase } from "./network.mjs";

const congestionColors = { clear: "#476f80", busy: "#b66b27", jam: "#a12f49" };
const palettes = {
  dark: {
    land: "#0b0e14", park: "#142622", block: "#171e2b", river: "#17384f", riverLabel: "#a5d6ef",
    curb: "#334155", roadbed: "#253144", node: "#7b9cac", emptyNode: "#64748b",
    selection: "#7dd3fc", zoneLabel: "#d8ecf8", chartLabel: "#9aa5b8", chartGrid: "#334155", chartLine: "#fbbf24"
  },
  light: {
    land: "#dce7e9", park: "#cbdcd7", block: "#e9eeeb", river: "#aacee0", riverLabel: "#315f7a",
    curb: "#c3d2d9", roadbed: "#edf2f5", node: "#567988", emptyNode: "#79919f",
    selection: "#144d86", zoneLabel: "#254862", chartLabel: "#475569", chartGrid: "#c9d6df", chartLine: "#92400e"
  }
};

function palette() {
  return document.documentElement.dataset.theme === "light" ? palettes.light : palettes.dark;
}

function setup(canvas, context) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width, height };
}

function lanePoints(edge) {
  const a = coordinates(edge.from);
  const b = coordinates(edge.to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const inset = .14;
  const side = .075;
  return {
    x: a.x + dx * inset - dy * side,
    y: a.y + dy * inset + dx * side,
    dx, dy, angle: Math.atan2(dy, dx),
    length: 1 - 2 * inset
  };
}

function pose(lane, edge, car) {
  const distance = lane.length * (car.pos + .5) / edge.cells;
  return {
    x: lane.x + lane.dx * distance,
    y: lane.y + lane.dy * distance,
    angle: lane.angle,
    size: lane.length / edge.cells
  };
}

function junctionPose(node, car, network) {
  const from = network.edges.get(car.path[car.segment]);
  const { angle, length } = lanePoints(from);
  return { ...coordinates(node), angle, size: length / from.cells };
}

function line(ctx, x, y, x2, y2, width, color) {
  ctx.beginPath();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function disk(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export class CityView {
  zoom = 1;
  shiftX = 0;
  shiftY = 0;
  previous = new Map();

  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
  }

  fit() {
    this.zoom = 1;
    this.shiftX = this.shiftY = 0;
  }

  geometry() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const step = Math.min((width - 32) / COLS, (height - 28) / ROWS) * this.zoom;
    const x = (width - (COLS - 1) * step) / 2 + this.shiftX;
    const y = (height - (ROWS - 1) * step) / 2 + this.shiftY;
    return { width, height, step, x, y, project: ({ x: col, y: row }) => [x + col * step, y + row * step] };
  }

  pan(dx, dy) {
    const { width, height, step } = this.geometry();
    const maxX = ((COLS - 1) * step + width) / 2 - 25;
    const maxY = ((ROWS - 1) * step + height) / 2 - 25;
    this.shiftX = Math.max(-maxX, Math.min(maxX, this.shiftX + dx));
    this.shiftY = Math.max(-maxY, Math.min(maxY, this.shiftY + dy));
  }

  scale(factor, px = this.canvas.clientWidth / 2, py = this.canvas.clientHeight / 2) {
    const before = this.geometry();
    this.zoom = Math.max(.7, Math.min(4.5, this.zoom * factor));
    const after = this.geometry();
    this.pan(px - after.x - (px - before.x) * after.step / before.step, py - after.y - (py - before.y) * after.step / before.step);
  }

  hit(event, network, findRoad) {
    const bounds = this.canvas.getBoundingClientRect();
    const { x, y, step } = this.geometry();
    const col = (event.clientX - bounds.left - x) / step;
    const row = (event.clientY - bounds.top - y) / step;
    const nearestCol = Math.round(col);
    const nearestRow = Math.round(row);
    if (nearestCol >= 0 && nearestCol < COLS && nearestRow >= 0 && nearestRow < ROWS &&
        Math.hypot(col - nearestCol, row - nearestRow) <= Math.max(.14, 10 / step)) {
      return { node: nodeId(nearestCol, nearestRow) };
    }
    if (!findRoad) return null;
    const h = [nodeId(Math.floor(col), nearestRow), nodeId(Math.floor(col) + 1, nearestRow)];
    const v = [nodeId(nearestCol, Math.floor(row)), nodeId(nearestCol, Math.floor(row) + 1)];
    const exists = ([a, b]) => adjacent(a, b) && (network.nodes.get(a)?.outgoing.has(b) || network.nodes.get(b)?.outgoing.has(a));
    if (nearestRow >= 0 && nearestRow < ROWS && col >= 0 && col < COLS - 1 && Math.abs(row - nearestRow) < .26 && exists(h)) return { road: h };
    if (nearestCol >= 0 && nearestCol < COLS && row >= 0 && row < ROWS - 1 && Math.abs(col - nearestCol) < .26 && exists(v)) return { road: v };
    return null;
  }

  reveal(node) {
    const { project, width, height } = this.geometry();
    const [x, y] = project(coordinates(node));
    this.pan(Math.max(14, Math.min(width - 14, x)) - x, Math.max(14, Math.min(height - 14, y)) - y);
  }

  capture(sim) {
    this.previous.clear();
    for (const lane of sim.lanes.values()) {
      const points = lanePoints(lane.edge);
      for (const car of lane.cars) this.previous.set(car.id, pose(points, lane.edge, car));
    }
    for (const [node, car] of sim.junctions) this.previous.set(car.id, junctionPose(node, car, sim.network));
  }

  render(sim, state, progress = 1) {
    const ctx = this.ctx;
    const colors = palette();
    const { width, height } = setup(this.canvas, ctx);
    const { step, project } = this.geometry();
    ctx.fillStyle = colors.land;
    ctx.fillRect(0, 0, width, height);
    const p = (x, y) => project({ x, y });
    for (let row = 0; row < ROWS - 1; row++) {
      for (let col = 0; col < COLS - 1; col++) {
        const [x, y] = p(col + .16, row + .16);
        ctx.fillStyle = (row * 7 + col) % 4 === 0 ? colors.park : colors.block;
        ctx.fillRect(x, y, step * .68, step * .68);
      }
    }
    ctx.beginPath();
    ctx.moveTo(...p(4.3, -.85));
    ctx.bezierCurveTo(...p(4.6, 1.8), ...p(5.1, 3.9), ...p(4.15, 6.85));
    ctx.bezierCurveTo(...p(4.4, 6.9), ...p(4.7, 6.9), ...p(4.85, 6.85));
    ctx.bezierCurveTo(...p(5.7, 3.9), ...p(5.05, 1.8), ...p(4.95, -.85));
    ctx.closePath();
    ctx.fillStyle = colors.river;
    ctx.fill();
    if (step > 44) {
      ctx.font = "12px system-ui";
      ctx.fillStyle = colors.riverLabel;
      ctx.fillText("滨河", ...p(4.51, .4));
    }

    const roads = new Set();
    const connected = new Set();
    for (const { edge } of sim.lanes.values()) {
      const pair = Math.min(edge.from, edge.to) + ":" + Math.max(edge.from, edge.to);
      if (roads.has(pair)) continue;
      roads.add(pair);
      connected.add(edge.from);
      connected.add(edge.to);
      const [x1, y1] = project(coordinates(edge.from));
      const [x2, y2] = project(coordinates(edge.to));
      line(ctx, x1, y1, x2, y2, Math.max(6, step * .28), colors.curb);
      line(ctx, x1, y1, x2, y2, Math.max(3, step * .21), colors.roadbed);
    }
    for (const lane of sim.lanes.values()) {
      const { edge, congestion } = lane;
      const points = lanePoints(edge);
      const [x1, y1] = p(points.x, points.y);
      const [x2, y2] = p(points.x + points.dx * points.length, points.y + points.dy * points.length);
      const color = congestion >= .64 ? congestionColors.jam : congestion >= .29 ? congestionColors.busy : congestionColors.clear;
      line(ctx, x1, y1, x2, y2, Math.max(2, step * .10), color);
      if (!sim.network.nodes.get(edge.to).outgoing.has(edge.from)) {
        const [mx, my] = p(points.x + points.dx * .45, points.y + points.dy * .45);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(points.angle);
        ctx.beginPath();
        ctx.moveTo(-2, -3);
        ctx.lineTo(2, 0);
        ctx.lineTo(-2, 3);
        ctx.strokeStyle = "#f8fcff";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
    }
    if (state.road?.length === 2) {
      const [x1, y1] = project(coordinates(state.road[0]));
      const [x2, y2] = project(coordinates(state.road[1]));
      ctx.setLineDash([4, 4]);
      line(ctx, x1, y1, x2, y2, 1.7, colors.selection);
      ctx.setLineDash([]);
    }
    for (let id = 0; id < COLS * ROWS; id++) {
      const node = sim.network.nodes.get(id);
      const [x, y] = project(coordinates(id));
      if (!node) {
        if (state.tool === "road") disk(ctx, x, y, 2, colors.emptyNode);
        continue;
      }
      if (connected.has(id)) disk(ctx, x, y, Math.max(2.6, step * .085), colors.node);
      else disk(ctx, x, y, 2, colors.emptyNode);
      if (node.zone) {
        const radius = Math.max(3.5, Math.min(5.2, step * .10));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = "#315c8b";
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
        ctx.restore();
        if (step > 41 || id === state.selected) {
          ctx.font = `${step > 56 ? 12 : 11}px system-ui`;
          const label = node.zone.name;
          const size = ctx.measureText(label).width;
          const left = Math.max(3, Math.min(width - size - 5, x - size / 2));
          const top = y - 12;
          ctx.lineWidth = 3;
          ctx.strokeStyle = colors.land;
          ctx.strokeText(label, left, top);
          ctx.fillStyle = colors.zoneLabel;
          ctx.fillText(label, left, top);
        }
      }
      if (node.signal) {
        const phase = signalPhase(node.signal, sim.tick);
        const distance = Math.max(5, step * .145);
        const radius = Math.max(2.2, Math.min(4.2, step * .062));
        const signal = (tx, ty, axis) => {
          disk(ctx, tx, ty, radius + .85, "#f2f7fa");
          disk(ctx, tx, ty, radius, phase === axis ? "#168457" : phase === "hold" ? "#b97420" : "#a8354b");
        };
        signal(x, y + distance, "ns");
        signal(x + distance, y, "ew");
      }
    }

    const car = (vehicle, next) => {
      const old = this.previous.get(vehicle.id);
      const x = old ? old.x + (next.x - old.x) * progress : next.x;
      const y = old ? old.y + (next.y - old.y) * progress : next.y;
      const angle = old && progress < .45 ? old.angle : next.angle;
      const width = Math.max(1, next.size * step * .78);
      const height = Math.max(1.5, Math.min(step * .085, width * .72 + .8));
      ctx.save();
      ctx.translate(...p(x, y));
      ctx.rotate(angle);
      ctx.fillStyle = "#ffe39b";
      ctx.fillRect(-width / 2, -height / 2, width, height);
      ctx.restore();
    };
    for (const lane of sim.lanes.values()) {
      const points = lanePoints(lane.edge);
      for (const vehicle of lane.cars) car(vehicle, pose(points, lane.edge, vehicle));
    }
    for (const [node, vehicle] of sim.junctions) car(vehicle, junctionPose(node, vehicle, sim.network));
    for (const id of new Set([state.selected, state.cursor, ...(state.road ?? [])])) {
      if (id === null) continue;
      const [x, y] = project(coordinates(id));
      ctx.beginPath();
      ctx.arc(x, y, Math.max(5, step * .12), 0, Math.PI * 2);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = colors.selection;
      ctx.stroke();
    }
  }
}

export function drawChart(canvas, history) {
  const ctx = canvas.getContext("2d");
  const colors = palette();
  const { width, height } = setup(canvas, ctx);
  ctx.clearRect(0, 0, width, height);
  const high = Math.max(10, Math.ceil(Math.max(...history) / 10) * 10);
  const left = 34;
  const bottom = height - 18;
  const top = 10;
  ctx.font = "11px system-ui";
  ctx.fillStyle = colors.chartLabel;
  for (const [label, y] of [[high, top], [0, bottom]]) {
    ctx.fillText(String(label), 2, y + 3);
    line(ctx, left, y, width - 2, y, 1, colors.chartGrid);
  }
  const positions = history.map((sample, i) => [
    left + i * (width - 2 - left) / Math.max(1, history.length - 1),
    bottom - sample / high * (bottom - top)
  ]);
  ctx.beginPath();
  ctx.moveTo(...positions[0]);
  for (const point of positions.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = colors.chartLine;
  ctx.lineWidth = 2;
  ctx.stroke();
  disk(ctx, ...positions.at(-1), 2.5, colors.chartLine);
}
