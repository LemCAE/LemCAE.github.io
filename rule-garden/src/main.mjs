import { Clock, parseRule, randomSource, rules, World } from "./model.mjs";
import { patterns, stamp, starter } from "./patterns.mjs";
import { GardenView, plot } from "./view.mjs";

const $ = id => document.getElementById(id);
const canvas = $("field");
const view = new GardenView(canvas);
const clock = new Clock();
const storageKey = "lemcae.rule-garden.pattern.v1";
const historySize = 240;
let world = starter();
let checkpoint = world.snapshot();
let history = [world.population];
let running = false;
let frame = 0;
let noticeTimer;
let tool = "draw";
let pattern = null;
let cursor = null;
let drag = null;

function notice(message, error = false) {
  const box = $("notice");
  box.textContent = message;
  box.hidden = false;
  box.classList.toggle("error", error);
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { box.hidden = true; }, 4500);
}

function selectTool(value, selected = null) {
  tool = value;
  pattern = selected;
  canvas.dataset.tool = tool;
  for (const button of $("tools").children) button.setAttribute("aria-pressed", String(button.dataset.tool === value));
  for (const button of $("patterns").children) button.setAttribute("aria-pressed", String(pattern?.name === button.dataset.pattern));
  renderField();
}

function renderField() {
  view.render(world, cursor, pattern);
}

function updateData() {
  $("generation").textContent = world.generation.toLocaleString();
  $("population").textContent = world.population.toLocaleString();
  $("share").textContent = `${(world.population / world.cells.length * 100).toFixed(1)}%`;
  $("elapsed").textContent = `${(clock.elapsed / 1000).toFixed(1)} s`;
  $("field-size").textContent = `${world.width} × ${world.height}`;
  $("chart-range").textContent = `第 ${world.generation - history.length + 1}–${world.generation} 代`;
  plot($("chart"), history);
}

function evolve() {
  if (!world.generation) checkpoint = world.snapshot();
  world.step();
  history.push(world.population);
  if (history.length > historySize) history.shift();
}

function animate(now) {
  const generation = world.generation;
  clock.tick(now, Number($("speed").value), evolve);
  if (world.generation !== generation) {
    renderField();
    updateData();
  } else {
    $("elapsed").textContent = `${(clock.elapsed / 1000).toFixed(1)} s`;
  }
  frame = requestAnimationFrame(animate);
}

function setRunning(value) {
  running = value;
  cancelAnimationFrame(frame);
  clock.pause();
  $("play").textContent = running ? "暂停" : "开始";
  $("state").textContent = running ? "演化中" : "已暂停";
  $("state").classList.toggle("running", running);
  if (running) frame = requestAnimationFrame(animate);
}

function syncRule() {
  $("rule").value = world.rule.code;
  const preset = rules.find(([, code]) => code === world.rule.code);
  $("preset").value = preset ? world.rule.code : "custom";
  $("rule-description").textContent = preset?.[2] ?? "B 指诞生条件，S 指存活条件。数字表示活邻居的个数。";
  $("boundary").value = world.wrap ? "wrap" : "finite";
}

function install(next, fit = false) {
  setRunning(false);
  world = next;
  checkpoint = next.snapshot();
  history = [next.population];
  clock.reset();
  cursor = null;
  drag = null;
  if (fit) view.fit();
  $("columns").value = next.width;
  $("rows").value = next.height;
  syncRule();
  renderField();
  updateData();
}

function applyRule(value) {
  try {
    world.rule = parseRule(value);
    checkpoint.rule = world.rule.code;
    syncRule();
    notice(`已应用 ${world.rule.code}。`);
  } catch (error) {
    notice(error.message, true);
    $("rule").focus();
  }
}

function line(from, to, value) {
  let { x, y } = from;
  const dx = Math.abs(to.x - x);
  const dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1;
  const sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  while (true) {
    world.set(x, y, value);
    if (x === to.x && y === to.y) break;
    const doubled = error * 2;
    if (doubled >= dy) { error += dy; x += sx; }
    if (doubled <= dx) { error += dx; y += sy; }
  }
}

