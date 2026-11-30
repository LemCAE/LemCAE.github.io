import { energyError } from './physics.mjs';
import { presets } from './presets.mjs';
import { Simulation } from './simulation.mjs';
import { Camera, Renderer, bindCamera } from './render.mjs';
import { Trails } from './trails.mjs';

const byId = id => document.getElementById(id);
const elements = Object.fromEntries([
  'acceleration', 'add', 'angular', 'barycenter', 'body-list', 'center', 'clear', 'com', 'count',
  'dt', 'editor', 'energy', 'energy-error', 'error-label', 'fit', 'gravity', 'initial-energy',
  'mode', 'momentum', 'no-selection', 'notice', 'play', 'preset', 'remove', 'reset', 'scale',
  'scene-description', 'scene-name', 'settings', 'settings-dialog', 'space', 'speed', 'step',
  'time', 'trail-length', 'trail-value', 'trails', 'units', 'velocity',
].map(id => [id, byId(id)]));

const sim = new Simulation();
const camera = new Camera();
const renderer = new Renderer(elements.space, camera);
const trails = new Trails();
const visualOptions = { trails: true, com: true, velocity: false, acceleration: false, trailLength: 400 };
const fields = Object.fromEntries([...elements.editor.querySelectorAll('input')].map(field => [field.name, field]));
const physicalFields = new Set(['mass', 'x', 'y', 'vx', 'vy']);

let draft = [];
let selected = null;
let nextId = 1;
let presetKey;
let dirty = false;
let fault = '';
let orbitFit = 1;
let autoFit = true;
let dt = 0.002;
let speed = 1;
let redraw = true;
let lastTelemetry = -Infinity;

function format(value) {
  if (value === null) return '—';
  if (value === 0) return '0';
  const magnitude = Math.abs(value);
  return magnitude < 0.001 || magnitude >= 10000 ? value.toExponential(3) : Number(value.toPrecision(6)).toString();
}

function pair(x, y) {
  return x === null ? '—' : `(${format(x)}, ${format(y)})`;
}

function syncTelemetry() {
  const { state, baseline } = sim;
  const { readings } = state;
  const { relative, difference } = energyError(readings, baseline);
  elements.energy.textContent = format(readings.energy);
  elements['initial-energy'].textContent = format(baseline.energy);
  elements['error-label'].textContent = relative === null ? '绝对能量差 ΔE' : '相对能量误差 ΔE / |E₀|';
  elements['energy-error'].textContent = format(relative ?? difference);
  elements.momentum.textContent = pair(readings.px, readings.py);
  elements.angular.textContent = format(readings.angular);
  elements.barycenter.textContent = pair(readings.cx, readings.cy);
  elements.time.textContent = `t = ${state.time.toFixed(4)}`;
  elements.units.textContent = `归一化模拟单位 · 当前 G = ${format(state.gravity)}`;
}

function syncControls() {
  const timeValid = elements.dt.validity.valid;
  const canRun = !dirty && !fault && timeValid && sim.state.bodies.length > 0;
  const message = fault || (dirty ? '初始条件已修改。重置后使用新参数开始模拟。'
    : !timeValid ? '请输入 0.0001 至 0.1 之间的时间步长。' : '');
  elements.notice.hidden = !message;
  elements.notice.textContent = message;
  elements.play.disabled = !canRun;
  elements.step.disabled = !canRun || sim.playing;
  elements.center.disabled = sim.state.readings.cx === null;
  elements.play.textContent = sim.playing ? 'Ⅱ 暂停' : '▶ 播放';
  elements.mode.dataset.mode = message ? 'attention' : sim.playing ? 'playing' : 'paused';
  elements.mode.textContent = fault || !timeValid ? '请检查参数'
    : dirty ? '待重置' : sim.playing ? '运行中' : '已暂停';
}

function bodyName(body) {
  return body.name.trim() || `天体 ${body.id}`;
}

function syncBodies() {
  elements.count.textContent = draft.length;
  const focusedId = document.activeElement?.dataset.bodyId;
  elements['body-list'].replaceChildren(...draft.map(body => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'body-item';
    button.dataset.bodyId = body.id;
    button.setAttribute('aria-pressed', body.id === selected);
    button.style.setProperty('--body-color', body.color);
    const dot = document.createElement('i');
    const name = document.createElement('strong');
    name.textContent = bodyName(body);
    const mass = document.createElement('small');
    mass.textContent = `m = ${Number.isFinite(body.mass) && body.mass > 0 ? format(body.mass) : '—'}`;
    button.append(dot, name, mass);
    return button;
  }));
  if (focusedId) elements['body-list'].querySelector(`[data-body-id="${focusedId}"]`)?.focus();
}

