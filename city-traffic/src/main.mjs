import { COLS, ROWS, adjacent, coordinates, edgeId, nodeId, signalPhase } from "./network.mjs";
import { createDistrict, scenarios } from "./scenarios.mjs";
import { FixedClock, Traffic } from "./simulation.mjs";
import { CityView, drawChart } from "./view.mjs";

const $ = id => document.getElementById(id);
const value = id => Number($(id).value);
const canvas = $("map");
const view = new CityView(canvas);
const clock = new FixedClock();
const allNodes = Array.from({ length: COLS * ROWS }, (_, i) => i);
const state = { tool: "road", road: [nodeId(4, 3), nodeId(5, 3)], selected: null, cursor: null };
const editorTitle = { road: "道路编辑", signal: "信号配时", zone: "出行区", pan: "地图视角" };
const phases = { all: "无信号", ns: "当前南北绿", ew: "当前东西绿", hold: "当前全红" };
const formats = {
  rate: n => `${n} 辆/模拟分`,
  intensity: n => `${n.toFixed(2)}×`,
  "max-speed": n => `${n} 格/秒`,
  slowdown: n => `${Math.round(n * 100)}%`
};
let scenario = scenarios.sandbox;
let network;
let sim;
let history;
let running = false;
let frame = 0;
let timer;
let gesture = null;
let result = "";

function announce(message, error = false) {
  const box = $("notice");
  box.textContent = message;
  box.hidden = false;
  box.classList.toggle("error", error);
  clearTimeout(timer);
  timer = setTimeout(() => { box.hidden = true; }, 4500);
}

function render(progress = 1) {
  view.render(sim, { ...state, road: state.tool === "road" ? state.road : null }, progress);
}

function metrics() {
  const stats = sim.stats;
  const mm = String(Math.floor(sim.tick / 60)).padStart(2, "0");
  const ss = String(sim.tick % 60).padStart(2, "0");
  $("time").textContent = `${mm}:${ss}`;
  $("vehicles").textContent = stats.vehicles.toLocaleString();
  $("completed").textContent = stats.completed.toLocaleString();
  $("speed").textContent = `${stats.speed.toFixed(2)} 格/秒`;
  $("trip-time").textContent = `${stats.tripTime.toFixed(1)} 秒`;
  $("queue").textContent = `${stats.queue.toFixed(2)} 辆`;
  $("occupancy").textContent = `${(stats.occupancy * 100).toFixed(1)}%`;
  $("throughput").textContent = `${stats.throughput} 辆`;
  $("waiting").textContent = `${stats.waiting.toFixed(1)} 秒`;
  $("demand-count").textContent = `待发 ${stats.pending} · 无路可达 ${stats.unreachable} · 超出待发容量 ${stats.rejected}`;
  $("objective").textContent = result || (scenario.horizon ? `${stats.completed} / ${scenario.goal} 次 · 剩余 ${scenario.horizon - sim.tick} 秒` : "");
  updatePhase();
  drawChart($("chart"), history);
}

function updatePhase() {
  const node = network.nodes.get(value("signal-node"));
  $("phase").textContent = node ? phases[signalPhase(node.signal, sim?.tick ?? 0)] : "";
}

function nextStep() {
  view.capture(sim);
  sim.step();
  history.push(sim.stats.throughput);
  if (history.length > 180) history.shift();
  if (scenario.horizon && sim.tick === scenario.horizon) {
    const queue = sim.averageRecentQueue();
    const passed = sim.completed >= scenario.goal && (scenario.queueLimit === undefined || queue <= scenario.queueLimit);
    const queueText = scenario.queueLimit === undefined ? "" : ` · 排队 ${queue.toFixed(2)} 辆`;
    result = `${passed ? "挑战达成" : "挑战未达成"} · ${sim.completed} / ${scenario.goal} 次${queueText}`;
    setRunning(false);
    announce(result);
  }
  metrics();
  return !result;
}

function animate(time) {
  clock.advance(time, value("playback"), nextStep);
  render(running ? Math.min(1, clock.remainder * 2) : 1);
  if (running) frame = requestAnimationFrame(animate);
}

