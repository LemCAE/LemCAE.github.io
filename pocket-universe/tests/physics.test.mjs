import test from 'node:test';
import assert from 'node:assert/strict';
import { accelerations, createState, energyError, verlet } from '../src/physics.mjs';
import { presets } from '../src/presets.mjs';
import { Simulation } from '../src/simulation.mjs';

const close = (actual, expected, tolerance) => assert.ok(
  Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected} by more than ${tolerance}`,
);
const stateFor = key => createState(presets[key].bodies, 1);

test('one body has no self-gravity and follows inertial motion', () => {
  const [body] = presets.binary.bodies;
  const state = createState([body], 1);
  assert.deepEqual(state.acceleration, [{ x: 0, y: 0 }]);
  close(verlet(state, 0.1).bodies[0].y, body.vy * 0.1, 1e-15);
});

test('pair forces are equal and opposite and use inverse-square gravity', () => {
  const a = { ...presets.binary.bodies[0], mass: 2, x: 0, y: 0 };
  const b = { ...presets.binary.bodies[1], mass: 3, x: 3, y: 4 };
  const [first, second] = accelerations([a, b], 2);
  close(first.x * a.mass, -second.x * b.mass, 1e-15);
  close(first.y * a.mass, -second.y * b.mass, 1e-15);
  close(Math.hypot(first.x, first.y) * a.mass, 12 / 25, 1e-15);
});

test('binary momentum, center of mass and long-run energy', t => {
  let state = stateFor('binary');
  const baseline = state.readings;
  assert.deepEqual([baseline.px, baseline.py, baseline.cx, baseline.cy], [0, 0, 0, 0]);
  close(baseline.energy, -0.5, 1e-15);
  close(baseline.angular, Math.sqrt(0.5), 1e-15);
  let maxEnergy = 0;
  for (let i = 0; i < 100000; i++) {
    state = verlet(state, presets.binary.dt);
    maxEnergy = Math.max(maxEnergy, Math.abs(energyError(state.readings, baseline).relative));
    close(state.readings.cx, 0, 1e-12);
    close(state.readings.cy, 0, 1e-12);
  }
  assert.ok(maxEnergy < 1e-9);
  t.diagnostic(`max |ΔE/|E₀|| after 100,000 steps: ${maxEnergy}`);
});

test('planetary initial conditions are barycentric and the star moves', () => {
  let state = stateFor('planetary');
  const [star, planet] = state.bodies;
  close(planet.x - star.x, 5, 1e-15);
  close(state.readings.py, 0, 1e-16);
  close(state.readings.cx, 0, 1e-16);
  for (let i = 0; i < 1000; i++) state = verlet(state, presets.planetary.dt);
  assert.ok(Math.abs(state.bodies[0].y - star.y) > 0.001);
  close(Math.hypot(state.bodies[1].x - state.bodies[0].x,
    state.bodies[1].y - state.bodies[0].y), 5, 1e-5);
});

test('figure eight traces both lobes and returns to its initial phase', t => {
  const initial = stateFor('figure8');
  let state = initial;
  const dt = presets.figure8.dt;
  let minX = 0;
  let maxX = 0;
  let passedCenter = false;
  // The reference period is approximately 6.3259 simulation units.
  for (let i = 1; i <= 6326; i++) {
    state = verlet(state, dt);
    const { x, y } = state.bodies[0];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    if (i > 100 && i < 6200 && Math.hypot(x, y) < 0.003) passedCenter = true;
  }
  assert.ok(minX < -0.95 && maxX > 0.95 && passedCenter);
  const maxReturn = Math.max(...state.bodies.map((body, i) => Math.hypot(
    body.x - initial.bodies[i].x, body.y - initial.bodies[i].y,
  )));
  assert.ok(maxReturn < 0.001);
  for (let i = 0; i < 3; i++) {
    close(state.bodies[i].vx, initial.bodies[i].vx, 0.001);
    close(state.bodies[i].vy, initial.bodies[i].vy, 0.001);
  }
  t.diagnostic(`maximum return distance at t = 6.326: ${maxReturn}`);
});

test('render frequencies deliver identical fixed steps and ignore background gaps', () => {
  function run(fps) {
    const sim = new Simulation();
    const dt = presets.binary.dt;
    sim.reset(presets.binary.bodies, 1);
    sim.play();
    for (let i = 0; i <= fps; i++) sim.frame(i * 1000 / fps, 2, dt, () => {});
    close(sim.state.time, 2, 1e-10);
    const state = sim.state;
    sim.frame(10000, 2, dt, () => assert.fail('background jump'));
    assert.equal(sim.state, state);
    sim.pause();
    sim.frame(10020, 2, dt, () => assert.fail('stepped while paused'));
    assert.equal(sim.state, state);
    sim.reset(presets.binary.bodies, 1);
    assert.deepEqual(sim.state, stateFor('binary'));
    return state;
  }
  assert.deepEqual(run(30), run(144));
});

test('near-zero baseline uses absolute difference; invalid steps retain last valid state', () => {
  assert.deepEqual(energyError({ energy: 0.02 }, { energy: 0, kinetic: 1, potential: -1 }),
    { relative: null, difference: 0.02 });
  const sim = new Simulation();
  const [a, b] = presets.binary.bodies;
  sim.reset([{ ...a, vx: 10, vy: 0 }, { ...b, vx: -10, vy: 0 }], 1);
  const current = sim.state;
  assert.throws(() => sim.step(0.1), /过近/);
  assert.throws(() => sim.step(Infinity), /数值范围/);
  assert.throws(() => sim.step(Number.MAX_VALUE), /数值范围/);
  assert.equal(sim.state, current);
  assert.throws(() => sim.reset([a, { ...b, x: a.x }], 1), /过近/);
  assert.equal(sim.state, current);
});
