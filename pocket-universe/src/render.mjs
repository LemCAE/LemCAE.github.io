export class Camera {
  x = 0;
  y = 0;
  scale = 100;
  width = 1;
  height = 1;

  project(x, y) {
    return {
      x: this.width / 2 + (x - this.x) * this.scale,
      y: this.height / 2 - (y - this.y) * this.scale,
    };
  }

  pan(dx, dy) {
    this.x -= dx / this.scale;
    this.y += dy / this.scale;
  }

  zoom(factor, x, y) {
    const before = this.scale;
    this.scale = Math.max(1e-150, Math.min(1e6, before * factor));
    const change = 1 / before - 1 / this.scale;
    this.x += (x - this.width / 2) * change;
    this.y -= (y - this.height / 2) * change;
  }

  fit(bodies, orbitAspect = 0) {
    if (!bodies.length) {
      this.x = this.y = 0;
      this.scale = 100;
      return;
    }
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    for (const { x, y } of bodies) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
    this.x = left / 2 + right / 2;
    this.y = bottom / 2 + top / 2;
    const halfSpanX = right / 2 - left / 2;
    const halfSpanY = top / 2 - bottom / 2;
    const width = Math.max(1, this.width - 100);
    const height = Math.max(1, this.height - 104);
    this.scale = orbitAspect
      ? Math.min(width / 2.48 / Math.max(0.5, halfSpanX, halfSpanY),
        height / 2.48 / Math.max(0.5 * orbitAspect, halfSpanX * orbitAspect, halfSpanY))
      : Math.min((width / 2) / Math.max(0.05, halfSpanX),
        (height / 2) / Math.max(0.05, halfSpanY), 260);
  }
}

const gridColor = '#1b2632';
const axisColor = '#3a4b5c';
const paper = '#c7d5e1';

function drawGrid(ctx, camera) {
  const { width, height, scale } = camera;
  const target = 64 / scale;
  const power = 10 ** Math.floor(Math.log10(target));
  const ratio = target / power;
  const gap = (ratio >= 5 ? 5 : ratio >= 2 ? 2 : 1) * power;
  const pixels = gap * scale;
  const origin = camera.project(0, 0);
  ctx.strokeStyle = gridColor;
  ctx.beginPath();
  for (let x = origin.x % pixels; x < width; x += pixels) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = origin.y % pixels; y < height; y += pixels) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
  ctx.strokeStyle = axisColor;
  ctx.beginPath();
  if (origin.x >= 0 && origin.x <= width) {
    ctx.moveTo(origin.x, 0);
    ctx.lineTo(origin.x, height);
  }
  if (origin.y >= 0 && origin.y <= height) {
    ctx.moveTo(0, origin.y);
    ctx.lineTo(width, origin.y);
  }
  ctx.stroke();

  ctx.font = '11px Consolas, monospace';
  ctx.fillStyle = paper;
  ctx.fillText('+Y', Math.max(8, Math.min(width - 24, origin.x + 7)), 18);
  ctx.fillText('+X', width - 25, Math.max(18, Math.min(height - 35, origin.y - 8)));
  return gap;
}

function isVisible(point, camera, margin = 0) {
  return point.x >= -margin && point.x <= camera.width + margin
    && point.y >= -margin && point.y <= camera.height + margin;
}

