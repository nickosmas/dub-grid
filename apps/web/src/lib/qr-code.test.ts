import { describe, expect, it } from "vitest";
import { encodeQr, formatBits, numDataCodewords, reedSolomonRemainder } from "./qr-code";

function render(text: string): string[] {
  const matrix = encodeQr(text);
  if (!matrix) throw new Error("too long");
  return matrix.map((row) => row.map((dark) => (dark ? "#" : ".")).join(""));
}

describe("encodeQr", () => {
  it("computes the published error correction for HELLO WORLD at 1-M", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomonRemainder(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("protects the format bits for level M as the standard tabulates them", () => {
    expect(formatBits(0)).toBe(0b101010000010010);
    expect(formatBits(7)).toBe(0b100101010100000);
  });

  it("holds the level M data capacity of each version", () => {
    expect([1, 2, 5, 7, 10].map(numDataCodewords)).toEqual([16, 28, 86, 124, 216]);
  });

  it("draws a link exactly as a phone camera reads it", () => {
    // Decoded back to the link by Apple's Vision framework when this was written.
    expect(render("https://dubgrid.com/app")).toEqual([
      "#######.####..#...#######",
      "#.....#.##.##...#.#.....#",
      "#.###.#.#....##.#.#.###.#",
      "#.###.#...#.##..#.#.###.#",
      "#.###.#.#######.#.#.###.#",
      "#.....#..###..#.#.#.....#",
      "#######.#.#.#.#.#.#######",
      ".........#..##.##........",
      "#..######..#....##..#.###",
      "...###.#.##..#####.#####.",
      "#.#..##.#..#.#.#..#.##..#",
      "..####.....#..#...##.####",
      "#.#.#.#...###..##.##....#",
      "#.#..#.#.#...####...#..#.",
      "#####.########.#..#.#####",
      "#.#....#####....#..#.##.#",
      "#...####.##..#..#####.##.",
      "........#.###.#.#...#.##.",
      "#######.####.##.#.#.#...#",
      "#.....#.#.#.#####...#..#.",
      "#.###.#.#...#.#######..##",
      "#.###.#.#.#......##....##",
      "#.###.#...#.#.##.#..#####",
      "#.....#..##....#..###.###",
      "#######.#.#.###.#....#..#",
    ]);
  });

  it("grows the version with the text and stops at version 10", () => {
    expect(render("A")).toHaveLength(21);
    expect(render("x".repeat(120))).toHaveLength(45);
    expect(render("x".repeat(213))).toHaveLength(57);
    expect(encodeQr("x".repeat(214))).toBeNull();
  });

  it("places the three finder patterns in their corners", () => {
    const rows = render("x".repeat(120));
    const finder = ["#######", "#.....#", "#.###.#", "#.###.#", "#.###.#", "#.....#", "#######"];
    const size = rows.length;
    for (const [top, left] of [
      [0, 0],
      [0, size - 7],
      [size - 7, 0],
    ]) {
      expect(rows.slice(top, top + 7).map((row) => row.slice(left, left + 7))).toEqual(finder);
    }
  });
});
