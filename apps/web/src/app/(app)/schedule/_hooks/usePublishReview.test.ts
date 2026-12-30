import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DraftMarks } from "../_lib/publish-review";
import { usePublishReview } from "./usePublishReview";

const MONDAY = "a_2026-12-28";
const TUESDAY = "b_2026-12-29";
const marksOf = (...days: string[]): DraftMarks => new Map(days.map((day) => [day, "draft"]));

function setup(first: DraftMarks) {
  let server = first;
  const order: string[] = [];
  const readFingerprint = vi.fn(async () => {
    order.push("fingerprint");
    return `v${readFingerprint.mock.calls.length}`;
  });
  const refreshDrafts = vi.fn(async () => {
    order.push("drafts");
    return server;
  });
  const onError = vi.fn();
  const hook = renderHook(
    (props: { open: boolean; paused: boolean; marks: DraftMarks }) =>
      usePublishReview({ ...props, readFingerprint, refreshDrafts, onError }),
    { initialProps: { open: true, paused: false, marks: first } },
  );
  return {
    ...hook,
    order,
    readFingerprint,
    onError,
    setServer: (next: DraftMarks) => {
      server = next;
    },
  };
}

describe("usePublishReview", () => {
  it("reads the fingerprint before the drafts it stands for", async () => {
    const view = setup(marksOf(MONDAY));
    expect(view.result.current.fingerprint).toBeNull();
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v1"));
    expect(view.order).toEqual(["fingerprint", "drafts"]);
    expect(view.result.current.changed).toBe(false);
  });

  it("checks again when a draft arrives while the popup is open, and names its day", async () => {
    const view = setup(marksOf(MONDAY));
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v1"));

    const next = marksOf(MONDAY, TUESDAY);
    view.setServer(next);
    view.rerender({ open: true, paused: false, marks: next });

    expect(view.result.current.fingerprint).toBeNull();
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v2"));
    expect(view.result.current.changedDays).toEqual([TUESDAY]);
  });

  it("says so after a refused publish even when nothing on screen moved", async () => {
    const view = setup(marksOf(MONDAY));
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v1"));
    await act(() => view.result.current.reviewAgain());
    expect(view.result.current).toMatchObject({
      fingerprint: "v2",
      changed: true,
      changedDays: [],
    });
  });

  it("starts over the next time it opens, and leaves a running publish alone", async () => {
    const view = setup(marksOf(MONDAY));
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v1"));
    view.rerender({ open: true, paused: true, marks: marksOf(TUESDAY) });
    expect(view.readFingerprint).toHaveBeenCalledTimes(1);

    view.rerender({ open: false, paused: false, marks: marksOf(TUESDAY) });
    view.setServer(marksOf(TUESDAY));
    view.rerender({ open: true, paused: false, marks: marksOf(TUESDAY) });
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v2"));
    expect(view.result.current.changed).toBe(false);
  });

  it("reports a check that failed", async () => {
    const view = setup(marksOf(MONDAY));
    await waitFor(() => expect(view.result.current.fingerprint).toBe("v1"));
    view.readFingerprint.mockRejectedValueOnce(new Error("offline"));
    await act(() => view.result.current.reviewAgain());
    expect(view.onError).toHaveBeenCalledOnce();
    expect(view.result.current.fingerprint).toBeNull();
  });
});
