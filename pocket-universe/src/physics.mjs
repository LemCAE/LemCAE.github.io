export const MIN_SEPARATION = 0.001;

function finite(values) {
  if (!values.every(Number.isFinite)) {
    throw new Error('物理量超出数值范围。请检查质量、坐标、速度和步长，再重置。');
  }
}

function checkSeparation(a, b, distance) {
  finite([distance]);
  if (distance <= MIN_SEPARATION) {
    throw new Error(`${a.name} 与 ${b.name} 过近（距离 ≤ ${MIN_SEPARATION}）。请调整初始条件或减小步长，再重试。`);
  }
}

export function accelerations(bodies, gravity) {
  const result = bodies.map(() => ({ x: 0, y: 0 }));
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      checkSeparation(a, b, distance);
      // Compute the two accelerations from the same direction and inverse-square law.
      const towardB = (gravity / distance) / distance * b.mass;
      const towardA = (gravity / distance) / distance * a.mass;
      const ux = dx / distance;
      const uy = dy / distance;
      result[i].x += towardB * ux;
      result[i].y += towardB * uy;
      result[j].x -= towardA * ux;
      result[j].y -= towardA * uy;
    }
  }
  for (const { x, y } of result) finite([x, y]);
  return result;
}

export function diagnostics(bodies, gravity) {
  let kinetic = 0;
  let potential = 0;
  let px = 0;
  let py = 0;
  let angular = 0;
  let mass = 0;
  let weightedX = 0;
  let weightedY = 0;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    kinetic += 0.5 * a.mass * (a.vx ** 2 + a.vy ** 2);
    px += a.mass * a.vx;
    py += a.mass * a.vy;
    angular += a.mass * (a.x * a.vy - a.y * a.vx);
    mass += a.mass;
    weightedX += a.mass * a.x;
    weightedY += a.mass * a.y;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      checkSeparation(a, b, distance);
      potential -= gravity * a.mass / distance * b.mass;
    }
  }
  const energy = kinetic + potential;
  const cx = mass ? weightedX / mass : null;
  const cy = mass ? weightedY / mass : null;
  finite([kinetic, potential, energy, px, py, angular, mass, cx ?? 0, cy ?? 0]);
  return { kinetic, potential, energy, px, py, angular, cx, cy };
}

export function energyError(current, initial) {
  const scale = Math.max(Math.abs(initial.kinetic), Math.abs(initial.potential));
  const difference = current.energy - initial.energy;
  finite([difference]);
  if (Math.abs(initial.energy) <= Math.max(1e-12, 1e-10 * scale)) {
    return { relative: null, difference };
  }
  const relative = difference / Math.abs(initial.energy);
  finite([relative]);
  return { relative, difference };
}

export function createState(initial, gravity) {
  finite([gravity]);
  if (gravity <= 0) throw new Error('引力常数 G 必须大于零。');
  const bodies = initial.map(body => {
    finite([body.mass, body.x, body.y, body.vx, body.vy]);
    if (body.mass <= 0) throw new Error(`${body.name} 的质量必须大于零。`);
    return { ...body };
  });
  return {
    bodies, gravity, time: 0,
    acceleration: accelerations(bodies, gravity),
    readings: diagnostics(bodies, gravity),
  };
}

// Check the linear drift segment as well as the endpoint so a coarse step
// cannot silently move a pair through one another.
function checkDrift(before, after) {
  for (let i = 0; i < before.length; i++) {
    for (let j = i + 1; j < before.length; j++) {
      const dx = before[j].x - before[i].x;
      const dy = before[j].y - before[i].y;
      const sx = after[j].x - after[i].x - dx;
      const sy = after[j].y - after[i].y - dy;
      const length = Math.hypot(sx, sy);
      finite([length]);
      if (!length) continue;
      const ux = sx / length;
      const uy = sy / length;
      const along = Math.max(0, Math.min(length, -(dx * ux + dy * uy)));
      checkSeparation(before[i], before[j], Math.hypot(dx + along * ux, dy + along * uy));
    }
  }
}

export function verlet(state, dt) {
  finite([dt]);
  if (dt <= 0) throw new Error('时间步长必须大于零。');
  const bodies = state.bodies.map((body, index) => {
    const a = state.acceleration[index];
    const x = body.x + (body.vx + 0.5 * a.x * dt) * dt;
    const y = body.y + (body.vy + 0.5 * a.y * dt) * dt;
    finite([x, y]);
    return { ...body, x, y };
  });
  checkDrift(state.bodies, bodies);
  const acceleration = accelerations(bodies, state.gravity);
  for (let i = 0; i < bodies.length; i++) {
    bodies[i].vx += 0.5 * (state.acceleration[i].x + acceleration[i].x) * dt;
    bodies[i].vy += 0.5 * (state.acceleration[i].y + acceleration[i].y) * dt;
    finite([bodies[i].vx, bodies[i].vy]);
  }
  const time = state.time + dt;
  finite([time]);
  return { ...state, time, bodies, acceleration, readings: diagnostics(bodies, state.gravity) };
}
