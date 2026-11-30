import test from "node:test";
import assert from "node:assert/strict";
import { Clock, parseRule, randomSource, World } from "../src/model.mjs";
import { patterns, stamp } from "../src/patterns.mjs";

function seeded(name, x = 8, y = 8) {
  const world = new World(60, 52);
  stamp(world, patterns.find(pattern => pattern.name === name), x, y);
  return world;
}

test("B/S syntax and normalization, including empty sets and B0", () => {
  assert.equal(parseRule(" b330/s322 ").code, "B03/S23");
  assert.equal(parseRule("B/S").table.some(Boolean), false);
  for (const value of ["", "B9/S23", "23/3", "B3 / S2", "B3/S23 extra"]) {
    assert.throws(() => parseRule(value));
  }
  const world = new World(12, 12, parseRule("B0/S"));
  world.step();
  assert.equal(world.population, 144);
  world.step();
  assert.equal(world.population, 0);
});

for (const [name, period] of [["Block", 1], ["Blinker", 2], ["Toad", 2], ["Beacon", 2], ["Pulsar", 3]]) {
  test(`${name} repeats after ${period} generation(s)`, () => {
    const world = seeded(name);
    const initial = world.snapshot();
    for (let i = 1; i <= period; i++) {
      world.step();
      if (i < period) assert.notDeepEqual(world.snapshot(), initial);
    }
    assert.deepEqual(world.snapshot(), initial);
  });
}

test("Glider translates one cell in both axes every four generations", () => {
  const world = seeded("Glider");
  for (let i = 0; i < 4; i++) world.step();
  assert.deepEqual(world.snapshot(), seeded("Glider", 9, 9).snapshot());
});

test("Gun emits a separated glider and keeps evolving", () => {
  const world = seeded("Gosper Glider Gun");
  for (let i = 0; i < 60; i++) world.step();
  assert.equal(world.snapshot().live.filter(i => Math.floor(i / world.width) >= 24).length, 5);
  assert.ok(world.population > 36);
});

test("Seeds cannot keep previous live cells", () => {
  const world = seeded("Blinker");
  const original = world.snapshot().live;
  world.rule = parseRule("B2/S");
  world.step();
  assert.ok(world.population > 0);
  assert.ok(original.every(i => world.cells[i] === 0));
});

test("finite and toroidal grids differ at both edges", () => {
  const world = new World(12, 12);
  for (const [x, y] of [[11, 11], [11, 0], [0, 11]]) world.set(x, y, 1);
  const finite = World.from({ ...world.snapshot(), wrap: false });
  world.step();
  finite.step();
  assert.equal(world.cells[0], 1);
  assert.equal(world.population, 4);
  assert.equal(finite.population, 0);
});

test("seeded random sequences and JSON checkpoints reproduce state", () => {
  const samples = seed => Array.from({ length: 50 }, randomSource(seed));
  assert.deepEqual(samples("花园"), samples("花园"));
  assert.notDeepEqual(samples("花园"), samples("garden"));
  const world = seeded("Glider");
  assert.deepEqual(World.from(JSON.parse(JSON.stringify(world.snapshot()))).snapshot(), world.snapshot());
  assert.throws(() => World.from({ ...world.snapshot(), live: [-1] }));
});

test("fixed-time accumulator counts equally at 30, 60 and 144 Hz and resumes without backlog", () => {
  for (const hz of [30, 60, 144]) {
    const clock = new Clock();
    let steps = 0;
    for (let i = 0; i <= hz * 3; i++) clock.tick(i * 1000 / hz, 37, () => steps++);
    assert.equal(steps, 111);
    clock.pause();
    clock.tick(15_000, 37, () => steps++);
    assert.equal(steps, 111);
    assert.equal(clock.elapsed, 3000);
    clock.reset();
    assert.equal(clock.elapsed, 0);
  }
});

test("maximum grid reuses two buffers for thousands of generations", () => {
  const world = new World(240, 240, parseRule("B0/S"));
  const buffers = new Set([world.cells, world.next]);
  for (let i = 0; i < 2200; i++) {
    world.step();
    assert.ok(buffers.has(world.cells) && buffers.has(world.next));
    assert.equal(world.population, i % 2 ? 0 : 57_600);
  }
});
