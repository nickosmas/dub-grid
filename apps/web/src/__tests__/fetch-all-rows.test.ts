import { describe, expect, it, vi } from "vitest";
import { fetchAllRows, type PagedQueryResult } from "@/lib/db/shared";

/** A page fetcher over `total` numbered rows, as `.range(from, to)` reads them. */
function pagesOf(total: number, failAt?: number) {
  return vi.fn(async (from: number, to: number): Promise<PagedQueryResult<number>> => {
    if (failAt != null && from === failAt) return { data: null, error: { message: "boom" } };
    const data: number[] = [];
    for (let row = from; row <= to && row < total; row += 1) data.push(row + 1);
    return { data, error: null };
  });
}

describe("fetchAllRows", () => {
  it("returns an empty array after a single call for an empty result set", async () => {
    const fetchPage = pagesOf(0);

    expect(await fetchAllRows(fetchPage, 3)).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("returns all rows after one call when the page is shorter than pageSize", async () => {
    const fetchPage = pagesOf(2);

    expect(await fetchAllRows(fetchPage, 5)).toEqual([1, 2]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(0, 4);
  });

  it("asks for the next pages together once the first comes back full", async () => {
    const fetchPage = pagesOf(5);

    expect(await fetchAllRows(fetchPage, 2)).toEqual([1, 2, 3, 4, 5]);
    expect(fetchPage.mock.calls).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
    ]);
  });

  it("keeps going window by window, in order, until a page comes back short", async () => {
    const fetchPage = pagesOf(9);

    expect(await fetchAllRows(fetchPage, 2)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(fetchPage.mock.calls.map(([from]) => from)).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("ends on the empty page after a total that's an exact multiple of pageSize", async () => {
    const fetchPage = pagesOf(6);

    expect(await fetchAllRows(fetchPage, 3)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(fetchPage.mock.calls.map(([from]) => from)).toEqual([0, 3, 6, 9]);
  });

  it("propagates an error from the first page without calling again", async () => {
    const fetchPage = pagesOf(10, 0);

    await expect(fetchAllRows(fetchPage, 3)).rejects.toEqual({ message: "boom" });
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("propagates an error from a later page", async () => {
    const fetchPage = pagesOf(10, 3);

    await expect(fetchAllRows(fetchPage, 3)).rejects.toEqual({ message: "boom" });
  });

  it("honors a custom pageSize", async () => {
    const fetchPage = pagesOf(1);

    expect(await fetchAllRows(fetchPage, 1)).toEqual([1]);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 0);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 1, 1);
  });
});
