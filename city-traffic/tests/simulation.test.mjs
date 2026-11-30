import test from "node:test";
import assert from "node:assert/strict";
import { Network, nodeId, edgeId, signalPhase } from "../src/network.mjs";
import { nasch, Traffic, FixedClock } from "../src/simulation.mjs";
import { createDistrict, scenarios } from "../src/scenarios.mjs";

const a = nodeId(1, 2);
const b = nodeId(2, 2);
const c = nodeId(3, 2);
const north = nodeId(2, 1);
const id = (from, to) => edgeId(from, to);
const quiet = { rate: 0, slowdown: 0, maxSpeed: 4 };

test("orthogonal, directional graph retains distinct lanes and handles edits", () => {
  const net = new Network();
  net.addRoad(a, b);
  net.addRoad(b, c, { cells: 7, limit: 2, direction: "reverse" });
  assert.equal(net.edges.size, 3);
  assert.notEqual(net.edges.get(id(a, b)), net.edges.get(id(b, a)));
  assert.equal(net.edges.get(id(c, b)).cells, 7);
  assert.equal(net.nodes.get(b).outgoing.has(c), false);
  assert.throws(() => net.addRoad(a, north));
  net.removeRoad(a, b);
  assert.equal(net.nodes.get(a).outgoing.size, 0);
  assert.equal(net.edges.size, 1);
});

test("Dijkstra takes a faster detour and respects unreachable directions", () => {
  const net = new Network();
  const d = nodeId(1, 3);
  const e = nodeId(2, 3);
  net.addRoad(a, b, { cells: 24, limit: 1, direction: "forward" });
  for (const [from, to] of [[a, d], [d, e], [e, b]]) net.addRoad(from, to, { cells: 6, limit: 6, direction: "forward" });
  assert.deepEqual(net.route(a, b, 6), [id(a, d), id(d, e), id(e, b)]);
  assert.deepEqual(net.route(a, b, 1), [id(a, d), id(d, e), id(e, b)]);
  assert.equal(net.route(b, a, 6), null);
  assert.deepEqual(net.route(a, a, 4), []);
  const sim = new Traffic(net, quiet);
  assert.equal(sim.request(b, a), false);
  sim.step();
  assert.equal(sim.stats.unreachable, 1);
});

test("NaSch acceleration, gap cap, random braking and nonnegative speed", () => {
  assert.deepEqual([
    nasch(1, 5, 12, false), nasch(5, 3, 12, false), nasch(4, 5, 2, false),
    nasch(4, 5, 2, true), nasch(0, 4, 0, true)
  ], [2, 3, 2, 1, 0]);
});

test("old leader position constrains follower even while both move", () => {
  const net = new Network();
  net.addRoad(a, b, { cells: 12 });
  const sim = new Traffic(net, quiet);
  sim.request(a, b);
  sim.request(a, b);
  sim.step();
  sim.step();
  const lane = sim.lanes.get(id(a, b));
  assert.deepEqual(lane.cars.map(car => car.pos), [1, 0]);
  sim.step();
  assert.deepEqual(lane.cars.map(car => car.pos), [3, 0]);
});

test("dual lanes can both use longitudinal cell zero", () => {
  const net = new Network();
  net.addRoad(a, b);
  const sim = new Traffic(net, quiet);
  sim.request(a, b);
  sim.request(b, a);
  sim.step();
  assert.equal(sim.lanes.get(id(a, b)).cars[0].pos, 0);
  assert.equal(sim.lanes.get(id(b, a)).cars[0].pos, 0);
  assert.equal(sim.stats.vehicles, 2);
});

test("EW vehicle cannot enter during NS or phase clearance", () => {
  const net = new Network();
  net.addRoad(a, b, { cells: 6, limit: 4 });
  net.addRoad(b, c, { cells: 6, limit: 4 });
  const settings = { ns: 8, ew: 5, buffer: 2, offset: 0 };
  net.setSignal(b, settings);
  const sim = new Traffic(net, quiet);
  sim.request(a, c);
  for (let t = 0; t < 10; t++) {
    sim.step();
    assert.equal(sim.junctions.has(b), false);
  }
  assert.equal(sim.lanes.get(id(a, b)).queue, 1);
  assert.equal(signalPhase(settings, 9), "hold");
  assert.equal(signalPhase(settings, 10), "ew");
  sim.step();
  assert.equal(sim.junctions.has(b), true);
  sim.step();
  assert.equal(sim.lanes.get(id(b, c)).cars[0].pos, 0);
});

