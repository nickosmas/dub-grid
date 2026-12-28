// @vitest-environment node
import { expect, test } from "vitest";
import { contentOf, cornerOf, settle } from "../../../../scripts/guide-pictures/settle.mjs";

const at = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});
const SIZE = [400, 300];

test("moves an edge out past the words it would cut", () => {
  const content = [at(20, 20, 180, 40), at(20, 60, 220, 80)];
  expect(settle(at(0, 0, 200, 70), content, SIZE)).toEqual([0, 0, 222, 82]);
});

test("follows what the new edge meets in turn", () => {
  const content = [at(0, 40, 100, 60), at(90, 50, 150, 75)];
  expect(settle(at(0, 0, 95, 50), content, SIZE)).toEqual([0, 0, 152, 77]);
});

test("stops short of what the screen itself cuts", () => {
  const content = [at(20, 20, 180, 40), at(20, 280, 180, 320)];
  expect(settle(at(0, 0, 400, 300), content, SIZE)).toEqual([0, 0, 400, 280]);
});

test("leaves rows that only touch the edge alone", () => {
  const content = [at(0, 0, 100, 50), at(0, 50, 100, 100)];
  expect(settle(at(0, 0, 100, 50), content, SIZE)).toEqual([0, 0, 100, 50]);
});

test("counts words, icons and buttons, and not a card or a table", () => {
  const piece = { x: 0, y: 0, w: 500, h: 200 };
  expect(contentOf([{ ...piece, body: "" }]).length).toEqual(0);
  expect(contentOf([{ ...piece, body: "Day Shift" }]).length).toEqual(1);
  expect(contentOf([{ ...piece, body: "<svg></svg>" }]).length).toEqual(1);
  expect(contentOf([{ ...piece, w: 90, h: 38, body: "" }]).length).toEqual(1);
});

test("finds a card's corner that cuts nothing, near the width asked for", () => {
  const words = at(20, 20, 520, 60);
  const [left, top, width, height] = cornerOf([0, 0, 900, 600], [words], 500);
  expect([left, top]).toEqual([0, 0]);
  expect(width).toBeGreaterThanOrEqual(518);
  expect(width).toBeLessThan(560);
  expect(height / width).toBeGreaterThan(0.34);
  expect(height / width).toBeLessThan(0.39);
});
