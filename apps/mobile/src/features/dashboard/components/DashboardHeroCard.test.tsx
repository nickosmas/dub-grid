import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("../../../shared/lib/haptics", () => ({ hapticSelection: vi.fn() }));

let DashboardHeroCard: (typeof import("./DashboardHeroCard"))["DashboardHeroCard"];

beforeAll(async () => {
  const module = await import("./DashboardHeroCard");
  DashboardHeroCard = module.DashboardHeroCard;
});

describe("DashboardHeroCard", () => {
  it("leaves the percentage and its meter to Home's header", () => {
    render(
      <DashboardHeroCard
        metrics={{ coveragePct: 86, openGapCount: 0, pendingApprovalsCount: 0, draftSummary: null }}
      />,
    );

    expect(screen.getByText("Coverage")).toBeInTheDocument();
    expect(screen.queryByText("86%")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("routes the gap and approval stats only when there is something to open", () => {
    const onOpenGaps = vi.fn();
    const onOpenApprovals = vi.fn();
    render(
      <DashboardHeroCard
        metrics={{ coveragePct: 86, openGapCount: 2, pendingApprovalsCount: 0, draftSummary: null }}
        onOpenApprovals={onOpenApprovals}
        onOpenGaps={onOpenGaps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "2 open gaps" }));
    expect(onOpenGaps).toHaveBeenCalledTimes(1);

    const approvals = screen.getByRole("button", { name: "0 pending approvals" });
    expect(approvals).toBeDisabled();
    fireEvent.click(approvals);
    expect(onOpenApprovals).not.toHaveBeenCalled();
  });

  it("leaves the approvals figure out for an admin who can't approve", () => {
    render(
      <DashboardHeroCard
        metrics={{ coveragePct: 86, openGapCount: 2, pendingApprovalsCount: 0, draftSummary: null }}
        showPendingApprovals={false}
      />,
    );

    expect(screen.getByRole("button", { name: "2 open gaps" })).toBeInTheDocument();
    expect(screen.queryByText(/pending approval/)).not.toBeInTheDocument();
  });

  it("asks for coverage setup and hides the open-gap count when coveragePct is null", () => {
    render(
      <DashboardHeroCard
        metrics={{
          coveragePct: null,
          openGapCount: 0,
          pendingApprovalsCount: 0,
          draftSummary: null,
        }}
      />,
    );

    expect(screen.getByText("Set staffing needs")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("open gaps")).not.toBeInTheDocument();
    expect(screen.getByText("pending approvals")).toBeInTheDocument();
  });

  it("says the period is not published in place of the figure", () => {
    render(
      <DashboardHeroCard
        metrics={{
          coveragePct: null,
          coverageWindow: "unpublished",
          openGapCount: 0,
          pendingApprovalsCount: 0,
          draftSummary: null,
        }}
      />,
    );

    expect(screen.getByText("Not published yet")).toBeInTheDocument();
    expect(
      screen.getByText("Coverage and open shifts show here once this period is published."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Set staffing needs")).not.toBeInTheDocument();
    expect(screen.queryByText("100%")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    // Open gaps keeps its place with a dash rather than a zero, and opens nothing.
    const gaps = screen.getByRole("button", { name: "open gaps, not published yet" });
    expect(gaps).toHaveTextContent("-");
    expect(gaps).toBeDisabled();
  });

  it("says a partly published period counts only its published dates", () => {
    render(
      <DashboardHeroCard
        metrics={{
          coveragePct: 80,
          coverageWindow: "partial",
          openGapCount: 1,
          pendingApprovalsCount: 0,
          draftSummary: null,
        }}
      />,
    );

    expect(screen.queryByText("80%")).not.toBeInTheDocument();
    expect(screen.getByText("Counts the published dates only.")).toBeInTheDocument();
  });

  it("previews the first three focus areas above the stats", () => {
    const section = (id: number, name: string) =>
      ({
        focusAreaId: id,
        focusAreaName: name,
        filledTotal: 6,
        requiredTotal: 8,
        openSlots: 2,
        pct: 75,
      }) as never;
    render(
      <DashboardHeroCard
        metrics={{ coveragePct: 75, openGapCount: 2, pendingApprovalsCount: 0, draftSummary: null }}
        sections={[
          section(1, "East Wing"),
          section(2, "West Wing"),
          section(3, "Memory Care"),
          section(4, "Rehab"),
        ]}
      />,
    );

    expect(screen.getByText("East Wing")).toBeInTheDocument();
    expect(screen.getByText("Memory Care")).toBeInTheDocument();
    expect(screen.queryByText("Rehab")).not.toBeInTheDocument();
    // The breakdown sits between the figure and the stats; the stats close the card.
    const memoryCare = screen.getByText("Memory Care");
    const openGaps = screen.getByText("open gaps");
    expect(memoryCare.compareDocumentPosition(openGaps) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // One card, one title: the breakdown no longer has a heading of its own.
    expect(screen.queryByText(/Coverage by/)).not.toBeInTheDocument();
  });

  it("opens the coverage screen from the card title only when it previews a subset", () => {
    const section = (id: number, name: string) =>
      ({
        focusAreaId: id,
        focusAreaName: name,
        filledTotal: 6,
        requiredTotal: 8,
        openSlots: 2,
        pct: 75,
      }) as never;
    const onOpenCoverage = vi.fn();
    const metrics = {
      coveragePct: 92,
      openGapCount: 0,
      pendingApprovalsCount: 0,
      draftSummary: null,
    };
    const three = [section(1, "East Wing"), section(2, "West Wing"), section(3, "Memory Care")];

    // Three focus areas fit the preview, so the card is already the whole list.
    const fits = render(
      <DashboardHeroCard metrics={metrics} onOpenCoverage={onOpenCoverage} sections={three} />,
    );
    expect(screen.queryByRole("button", { name: "See all: Coverage" })).not.toBeInTheDocument();
    fits.unmount();

    render(
      <DashboardHeroCard
        metrics={metrics}
        onOpenCoverage={onOpenCoverage}
        sections={[...three, section(4, "Rehab")]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "See all: Coverage" }));
    expect(onOpenCoverage).toHaveBeenCalledTimes(1);
  });
});
