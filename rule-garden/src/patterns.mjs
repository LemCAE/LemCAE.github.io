import { World } from "./model.mjs";

const pulsar = [
  "..###...###..", ".............", "#....#.#....#", "#....#.#....#", "#....#.#....#",
  "..###...###..", ".............", "..###...###..", "#....#.#....#", "#....#.#....#",
  "#....#.#....#", ".............", "..###...###.."
];

export const patterns = [
  ["Block", "静物", ["##", "##"]],
  ["Blinker", "周期 2", ["###"]],
  ["Toad", "周期 2", [".###", "###."]],
  ["Beacon", "周期 2", ["##..", "##..", "..##", "..##"]],
  ["Glider", "移动结构", [".#.", "..#", "###"]],
  ["Pulsar", "周期 3", pulsar],
  ["Gosper Glider Gun", "每 30 代发射滑翔机", [
    "........................#...........",
    "......................#.#...........",
    "............##......##............##",
    "...........#...#....##............##",
    "##........#.....#...##..............",
    "##........#...#.##....#.#...........",
    "..........#.....#.......#...........",
    "...........#...#....................",
    "............##......................"
  ]]
].map(([name, behavior, rows]) => ({
  name, behavior, rows, width: rows[0].length, height: rows.length,
  live: rows.flatMap((row, y) => [...row].flatMap((cell, x) => cell === "#" ? [[x, y]] : []))
}));

export function stamp(world, pattern, x, y) {
  for (const [dx, dy] of pattern.live) {
    const col = x + dx;
    const row = y + dy;
    world.set(world.wrap ? (col % world.width + world.width) % world.width : col,
      world.wrap ? (row % world.height + world.height) % world.height : row, 1);
  }
}

export function starter() {
  const world = new World(88, 52);
  stamp(world, patterns[6], 10, 12);
  stamp(world, patterns[5], 59, 25);
  stamp(world, patterns[4], 45, 31);
  stamp(world, patterns[0], 25, 37);
  stamp(world, patterns[1], 13, 27);
  return world;
}
