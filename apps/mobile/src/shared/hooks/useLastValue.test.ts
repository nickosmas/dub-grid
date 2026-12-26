import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLastValue } from "./useLastValue";

describe("useLastValue", () => {
  it("keeps the last value once there is none, and takes the next one", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | null }) => useLastValue(value),
      { initialProps: { value: null as string | null } },
    );
    expect(result.current).toBeNull();
    rerender({ value: "Decline swap?" });
    expect(result.current).toBe("Decline swap?");
    rerender({ value: null });
    expect(result.current).toBe("Decline swap?");
    rerender({ value: "Approve swap?" });
    expect(result.current).toBe("Approve swap?");
  });
});