function syncEditor() {
  const body = draft.find(item => item.id === selected);
  elements.editor.hidden = !body;
  elements['no-selection'].hidden = Boolean(body);
  if (!body) return;
  for (const [key, field] of Object.entries(fields)) {
    field.value = Number.isNaN(body[key]) ? '' : body[key];
    field.setAttribute('aria-invalid', !field.validity.valid || (key === 'mass' && body.mass <= 0));
  }
}

function selectBody(id) {
  if (!draft.some(body => body.id === id)) return;
  selected = id;
  syncBodies();
  syncEditor();
  redraw = true;
}

function syncScene() {
  elements.preset.value = presetKey;
  elements['scene-name'].textContent = presets[presetKey]?.name ?? '自定义初始条件';
  elements['scene-description'].textContent = presets[presetKey]?.subtitle ?? '从当前设定的初始位置和速度出发。';
}

function markDirty() {
  sim.pause();
  dirty = true;
  fault = '';
  presetKey = 'custom';
  syncScene();
  syncControls();
  syncTelemetry();
}

function reset() {
  try {
    sim.reset(draft.map(body => ({ ...body, name: bodyName(body) })), elements.gravity.valueAsNumber);
    dirty = false;
    fault = '';
    trails.clear();
    if (visualOptions.trails) trails.sample(sim.state);
    autoFit = true;
    orbitFit = presetKey === 'figure8' ? 0.55 : 1;
    camera.fit(sim.state.bodies, orbitFit);
    redraw = true;
  } catch (error) {
    fault = error.message;
  }
  syncControls();
  syncTelemetry();
}

function loadPreset(key) {
  const preset = presets[key];
  presetKey = key;
  draft = preset.bodies.map(body => ({ ...body }));
  nextId = draft.length + 1;
  selected = draft[0].id;
  elements.dt.value = dt = preset.dt;
  elements.dt.setAttribute('aria-invalid', 'false');
  elements.gravity.value = 1;
  elements.gravity.setAttribute('aria-invalid', 'false');
  syncScene();
  syncBodies();
  syncEditor();
  reset();
}

function stepFailed(error) {
  sim.pause();
  fault = error.message;
  syncControls();
  syncTelemetry();
  redraw = true;
}

function sample(state) {
  if (visualOptions.trails) trails.sample(state);
  redraw = true;
}

elements.preset.addEventListener('change', () => loadPreset(elements.preset.value));
elements.reset.addEventListener('click', reset);
elements.play.addEventListener('click', () => {
  if (sim.playing) {
    sim.pause();
    syncTelemetry();
  } else {
    sim.play();
  }
  syncControls();
});
elements.step.addEventListener('click', () => {
  try {
    sim.step(dt);
    sample(sim.state);
    syncTelemetry();
  } catch (error) {
    stepFailed(error);
  }
});
elements.speed.addEventListener('change', () => {
  speed = Number(elements.speed.value);
  if (sim.playing) sim.play();
});
elements.dt.addEventListener('input', () => {
  const valid = elements.dt.validity.valid;
  elements.dt.setAttribute('aria-invalid', !valid);
  if (valid) {
    dt = elements.dt.valueAsNumber;
    // A smaller step can let the user continue from the last valid state.
    if (!dirty) fault = '';
    if (sim.playing) sim.play();
  } else {
    sim.pause();
    syncTelemetry();
  }
  syncControls();
});
elements.gravity.addEventListener('input', () => {
  elements.gravity.setAttribute('aria-invalid', !(elements.gravity.valueAsNumber > 0));
  markDirty();
});
document.addEventListener('visibilitychange', () => {
  if (sim.playing) sim.play();
});

