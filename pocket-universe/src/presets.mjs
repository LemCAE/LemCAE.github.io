const gold = '#efba76';
const blue = '#84cbf2';
const rose = '#e393ab';

function body(id, name, mass, x, y, vx, vy, color, radius) {
  return { id, name, mass, x, y, vx, vy, color, radius };
}

export const presets = {
  binary: {
    name: 'Binary Stars', subtitle: '等质量双星绕共同质心运动。', dt: 0.002,
    bodies: [
      body(1, 'Star A', 1, -0.5, 0, 0, -Math.sqrt(0.5), gold, 9),
      body(2, 'Star B', 1, 0.5, 0, 0, Math.sqrt(0.5), blue, 9),
    ],
  },
  planetary: {
    name: 'Star and Planet', subtitle: '恒星和行星都绕共同质心运动。', dt: 0.01,
    bodies: (() => {
      const m = 0.001;
      const center = 5 * m / (1 + m);
      const speed = Math.sqrt((1 + m) / 5);
      return [
        body(1, 'Star', 1, -center, 0, 0, -speed * m / (1 + m), gold, 13),
        body(2, 'Planet', m, 5 - center, 0, 0, speed / (1 + m), blue, 6),
      ];
    })(),
  },
  figure8: {
    name: 'Figure Eight', subtitle: '三个等质量天体依次经过同一条八字轨迹。', dt: 0.001,
    bodies: [
      body(1, 'Body A', 1, -0.97000436, 0.24308753, 0.4662036850, 0.4323657300, gold, 8),
      body(2, 'Body B', 1, 0.97000436, -0.24308753, 0.4662036850, 0.4323657300, blue, 8),
      body(3, 'Body C', 1, 0, 0, -0.9324073700, -0.8647314600, rose, 8),
    ],
  },
};
