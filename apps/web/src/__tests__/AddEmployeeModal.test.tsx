import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import * as fc from "fast-check";
import AddEmployeeModal from "@/components/AddEmployeeModal";
import { useClientFeatureFlags } from "@/hooks/useClientFeatureFlags";
import { FocusArea } from "@/types";
import type { MockFn } from "./helpers/mock-fn";

const ALL_ON = {
  stripe: true,
  email: true,
  csvImport: true,
  csvExport: true,
  reports: true,
  printing: true,
};

const focusAreas: FocusArea[] = [
  {
    id: 1,
    orgId: "org-1",
    name: "North",
    sortOrder: 1,
    departmentId: null,
  },
  {
    id: 2,
    orgId: "org-1",
    name: "South",
    sortOrder: 2,
    departmentId: null,
  },
];

const defaultCertifications = [
  { id: 1, orgId: "org-1", name: "JLCSN", abbr: "JLCSN", sortOrder: 0 },
  { id: 2, orgId: "org-1", name: "CSN III", abbr: "CSN III", sortOrder: 1 },
  { id: 3, orgId: "org-1", name: "CSN II", abbr: "CSN II", sortOrder: 2 },
  { id: 4, orgId: "org-1", name: "STAFF", abbr: "STAFF", sortOrder: 3 },
  { id: 5, orgId: "org-1", name: "-", abbr: "-", sortOrder: 4 },
];
function renderModal(
  overrides: {
    onAdd?: MockFn;
    onClose?: MockFn;
    canGrantElevatedRoles?: boolean;
  } = {},
) {
  const onAdd = overrides.onAdd ?? vi.fn();
  const onClose = overrides.onClose ?? vi.fn();
  // A Super Admin inviting an Admin also sees the permissions field, which reads org labels.
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddEmployeeModal
        focusAreas={focusAreas}
        certifications={defaultCertifications}
        onAdd={onAdd}
        onClose={onClose}
        canGrantElevatedRoles={overrides.canGrantElevatedRoles}
      />
    </QueryClientProvider>,
  );
  return { onAdd, onClose };
}

// The component renders 3 rows by default. Each row has first/last name inputs.
// Focus area buttons appear per-row. We scope row interactions by index.
// Modal uses createPortal to document.body, so always query document.body.
function getFirstNameInputs() {
  return Array.from(
    document.body.querySelectorAll<HTMLInputElement>('input[placeholder="First name"]'),
  );
}
function getLastNameInputs() {
  return Array.from(
    document.body.querySelectorAll<HTMLInputElement>('input[placeholder="Last name"]'),
  );
}

