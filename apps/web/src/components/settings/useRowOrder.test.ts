import { describe, expect, it } from "vitest";
import { sortByOrder } from "./useRowOrder";

const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
const ids = (list: { id: number }[]) => list.map(({ id }) => id);

describe("sortByOrder", () => {
  it("keeps the saved order until something moves", () => {
    expect(ids(sortByOrder(rows, null))).toEqual([1, 2, 3]);
  });

  it("puts a row added since the move at the end, and skips one archived since", () => {
    expect(ids(sortByOrder([...rows, { id: 4 }], [3, 9, 1, 2]))).toEqual([3, 1, 2, 4]);
  });
});
