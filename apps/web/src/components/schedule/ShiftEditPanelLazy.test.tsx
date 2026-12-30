import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const download = vi.hoisted(() => ({ failures: 0 }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

async function openPanel(failures: number) {
  vi.resetModules();
  download.failures = failures;
  vi.doMock("@/components/ShiftEditPanel", () => {
    if (download.failures > 0) {
      download.failures -= 1;
      throw new Error("Failed to load chunk");
    }
    return { default: () => <p>Day editor</p> };
  });
  const { default: Panel } = await import("./ShiftEditPanelLazy");
  const onClose = vi.fn();
  render(<Panel {...({ onClose } as unknown as React.ComponentProps<typeof Panel>)} />);
  return onClose;
}

describe("ShiftEditPanelLazy", () => {
  afterEach(() => vi.clearAllMocks());

  it("opens after a download that failed once", async () => {
    const onClose = await openPanel(1);

    expect(await screen.findByText("Day editor")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes and says so when the download keeps failing", async () => {
    const onClose = await openPanel(9);

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't open this day. Check your connection, then try again.",
    );
  });
});
