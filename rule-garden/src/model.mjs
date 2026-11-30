export const rules = [
  ["Conway’s Life", "B3/S23", "经典生命游戏。可观察静物、振荡器和移动的滑翔机。"],
  ["HighLife", "B36/S23", "增加六邻居诞生条件，特定结构能周期性复制。"],
  ["Seeds", "B2/S", "活细胞每代全部死亡，成对的邻居会播下新细胞。"],
  ["Day & Night", "B3678/S34678", "交换生死状态后仍遵循同一规则，明暗区域都能形成结构。"],
  ["Maze", "B3/S12345", "较宽的存活条件容易保留相连的格壁，长成迷宫。"]
];

export function parseRule(input) {
  const match = /^B([0-8]*)\/S([0-8]*)$/i.exec(String(input).trim());
  if (!match) throw new Error("请输入 B…/S… 格式，只使用 0–8，例如 B3/S23。B 或 S 后可留空。");
  const [birth, survival] = match.slice(1).map(part => [...new Set(part)].sort());
  const table = new Uint8Array(18);
  for (const n of birth) table[Number(n)] = 1;
  for (const n of survival) table[9 + Number(n)] = 1;
  return { code: `B${birth.join("")}/S${survival.join("")}`, table };
}

export function validSize(n) {
  return Number.isInteger(n) && n >= 12 && n <= 240;
}

export class World {
  constructor(width, height, rule = parseRule("B3/S23"), wrap = true) {
    if (!validSize(width) || !validSize(height)) throw new RangeError("网格宽高必须为 12–240 的整数。");
    Object.assign(this, { width, height, rule, wrap, generation: 0, population: 0 });
    this.cells = new Uint8Array(width * height);
    this.next = new Uint8Array(this.cells.length);
  }

  set(x, y, value) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = y * this.width + x;
    this.population += value - this.cells[i];
    this.cells[i] = value;
  }

  step() {
    const { width, height, cells, next, wrap, rule } = this;
    let population = 0;
    for (let y = 0; y < height; y++) {
      const above = y ? (y - 1) * width : wrap ? (height - 1) * width : -1;
      const below = y + 1 < height ? (y + 1) * width : wrap ? 0 : -1;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const left = x ? x - 1 : wrap ? width - 1 : -1;
        const right = x + 1 < width ? x + 1 : wrap ? 0 : -1;
        let count = 0;
        if (left >= 0) count += cells[row + left];
        if (right >= 0) count += cells[row + right];
        if (above >= 0) count += cells[above + x] + (left >= 0 ? cells[above + left] : 0) + (right >= 0 ? cells[above + right] : 0);
        if (below >= 0) count += cells[below + x] + (left >= 0 ? cells[below + left] : 0) + (right >= 0 ? cells[below + right] : 0);
        const i = row + x;
        next[i] = rule.table[cells[i] * 9 + count];
        population += next[i];
      }
    }
    this.cells = next;
    this.next = cells;
    this.population = population;
    this.generation++;
  }

  snapshot() {
    const live = [];
    this.cells.forEach((value, index) => { if (value) live.push(index); });
    return { version: 1, width: this.width, height: this.height, rule: this.rule.code, wrap: this.wrap, live };
  }

  static from(data) {
    if (!data || data.version !== 1 || typeof data.wrap !== "boolean" || typeof data.rule !== "string" || !Array.isArray(data.live)) {
      throw new Error("需要版本 1 的规则花园图案文件。");
    }
    const world = new World(data.width, data.height, parseRule(data.rule), data.wrap);
    if (data.live.length > world.cells.length || data.live.some(i => !Number.isInteger(i) || i < 0 || i >= world.cells.length)) {
      throw new Error("图案包含超出网格的细胞索引。");
    }
    for (const i of data.live) world.set(i % world.width, Math.floor(i / world.width), 1);
    return world;
  }
}

export function randomSource(seed) {
  let state = 2166136261;
  for (const letter of seed) state = Math.imul(state ^ letter.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ state >>> 15, state | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

export class Clock {
  constructor() { this.reset(); }

  reset() {
    this.previous = null;
    this.pending = 0;
    this.elapsed = 0;
  }

  pause() { this.previous = null; }

  tick(now, rate, step) {
    if (this.previous !== null) {
      const delta = Math.min(now - this.previous, 250);
      this.elapsed += delta;
      this.pending += delta;
      const interval = 1000 / rate;
      while (this.pending + 1e-7 >= interval) {
        this.pending = Math.max(0, this.pending - interval);
        step();
      }
    }
    this.previous = now;
  }
}