function setRunning(on) {
  running = on;
  cancelAnimationFrame(frame);
  clock.suspend();
  $("play").textContent = on ? "暂停" : "开始";
  $("play").disabled = $("step").disabled = Boolean(result);
  if (on) frame = requestAnimationFrame(animate);
}

function reset(config = sim?.config) {
  result = "";
  setRunning(false);
  clock.reset();
  view.previous.clear();
  sim = new Traffic(network, config, scenario.seed);
  history = [0];
  metrics();
  render();
}

function nodeLabel(id, showZone = false) {
  const { x, y } = coordinates(id);
  const name = network.nodes.get(id)?.zone?.name;
  return `${String.fromCharCode(65 + x)}${y + 1}${showZone && name ? ` · ${name}` : ""}`;
}

function options(select, ids, choice, showZone = false) {
  select.replaceChildren(...ids.map(id => new Option(nodeLabel(id, showZone), String(id))));
  if (ids.includes(choice)) select.value = String(choice);
}

function refreshRoad(a, b = null) {
  const neighbors = allNodes.filter(id => adjacent(a, id));
  options($("to"), neighbors, b, true);
  if (!neighbors.includes(b)) b = neighbors[0];
  $("from").value = String(a);
  $("to").value = String(b);
  const forward = network.edges.get(edgeId(a, b));
  const reverse = network.edges.get(edgeId(b, a));
  const edge = forward ?? reverse;
  $("direction").value = forward && reverse || !edge ? "both" : forward ? "forward" : "reverse";
  $("cells").value = edge?.cells ?? 12;
  $("limit").value = edge?.limit ?? 4;
  $("road-remove").disabled = !edge;
  $("road-apply").textContent = edge ? "更新道路" : "铺设道路";
  $("editor-hint").textContent = edge ? "可修改这段道路的方向、长度和限速。修改道路会从第 0 秒重新模拟。" :
    "先选择起点，再选相邻终点。应用后会从第 0 秒重新模拟。";
}

function refreshSignal() {
  const node = network.nodes.get(value("signal-node"));
  const signal = node?.signal;
  $("signal-enabled").checked = Boolean(signal);
  $("signal-enabled").disabled = !node;
  $("timing").disabled = !signal;
  $("signal-form").querySelector("button").disabled = !node;
  $("ns").value = signal?.ns ?? 8;
  $("ew").value = signal?.ew ?? 12;
  $("cycle").value = value("ns") + value("ew") + 2;
  $("offset").value = signal?.offset ?? 0;
  updatePhase();
}

function refreshZone() {
  const node = network.nodes.get(value("zone-node"));
  const editable = Boolean(node) && !scenario.horizon;
  $("zone-name").value = node?.zone?.name ?? "";
  $("zone-weight").value = node?.zone?.weight ?? 3;
  $("zone-name").disabled = $("zone-weight").disabled = !editable;
  $("zone-form").querySelector("button").disabled = !editable;
  $("zone-remove").disabled = !editable || !node.zone;
}

function selectTool(tool) {
  state.tool = tool;
  state.selected = null;
  state.cursor = null;
  canvas.dataset.tool = tool;
  for (const button of $("tools").children) button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
  for (const id of ["road", "signal", "zone"]) $(`${id}-form`).hidden = id !== tool;
  $("editor-title").textContent = editorTitle[tool];
  if (tool === "road") refreshRoad(value("from"), value("to"));
  if (tool === "signal") {
    state.selected = value("signal-node");
    $("editor-hint").textContent = "选择路口并修改配时。应用后立即按当前模拟秒重新计算相位。";
  }
  if (tool === "zone") {
    state.selected = value("zone-node");
    $("editor-hint").textContent = scenario.horizon ? "挑战固定出行区与需求。可在沙盒中修改。" : "选择节点以配置出行区。权重越高，选为起点或终点的机会越大。";
  }
  if (tool === "pan") $("editor-hint").textContent = "拖动地图平移。使用滚轮或画布上方按钮缩放。";
  render();
}

