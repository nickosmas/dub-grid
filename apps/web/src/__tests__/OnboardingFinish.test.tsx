import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompletionStep from "@/components/onboarding/steps/CompletionStep";
import GetTheAppCard from "@/components/onboarding/steps/GetTheAppCard";
import OrientationStep from "@/components/onboarding/steps/OrientationStep";
import StaffWelcomeStep from "@/components/onboarding/steps/StaffWelcomeStep";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@/hooks", () => ({
  useOrganizationData: () => ({ org: { id: "org-1", name: "Calm Haven" } }),
  useOrgClaims: () => ({ orgName: "Calm Haven" }),
  usePermissions: () => ({ canViewSchedule: false }),
  useMediaQuery: () => false,
  MOBILE: "(max-width: 767px)",
}));

beforeEach(() => {
  push.mockReset();
});

describe("finishing onboarding", () => {
  it("gives staff one page that ends on the dashboard", async () => {
    const onComplete = vi.fn().mockResolvedValue(undefined);
    render(<StaffWelcomeStep onComplete={onComplete} />);

    expect(screen.getByRole("heading", { name: "Welcome to Calm Haven" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go to Dashboard" }));

    expect(onComplete).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/dashboard");
  });

  it("orients an Admin on one page, in their role, and ends on the dashboard", async () => {
    const onComplete = vi.fn().mockResolvedValue(undefined);
    render(<OrientationStep superAdmin={false} onComplete={onComplete} />);

    expect(screen.getByText(/You’re an administrator here\./)).toBeInTheDocument();
    expect(screen.queryByText("Admin management")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go to Dashboard" }));

    expect(push).toHaveBeenCalledWith("/dashboard");
  });

  it("shows a Super Admin the page only they have", () => {
    render(<OrientationStep superAdmin onComplete={vi.fn()} />);

    expect(screen.getByText(/You’re a super admin here, with full access\./)).toBeInTheDocument();
    expect(screen.getByText("Admin management")).toBeInTheDocument();
  });

  it("ends first setup on People, naming the next two things in order", async () => {
    const onComplete = vi.fn().mockResolvedValue(undefined);
    render(<CompletionStep onComplete={onComplete} />);

    expect(screen.getByRole("heading", { name: "Calm Haven is ready" })).toBeInTheDocument();
    expect(
      screen.getByText("Next, add your staff on People. Then build your first schedule."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go to People" }));

    expect(push).toHaveBeenCalledWith("/people");
  });

  it("stays on the page when completion fails", async () => {
    const onComplete = vi.fn().mockRejectedValue(new Error("offline"));
    render(<CompletionStep onComplete={onComplete} />);

    await userEvent.click(screen.getByRole("button", { name: "Go to People" }));

    expect(push).not.toHaveBeenCalled();
  });
});

describe("GetTheAppCard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows nothing until the app's link is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_MOBILE_APP_URL", "");
    const { container } = render(<GetTheAppCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a QR code for the app's link once it is", () => {
    vi.stubEnv("NEXT_PUBLIC_MOBILE_APP_URL", "https://dubgrid.com/app");
    render(<GetTheAppCard />);
    expect(screen.getByText("Get the app")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "QR code for the DubGrid app" })).toBeInTheDocument();
  });
});
