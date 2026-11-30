import { createState, energyError, verlet } from './physics.mjs';

export class Simulation {
  reset(initial, gravity) {
    this.pause();
    const state = createState(initial, gravity);
    this.state = state;
    this.baseline = state.readings;
  }

  pause() {
    this.playing = false;
    this.lastFrame = null;
    this.accumulator = 0;
  }

  play() {
    this.pause();
    this.playing = true;
  }

  step(dt) {
    const next = verlet(this.state, dt);
    energyError(next.readings, this.baseline);
    this.state = next;
  }

  frame(now, speed, dt, onStep) {
    if (!this.playing) return;
    const elapsed = (now - (this.lastFrame ?? now)) / 1000;
    this.lastFrame = now;
    // Discard long scheduling gaps and cap catch-up work after short stalls.
    if (elapsed > 0.25 || elapsed < 0) {
      this.accumulator = 0;
      return;
    }
    this.accumulator += Math.min(elapsed, 0.05) * speed;
    const maxSteps = 4000;
    const count = Math.min(maxSteps, Math.floor((this.accumulator + dt * 1e-9) / dt));
    for (let i = 0; i < count; i++) {
      this.step(dt);
      this.accumulator -= dt;
      onStep(this.state);
    }
    if (count === maxSteps) this.accumulator %= dt;
  }
}
