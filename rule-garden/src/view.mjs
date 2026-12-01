const palettes = {
  dark: { margin: '#0b0e14', field: '#131b23', grid: '#2a3947', live: '#34d399', cursor: '#fbbf24', preview: '#fbbf2488', label: '#9aa5b8' },
  light: { margin: '#e6edf3', field: '#f8fafc', grid: '#cdd8df', live: '#047857', cursor: '#92400e', preview: '#92400e88', label: '#475569' }
};

function palette() {
  return document.documentElement.dataset.theme === 'light' ? palettes.light : palettes.dark;
}

export function drawPatternPreview(canvas, pattern) {
  const ctx = canvas.getContext('2d');
  const size = Math.min(8, (canvas.width - 8) / pattern.width, (canvas.height - 4) / pattern.height);
  const left = (canvas.width - pattern.width * size) / 2;
  const top = (canvas.height - pattern.height * size) / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = palette().live;
  for (const [x, y] of pattern.live) ctx.fillRect(left + x * size, top + y * size, size - .6, size - .6);
}

export function canvasSize(canvas, context) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelsWide = Math.round(width * ratio);
  const pixelsHigh = Math.round(height * ratio);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width, height };
}

export class GardenView {
  zoom = 1;
  panX = 0;
  panY = 0;

  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
  }

  fit() {
    this.zoom = 1;
    this.panX = this.panY = 0;
  }

  layout(world) {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const cell = Math.min((width - 22) / world.width, (height - 22) / world.height) * this.zoom;
    return {
      width, height, cell,
      x: (width - world.width * cell) / 2 + this.panX,
      y: (height - world.height * cell) / 2 + this.panY
    };
  }

  scale(world, factor, px = this.canvas.clientWidth / 2, py = this.canvas.clientHeight / 2) {
    const old = this.layout(world);
    this.zoom = Math.max(.6, Math.min(18, this.zoom * factor));
    const next = this.layout(world);
    this.move(px - next.x - (px - old.x) * next.cell / old.cell,
      py - next.y - (py - old.y) * next.cell / old.cell, world);
  }

  move(dx, dy, world) {
    const { width, height, cell } = this.layout(world);
    const limitX = (width + world.width * cell) / 2 - 28;
    const limitY = (height + world.height * cell) / 2 - 28;
    this.panX = Math.min(limitX, Math.max(-limitX, this.panX + dx));
    this.panY = Math.min(limitY, Math.max(-limitY, this.panY + dy));
  }

  locate(event, world, clamp = false) {
    const box = this.canvas.getBoundingClientRect();
    const view = this.layout(world);
    let x = Math.floor((event.clientX - box.left - view.x) / view.cell);
    let y = Math.floor((event.clientY - box.top - view.y) / view.cell);
    if (clamp) {
      x = Math.max(0, Math.min(world.width - 1, x));
      y = Math.max(0, Math.min(world.height - 1, y));
    }
    return x >= 0 && x < world.width && y >= 0 && y < world.height ? { x, y } : null;
  }

  render(world, cursor, pattern) {
    const ctx = this.context;
    const colors = palette();
    const { width, height } = canvasSize(this.canvas, ctx);
    const { x, y, cell } = this.layout(world);
    const firstCol = Math.max(0, Math.floor(-x / cell));
    const lastCol = Math.min(world.width, Math.ceil((width - x) / cell));
    const firstRow = Math.max(0, Math.floor(-y / cell));
    const lastRow = Math.min(world.height, Math.ceil((height - y) / cell));
    ctx.fillStyle = colors.margin;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = colors.field;
    ctx.fillRect(x, y, world.width * cell, world.height * cell);
    if (cell >= 4) {
      ctx.beginPath();
      ctx.lineWidth = .6;
      ctx.strokeStyle = colors.grid;
      for (let col = firstCol; col <= lastCol; col++) {
        ctx.moveTo(x + col * cell, y);
        ctx.lineTo(x + col * cell, y + world.height * cell);
      }
      for (let row = firstRow; row <= lastRow; row++) {
        ctx.moveTo(x, y + row * cell);
        ctx.lineTo(x + world.width * cell, y + row * cell);
      }
      ctx.stroke();
    }
    const gap = cell >= 5 ? Math.min(1, cell * .11) : 0;
    ctx.fillStyle = colors.live;
    for (let row = firstRow; row < lastRow; row++) {
      for (let col = firstCol; col < lastCol; col++) {
        if (world.cells[row * world.width + col]) {
          ctx.fillRect(x + col * cell + gap, y + row * cell + gap, cell - gap * 2, cell - gap * 2);
        }
      }
    }
    if (!cursor) return;
    ctx.strokeStyle = colors.cursor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + cursor.x * cell, y + cursor.y * cell, cell, cell);
    if (!pattern) return;
    ctx.fillStyle = colors.preview;
    for (const [dx, dy] of pattern.live) {
      const col = world.wrap ? (cursor.x + dx) % world.width : cursor.x + dx;
      const row = world.wrap ? (cursor.y + dy) % world.height : cursor.y + dy;
      if (col >= world.width || row >= world.height) continue;
      ctx.fillRect(x + col * cell + gap, y + row * cell + gap, cell - gap * 2, cell - gap * 2);
    }
  }
}

export function plot(canvas, samples) {
  const ctx = canvas.getContext("2d");
  const colors = palette();
  const { width, height } = canvasSize(canvas, ctx);
  const high = Math.max(1, ...samples);
  const left = 39;
  const top = 12;
  const bottom = height - 14;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = colors.label;
  ctx.font = "11px system-ui";
  ctx.fillText(String(high), 0, top + 4);
  ctx.fillText("0", 0, bottom + 4);
  ctx.strokeStyle = colors.grid;
  for (const y of [top, bottom]) {
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(width - 2, y);
    ctx.stroke();
  }
  const points = samples.map((value, i) => [
    left + i * (width - left - 3) / Math.max(1, samples.length - 1),
    bottom - value / high * (bottom - top)
  ]);
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = colors.live;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = colors.live;
  ctx.beginPath();
  ctx.arc(...points.at(-1), 2.5, 0, Math.PI * 2);
  ctx.fill();
}
