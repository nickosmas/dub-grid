import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HelpGroup } from "./types";

let asked: string | null = null;
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(asked ? { page: asked } : {}),
}));
vi.mock("@/components/RouteGuards", () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/hooks", () => ({
  MOBILE: "",
  useMediaQuery: () => false,
  usePermissions: () => ({ orgId: "org-1", role: "user", isUserViewActive: false }),
}));

import HelpPageContent from "./HelpPageContent";

const groups: HelpGroup[] = [
  {
    title: "Schedule",
    summary: "What it covers.",
    pages: [
      {
        slug: "shift-requests",
        title: "Shift Requests",
        description: "Offer or swap a shift.",
        blocks: [
          { type: "section", id: "making-a-request", text: "Making a request" },
          { type: "item", runs: [{ text: "Choose Swap" }] },
          { type: "item", runs: [{ text: "Pick a teammate" }] },
          { type: "section", id: "alerts", text: "Alerts" },
          { type: "paragraph", runs: [{ text: "A line each." }] },
        ],
      },
    ],
  },
];

function renderHelp(page: string | null) {
  asked = page;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HelpPageContent />
    </QueryClientProvider>,
  );
}

describe("the Help page", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ groups })));
    // Newer browsers return a promise here, which an effect must not pass on.
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  });

  it("opens the page the address names, with its lists and sections", async () => {
    renderHelp("shift-requests");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Shift Requests");
    const list = within(screen.getByRole("article")).getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    const sections = screen.getByRole("navigation", { name: "On this page" });
    expect(within(sections).getByRole("link", { name: "Alerts" })).toHaveAttribute(
      "href",
      "/help?page=shift-requests#alerts",
    );
  });

  it("asks only the questions this person's pages answer", async () => {
    renderHelp(null);
    expect(
      await screen.findByRole("link", { name: "How do I offer, swap or call off a shift?" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("How do I invite someone?")).not.toBeInTheDocument();
  });

  it("says when a page isn't theirs to read, without naming it", async () => {
    renderHelp("billing");
    expect(await screen.findByText("That help page isn't available to you.")).toBeInTheDocument();
  });

  it("searches as they type", async () => {
    renderHelp(null);
    await userEvent.type(await screen.findByRole("textbox", { name: "Search help" }), "teammate");
    expect(await screen.findByRole("link", { name: /Making a request/ })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 match.");
  });
});
