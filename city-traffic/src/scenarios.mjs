import { Network, nodeId } from "./network.mjs";

export const scenarios = {
  sandbox: {
    name: "滨河区 · 沙盒", seed: "harbor", rate: 42, intensity: 1, slowdown: .17,
    notes: "连接居住区、中央车站、码头和产业园，观察高流量下的排队。",
  },
  rush: {
    name: "Rush Hour · 高峰时段", seed: "commute", rate: 68, intensity: 1.3, slowdown: .16,
    horizon: 240, goal: 145,
    notes: "240 模拟秒内完成 145 次出行。试着增加跨河通道，或重新分配东西与南北绿灯。",
  },
  bottleneck: {
    name: "Bottleneck · 道路瓶颈", seed: "bridge", rate: 56, intensity: 1.2, slowdown: .18,
    horizon: 240, goal: 128, queueLimit: .7,
    notes: "240 模拟秒内完成 128 次出行，最后 60 秒的平均车道排队不超过 0.7 辆。观察中央桥和可替代路线。",
  },
  gridlock: {
    name: "Gridlock · 严重拥堵", seed: "junction", rate: 75, intensity: 1.35, slowdown: .20,
    horizon: 300, goal: 160, queueLimit: 1.65,
    notes: "300 模拟秒内完成 160 次出行，最后 60 秒的平均车道排队不超过 1.65 辆。检查各处信号的方向配时。",
  }
};

export function createDistrict(key) {
  const net = new Network();
  const road = (x1, y1, x2, y2, options) => net.addRoad(nodeId(x1, y1), nodeId(x2, y2), options);
  for (const y of [1, 3, 5]) {
    for (let x = 0; x < 8; x++) {
      if (x === 4 && y !== 3) continue;
      const crossing = x === 4 && y === 3;
      road(x, y, x + 1, y, { cells: crossing ? 17 : 12, limit: crossing && key === "bottleneck" ? 1 : y === 3 ? 5 : 3 });
    }
  }
  for (const x of [1, 3, 6, 8]) {
    for (let y = 1; y < 5; y++) road(x, y, x, y + 1, { cells: 11, limit: 4 });
  }
  for (const [x, y, name, weight] of [
    [0, 1, "北岸住宅", 3], [0, 5, "河西住宅", 3], [2, 3, "中央车站", 5],
    [7, 1, "高校园区", 3], [8, 3, "滨河商务区", 5], [8, 5, "东港", 4]
  ]) net.nodes.get(nodeId(x, y)).zone = { name, weight };
  for (const [x, y, offset] of [[1, 3, 6], [3, 3, 0], [6, 3, 8], [8, 3, 4], [3, 1, 2], [6, 5, 5]]) {
    const ns = key === "gridlock" ? 16 : 8;
    const ew = key === "gridlock" ? 4 : 12;
    net.setSignal(nodeId(x, y), { ns, ew, buffer: 1, offset });
  }
  return net;
}