elements['body-list'].addEventListener('click', event => {
  const button = event.target.closest('[data-body-id]');
  if (button) selectBody(Number(button.dataset.bodyId));
});
elements.add.addEventListener('click', () => {
  const id = nextId++;
  let x = 1;
  // Choose an unoccupied starting point without making assumptions about the other masses.
  while (draft.some(body => Math.hypot(body.x - x, body.y) < 0.25)) x++;
  draft.push({ id, name: `天体 ${id}`, mass: 0.1, x, y: 0, vx: 0, vy: 0, color: '#a9dcc4', radius: 6 });
  markDirty();
  selectBody(id);
  setPanel(document.querySelector('.inspector .panel-toggle'), true);
  fields.name.focus();
});
elements.remove.addEventListener('click', () => {
  const index = draft.findIndex(body => body.id === selected);
  draft.splice(index, 1);
  selected = (draft[index] ?? draft.at(-1))?.id ?? null;
  markDirty();
  syncBodies();
  syncEditor();
  redraw = true;
});
elements.editor.addEventListener('submit', event => event.preventDefault());
elements.editor.addEventListener('input', event => {
  const field = event.target;
  const { name } = field;
  const body = draft.find(item => item.id === selected);
  if (!body || !Object.hasOwn(fields, name)) return;
  const value = field.type === 'number' ? field.valueAsNumber : field.value;
  const valid = field.validity.valid && (name !== 'mass' || value > 0);
  field.setAttribute('aria-invalid', !valid);
  if (physicalFields.has(name)) {
    body[name] = value;
    markDirty();
  } else if (valid || name === 'name') {
    body[name] = value;
    const live = sim.state.bodies.find(item => item.id === selected);
    if (live) live[name] = name === 'name' ? bodyName(body) : value;
    redraw = true;
  }
  if (['name', 'mass', 'color'].includes(name)) syncBodies();
});
elements.editor.addEventListener('focusout', event => {
  // Restore the applied visual radius if the radius input was left incomplete.
  if (event.target === fields.radius && !fields.radius.validity.valid) {
    fields.radius.value = draft.find(body => body.id === selected)?.radius ?? '';
    fields.radius.setAttribute('aria-invalid', 'false');
  }
});

function moved() {
  autoFit = false;
  redraw = true;
}

bindCamera(elements.space, camera, point => {
  selectBody(renderer.pick(sim.state.bodies, point));
}, moved);
elements.fit.addEventListener('click', () => {
  orbitFit = 0;
  autoFit = true;
  camera.fit(sim.state.bodies);
  redraw = true;
});
elements.center.addEventListener('click', () => {
  camera.x = sim.state.readings.cx;
  camera.y = sim.state.readings.cy;
  moved();
});
elements.clear.addEventListener('click', () => {
  trails.clear();
  if (visualOptions.trails) trails.sample(sim.state);
  redraw = true;
});

function setPanel(toggle, open) {
  toggle.closest('.panel').classList.toggle('expanded', open);
  toggle.setAttribute('aria-expanded', open);
  toggle.textContent = open ? '收起' : '展开';
}

for (const toggle of document.querySelectorAll('.panel-toggle')) {
  toggle.addEventListener('click', () => setPanel(toggle, toggle.getAttribute('aria-expanded') === 'false'));
}
elements.settings.addEventListener('click', () => elements['settings-dialog'].showModal());
for (const name of ['trails', 'com', 'velocity', 'acceleration']) {
  elements[name].addEventListener('change', () => {
    visualOptions[name] = elements[name].checked;
    if (name === 'trails') {
      trails.clear();
      if (visualOptions.trails) trails.sample(sim.state);
    }
    redraw = true;
  });
}
elements['trail-length'].addEventListener('input', () => {
  visualOptions.trailLength = elements['trail-length'].valueAsNumber;
  elements['trail-value'].value = visualOptions.trailLength;
  redraw = true;
});

function resize() {
  const changed = renderer.resize();
  if (changed && autoFit && sim.state) camera.fit(sim.state.bodies, orbitFit);
  redraw = true;
}

function frame(now) {
  try {
    sim.frame(now, speed, dt, sample);
  } catch (error) {
    stepFailed(error);
  }
  if (redraw) {
    const gap = renderer.draw(sim.state, trails, { ...visualOptions, selected });
    elements.scale.textContent = `网格间距 ${format(gap)}`;
    redraw = false;
  }
  if (sim.playing && now - lastTelemetry >= 100) {
    lastTelemetry = now;
    syncTelemetry();
  }
  requestAnimationFrame(frame);
}

resize();
loadPreset('binary');
new ResizeObserver(resize).observe(elements.space);
window.addEventListener('resize', resize);
requestAnimationFrame(frame);
