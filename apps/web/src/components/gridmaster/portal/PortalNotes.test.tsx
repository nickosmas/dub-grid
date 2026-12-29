import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { PlatformTeamRole } from "@dubgrid/authz";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => ({
  fetchNotes: vi.fn(),
  addNote: vi.fn(),
  changeNote: vi.fn(),
  deleteNote: vi.fn(),
  finishFollowUp: vi.fn(),
  fetchFollowUps: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);

import { FollowUps } from "./FollowUps";
import { PortalNotes } from "./PortalNotes";

const go = vi.fn();
function draw(element: React.ReactNode, role: PlatformTeamRole = "owner") {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal start={{ page: "home" }} role={role} go={go}>
        {() => element}
      </TestPortal>
    </QueryClientProvider>,
  );
}

const note = {
  id: "note-1",
  body: "Asked about a second building",
  createdAt: "2026-12-20T18:00:00Z",
  createdBy: { id: "u-2", name: "Sam Support" },
  followUp: { assignedTo: { id: "viewer", name: "Olive" }, dueOn: "2020-01-01", doneAt: null },
  canChange: true,
  canDelete: false,
};

describe("private notes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.fetchNotes.mockResolvedValue({ notes: [note], team: [{ id: "viewer", name: "Olive" }] });
  });

  it("says who follows up, and offers only what the viewer may do", async () => {
    draw(<PortalNotes about={{ orgId: "org-1" }} />);
    expect(await screen.findByText(/You to follow up\. \d+ days late\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mark as done" }));
    await waitFor(() => expect(client.finishFollowUp).toHaveBeenCalledWith("note-1"));
  });

  it("adds a plain note, which needs only words", async () => {
    client.addNote.mockResolvedValue({ success: true });
    draw(<PortalNotes about={{ orgId: "org-1" }} />);
    await screen.findByText(note.body);
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    const dialog = await screen.findByRole("dialog");
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Note"), { target: { value: " Hello " } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(client.addNote).toHaveBeenCalledWith(
        { orgId: "org-1" },
        { body: "Hello", followUp: null },
      ),
    );
  });

  it("draws nothing for a role that can't open the page", () => {
    draw(<PortalNotes about={{ userId: "u-1" }} />, "billing");
    expect(screen.queryByText("Private notes")).toBeNull();
    expect(client.fetchNotes).not.toHaveBeenCalled();
  });

  it("lists follow-ups on Home, each opening what it is about", async () => {
    client.fetchFollowUps.mockResolvedValue({
      followUps: [
        {
          id: "note-1",
          body: note.body,
          dueOn: "2020-01-01",
          about: { orgId: "org-1" },
          aboutName: "Harbor House",
          leftBy: "Gail",
        },
      ],
    });
    draw(<FollowUps />);
    expect(await screen.findByText("Harbor House. Gail can't do it any more.")).toBeInTheDocument();
    fireEvent.click(screen.getByText(note.body));
    expect(go).toHaveBeenCalledWith({ page: "organization", orgId: "org-1" });
  });
});