function afterEdit() {
  history[history.length - 1] = world.population;
  renderField();
  updateData();
}

function place(cell) {
  if (pattern) {
    stamp(world, pattern, cell.x, cell.y);
    afterEdit();
    return;
  }
  const value = tool === "erase" ? 0 : 1 - world.cells[cell.y * world.width + cell.x];
  world.set(cell.x, cell.y, value);
  afterEdit();
  return value;
}

canvas.addEventListener("pointerdown", event => {
  if (drag || event.button !== 0) return;
  const cell = view.locate(event, world);
  if (tool !== "pan" && !cell) return;
  canvas.setPointerCapture(event.pointerId);
  cursor = tool === "pan" ? null : cell;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, cell, value: undefined };
  if (tool !== "pan") drag.value = place(cell);
});

canvas.addEventListener("pointermove", event => {
  if (drag && drag.id !== event.pointerId) return;
  cursor = tool === "pan" ? null : view.locate(event, world);
  if (drag && tool === "pan") {
    view.move(event.clientX - drag.x, event.clientY - drag.y, world);
    drag.x = event.clientX;
    drag.y = event.clientY;
  } else if (drag?.value !== undefined) {
    const cell = view.locate(event, world, true);
    // A draw drag always paints, even when the initial click toggled a live cell.
    const value = tool === "erase" ? 0 : 1;
    if (cell.x !== drag.cell.x || cell.y !== drag.cell.y) {
      line(drag.cell, cell, value);
      drag.cell = cell;
      afterEdit();
      return;
    }
  }
  renderField();
});

for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, event => {
    if (drag?.id === event.pointerId) drag = null;
    if (event.pointerType === "touch") {
      cursor = null;
      renderField();
    }
  });
}
canvas.addEventListener("pointerleave", () => { cursor = null; renderField(); });
canvas.addEventListener("blur", () => { cursor = null; renderField(); });
canvas.addEventListener("wheel", event => {
  event.preventDefault();
  const box = canvas.getBoundingClientRect();
  view.scale(world, event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX - box.left, event.clientY - box.top);
  renderField();
}, { passive: false });
canvas.addEventListener("keydown", event => {
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (!(event.key in directions) && event.key !== " ") return;
  event.preventDefault();
  cursor ??= { x: Math.floor(world.width / 2), y: Math.floor(world.height / 2) };
  if (event.key === " ") {
    if (tool !== "pan") place(cursor);
    return;
  }
  const [dx, dy] = directions[event.key];
  if (tool === "pan") view.move(dx * 25, dy * 25, world);
  else {
    cursor.x = Math.max(0, Math.min(world.width - 1, cursor.x + dx));
    cursor.y = Math.max(0, Math.min(world.height - 1, cursor.y + dy));
    const layout = view.layout(world);
    const x = layout.x + (cursor.x + .5) * layout.cell;
    const y = layout.y + (cursor.y + .5) * layout.cell;
    view.move(Math.max(10, Math.min(layout.width - 10, x)) - x, Math.max(10, Math.min(layout.height - 10, y)) - y, world);
  }
  renderField();
});