function strokeTrail(ctx, camera, points, endpoint, opacity) {
  ctx.globalAlpha = opacity;
  ctx.beginPath();
  let begin = true;
  for (const { x, y } of points) {
    const point = camera.project(x, y);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      begin = true;
      continue;
    }
    if (begin) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
    begin = false;
  }
  if (!begin && Number.isFinite(endpoint.x) && Number.isFinite(endpoint.y)) {
    ctx.lineTo(endpoint.x, endpoint.y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function arrow(ctx, point, dx, dy, color, limit) {
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < 3) return;
  const ux = dx / length;
  const uy = dy / length;
  const x = point.x + ux * Math.min(limit, length);
  const y = point.y + uy * Math.min(limit, length);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(point.x, point.y);
  ctx.lineTo(x, y);
  ctx.lineTo(x - 7 * ux - 3.5 * uy, y - 7 * uy + 3.5 * ux);
  ctx.moveTo(x, y);
  ctx.lineTo(x - 7 * ux + 3.5 * uy, y - 7 * uy - 3.5 * ux);
  ctx.stroke();
}

export class Renderer {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = camera;
  }

  resize() {
    const { canvas, camera } = this;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return false;
    const dpr = window.devicePixelRatio || 1;
    const bufferWidth = Math.round(width * dpr);
    const bufferHeight = Math.round(height * dpr);
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      canvas.width = bufferWidth;
      canvas.height = bufferHeight;
    }
    const changed = camera.width !== width || camera.height !== height;
    camera.width = width;
    camera.height = height;
    this.ctx.setTransform(bufferWidth / width, 0, 0, bufferHeight / height, 0, 0);
    return changed;
  }

  draw(state, trails, options) {
    const { camera, ctx } = this;
    ctx.clearRect(0, 0, camera.width, camera.height);
    ctx.lineWidth = 1;
    const gap = drawGrid(ctx, camera);
    if (options.trails) {
      for (const body of state.bodies) {
        ctx.strokeStyle = body.color;
        ctx.lineWidth = 1.35;
        const point = camera.project(body.x, body.y);
        strokeTrail(ctx, camera, trails.recent(body.id, options.trailLength), point, 0.4);
        strokeTrail(ctx, camera, trails.recent(body.id, Math.ceil(options.trailLength / 8)), point, 0.82);
      }
    }
    if (options.com && state.readings.cx !== null) {
      const { x, y } = camera.project(state.readings.cx, state.readings.cy);
      if (isVisible({ x, y }, camera, 12)) {
        ctx.strokeStyle = paper;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 8, y);
        ctx.lineTo(x + 8, y);
        ctx.moveTo(x, y - 8);
        ctx.lineTo(x, y + 8);
        ctx.stroke();
        ctx.fillStyle = paper;
        ctx.font = '11px Consolas, monospace';
        ctx.fillText('CM', x + 11, y + 13);
      }
    }
    state.bodies.forEach((body, index) => {
      const point = camera.project(body.x, body.y);
      if (!isVisible(point, camera, 32)) return;
      const { x, y } = point;
      const limit = Math.min(camera.width, camera.height) * 0.23;
      if (options.velocity) arrow(ctx, point, body.vx * camera.scale * 0.35, -body.vy * camera.scale * 0.35, '#84cbf2', limit);
      if (options.acceleration) {
        const a = state.acceleration[index];
        arrow(ctx, point, a.x * camera.scale * 0.2, -a.y * camera.scale * 0.2, '#e393ab', limit);
      }
      ctx.beginPath();
      ctx.arc(x, y, body.radius, 0, Math.PI * 2);
      ctx.fillStyle = body.color;
      ctx.fill();
      if (body.id === options.selected) {
        ctx.beginPath();
        ctx.arc(x, y, body.radius + 5, 0, Math.PI * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = body.color;
        ctx.stroke();
      }
      ctx.font = '12px "Segoe UI", sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090d13';
      ctx.fillStyle = '#eff3f6';
      const labelY = y - body.radius - 8;
      ctx.strokeText(body.name, x + 7, labelY, 146);
      ctx.fillText(body.name, x + 7, labelY, 146);
    });
    return gap;
  }

  pick(bodies, point) {
    return bodies.reduce((nearest, body) => {
      const p = this.camera.project(body.x, body.y);
      const distance = Math.hypot(p.x - point.x, p.y - point.y);
      return distance <= body.radius + 8 && distance < (nearest?.distance ?? Infinity)
        ? { id: body.id, distance } : nearest;
    }, null)?.id;
  }
}

export function bindCamera(canvas, camera, onPick, onMove) {
  const pointers = new Map();
  let dragged = false;
  const position = event => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const point = position(event);
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? camera.height : 1;
    const delta = Math.max(-200, Math.min(200, event.deltaY * units));
    camera.zoom(Math.exp(-delta * 0.002), point.x, point.y);
    onMove();
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) dragged = false;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, position(event));
  });
  canvas.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const point = position(event);
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(point.x - other.x, point.y - other.y);
      if (before >= 1 && after >= 1) {
        camera.pan((point.x - previous.x) / 2, (point.y - previous.y) / 2);
        camera.zoom(after / before, (point.x + other.x) / 2, (point.y + other.y) / 2);
      }
    } else if (dragged || Math.hypot(point.x - previous.x, point.y - previous.y) > 3) {
      camera.pan(point.x - previous.x, point.y - previous.y);
    } else {
      return;
    }
    pointers.set(event.pointerId, point);
    dragged = true;
    onMove();
  });
  canvas.addEventListener('pointerup', event => {
    if (!pointers.has(event.pointerId)) return;
    const shouldPick = !dragged && pointers.size === 1;
    pointers.delete(event.pointerId);
    if (shouldPick) onPick(position(event));
    else dragged = true;
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => pointers.delete(event.pointerId));
  }
}
