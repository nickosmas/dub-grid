import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ProfileChangeRequest } from "@/features/account/client";
import type { PersonRequestRow } from "@/lib/person-requests";
import { RequestsTab } from "./RequestsTab";

vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: vi.fn(), dialog: null }),
}));

const SWAP: PersonRequestRow = {
  key: "shift-r1",
  title: "Swap with Margaret Sullivan",
  detail: "Day Shift on Sat, Mar 7 for Night Shift on Sun, Mar 8",
  at: "2025-02-20T18:00:00Z",
  day: "2025-02-20",
  waiting: true,
  needsViewer: true,
  waitingOn: "Waiting on you",
  outcome: null,
  approved: false,
  steps: [],
  reason: null,
  note: null,
  reviewHref: "/schedule?requests=approval",
  request: null,
};
const NAME: PersonRequestRow = {
  ...SWAP,
  key: "people-p1",
  title: "Change name to Priya Raman",
  detail: null,
  reviewHref: null,
  request: {
    id: "p1",
    type: "profile_update",
    status: "pending",
    requesterUserId: "priya",
    requesterName: "Priya Nair",
    requestedChanges: { lastName: "Raman" },
    currentValues: { firstName: "Priya", lastName: "Nair" },
    requestNote: "I got married.",
    resolverNote: "",
    createdAt: "2025-02-20T18:00:00Z",
  } as unknown as ProfileChangeRequest,
};
const PICKUP: PersonRequestRow = {
  ...SWAP,
  key: "shift-r2",
  title: "Pickup",
  detail: "Night Shift, Fri, Jan 9",
  at: "2026-01-05T18:00:00Z",
  day: "2026-01-05",
  waiting: false,
  needsViewer: false,
  waitingOn: null,
  outcome: "Approved",
  approved: true,
  reviewHref: null,
};

function renderTab(
  { waiting = [], past = [] }: { waiting?: PersonRequestRow[]; past?: PersonRequestRow[] },
  overrides: Partial<Parameters<typeof RequestsTab>[0]> = {},
) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RequestsTab
        orgId="org-1"
        rows={{ waiting, past }}
        loading={false}
        failed={false}
        onRetry={() => undefined}
        viewerUserId="omar"
        references={{
          certifications: [{ id: 3, name: "RN" }],
          focusAreas: [],
          roles: [],
          departments: [],
        }}
        timeZone="America/Los_Angeles"
        range={{ startDate: "2026-01-01", endDate: "2026-03-31" }}
        periodPhrase="this quarter"
        periodControl={<button type="button">Step the period</button>}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

describe("RequestsTab", () => {
  it("spells out a new certification before it can be approved", () => {
    renderTab({
      waiting: [
        { ...NAME, request: { ...NAME.request!, requestedChanges: { certificationId: 3 } } },
      ],
    });
    expect(screen.getByText("Certification")).toBeInTheDocument();
    expect(screen.getByText("RN")).toBeInTheDocument();
  });

  it("shows what waits whatever month it was asked in, and answers a name change in place", () => {
    renderTab({ waiting: [NAME, SWAP], past: [PICKUP] });

    // The only one to answer here is already open.
    expect(screen.getByText("I got married.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(
      screen.getByRole("alertdialog", { name: "Approve Priya Nair's name change?" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review", hidden: true })).toHaveAttribute(
      "href",
      "/schedule?requests=approval",
    );
  });

  it("gives no answers for a request that isn't the viewer's to answer", () => {
    renderTab({ waiting: [{ ...NAME, needsViewer: false, waitingOn: "Waiting for approval" }] });
    fireEvent.click(
      screen.getByRole("button", { name: "Show details: Change name to Priya Raman" }),
    );
    expect(screen.getByText("Waiting for approval")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
  });

  it("steps only the past requests by period", () => {
    renderTab({ past: [PICKUP, { ...PICKUP, key: "old", title: "Older", day: "2025-12-30" }] });
    expect(screen.getByText("Pickup")).toBeInTheDocument();
    expect(screen.queryByText("Older")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Waiting" })).toBeNull();
    expect(screen.getByRole("button", { name: "Step the period" })).toBeInTheDocument();
  });

  it("says once that there is nothing, with no period to step", () => {
    renderTab({});
    expect(screen.getAllByText("No past requests")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Step the period" })).toBeNull();
  });

  it("offers the nearest month with requests when this period has none", () => {
    const onJump = vi.fn();
    renderTab(
      {
        past: [
          { ...PICKUP, key: "far", day: "2025-06-02" },
          { ...PICKUP, key: "near", day: "2025-11-20" },
        ],
      },
      { onJumpToDate: onJump },
    );
    fireEvent.click(screen.getByRole("button", { name: "Jump to November 2025" }));
    expect(onJump).toHaveBeenCalledWith("2025-11-20");
  });

  it("never reads a failed load as no requests", () => {
    renderTab({}, { rows: undefined, failed: true });
    expect(screen.getByText("Couldn't load the requests.")).toBeInTheDocument();
    expect(screen.queryByText("No past requests")).toBeNull();
  });
});
