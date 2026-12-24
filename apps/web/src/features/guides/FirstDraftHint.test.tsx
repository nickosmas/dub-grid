import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FirstDraftHint } from "./FirstDraftHint";

const api = vi.hoisted(() => ({ fetchOnboardingStatus: vi.fn(), recordGuideFinished: vi.fn() }));
vi.mock("@/features/onboarding/client/api", () => api);

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const TITLE = "Publish when you’re ready";

async function renderHint(completedAt: string | null, seen: Record<string, string> = {}) {
  api.fetchOnboardingStatus.mockResolvedValue({
    completed: completedAt !== null,
    completedAt,
    tooltipToursCompleted: seen,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <button type="button" data-tour="draft-banner-publish" />
      <FirstDraftHint orgId="org-1" />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(api.fetchOnboardingStatus).toHaveBeenCalled());
}

describe("FirstDraftHint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.recordGuideFinished.mockResolvedValue({ success: true });
  });

  it("tells someone new what a draft is, once", async () => {
    await renderHint(daysAgo(2));
    fireEvent.click(await screen.findByRole("button", { name: "Got it" }));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(api.recordGuideFinished).toHaveBeenCalledWith("org-1", "first-draft");
  });

  it.each([
    ["has read it", daysAgo(2), { "first-draft": daysAgo(1) }],
    ["has been here for months", daysAgo(90), {}],
    ["is still being set up", null, {}],
  ])("stays quiet for someone who %s", async (_who, completedAt, seen) => {
    await renderHint(completedAt, seen as Record<string, string>);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });
});