describe("AddEmployeeModal", () => {
  describe("Rendering", () => {
    it("renders first name inputs with 'First name' placeholder (one per default row)", () => {
      render(
        <AddEmployeeModal
          focusAreas={focusAreas}
          certifications={defaultCertifications}
          onAdd={vi.fn()}
          onClose={vi.fn()}
        />,
      );
      const inputs = getFirstNameInputs();
      // 3 rows by default
      expect(inputs.length).toBeGreaterThanOrEqual(1);
      expect(inputs[0]).toBeInTheDocument();
    });

    it("renders designation selects (one per default row)", () => {
      renderModal();
      // CustomSelect renders buttons; the default certification option shows "None" or similar
      const certButtons = screen.getAllByRole("button", { name: /None|—/ });
      expect(certButtons.length).toBeGreaterThanOrEqual(1);
    });

    it("renders focus area toggle buttons for each focus area (in at least the first row)", () => {
      render(
        <AddEmployeeModal
          focusAreas={focusAreas}
          certifications={defaultCertifications}
          onAdd={vi.fn()}
          onClose={vi.fn()}
        />,
      );
      // At minimum one "North" and one "South" button should be present (per-row)
      const northBtns = Array.from(document.body.querySelectorAll("button")).filter(
        (b) => b.textContent === "North",
      );
      const southBtns = Array.from(document.body.querySelectorAll("button")).filter(
        (b) => b.textContent === "South",
      );
      expect(northBtns.length).toBeGreaterThanOrEqual(1);
      expect(southBtns.length).toBeGreaterThanOrEqual(1);
    });

    it("renders Add staff members submit button", () => {
      renderModal();
      // Button text is dynamic: "Add staff members" when no valid rows, or "Add N Staff Member(s)"
      const btn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      expect(btn).toBeInTheDocument();
    });
  });

  describe("Validation", () => {
    it("clicking submit with all empty names does NOT call onAdd", async () => {
      const { onAdd } = renderModal();
      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      await userEvent.click(submitBtn);
      expect(onAdd).not.toHaveBeenCalled();
    });

    it("clicking submit with only a first name does NOT call onAdd", async () => {
      const { onAdd } = renderModal();
      const firstNameInputs = getFirstNameInputs();

      await userEvent.type(firstNameInputs[0], "Alice");

      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      await userEvent.click(submitBtn);
      expect(onAdd).not.toHaveBeenCalled();
    });

    it("clicking submit with name but no focus areas selected does NOT call onAdd", async () => {
      const onAdd = vi.fn();
      const onClose = vi.fn();
      render(
        <AddEmployeeModal
          focusAreas={focusAreas}
          certifications={defaultCertifications}
          onAdd={onAdd}
          onClose={onClose}
        />,
      );

      const firstNameInputs = getFirstNameInputs();
      const lastNameInputs = getLastNameInputs();
      await userEvent.type(firstNameInputs[0], "Alice");
      await userEvent.type(lastNameInputs[0], "Smith");

      // Deselect North (selected by default) in the first row
      const allNorthBtns = Array.from(document.body.querySelectorAll("button")).filter(
        (b) => b.textContent === "North",
      );
      await userEvent.click(allNorthBtns[0]);

      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      await userEvent.click(submitBtn);
      expect(onAdd).not.toHaveBeenCalled();
    });

    it("rejects numeric-only names and shows inline validation", async () => {
      const { onAdd } = renderModal();
      const firstNameInputs = getFirstNameInputs();
      const lastNameInputs = getLastNameInputs();

      await userEvent.type(firstNameInputs[0], "123");
      await userEvent.type(lastNameInputs[0], "456");

      expect(screen.getByText("First name must include at least one letter")).toBeInTheDocument();
      expect(screen.getByText("Last name must include at least one letter")).toBeInTheDocument();

      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      expect(submitBtn).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(submitBtn);
      expect(onAdd).not.toHaveBeenCalled();
    });
  });

  describe("Submission", () => {
    it("valid submission calls onAdd with correct shape (array of employees, no id or seniority)", async () => {
      const onAdd = vi.fn();
      render(
        <AddEmployeeModal
          focusAreas={focusAreas}
          certifications={defaultCertifications}
          onAdd={onAdd}
          onClose={vi.fn()}
        />,
      );
      const firstNameInputs = getFirstNameInputs();
      const lastNameInputs = getLastNameInputs();
      await userEvent.type(firstNameInputs[0], "Alice");
      await userEvent.type(lastNameInputs[0], "Smith");

      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      await userEvent.click(submitBtn);

      expect(onAdd).toHaveBeenCalledOnce();
      // onAdd is called with an array
      const calledWithArg = onAdd.mock.calls[0][0];
      expect(Array.isArray(calledWithArg)).toBe(true);
      expect(calledWithArg.length).toBeGreaterThanOrEqual(1);
      const firstEmployee = calledWithArg[0];
      expect(firstEmployee).toEqual(
        expect.objectContaining({
          firstName: "Alice",
          lastName: "Smith",
          employmentType: "full_time",
          focusAreaIds: expect.any(Array),
          roleIds: expect.any(Array),
          phone: expect.any(String),
          email: expect.any(String),
          contactNotes: expect.any(String),
        }),
      );
      expect(firstEmployee).toHaveProperty("certificationId");
      expect(firstEmployee).not.toHaveProperty("id");
      expect(firstEmployee).not.toHaveProperty("seniority");
    });
  });

  describe("Invites", () => {
    it("adds people without inviting them while email is switched off", async () => {
      vi.mocked(useClientFeatureFlags).mockReturnValue({
        ...ALL_ON,
        email: false,
      });
      try {
        const { onAdd } = renderModal();
        await userEvent.type(getFirstNameInputs()[0]!, "Jane");
        await userEvent.type(getLastNameInputs()[0]!, "Doe");
        await userEvent.type(getEmailInputs()[0]!, "jane@calmhaven.org");

        const invite = screen.getByRole("checkbox", { name: /Invite to the app/ });
        expect(invite).not.toBeChecked();
        expect(invite).toBeDisabled();
        expect(screen.getByText(/We can't send invitations right now/)).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: /^Add 1/ }));
        expect(onAdd.mock.calls[0][1]).toEqual([]);
      } finally {
        vi.mocked(useClientFeatureFlags).mockReset();
        vi.mocked(useClientFeatureFlags).mockReturnValue(ALL_ON);
      }
    });

    function getEmailInputs() {
      return Array.from(
        document.body.querySelectorAll<HTMLInputElement>('input[placeholder="name@example.com"]'),
      );
    }

    it("invites only the people ticked, each with their access role", async () => {
      const { onAdd } = renderModal({ canGrantElevatedRoles: true });
      const firstNames = getFirstNameInputs();
      const lastNames = getLastNameInputs();
      const emails = getEmailInputs();
      for (const [index, name] of ["Jane", "Omar", "Ruth"].entries()) {
        await userEvent.type(firstNames[index]!, name);
        await userEvent.type(lastNames[index]!, "Doe");
      }
      await userEvent.type(emails[0]!, "jane@calmhaven.org");
      await userEvent.type(emails[1]!, "omar@calmhaven.org");

      // Ruth has no email, so she gets no invite option.
      const inviteBoxes = screen.getAllByRole("checkbox", { name: /Invite to the app/ });
      expect(inviteBoxes).toHaveLength(2);
      await userEvent.click(inviteBoxes[1]!);

      await userEvent.click(screen.getByRole("button", { name: "Access role" }));
      await userEvent.click(screen.getByRole("option", { name: "Admin" }));

      expect(screen.getByText("We'll email 1 invite.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Add 3 & invite 1" }));

      expect(onAdd.mock.calls[0][0]).toHaveLength(3);
      expect(onAdd.mock.calls[0][1]).toEqual([{ email: "jane@calmhaven.org", role: "admin" }]);
    });

    it("lets an Admin invite as a User only, and says why (F-238)", async () => {
      const { onAdd } = renderModal();
      await userEvent.type(getFirstNameInputs()[0]!, "Jane");
      await userEvent.type(getLastNameInputs()[0]!, "Doe");
      await userEvent.type(getEmailInputs()[0]!, "jane@calmhaven.org");

      expect(screen.queryByRole("button", { name: "Access role" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Set everyone's access role" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("Only a Super Admin can invite someone as an Admin."),
      ).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Add 1 & invite 1" }));
      expect(onAdd.mock.calls[0][1]).toEqual([{ email: "jane@calmhaven.org", role: "user" }]);
    });

    it("sets everyone invited to one access role, which each can still change", async () => {
      const { onAdd } = renderModal({ canGrantElevatedRoles: true });
      const firstNames = getFirstNameInputs();
      const lastNames = getLastNameInputs();
      const emails = getEmailInputs();
      for (const [index, name] of ["Jane", "Omar"].entries()) {
        await userEvent.type(firstNames[index]!, name);
        await userEvent.type(lastNames[index]!, "Doe");
        await userEvent.type(emails[index]!, `${name.toLowerCase()}@calmhaven.org`);
      }
      const everyone = screen.getByRole("button", { name: "Set everyone's access role" });

      await userEvent.click(everyone);
      await userEvent.click(screen.getByRole("option", { name: "Admin" }));
      const rowRoles = screen.getAllByRole("button", { name: "Access role" });
      expect(rowRoles.map((button) => button.textContent)).toEqual(["Admin", "Admin"]);

      await userEvent.click(rowRoles[1]!);
      await userEvent.click(screen.getByRole("option", { name: "User" }));
      expect(everyone).toHaveTextContent("Mixed");

      await userEvent.click(screen.getByRole("button", { name: "Add 2 & invite 2" }));
      expect(onAdd.mock.calls[0][1]).toEqual([
        { email: "jane@calmhaven.org", role: "admin" },
        { email: "omar@calmhaven.org", role: "user" },
      ]);
    });

    it("shows the bulk invite controls only once they reach two people", async () => {
      renderModal({ canGrantElevatedRoles: true });
      const everyoneControls = () => [
        screen.queryByRole("checkbox", { name: "Invite everyone with an email" }),
        screen.queryByRole("button", { name: "Set everyone's access role" }),
      ];
      expect(everyoneControls()).toEqual([null, null]);

      await userEvent.type(getEmailInputs()[0]!, "jane@calmhaven.org");
      expect(everyoneControls()).toEqual([null, null]);

      await userEvent.type(getEmailInputs()[1]!, "omar@calmhaven.org");
      expect(everyoneControls().every(Boolean)).toBe(true);

      await userEvent.click(screen.getAllByRole("checkbox", { name: "Invite to the app" })[1]!);
      expect(
        screen.queryByRole("button", { name: "Set everyone's access role" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("checkbox", { name: "Invite everyone with an email" }),
      ).toBeInTheDocument();
    });

    it("ticks and clears everyone with an email at once", async () => {
      renderModal();
      await userEvent.type(getEmailInputs()[0]!, "jane@calmhaven.org");
      await userEvent.type(getEmailInputs()[1]!, "omar@calmhaven.org");
      const all = screen.getByRole("checkbox", { name: "Invite everyone with an email" });
      expect(all).toBeChecked();

      await userEvent.click(all);
      for (const row of screen.getAllByRole("checkbox", { name: "Invite to the app" })) {
        expect(row).not.toBeChecked();
      }
      expect(all).not.toBeChecked();
    });
  });

  describe("Toggles", () => {
    it("clicking a focus area button selects it; resulting submission includes that focus area", async () => {
      const onAdd = vi.fn();
      render(
        <AddEmployeeModal
          focusAreas={focusAreas}
          certifications={defaultCertifications}
          onAdd={onAdd}
          onClose={vi.fn()}
        />,
      );
      const firstNameInputs = getFirstNameInputs();
      const lastNameInputs = getLastNameInputs();
      await userEvent.type(firstNameInputs[0], "Test");
      await userEvent.type(lastNameInputs[0], "User");

      // Click South in the first row to add it
      const allSouthBtns = Array.from(document.body.querySelectorAll("button")).filter(
        (b) => b.textContent === "South",
      );
      await userEvent.click(allSouthBtns[0]);

      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      await userEvent.click(submitBtn);

      const calledWithArg = onAdd.mock.calls[0][0];
      expect(calledWithArg[0].focusAreaIds).toContain(2);
    });

    it("clicking a focus area button twice returns to original state", async () => {
      const onAdd = vi.fn();
      render(
        <AddEmployeeModal
          focusAreas={focusAreas}
          certifications={defaultCertifications}
          onAdd={onAdd}
          onClose={vi.fn()}
        />,
      );
      const firstNameInputs = getFirstNameInputs();
      const lastNameInputs = getLastNameInputs();
      await userEvent.type(firstNameInputs[0], "Test");
      await userEvent.type(lastNameInputs[0], "User");

      // North is selected by default in first row; click twice
      const allNorthBtns = Array.from(document.body.querySelectorAll("button")).filter(
        (b) => b.textContent === "North",
      );
      await userEvent.click(allNorthBtns[0]);
      await userEvent.click(allNorthBtns[0]);

      const submitBtn = screen.getByRole("button", { name: /Add.*Staff Member/i });
      await userEvent.click(submitBtn);

      const calledWithArg = onAdd.mock.calls[0][0];
      expect(calledWithArg[0].focusAreaIds).toContain(1);
    });
  });

  describe("Close", () => {
    it("clicking the close button calls onClose", async () => {
      const { onClose } = renderModal();
      await userEvent.click(screen.getByRole("button", { name: "Close modal" }));
      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    });

    it("prompts before closing when rows have unsaved changes", async () => {
      const user = userEvent.setup();
      const { onClose } = renderModal();

      await user.type(getFirstNameInputs()[0], "Alice");
      await user.click(screen.getByRole("button", { name: "Close modal" }));

      expect(
        screen.getByRole("alertdialog", { name: /discard your changes/i }),
      ).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: /keep editing/i }));
      expect(
        screen.queryByRole("alertdialog", { name: /discard your changes/i }),
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Close modal" }));
      await user.click(screen.getByRole("button", { name: /^discard$/i }));

      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  describe("Property Tests", () => {
    // Feature: ui-ux-test-suite, Property 6: Focus area toggle idempotency
    // Validates: Requirements 6.6, 8.3
    it("toggling a focus area button twice returns selection to its original state", async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.stringMatching(/^\S[\s\S]{0,14}$/).filter((s) => s.trim().length > 0),
            { minLength: 1, maxLength: 6 },
          ),
          fc.integer({ min: 0, max: 5 }),
          async (focusAreaNames, indexSeed) => {
            // Deduplicate and trim focus area names to avoid RTL accessible-name normalization issues
            const uniqueNames = [...new Set(focusAreaNames.map((n) => n.trim()))].filter(
              (n) => n.length > 0,
            );
            if (uniqueNames.length === 0) return;

            const focusAreaIndex = indexSeed % uniqueNames.length;
            const focusAreaToToggle = uniqueNames[focusAreaIndex];

            const testFocusAreas: FocusArea[] = uniqueNames.map((name, i) => ({
              id: i + 1,
              orgId: "org-1",
              name,
              sortOrder: i + 1,
              departmentId: null,
              version: 0,
            }));

            const onAdd = vi.fn();
            const onClose = vi.fn();
            const { unmount } = render(
              <AddEmployeeModal
                focusAreas={testFocusAreas}
                certifications={defaultCertifications}
                onAdd={onAdd}
                onClose={onClose}
              />,
            );

            // Find the focus area buttons in the first row.
            // We locate focus area buttons by matching their exact textContent to the focus area name.
            const findFocusAreaBtnInFirstRow = (name: string): HTMLElement => {
              const allBtns = document.body.querySelectorAll("button");
              const btn = Array.from(allBtns).find((b) => b.textContent === name);
              if (!btn) throw new Error(`Focus area button not found: "${name}"`);
              return btn as HTMLElement;
            };

            // Helper: read which focus area buttons are active in the first row
            // using the shared selectable-tag pressed semantics.
            const getActiveFocusAreasInFirstRow = () =>
              uniqueNames.filter((name) => {
                const btn = findFocusAreaBtnInFirstRow(name);
                return btn.getAttribute("aria-pressed") === "true";
              });

            // Record initial selection
            const initialActive = getActiveFocusAreasInFirstRow();

            // Toggle the chosen focus area once, then back
            const toggleBtn = findFocusAreaBtnInFirstRow(focusAreaToToggle);
            fireEvent.click(toggleBtn);
            fireEvent.click(toggleBtn);

            // Record final selection — must equal initial
            const finalActive = getActiveFocusAreasInFirstRow();
            expect(finalActive.slice().sort()).toEqual(initialActive.slice().sort());

            unmount();
            cleanup();
          },
        ),
        { numRuns: 25 },
      );
    }, 15000);
  });
});