function selectNode(id) {
  if (state.tool === "road") {
    const [from, to] = state.road;
    state.road = to === undefined && adjacent(from, id) ? [from, id] : [id];
    refreshRoad(state.road[0], state.road[1]);
    if (state.road.length === 1) $("editor-hint").textContent = `已选 ${nodeLabel(id)}，再选一个相邻节点。`;
  } else {
    if (!network.nodes.has(id)) {
      announce("请先用道路连接这个格点。", true);
      return;
    }
    state.selected = id;
    if (state.tool === "signal") {
      $("signal-node").value = String(id);
      refreshSignal();
    } else {
      $("zone-node").value = String(id);
      refreshZone();
    }
  }
  render();
}

function selectRoad(ends) {
  state.road = ends;
  refreshRoad(...ends);
  render();
}

function updateNodeOptions() {
  const ids = [...network.nodes.keys()].sort((a, b) => a - b);
  options($("from"), allNodes, state.road[0], true);
  refreshRoad(state.road[0], state.road[1]);
  options($("signal-node"), ids, value("signal-node") || nodeId(3, 3), true);
  options($("zone-node"), ids, value("zone-node") || nodeId(2, 3), true);
  refreshSignal();
  refreshZone();
}

function loadScene(key) {
  scenario = scenarios[key];
  network = createDistrict(key);
  state.road = [nodeId(4, 3), nodeId(5, 3)];
  view.fit();
  $("brief").textContent = scenario.notes;
  $("demand-hint").textContent = scenario.horizon ? "挑战使用固定需求和种子，可编辑道路和信号。切换到沙盒可调整需求。" :
    "车辆按区域权重选择起点和终点。至少需要两个出行区。";
  $("demand-settings").disabled = Boolean(scenario.horizon);
  updateNodeOptions();
  reset({ rate: scenario.rate, intensity: scenario.intensity, maxSpeed: 5, slowdown: scenario.slowdown });
  const { rate, intensity, maxSpeed, slowdown } = sim.config;
  for (const [id, amount] of Object.entries({ rate, intensity, "max-speed": maxSpeed, slowdown })) {
    $(id).value = amount;
    $(`${id}-label`).textContent = formats[id](amount);
  }
  selectTool("road");
}

for (const [key, item] of Object.entries(scenarios)) $("scenario").add(new Option(item.name, key));
$("scenario").onchange = event => loadScene(event.target.value);
$("play").onclick = () => {
  setRunning(!running);
  if (!running) render();
};
$("step").onclick = () => { setRunning(false); nextStep(); render(); };
$("reset").onclick = () => { reset(); announce("已回到第 0 秒，保留当前道路和配时。"); };
$("zoom-in").onclick = () => { view.scale(1.32); render(); };
$("zoom-out").onclick = () => { view.scale(1 / 1.32); render(); };
$("fit").onclick = () => { view.fit(); render(); };
for (const button of $("tools").children) button.onclick = () => selectTool(button.dataset.tool);

$("from").onchange = () => selectRoad([value("from"), allNodes.find(id => adjacent(value("from"), id))]);
$("to").onchange = () => selectRoad([value("from"), value("to")]);
$("road-form").onsubmit = event => {
  event.preventDefault();
  const a = value("from");
  const b = value("to");
  network.addRoad(a, b, { cells: value("cells"), limit: value("limit"), direction: $("direction").value });
  reset();
  selectRoad([a, b]);
  updateNodeOptions();
  announce(`道路 ${nodeLabel(a)}–${nodeLabel(b)} 已应用。模拟回到第 0 秒。`);
};
$("road-remove").onclick = () => {
  const ends = [value("from"), value("to")];
  network.removeRoad(...ends);
  reset();
  selectRoad(ends);
  announce("道路已删除。模拟回到第 0 秒。");
};

