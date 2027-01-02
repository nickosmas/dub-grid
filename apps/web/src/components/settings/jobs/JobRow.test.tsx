import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Link from "next/link";
import { beforeEach, describe, expect, it, vi } from "vitest";
import JobsSettings from "@/components/settings/Jobs";
import { NavigationGuardProvider } from "@/components/NavigationGuardProvider";
import { checkJobDependencies, upsertJobDefinition } from "@/features/settings/client";
import type { Department, FocusArea, JobDefinition, NamedItem, ShiftCategory } from "@/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/features/settings/client", () => ({
  upsertJobDefinition: vi.fn(),
  deleteJobDefinition: vi.fn(),
  checkJobDependencies: vi.fn(),
  fetchShiftWithoutJobUsage: vi.fn(),
}));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const nursing = {
  id: 1,
  orgId: "org-1",
  name: "Nursing",
  type: "scheduled",
  sortOrder: 0,
} as Department;
const areas = [
  { id: 1, orgId: "org-1", name: "North", departmentId: 1, sortOrder: 0 },
  { id: 2, orgId: "org-1", name: "South", departmentId: 1, sortOrder: 1 },
] as FocusArea[];
const shifts = [
  { id: 10, name: "Day Shift", abbr: "D", focusAreaId: 1, startTime: "07:00", endTime: "15:00" },
  { id: 11, name: "Day Shift", abbr: "D", focusAreaId: 2, startTime: "06:00", endTime: "14:00" },
].map((shift, sortOrder) => ({
  ...shift,
  orgId: "org-1",
  sortOrder,
  color: "#BFDBFE",
})) as ShiftCategory[];
const roles = [
  { id: 7, orgId: "org-1", name: "Supervisor", abbr: "SUP", sortOrder: 0 },
  { id: 8, orgId: "org-1", name: "Mentor", abbr: "MEN", sortOrder: 1 },
] as NamedItem[];
const certifications = [
  { id: 3, orgId: "org-1", name: "JLCSN", abbr: "JL", sortOrder: 0 },
] as NamedItem[];

const lead: JobDefinition = {
  id: 20,
  orgId: "org-1",
  name: "Shift Lead",
  abbr: "SL",
  showOnGrid: true,
  assignmentMode: "with_shift",
  eligibilityMode: "and",
  focusAreaId: 1,
  focusAreaIds: [1, 2],
  departmentIds: [1],
  applicableShiftIds: [10, 11],
  eligibleRoleIds: [7],
  requiredCertificationIds: [3],
  color: "",
  border: "",
  text: "",
  shiftTimeOverrides: { "11": { startTime: "08:00", endTime: "14:00" } },
  shiftColorOverrides: {},
  defaultStartTime: null,
  defaultEndTime: null,
  defaultDurationHours: null,
  defaultDurationMinutes: null,
  sortOrder: 0,
  systemKey: null,
  archivedAt: null,
};

const visiting = { ...nursing, id: 2, name: "Visiting", sortOrder: 1 } as Department;
const visitingArea = {
  id: 3,
  orgId: "org-1",
  name: "Visiting team",
  departmentId: 2,
  sortOrder: 2,
} as FocusArea;

function renderJobs({
  canManage = true,
  withVisiting = false,
}: { canManage?: boolean; withVisiting?: boolean } = {}) {
  render(
    <NavigationGuardProvider>
      <Link href="/people">People</Link>
      <JobsSettings
        jobs={[lead]}
        orgId="org-1"
        orgRoles={roles}
        certifications={certifications}
        departments={withVisiting ? [nursing, visiting] : [nursing]}
        focusAreas={withVisiting ? [...areas, visitingArea] : areas}
        shiftCategories={shifts}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions={canManage}
      />
    </NavigationGuardProvider>,
  );
}

beforeEach(() => {
  vi.mocked(upsertJobDefinition).mockReset();
  vi.mocked(checkJobDependencies).mockReset();
});

