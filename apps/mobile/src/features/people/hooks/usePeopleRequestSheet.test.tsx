import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";
import { usePeopleRequestSheet } from "./usePeopleRequestSheet";

const { pushToast, updateProfileChangeRequest, stepUpRun } = vi.hoisted(() => ({
  updateProfileChangeRequest: vi.fn(),
  stepUpRun: vi.fn(),
  pushToast: vi.fn(),
}));
vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("../../../shared/lib/api", () => ({ updateProfileChangeRequest }));
vi.mock("../../auth/hooks/useAccessToken", () => ({ useAccessToken: () => "token" }));
vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({ pushToast }),
}));
vi.mock("../../profile/hooks/useMobileStepUpAction", () => ({
  useMobileStepUpAction: () => ({ run: stepUpRun, active: false, sheet: null }),
}));

const REQUEST = {
  id: "request-1",
  type: "profile_update",
  status: "pending",
  requesterUserId: "priya",
  requesterEmployeeId: "emp-1",
  requesterName: "Priya Nair",
  requestedChanges: { lastName: "Raman" },
  currentValues: { firstName: "Priya", lastName: "Nair" },
  requestNote: "",
  resolverUserId: null,
  resolverName: null,
  resolverNote: "",
  resolvedAt: null,
  cancelledAt: null,
  createdAt: "2025-12-29T21:12:00Z",
  updatedAt: "2025-12-29T21:12:00Z",
} as unknown as MobileProfileChangeRequest;

function Page({ request, viewer }: { request: MobileProfileChangeRequest; viewer: string }) {
  const { open, cancelOwn, sheet } = usePeopleRequestSheet({
    faceOf: () => ({ id: "emp-1", avatarColor: null }),
    viewerUserId: viewer,
    timeZone: "America/Los_Angeles",
    references: {
      certifications: [{ id: 3, name: "RN" }],
      focusAreas: [],
      roles: [],
      departments: [],
    },
  });
  return (
    <>
      <button onClick={() => open(request)}>Open it</button>
      <button onClick={() => cancelOwn(request)}>Cancel beside the list</button>
      {sheet}
    </>
  );
}

function openRequest(overrides: Partial<MobileProfileChangeRequest> = {}, viewer = "omar") {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page request={{ ...REQUEST, ...overrides }} viewer={viewer} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Open it" }));
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("usePeopleRequestSheet", () => {
  beforeEach(() => {
    updateProfileChangeRequest.mockReset().mockResolvedValue({ success: true });
    stepUpRun
      .mockReset()
      .mockImplementation((action: (token: string) => Promise<unknown>) =>
        action("fresh").then(() => true),
      );
  });

  it("says what is asked and when, then declines with a note", async () => {
    openRequest();
    expect(screen.getByText("Asked Dec 29, 2025, 1:12 PM")).toBeInTheDocument();
    press("Decline");
    expect(screen.getByText("Their name stays Priya Nair.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Note to Priya (optional)"), {
      target: { value: " It has to match your license. " },
    });
    press("Decline");
    await waitFor(() =>
      expect(updateProfileChangeRequest).toHaveBeenCalledWith("token", "request-1", {
        action: "reject",
        resolverNote: "It has to match your license.",
      }),
    );
    expect(stepUpRun).not.toHaveBeenCalled();
  });

  it("deletes an account only after a fresh check of who is asking", async () => {
    openRequest({ type: "account_deletion", requestedChanges: {} });
    expect(screen.getByText("Approving deletes Priya's account")).toBeInTheDocument();
    press("Approve");
    expect(screen.queryByLabelText(/^Note to/)).toBeNull();
    press("Delete account");
    await waitFor(() =>
      expect(updateProfileChangeRequest).toHaveBeenCalledWith("fresh", "request-1", {
        action: "approve",
      }),
    );
  });

  it("says why an answer failed, on the sheet itself", async () => {
    updateProfileChangeRequest.mockRejectedValue(new Error("boom"));
    openRequest();
    press("Approve");
    press("Approve");
    await waitFor(() => expect(screen.getByText("boom")).toBeInTheDocument());
  });

  it("shows what else it changes before anyone can approve it", () => {
    openRequest({ requestedChanges: { certificationId: 3 } });
    expect(screen.getByText("Certification")).toBeInTheDocument();
    expect(screen.getByText("RN")).toBeInTheDocument();
  });

  it("only lets someone take back their own request", async () => {
    openRequest({}, "priya");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    press("Cancel request");
    await waitFor(() =>
      expect(updateProfileChangeRequest).toHaveBeenCalledWith("token", "request-1", {
        action: "cancel",
      }),
    );
  });

  it("says a cancel beside the list failed, with no sheet to say it on", async () => {
    updateProfileChangeRequest.mockRejectedValue(new Error("boom"));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page request={REQUEST} viewer="priya" />
      </QueryClientProvider>,
    );
    press("Cancel beside the list");
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith({ tone: "error", message: "boom" }));
  });

  it("reads an answered request as a receipt", () => {
    openRequest({
      status: "rejected",
      resolverUserId: "lena",
      resolverName: "Lena Novak",
      resolverNote: "It has to match your license.",
      resolvedAt: "2025-12-30T18:00:00Z",
    });
    expect(screen.getByText("Declined")).toBeInTheDocument();
    expect(screen.getByText("Lena Novak declined it")).toBeInTheDocument();
    expect(screen.getByText("Note from Lena Novak")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });
});