$("signal-node").onchange = () => { state.selected = value("signal-node"); refreshSignal(); view.reveal(state.selected); render(); };
$("signal-enabled").onchange = () => { $("timing").disabled = !$("signal-enabled").checked; };
$("cycle").oninput = () => {
  if (!$("cycle").validity.valid) return;
  const green = value("cycle") - 2;
  const proportion = value("ns") / (value("ns") + value("ew")) || .5;
  const ns = Math.max(1, green - 120, Math.min(120, green - 1, Math.round(green * proportion)));
  $("ns").value = ns;
  $("ew").value = green - ns;
};
function syncCycle() {
  const duration = value("ns") + value("ew") + 2;
  $("cycle").value = duration;
}
$("ns").oninput = $("ew").oninput = syncCycle;
$("signal-form").onsubmit = event => {
  event.preventDefault();
  const signal = $("signal-enabled").checked ? { ns: value("ns"), ew: value("ew"), offset: value("offset"), buffer: 1 } : null;
  network.setSignal(value("signal-node"), signal);
  refreshSignal();
  render();
  announce(signal ? "已应用信号配时。" : "已关闭此路口的信号灯。");
};

function editZone(zone) {
  const id = value("zone-node");
  network.nodes.get(id).zone = zone;
  sim.zones = [...network.nodes.values()].filter(node => node.zone);
  const tool = state.tool;
  updateNodeOptions();
  selectTool(tool);
  announce(zone ? "已更新出行区，新需求使用当前权重。" : "已移除此出行区。");
}
$("zone-node").onchange = () => { state.selected = value("zone-node"); refreshZone(); view.reveal(state.selected); render(); };
$("zone-form").onsubmit = event => {
  event.preventDefault();
  if (scenario.horizon) return;
  const name = $("zone-name").value.trim();
  if (!name) { announce("请输入出行区名称。", true); return; }
  editZone({ name, weight: value("zone-weight") });
};
$("zone-remove").onclick = () => { if (!scenario.horizon) editZone(null); };
for (const [id, format] of Object.entries(formats)) {
  $(id).oninput = () => {
    const amount = value(id);
    $(`${id}-label`).textContent = format(amount);
    if (id === "max-speed") sim.setMaxSpeed(amount);
    else sim.config[id] = amount;
  };
}

canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0 || gesture) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", event => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (state.tool === "pan") {
    view.pan(dx, dy);
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    render();
  } else if (Math.hypot(dx, dy) > 8) gesture.moved = true;
});
canvas.addEventListener("pointerup", event => {
  if (gesture?.id !== event.pointerId) return;
  if (!gesture.moved && state.tool !== "pan") {
    const hit = view.hit(event, network, state.tool === "road");
    if (hit?.node !== undefined) selectNode(hit.node);
    else if (hit?.road) selectRoad(hit.road);
  }
  gesture = null;
});
for (const eventType of ["pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(eventType, event => { if (gesture?.id === event.pointerId) gesture = null; });
}
canvas.addEventListener("wheel", event => {
  event.preventDefault();
  const bounds = canvas.getBoundingClientRect();
  view.scale(event.deltaY < 0 ? 1.13 : 1 / 1.13, event.clientX - bounds.left, event.clientY - bounds.top);
  render();
}, { passive: false });
canvas.addEventListener("keydown", event => {
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (!Object.hasOwn(directions, event.key) && event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  const current = state.cursor ?? state.selected ?? state.road[0];
  if (event.key === "Enter" || event.key === " ") {
    if (state.tool !== "pan") selectNode(current);
    return;
  }
  const [dx, dy] = directions[event.key];
  if (state.tool === "pan") view.pan(dx * 28, dy * 28);
  else {
    const { x, y } = coordinates(current);
    state.cursor = nodeId(Math.max(0, Math.min(COLS - 1, x + dx)), Math.max(0, Math.min(ROWS - 1, y + dy)));
    view.reveal(state.cursor);
  }
  render();
});
canvas.addEventListener("blur", () => { state.cursor = null; render(); });
document.addEventListener("visibilitychange", () => clock.suspend());
loadScene("sandbox");
document.addEventListener("lemcae-theme-change", () => {
  if (!running) render();
  drawChart($("chart"), history);
});
const observer = new ResizeObserver(() => { render(); drawChart($("chart"), history); });
observer.observe(canvas);
observer.observe($("chart"));