test("unsignaled cross traffic queues behind one reserved junction", () => {
  const net = new Network();
  for (const from of [a, north]) net.addRoad(from, b, { cells: 6 });
  net.addRoad(b, c, { cells: 6 });
  const sim = new Traffic(net, quiet);
  sim.request(a, c);
  sim.request(north, c);
  for (let t = 0; t < 4; t++) sim.step();
  assert.equal(sim.junctions.get(b)?.origin, a);
  assert.equal(sim.lanes.get(id(north, b)).cars.length, 1);
  sim.step();
  assert.equal(sim.junctions.has(b), false);
  assert.equal(sim.lanes.get(id(north, b)).cars[0].pos, 5);
  sim.step(); // downstream cell zero was occupied at the start of this step
  assert.equal(sim.junctions.has(b), false);
  sim.step();
  assert.equal(sim.junctions.get(b)?.origin, north);
});

test("complete OD routes and rolling statistics match discrete car state", () => {
  const net = new Network();
  net.addRoad(a, b, { cells: 6 });
  net.addRoad(b, c, { cells: 6 });
  const sim = new Traffic(net, quiet);
  assert.equal(sim.request(a, c), true);
  for (let t = 0; t < 11; t++) sim.step();
  assert.equal(sim.stats.completed, 1);
  assert.equal(sim.stats.vehicles, 0);
  assert.equal(sim.stats.tripTime, 8);
  assert.equal(sim.stats.waiting, 0);
  assert.equal(sim.stats.throughput, 1);
  for (let t = 0; t < 60; t++) sim.step();
  assert.equal(sim.stats.throughput, 0);
});

test("fixed simulation seconds are independent of 30, 60, 120 and 144 Hz rendering", () => {
  for (const hz of [30, 60, 120, 144]) {
    const clock = new FixedClock();
    let steps = 0;
    for (let i = 0; i <= hz * 3; i++) clock.advance(i * 1000 / hz, 12, () => steps++);
    assert.equal(steps, 36);
    clock.suspend();
    clock.advance(5000, 12, () => steps++);
    assert.equal(steps, 36);
  }
});

test("loaded district maintains collision, motion, signal and accounting invariants over 4000 ticks", () => {
  const net = createDistrict("rush");
  const sim = new Traffic(net, { ...scenarios.rush, rate: 100 }, "stress");
  let previous = new Map();
  for (let tick = 0; tick < 4000; tick++) {
    sim.step();
    const current = new Map();
    let summed = 0;
    let queued = 0;
    for (const { edge, cars, queue } of sim.lanes.values()) {
      queued += queue;
      let leader = edge.cells;
      for (const car of cars) {
        assert.ok(car.pos >= 0 && car.pos < leader);
        assert.ok(car.speed <= Math.min(car.maxSpeed, edge.limit));
        assert.equal(car.path[car.segment], edge.id);
        assert.equal(current.has(car.id), false);
        const old = previous.get(car.id);
        if (old?.edge === edge) assert.equal(car.pos - old.pos, car.speed);
        else {
          assert.equal(car.pos, 0);
          if (old) assert.equal(old.node, edge.from);
        }
        current.set(car.id, { edge, pos: car.pos });
        summed += car.speed;
        leader = car.pos;
      }
    }
    for (const [node, car] of sim.junctions) {
      assert.equal(current.has(car.id), false);
      const old = previous.get(car.id);
      if (old?.edge) {
        assert.equal(old.edge.to, node);
        assert.equal(car.speed, old.edge.cells - old.pos);
        const phase = signalPhase(net.nodes.get(node).signal, tick);
        assert.ok(phase === "all" || phase === old.edge.axis);
        assert.ok(![...previous.values()].some(item => item.node === node));
      } else assert.equal(old?.node, node);
      current.set(car.id, { node });
      summed += car.speed;
    }
    assert.equal(sim.stats.vehicles, current.size);
    assert.equal(sim.stats.speed, current.size ? summed / current.size : 0);
    assert.equal(sim.stats.queue, queued / net.edges.size);
    assert.equal(sim.completed + current.size, sim.serial);
    previous = current;
  }
  assert.ok(sim.completed > 1500);
  assert.ok(sim.pending.length <= 120);
  assert.ok(sim.paths.size <= 30);
});

for (const key of ["rush", "bottleneck", "gridlock"]) {
  test(`${key} starts below its objective and can pass with road or signal changes`, () => {
    const scenario = scenarios[key];
    const run = network => {
      const traffic = new Traffic(network, scenario, scenario.seed);
      for (let i = 0; i < scenario.horizon; i++) traffic.step();
      return traffic.completed >= scenario.goal &&
        (scenario.queueLimit === undefined || traffic.averageRecentQueue() <= scenario.queueLimit);
    };
    const network = createDistrict(key);
    assert.equal(run(network), false);
    for (const y of [1, 5]) network.addRoad(nodeId(4, y), nodeId(5, y), { limit: 5 });
    if (key === "bottleneck") network.addRoad(nodeId(4, 3), nodeId(5, 3), { cells: 17, limit: 5 });
    if (key === "gridlock") {
      for (const node of network.nodes.values()) {
        if (node.signal) network.setSignal(node.id, { ...node.signal, ns: 8, ew: 12 });
      }
    }
    assert.equal(run(network), true);
  });
}