describe("a job in Settings", () => {
  it("takes a department's only area with it, and never asks for that area", async () => {
    const user = userEvent.setup();
    renderJobs({ withVisiting: true });
    await user.click(screen.getByRole("button", { name: /^Add scheduled job/ }));
    await user.type(screen.getByLabelText(/Job name/), "Driver");

    await user.click(screen.getByRole("button", { name: "Visiting" }));

    expect(screen.queryByRole("button", { name: "Visiting team" })).not.toBeInTheDocument();
    expect(screen.queryByText("Choose at least one schedule area.")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Choose at least one (?!shift)/)).not.toBeInTheDocument();
  });

  it("says where, on which shifts and by whom it is worked while closed", () => {
    renderJobs();

    expect(screen.getByText("Supervisor, and certified as JLCSN")).toBeInTheDocument();
    expect(screen.getAllByText("North, South")).not.toHaveLength(0);
    // Two areas each have their own Day Shift.
    expect(screen.getAllByText("Day Shift")).not.toHaveLength(0);
    expect(screen.queryByText("Day Shift, Day Shift")).not.toBeInTheDocument();
  });

  it("names what a reset goes back to, and only for a shift that was changed", async () => {
    const user = userEvent.setup();
    renderJobs();
    await user.click(screen.getByRole("button", { name: "Edit Shift Lead" }));

    const resets = screen.getAllByRole("button", { name: /^Reset to shift time/ });
    expect(resets).toHaveLength(1);
    expect(resets[0]).toHaveAccessibleName(
      "Reset to shift time, 6:00 AM - 2:00 PM, for Day Shift, South",
    );
    await user.click(screen.getByRole("button", { name: /^Which shifts it is worked on/ }));
    expect(screen.getByText("2 of 2 shifts, 1 changed for this job")).toBeInTheDocument();
  });

  it("keeps an existing job's rule when something else changes", async () => {
    const user = userEvent.setup();
    vi.mocked(upsertJobDefinition).mockResolvedValue(lead);
    renderJobs();
    await user.click(screen.getByRole("button", { name: "Edit Shift Lead" }));

    expect(
      screen.getByRole("button", { name: "A role and a certification", pressed: true }),
    ).toBeEnabled();
    await user.type(screen.getByLabelText("Job name"), "s");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(upsertJobDefinition).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 20,
          eligibilityMode: "and",
          shiftTimeOverrides: lead.shiftTimeOverrides,
        }),
      ),
    );
  });

  it("starts a new job at either list, once both lists ask for something", async () => {
    const user = userEvent.setup();
    renderJobs();
    await user.click(screen.getByRole("button", { name: "Add general job" }));

    const either = screen.getByRole("button", {
      name: "A role or a certification",
      pressed: true,
    });
    expect(either).toBeDisabled();
    expect(
      screen.getByText("Available once you choose roles and certifications."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Mentor" }));
    await user.click(screen.getByRole("checkbox", { name: "JLCSN" }));
    expect(either).toBeEnabled();
    expect(screen.getByText("At least one checked in either list.")).toBeInTheDocument();
  });

  it("closes the Shift only settings nobody has saved, and keeps the row", async () => {
    const user = userEvent.setup();
    renderJobs();
    await user.click(screen.getByRole("button", { name: "Edit Shift only" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("button", { name: "Edit Shift only" })).toHaveFocus();
  });

  it("asks before a link drops its edits", async () => {
    const user = userEvent.setup();
    renderJobs();
    await user.click(screen.getByRole("button", { name: "Edit Shift Lead" }));
    await user.type(screen.getByLabelText("Job name"), "s");
    await user.click(screen.getByRole("link", { name: "People" }));

    expect(screen.getByText("Save your changes?")).toBeInTheDocument();
  });

  it("says what uses a job before archiving it", async () => {
    const user = userEvent.setup();
    vi.mocked(checkJobDependencies).mockResolvedValue({
      hasDependencies: true,
      hasAnyReferences: true,
      summary: "Used by 3 upcoming shifts",
    } as Awaited<ReturnType<typeof checkJobDependencies>>);
    renderJobs();
    await user.click(screen.getByRole("button", { name: "Edit Shift Lead" }));
    await user.click(screen.getByRole("button", { name: "Archive" }));

    const dialog = await screen.findByRole("alertdialog", { name: 'Archive "Shift Lead"?' });
    expect(within(dialog).getByText(/used by 3 upcoming shifts/)).toBeInTheDocument();
  });

  it("opens for someone who can only look, with nothing to change", async () => {
    const user = userEvent.setup();
    renderJobs({ canManage: false });
    expect(screen.queryByRole("button", { name: /^Add / })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "View Shift Lead" }));

    expect(screen.getByLabelText("Job name")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "North" }));
    expect(screen.getByRole("button", { name: "North", pressed: true })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("checkbox", { name: "Mentor" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^(Archive|Reset|Select all|Clear all)/ })).toBe(
      null,
    );
  });
});
