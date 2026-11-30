import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TRAIL_POINTS, Trails } from '../src/trails.mjs';
import { Camera } from '../src/render.mjs';

test('trail sampling follows simulation time and keeps a bounded chronological buffer', () => {
  function run(dt, steps) {
    const trails = new Trails();
    for (let n = 0; n <= steps; n++) {
      const time = n * dt;
      trails.sample({ time, bodies: [{ id: 1, x: time, y: -time }] });
    }
    return trails;
  }
  const fine = run(0.001, 100000);
  const coarse = run(0.005, 20000);
  const recent = [...fine.recent(1, 10)];
  assert.equal(recent.length, 10);
  for (const [i, point] of [...coarse.recent(1, 10)].entries()) {
    assert.ok(Math.abs(recent[i].x - point.x) < 1e-10);
  }
  assert.ok(recent.every((point, i) => i === 0 || point.x > recent[i - 1].x));
  assert.equal(recent.at(-1).x, 100);
  assert.equal([...fine.recent(1, Infinity)].length, MAX_TRAIL_POINTS);
  fine.clear();
  assert.deepEqual([...fine.recent(1, 10)], []);
});

test('camera uses CSS pixel coordinates and zoom preserves the anchor', () => {
  const camera = new Camera();
  camera.width = 640;
  camera.height = 480;
  camera.pan(24, 40);
  const anchor = camera.project(0.8, 1.1);
  camera.zoom(2, anchor.x, anchor.y);
  const after = camera.project(0.8, 1.1);
  assert.ok(Math.abs(anchor.x - after.x) < 1e-10);
  assert.ok(Math.abs(anchor.y - after.y) < 1e-10);
  camera.fit([{ x: -2, y: 7 }, { x: 2, y: -7 }]);
  for (const y of [-7, 7]) {
    const point = camera.project(0, y);
    assert.ok(point.y > 0 && point.y < camera.height);
  }
});
