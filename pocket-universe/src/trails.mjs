export const MAX_TRAIL_POINTS = 3200;
const SAMPLE_INTERVAL = 0.025;

export class Trails {
  constructor() {
    this.clear();
  }

  clear() {
    this.paths = new Map();
    this.nextSample = 0;
  }

  sample({ bodies, time }) {
    if (time + 1e-9 < this.nextSample) return;
    this.nextSample = (Math.floor((time + 1e-9) / SAMPLE_INTERVAL) + 1) * SAMPLE_INTERVAL;
    for (const { id, x, y } of bodies) {
      if (!this.paths.has(id)) this.paths.set(id, { points: [], next: 0 });
      const path = this.paths.get(id);
      path.points[path.next] = { x, y };
      path.next = (path.next + 1) % MAX_TRAIL_POINTS;
    }
  }

  *recent(id, limit) {
    const path = this.paths.get(id);
    if (!path) return;
    const count = Math.min(limit, path.points.length);
    const start = path.next - count + MAX_TRAIL_POINTS;
    for (let i = 0; i < count; i++) {
      yield path.points[(start + i) % MAX_TRAIL_POINTS];
    }
  }
}