for (const button of $("tools").children) button.onclick = () => selectTool(button.dataset.tool);
for (const [name, code] of rules) $("preset").add(new Option(name, code));
$("preset").add(new Option("自定义", "custom"));
$("preset").lastElementChild.disabled = true;
$("preset").onchange = event => applyRule(event.target.value);
$("rule-form").onsubmit = event => { event.preventDefault(); applyRule($("rule").value); };
$("boundary").onchange = event => { checkpoint.wrap = world.wrap = event.target.value === "wrap"; renderField(); };
$("play").onclick = () => setRunning(!running);
$("step").onclick = () => { setRunning(false); evolve(); renderField(); updateData(); };
$("reset").onclick = () => {
  if (world.generation) install(World.from(checkpoint));
  else clock.reset();
  setRunning(false);
  updateData();
  notice("已回到第 0 代。");
};
$("speed").oninput = event => { $("speed-label").value = `${event.target.value} 代/秒`; };
$("density").oninput = event => { $("density-label").value = `${event.target.value}%`; };
$("zoom-in").onclick = () => { view.scale(world, 1.4); renderField(); };
$("zoom-out").onclick = () => { view.scale(world, 1 / 1.4); renderField(); };
$("fit").onclick = () => { view.fit(); renderField(); };
$("clear").onclick = () => install(new World(world.width, world.height, world.rule, world.wrap));
$("size-form").onsubmit = event => {
  event.preventDefault();
  const next = new World($("columns").valueAsNumber, $("rows").valueAsNumber, world.rule, world.wrap);
  const dx = Math.floor((next.width - world.width) / 2);
  const dy = Math.floor((next.height - world.height) / 2);
  for (const i of world.snapshot().live) next.set(i % world.width + dx, Math.floor(i / world.width) + dy, 1);
  install(next, true);
  notice("已从中心调整网格，开始新的第 0 代。");
};
$("random").onclick = () => {
  const next = new World(world.width, world.height, world.rule, world.wrap);
  const random = randomSource($("seed").value);
  const density = Number($("density").value) / 100;
  for (let i = 0; i < next.cells.length; i++) {
    if (random() < density) next.set(i % next.width, Math.floor(i / next.width), 1);
  }
  install(next);
  notice("已按种子和密度生成图案。");
};

for (const item of patterns) {
  const button = document.createElement("button");
  button.dataset.pattern = item.name;
  button.setAttribute("aria-pressed", "false");
  const preview = document.createElement("canvas");
  preview.width = 192;
  preview.height = 58;
  preview.setAttribute("aria-hidden", "true");
  const ctx = preview.getContext("2d");
  const size = Math.min(8, 184 / item.width, 54 / item.height);
  const left = (192 - item.width * size) / 2;
  const top = (58 - item.height * size) / 2;
  ctx.fillStyle = "#305c3f";
  for (const [x, y] of item.live) ctx.fillRect(left + x * size, top + y * size, size - .6, size - .6);
  const name = document.createElement("span");
  name.textContent = item.name;
  const behavior = document.createElement("small");
  behavior.textContent = item.behavior;
  button.append(preview, name, behavior);
  button.onclick = () => {
    if (pattern === item) selectTool("draw");
    else {
      selectTool("stamp", item);
      notice(`点培养皿放置 ${item.name}。`);
    }
  };
  $("patterns").append(button);
}

$("save").onclick = () => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(world.snapshot()));
    notice("已保存当前图案到此浏览器。");
  } catch {
    notice("浏览器无法保存存档，可尝试导出 JSON。", true);
  }
};
$("load").onclick = () => {
  try {
    const data = localStorage.getItem(storageKey);
    if (!data) return notice("此浏览器还没有已保存的图案。", true);
    install(World.from(JSON.parse(data)), true);
    notice("已载入存档，从第 0 代开始。");
  } catch (error) {
    notice(`载入失败。 ${error.message}`, true);
  }
};
$("export").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(world.snapshot())], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "rule-garden.json" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice("已发起 JSON 下载。");
};
$("import").onclick = () => $("file").click();
$("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 500_000) throw new Error("文件超过 500 KB。");
    install(World.from(JSON.parse(await file.text())), true);
    notice("已导入图案，从第 0 代开始。");
  } catch (error) {
    notice(`导入失败。 ${error.message}`, true);
  } finally {
    event.target.value = "";
  }
};
document.addEventListener("visibilitychange", () => { if (document.hidden) clock.pause(); });
const observer = new ResizeObserver(() => { renderField(); plot($("chart"), history); });
observer.observe(canvas);
observer.observe($("chart"));
install(world);
