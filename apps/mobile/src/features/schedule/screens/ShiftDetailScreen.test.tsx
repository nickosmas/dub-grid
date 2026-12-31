import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../test/native";

const useMutation = vi.fn();
const useQuery = vi.fn();
const useQueryClient = vi.fn();
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const useLocalSearchParams = vi.fn();
const routerReplace = vi.fn();
const routerPush = vi.fn();
const pushToast = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("@tanstack/react-query", () => ({
  onlineManager: {
    isOnline: () => true,
  },
  useMutation,
  useQuery,
  useQueryClient,
}));

vi.mock("expo-router", () => ({
  router: {
    push: routerPush,
    replace: routerReplace,
  },
  useLocalSearchParams,
  useIsFocused: () => true,
  Stack: {
    Screen: ({ options }: { options?: { title?: string } }) =>
      options?.title ? <h1>{options.title}</h1> : null,
  },
}));

vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("../../calm-home/components/CalmBackdrop", () => ({ CalmBackdrop: () => null }));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

let ShiftDetailScreen: (typeof import("./ShiftDetailScreen"))["default"];

beforeAll(async () => {
  ShiftDetailScreen = (await import("./ShiftDetailScreen")).default;
});

describe("ShiftDetailScreen", () => {
  function confirmDialog(label: string) {
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: label }));
  }

  function selectFridaySwapDate() {
    fireEvent.click(screen.getByLabelText("Show eligible teammates for Friday, April 17, 2026"));
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-04-15T19:00:00.000Z"));
    useMutation.mockReset();
    useQuery.mockReset();
    useQueryClient.mockReset();
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    useLocalSearchParams.mockReset();
    pushToast.mockReset();
    routerReplace.mockReset();
    routerPush.mockReset();

    useAccessToken.mockReturnValue("token-123");
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-1",
      date: "2026-04-16",
      rangeStart: "2026-04-16",
      rangeEnd: "2026-04-22",
      source: "mine",
    });
    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: {
          id: "emp-1",
          firstName: "Alex",
          lastName: "Kim",
          status: "active",
          focusAreaIds: [1, 2],
        },
        currentOrg: {
          timezone: "America/Los_Angeles",
          shiftDisplayMode: "code",
          labels: {
            focusArea: "Focus Areas",
          },
        },
        focusAreas: [
          {
            id: 1,
            name: "Emergency",
          },
          {
            id: 2,
            name: "ICU",
          },
        ],
        effectiveRole: "admin",
        permissions: {
          canViewSchedule: true,
          canApproveShiftRequests: true,
          canManageEmployees: true,
        },
        absenceTypes: [
          {
            id: 1,
            label: "Sick",
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQueryClient.mockReturnValue({
      invalidateQueries: vi.fn(),
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[1] === "people") {
        return {
          data: {
            people: [
              {
                id: "emp-1",
                firstName: "Alex",
                lastName: "Kim",
                employmentType: "full_time",
                status: "active",
                statusChangedAt: null,
                statusNote: "",
                certificationId: null,
                roleIds: [],
                seniority: 2,
                focusAreaIds: [1, 2],
                phone: "",
                email: "alex@example.com",
                contactNotes: "",
                userId: null,
                departmentIds: [],
                deptAdminIds: [],
                version: 0,
                pendingInvitation: null,
              },
              {
                id: "emp-6",
                firstName: "Jordan",
                lastName: "Lee",
                employmentType: "full_time",
                status: "active",
                statusChangedAt: null,
                statusNote: "",
                certificationId: null,
                roleIds: [],
                seniority: 3,
                focusAreaIds: [2],
                phone: "",
                email: "jordan@example.com",
                contactNotes: "",
                userId: null,
                departmentIds: [],
                deptAdminIds: [],
                version: 0,
                pendingInvitation: null,
              },
              {
                id: "emp-8",
                firstName: "Zoe",
                lastName: "Adams",
                employmentType: "full_time",
                status: "active",
                statusChangedAt: null,
                statusNote: "",
                certificationId: null,
                roleIds: [],
                seniority: 1,
                focusAreaIds: [2],
                phone: "",
                email: "zoe@example.com",
                contactNotes: "",
                userId: null,
                departmentIds: [],
                deptAdminIds: [],
                version: 0,
                pendingInvitation: null,
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-2",
                employeeName: "Bri Shaw",
                date: "2026-04-16",
                assignmentIds: [1],
                shiftLabel: "D",
                assignmentLabel: "D",
                shiftName: "Day Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "07:00:00",
                endTime: "15:00:00",
                customStartTime: null,
                customEndTime: null,
                segments: [
                  {
                    shiftName: "Day Shift",
                    jobName: "Supervisor",
                    jobColor: "#EEF2FF",
                    jobBorderColor: "#C7D2FE",
                    jobTextColor: "#4F46E5",
                    startTime: "07:00:00",
                    endTime: "15:00:00",
                    displayFocusAreaName: "Emergency",
                  },
                ],
                change: {
                  kind: "modified",
                  previousPresentation: {
                    label: "N",
                    shiftName: "Night Shift",
                    focusAreaId: 1,
                    focusAreaName: "Emergency",
                    displayFocusAreaName: "Emergency",
                    startTime: "23:00:00",
                    endTime: "07:00:00",
                    segments: [
                      {
                        shiftId: 3,
                        label: "N",
                        shiftName: "Night Shift",
                        startTime: "23:00:00",
                        endTime: "07:00:00",
                        displayFocusAreaName: "Emergency",
                      },
                    ],
                  },
                },
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-1",
                employeeName: "Alex Kim",
                date: "2026-04-16",
                assignmentIds: [1],
                shiftLabel: "D",
                assignmentLabel: "D",
                shiftName: "Day Shift",
                absenceTypeId: null,
                focusAreaId: 2,
                focusAreaName: "ICU",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "ICU",
                startTime: "07:00:00",
                endTime: "15:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-17",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                segments: [
                  {
                    shiftId: 2,
                    shiftName: "Evening Shift",
                    jobName: "Lead",
                    startTime: "15:00:00",
                    endTime: "23:00:00",
                    displayFocusAreaName: "Emergency",
                  },
                ],
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-6",
                employeeName: "Jordan Lee",
                date: "2026-04-16",
                assignmentIds: [1],
                shiftLabel: "D",
                assignmentLabel: "D",
                shiftName: "Day Shift",
                absenceTypeId: null,
                focusAreaId: 2,
                focusAreaName: "ICU",
                employeeFocusAreaIds: [2],
                displayFocusAreaName: "ICU",
                startTime: "07:00:00",
                endTime: "15:00:00",
                customStartTime: null,
                customEndTime: null,
                segments: [
                  {
                    shiftName: "Day Shift",
                    jobName: "Nurse",
                    jobColor: "#ECFEFF",
                    jobBorderColor: "#A5F3FC",
                    jobTextColor: "#0E7490",
                    startTime: "07:00:00",
                    endTime: "15:00:00",
                    displayFocusAreaName: "ICU",
                  },
                ],
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-4",
                employeeName: "Sam Rivera",
                date: "2026-04-30",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              employeeFocusAreaIds: [1, 2],
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              segments: [
                {
                  shiftName: "Day Shift",
                  jobName: "Mentor",
                  jobColor: "#FFFBEB",
                  jobBorderColor: "#FDE68A",
                  jobTextColor: "#B45309",
                  startTime: "07:00:00",
                  endTime: "15:00:00",
                  displayFocusAreaName: "ICU",
                  isMentored: true,
                },
              ],
              indicators: [
                {
                  indicatorTypeId: 1,
                  focusAreaId: 2,
                  name: "Training",
                  color: "#378ADD",
                  state: "published",
                },
                {
                  indicatorTypeId: 2,
                  focusAreaId: null,
                  name: "Float",
                  color: "#E24B4A",
                  state: "draft_added",
                },
              ],
              change: {
                kind: "modified",
                previousPresentation: {
                  label: "E",
                  shiftName: "Evening Shift",
                  focusAreaId: 1,
                  focusAreaName: "Emergency",
                  displayFocusAreaName: "Emergency",
                  startTime: "15:00:00",
                  endTime: "23:00:00",
                  segments: [
                    {
                      shiftId: 2,
                      label: "E",
                      shiftName: "Evening Shift",
                      startTime: "15:00:00",
                      endTime: "23:00:00",
                      displayFocusAreaName: "Emergency",
                    },
                  ],
                },
                fields: {
                  fields: [
                    { key: "shift", now: "Day Shift", was: "Evening Shift" },
                    { key: "focusArea", now: "ICU", was: "Emergency" },
                    { key: "time", now: "7:00 AM - 3:00 PM", was: "3:00 PM - 11:00 PM" },
                  ],
                  wasSummary: null,
                },
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows concise metadata and flat shiftmates for the selected shift", () => {
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    // The card's date tile names the day, so the header doesn't repeat it.
    expect(screen.getByLabelText("Thu, Apr 16")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Thu, Apr 16" })).not.toBeInTheDocument();
    expect(screen.getByText("Time · 8h")).toBeInTheDocument();
    expect(screen.queryByText("Thursday, April 16, 2026")).not.toBeInTheDocument();
    expect(screen.getByText("Mentor")).toBeInTheDocument();
    expect(screen.getByText("(Mentored)")).toBeInTheDocument();
    const mentoredJobPill = screen.getByLabelText("Job Mentor mentored assignment");
    expect(mentoredJobPill).toHaveTextContent("Mentor");
    expect(mentoredJobPill).toHaveTextContent("(Mentored)");
    expect(mentoredJobPill).not.toHaveTextContent("(MENTORED)");
    expect(screen.getByText("ICU")).toBeInTheDocument();
    expect(screen.getByLabelText("Focus area ICU")).toBeInTheDocument();
    expect(screen.queryByText(/Assignment: Training, Float/)).not.toBeInTheDocument();
    expect(screen.queryByText("Indicators")).not.toBeInTheDocument();
    const notes = screen.getByTestId("shift-detail-schedule-notes");
    expect(within(notes).getByText("Schedule notes")).toBeInTheDocument();
    expect(
      within(notes).getByLabelText("Schedule notes: Training; Float, added, not published"),
    ).toHaveTextContent("Training, Float (added, not published)");
    expect(screen.getByText("Working with you")).toBeInTheDocument();
    expect(screen.getByText("Jordan Lee")).toBeInTheDocument();
    expect(screen.getByText("Nurse")).toBeInTheDocument();
    expect(screen.queryByText("Bri Shaw")).not.toBeInTheDocument();
    expect(screen.queryByText("Emergency")).not.toBeInTheDocument();
    expect(screen.getByText("Jordan Lee").closest("article")).toBeNull();
    const detailCardText = screen.getByTestId("shift-detail-card").textContent;
    expect(detailCardText).toBeDefined();
    expect(detailCardText!.indexOf("Day Shift")).toBeLessThan(detailCardText!.indexOf("Mentor"));
    expect(detailCardText!.indexOf("Mentor")).toBeLessThan(detailCardText!.indexOf("ICU"));
    // The focus area comes before the time, as on Home's card.
    expect(detailCardText!.indexOf("ICU")).toBeLessThan(
      detailCardText!.indexOf("7:00 AM - 3:00 PM"),
    );
    // Each fact wears its label, which is read aloud with it.
    const detailCard = within(screen.getByTestId("shift-detail-card"));
    expect(detailCard.getByText("Focus area")).toBeInTheDocument();
    expect(detailCard.getByLabelText("Focus area ICU")).toBeInTheDocument();
    expect(detailCard.getByLabelText("Shift time 7:00 AM - 3:00 PM")).toBeInTheDocument();
    expect(screen.queryByText("Published by")).not.toBeInTheDocument();
    expect(screen.queryByText("Focus Areas")).not.toBeInTheDocument();
    expect(screen.queryByText("Employee")).not.toBeInTheDocument();
    expect(screen.queryByText("Alex Kim")).not.toBeInTheDocument();
    // A change is told once in What changed on Home (item 62), never on the shift.
    expect(detailCard.queryByText(/^Was /)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "See what changed" })).not.toBeInTheDocument();
  });

  function patchSelectedEntry(patch: Record<string, unknown>) {
    const base = useQuery.getMockImplementation();
    useQuery.mockImplementation((args: { queryKey: unknown[] }) => {
      const result = base?.(args);
      if (!result?.data?.entries) return result;
      return {
        ...result,
        data: {
          ...result.data,
          entries: result.data.entries.map((entry: { employeeId: string; date: string }) =>
            entry.employeeId === "emp-1" && entry.date === "2026-04-16"
              ? { ...entry, ...patch }
              : entry,
          ),
        },
      };
    });
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });
  }

  it("lists a double shift's schedule notes under the shift each belongs to", () => {
    patchSelectedEntry({
      assignmentIds: [1, 2],
      shiftName: "Day Shift / Evening Shift",
      endTime: "23:00:00",
      segments: [
        {
          shiftId: 1,
          jobId: 5,
          shiftName: "Day Shift",
          startTime: "07:00:00",
          endTime: "15:00:00",
          focusAreaId: 2,
          displayFocusAreaName: "ICU",
        },
        {
          shiftId: 2,
          jobId: 5,
          shiftName: "Evening Shift",
          startTime: "15:00:00",
          endTime: "23:00:00",
          focusAreaId: 3,
          displayFocusAreaName: "Rehab",
        },
      ],
      indicators: [
        {
          indicatorTypeId: 1,
          focusAreaId: 2,
          shiftId: 1,
          jobId: 5,
          name: "Training",
          color: "#378ADD",
          state: "published",
        },
        {
          indicatorTypeId: 2,
          focusAreaId: 3,
          shiftId: 2,
          jobId: 5,
          name: "Float",
          color: "#E24B4A",
          state: "published",
        },
        {
          indicatorTypeId: 3,
          focusAreaId: 3,
          shiftId: 2,
          jobId: 5,
          name: "New hire",
          color: "#1D9E75",
          state: "draft_removed",
        },
      ],
    });

    render(<ShiftDetailScreen />);

    // Each shift's notes sit under that shift, not in one block after them.
    expect(screen.queryByTestId("shift-detail-schedule-notes")).toBeNull();
    const card = screen.getByTestId("shift-detail-card");
    expect(card.textContent).toMatch(/Day Shift.*Training.*Evening Shift.*Float, New hire/);
    expect(
      within(card).getByLabelText("Schedule notes: Float; New hire, removed, not published"),
    ).toBeInTheDocument();
  });

  it("shows no schedule notes row for a shift without notes", () => {
    patchSelectedEntry({ indicators: [] });

    render(<ShiftDetailScreen />);

    expect(screen.queryByTestId("shift-detail-schedule-notes")).toBeNull();
    expect(screen.queryByText("Schedule notes")).toBeNull();
  });

  it("does not show Working with for general shifts", () => {
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-2",
                employeeName: "Bri Shaw",
                date: "2026-04-16",
                assignmentIds: [30],
                shiftLabel: "ADM",
                assignmentLabel: "ADM",
                shiftName: "Admin",
                absenceTypeId: null,
                focusAreaId: null,
                focusAreaName: null,
                displayFocusAreaName: null,
                startTime: "09:00:00",
                endTime: "17:00:00",
                customStartTime: null,
                customEndTime: null,
                segments: [
                  {
                    shiftId: null,
                    jobId: 30,
                    label: "ADM",
                    shiftName: "Admin",
                    jobName: "Admin",
                    shiftStartTime: null,
                    shiftEndTime: null,
                    startTime: "09:00:00",
                    endTime: "17:00:00",
                    displayFocusAreaName: null,
                  },
                ],
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [30],
              shiftLabel: "ADM",
              assignmentLabel: "ADM",
              shiftName: "Admin",
              absenceTypeId: null,
              focusAreaId: null,
              focusAreaName: null,
              displayFocusAreaName: null,
              startTime: "09:00:00",
              endTime: "17:00:00",
              customStartTime: null,
              customEndTime: null,
              segments: [
                {
                  shiftId: null,
                  jobId: 30,
                  label: "ADM",
                  shiftName: "Admin",
                  jobName: "Admin",
                  shiftStartTime: null,
                  shiftEndTime: null,
                  startTime: "09:00:00",
                  endTime: "17:00:00",
                  displayFocusAreaName: null,
                },
              ],
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });

    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.queryByText(/^Working with/)).not.toBeInTheDocument();
    expect(screen.queryByText("Bri Shaw")).not.toBeInTheDocument();
    expect(screen.queryByText("General shift")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Job Admin")).not.toBeInTheDocument();
  });

  it("shows another employee with plain time in the detail summary", () => {
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-2",
      date: "2026-04-16",
      rangeStart: "2026-04-16",
      rangeEnd: "2026-04-22",
      source: "team",
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.getByText("Day Shift")).toBeInTheDocument();
    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    expect(screen.getByLabelText("Focus area Emergency")).toBeInTheDocument();
    expect(screen.getAllByText("7:00 AM - 3:00 PM").length).toBeGreaterThan(0);
    const detailCardText = screen.getByTestId("shift-detail-card").textContent;
    expect(detailCardText).toBeDefined();
    expect(detailCardText!.indexOf("Day Shift")).toBeLessThan(
      detailCardText!.indexOf("Supervisor"),
    );
    expect(detailCardText!.indexOf("Supervisor")).toBeLessThan(detailCardText!.indexOf("Bri Shaw"));
    expect(detailCardText!.indexOf("Bri Shaw")).toBeLessThan(detailCardText!.indexOf("Emergency"));
    expect(detailCardText!.indexOf("Emergency")).toBeLessThan(
      detailCardText!.indexOf("7:00 AM - 3:00 PM"),
    );
    expect(detailCardText!.indexOf("Bri Shaw")).toBeGreaterThan(
      detailCardText!.indexOf("Day Shift"),
    );
    expect(screen.queryByText("Time")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Drop shift" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Swap" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
  });

  it("ends the shift card with when it was published and by whom", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });
    render(<ShiftDetailScreen />);

    const card = within(screen.getByTestId("shift-detail-card"));
    const footer = card.getByTestId("shift-detail-published-footer");
    expect(footer).toHaveTextContent("Published Apr 15, 11:30 AM by Mina Diaz");
    expect(screen.queryByText("Publication details")).toBeNull();
  });

  it("shows me as a shiftmate on another employee's shift detail", () => {
    const viewedEntry = {
      employeeId: "emp-2",
      employeeName: "Bri Shaw",
      date: "2026-04-16",
      assignmentIds: [2],
      shiftIds: [2],
      shiftLabel: "E",
      assignmentLabel: "E",
      shiftName: "Evening Shift",
      absenceTypeId: null,
      focusAreaId: 1,
      focusAreaName: "Emergency",
      employeeFocusAreaIds: [1, 2],
      displayFocusAreaName: "Emergency",
      startTime: "15:00:00",
      endTime: "23:00:00",
      customStartTime: null,
      customEndTime: null,
      segments: [
        {
          shiftId: 2,
          shiftName: "Evening Shift",
          jobName: "Supervisor",
          startTime: "15:00:00",
          endTime: "23:00:00",
          displayFocusAreaName: "Emergency",
        },
      ],
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };
    const myEarlierEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      assignmentIds: [1],
      shiftIds: [1],
      shiftLabel: "D",
      assignmentLabel: "D",
      shiftName: "Day Shift",
      absenceTypeId: null,
      focusAreaId: 1,
      focusAreaName: "Emergency",
      employeeFocusAreaIds: [1, 2],
      displayFocusAreaName: "Emergency",
      startTime: "07:00:00",
      endTime: "15:00:00",
      customStartTime: null,
      customEndTime: null,
      segments: [
        {
          shiftId: 1,
          shiftName: "Day Shift",
          jobName: "Nurse",
          startTime: "07:00:00",
          endTime: "15:00:00",
          displayFocusAreaName: "ICU",
        },
      ],
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };
    const myEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      assignmentIds: [2],
      shiftIds: [2],
      shiftLabel: "E",
      assignmentLabel: "E",
      shiftName: "Evening Shift",
      absenceTypeId: null,
      focusAreaId: 1,
      focusAreaName: "Emergency",
      employeeFocusAreaIds: [1, 2],
      displayFocusAreaName: "Emergency",
      startTime: "15:00:00",
      endTime: "23:00:00",
      customStartTime: null,
      customEndTime: null,
      segments: [
        {
          shiftId: 2,
          shiftName: "Evening Shift",
          jobName: "Mentor",
          startTime: "15:00:00",
          endTime: "23:00:00",
          displayFocusAreaName: "Emergency",
        },
      ],
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };

    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-2",
      date: "2026-04-16",
      rangeStart: "2026-04-16",
      rangeEnd: "2026-04-22",
      source: "team",
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [viewedEntry],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [myEarlierEntry, myEntry],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    expect(screen.getByText("Working with")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.queryByText("Alex Kim")).not.toBeInTheDocument();
    expect(screen.getByText("Mentor")).toBeInTheDocument();
  });

  it("shows multi-shift detail segments inside the same card", () => {
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      assignmentIds: [1, 2],
      shiftLabel: "D/E",
      assignmentLabel: "D/E",
      shiftName: "Day Shift / Evening Shift",
      absenceTypeId: null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      displayFocusAreaName: "ICU",
      startTime: "07:00:00",
      endTime: "23:00:00",
      customStartTime: "07:30:00|15:30:00",
      customEndTime: "15:30:00|23:30:00",
      segments: [
        {
          shiftId: 1,
          shiftName: "Day Shift",
          jobName: "Nurse",
          startTime: "07:30:00",
          endTime: "15:30:00",
          displayFocusAreaName: "ICU",
        },
        {
          shiftId: 2,
          shiftName: "Evening Shift",
          startTime: "15:30:00",
          endTime: "23:30:00",
          displayFocusAreaName: null,
          isMentored: true,
        },
      ],
      change: {
        kind: "modified",
        previousPresentation: {
          label: "ADM/D",
          shiftName: "Admin / Day Shift",
          focusAreaId: 1,
          focusAreaName: "Emergency",
          displayFocusAreaName: "Emergency",
          startTime: "07:30:00",
          endTime: "23:30:00",
          segments: [
            {
              shiftId: null,
              label: "ADM",
              shiftName: "Admin",
              startTime: "07:30:00",
              endTime: "15:30:00",
              // Cached general-shift focus data must not appear in the sheet.
              displayFocusAreaName: "ICU",
            },
            {
              shiftId: 1,
              label: "D",
              shiftName: "Day Shift",
              startTime: "15:30:00",
              endTime: "23:30:00",
              displayFocusAreaName: "Emergency",
            },
          ],
        },
      },
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              selectedEntry,
              {
                employeeId: "emp-2",
                employeeName: "Bri Shaw",
                date: "2026-04-16",
                shiftName: "Day Shift",
                absenceTypeId: null,
                focusAreaId: 2,
                focusAreaName: "ICU",
                displayFocusAreaName: "ICU",
                employeeFocusAreaIds: [2],
                startTime: "07:30:00",
                endTime: "15:30:00",
                segments: [
                  {
                    shiftId: 1,
                    shiftName: "Day Shift",
                    jobName: "Nurse",
                    startTime: "07:30:00",
                    endTime: "15:30:00",
                    displayFocusAreaName: "ICU",
                  },
                ],
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-16",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 2,
                focusAreaName: "ICU",
                displayFocusAreaName: "ICU",
                employeeFocusAreaIds: [2],
                startTime: "15:30:00",
                endTime: "23:30:00",
                segments: [
                  {
                    shiftId: 2,
                    shiftName: "Evening Shift",
                    jobName: "Lead",
                    startTime: "15:30:00",
                    endTime: "23:30:00",
                    displayFocusAreaName: "ICU",
                  },
                ],
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [selectedEntry],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.getByText("Working with you")).toBeInTheDocument();
    expect(screen.queryByText("Shiftmates")).not.toBeInTheDocument();
    expect(screen.getByText("2 shifts")).toBeInTheDocument();
    expect(screen.queryByLabelText("Multiple shifts, 2 shifts")).toBeNull();
    expect(screen.queryByLabelText(/^Shift \d/)).toBeNull();
    // The canvas's card: the day's span and hours, and no "apply to the shift you choose" line.
    expect(screen.getByText("7:30 AM - 11:30 PM · 16h")).toBeInTheDocument();
    expect(
      screen.queryByText("Drop and swap actions apply to the shift you choose."),
    ).not.toBeInTheDocument();
    const detailCard = screen.getByTestId("shift-detail-card");

    expect(detailCard).toHaveTextContent("Day Shift");
    expect(detailCard).toHaveTextContent("Evening Shift");
    // No change pill on either shift (item 62): what changed is news on Home.
    expect(within(detailCard).queryByLabelText("Shift changed")).toBeNull();
    expect(screen.getAllByText("7:30 AM - 3:30 PM").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3:30 PM - 11:30 PM").length).toBeGreaterThan(0);
    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    expect(screen.getByText("Chris Hall")).toBeInTheDocument();
    expect(screen.getByLabelText("Mentored assignment")).toHaveTextContent("Mentored");
    expect(screen.queryByText("(Mentored)")).not.toBeInTheDocument();
    expect(screen.getAllByText("ICU").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
  });

  it("puts each of two shifts' status on the shift itself, with the bar on the one on duty", () => {
    const order = (text: string, ...words: string[]) =>
      words.every(
        (word, index) => index === 0 || text.indexOf(words[index - 1]!) < text.indexOf(word),
      );
    const segments = [
      {
        shiftId: 1,
        shiftName: "Day Shift",
        startTime: "07:30:00",
        endTime: "15:30:00",
        displayFocusAreaName: "ICU",
      },
      {
        shiftId: 2,
        shiftName: "Evening Shift",
        startTime: "15:30:00",
        endTime: "23:30:00",
        displayFocusAreaName: "ICU",
      },
    ];
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      state: {
        kind: "worked",
        segments: [
          { shiftId: 1, jobId: null, position: 0 },
          { shiftId: 2, jobId: null, position: 1 },
        ],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Day Shift",
        shiftName: "Day Shift",
        startTime: "07:30:00",
        endTime: "23:30:00",
        segments,
      },
      change: null,
      publishedAt: null,
      publishedByName: null,
      indicators: [],
    };
    useQuery.mockImplementation(() => ({
      data: { entries: [selectedEntry] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    // The day before: the first shift is next; the second has no status
    // (Scheduled goes, item 62).
    render(<ShiftDetailScreen />);
    let card = screen.getByTestId("shift-detail-card");
    expect(
      order(card.textContent ?? "", "2 shifts", "Upcoming", "Day Shift", "Evening Shift"),
    ).toBe(true);
    expect(within(card).queryByText("Scheduled")).toBeNull();
    expect(within(card).queryByText("On duty")).toBeNull();
    expect(within(card).queryByTestId("shift-progress-bar")).toBeNull();

    // 10:00 AM on the day, Los Angeles: the Day Shift is on duty, with its bar.
    cleanup();
    vi.setSystemTime(new Date("2026-04-16T17:00:00.000Z"));
    render(<ShiftDetailScreen />);
    card = screen.getByTestId("shift-detail-card");
    expect(
      order(
        card.textContent ?? "",
        "2 shifts",
        "On duty",
        "Day Shift",
        "Upcoming",
        "Evening Shift",
      ),
    ).toBe(true);
    expect(within(card).getAllByText("On duty")).toHaveLength(1);
    expect(within(card).getAllByTestId("shift-progress-bar")).toHaveLength(1);
  });

  it("says how a picked-up shift was got, on that shift only", () => {
    const dayKey = "11111111-1111-4111-8111-111111111111";
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      state: {
        kind: "worked",
        segments: [
          { shiftId: 1, jobId: null, position: 0, shiftKey: dayKey },
          { shiftId: 2, jobId: null, position: 1 },
        ],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Day Shift",
        shiftName: "Day Shift",
        startTime: "07:30:00",
        endTime: "23:30:00",
        segments: [
          {
            shiftId: 1,
            shiftName: "Day Shift",
            startTime: "07:30:00",
            endTime: "15:30:00",
            shiftKey: dayKey,
          },
          {
            shiftId: 2,
            shiftName: "Evening Shift",
            startTime: "15:30:00",
            endTime: "23:30:00",
            shiftKey: "22222222-2222-4222-8222-222222222222",
          },
        ],
      },
      change: null,
      publishedAt: null,
      publishedByName: null,
      indicators: [],
      requestResults: [
        {
          shiftKey: dayKey,
          employeeId: "emp-1",
          date: "2026-04-16",
          requestType: "pickup",
          fromOpenShift: false,
          otherEmployeeName: "Aisha Khan",
          approvedAt: "2026-04-15T21:14:00.000Z",
          approvedByName: "Dana Lee",
        },
      ],
    };
    useQuery.mockImplementation(() => ({
      data: { entries: [selectedEntry] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    const rows = screen.getAllByTestId("shift-detail-request-result");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain("Picked up from Aisha Khan");
    expect(rows[0]?.textContent).not.toContain("Day Shift:");
    expect(rows[0]?.textContent).toContain("Approved by Dana Lee, Apr 15, 2:14 PM");
  });

  it("crosses out a shift given away and says who picked it up", () => {
    patchSelectedEntry({
      departedShifts: [
        {
          shiftKey: "33333333-3333-4333-8333-333333333333",
          employeeId: "emp-1",
          date: "2026-04-16",
          role: "given",
          otherEmployeeName: "Aisha Khan",
          approvedAt: "2026-04-15T21:14:00.000Z",
          approvedByName: "Dana Lee",
          shift: { shiftId: 9, jobId: 2, start: null, end: null },
          display: {
            label: "Night Shift",
            jobName: null,
            focusAreaName: "ICU",
            timeLabel: "11:00 PM - 7:00 AM",
          },
        },
      ],
    });

    render(<ShiftDetailScreen />);

    const departed = screen.getByTestId("shift-detail-departed-shift");
    expect(departed.textContent).toContain("Night Shift");
    expect(departed.textContent).toContain("Picked up by Aisha Khan");
  });

  it("shows no request line on a shift kept as scheduled", () => {
    patchSelectedEntry({ requestResults: [] });

    render(<ShiftDetailScreen />);

    expect(screen.queryByTestId("shift-detail-request-result")).toBeNull();
  });

  it("lists two shifts in time order whichever was picked first", () => {
    const order = (text: string, ...words: string[]) =>
      words.every(
        (word, index) => index === 0 || text.indexOf(words[index - 1]!) < text.indexOf(word),
      );
    const segments = [
      {
        shiftId: 2,
        shiftName: "Evening Shift",
        startTime: "15:30:00",
        endTime: "23:30:00",
        displayFocusAreaName: "Sheltered Care",
      },
      {
        shiftId: 1,
        shiftName: "Day Shift",
        startTime: "07:00:00",
        endTime: "15:30:00",
        displayFocusAreaName: "Skilled Nursing",
      },
    ];
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      state: {
        kind: "worked",
        segments: [
          { shiftId: 2, jobId: null, position: 0 },
          { shiftId: 1, jobId: null, position: 1 },
        ],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Evening Shift",
        shiftName: "Evening Shift",
        startTime: "07:00:00",
        endTime: "23:30:00",
        segments,
      },
      change: null,
      publishedAt: null,
      publishedByName: null,
      indicators: [],
    };
    useQuery.mockImplementation(() => ({
      data: { entries: [selectedEntry] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);
    const card = screen.getByTestId("shift-detail-card");
    expect(
      order(card.textContent ?? "", "2 shifts", "Upcoming", "Day Shift", "Evening Shift"),
    ).toBe(true);
  });

  it("puts a request on a double in its own shift, leaving the other shift's actions", () => {
    const segments = [
      { shiftId: 1, jobId: 10, shiftName: "Day Shift", startTime: "07:30:00", endTime: "15:30:00" },
      {
        shiftId: 2,
        jobId: 10,
        shiftName: "Evening Shift",
        startTime: "15:30:00",
        endTime: "23:30:00",
      },
    ];
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      state: {
        kind: "worked",
        segments: [
          { shiftId: 1, jobId: 10, position: 0 },
          { shiftId: 2, jobId: 10, position: 1 },
        ],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Day Shift",
        shiftName: "Day Shift",
        startTime: "07:30:00",
        endTime: "23:30:00",
        segments,
      },
      change: null,
      publishedAt: null,
      publishedByName: null,
      indicators: [],
    };
    const eveningRequest = {
      id: "request-2",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-16",
      requesterPresentation: { segments: [segments[1]] },
      status: "open",
      type: "pickup",
      targetEmpId: null,
      targetName: null,
      absenceTypeId: null,
    };
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
      data:
        queryKey[1] === "requests"
          ? { requests: [eveningRequest], openShifts: [] }
          : { entries: [selectedEntry] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    expect(screen.getAllByTestId("pending-request-banner")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Drop Day Shift" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Drop Evening Shift" })).not.toBeInTheDocument();
    const card = screen.getByTestId("shift-detail-card").textContent ?? "";
    expect(card.indexOf("Evening Shift")).toBeLessThan(card.indexOf("Offered for pickup"));
  });

  it("shows no change pill on an edited double shift's segments", () => {
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      assignmentIds: [1, 2],
      shiftLabel: "D/E",
      assignmentLabel: "D/E",
      shiftName: "Day Shift / Evening Shift",
      absenceTypeId: null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      displayFocusAreaName: "ICU",
      startTime: "07:30:00",
      endTime: "23:30:00",
      segments: [
        {
          shiftId: 1,
          jobId: 10,
          shiftName: "Day Shift",
          jobName: "Nurse",
          startTime: "07:30:00",
          endTime: "15:30:00",
          displayFocusAreaName: "ICU",
        },
        {
          shiftId: 2,
          jobId: 20,
          shiftName: "Evening Shift",
          jobName: "Lead",
          startTime: "15:30:00",
          endTime: "23:30:00",
          displayFocusAreaName: "Emergency",
        },
      ],
      change: {
        kind: "modified",
        previousPresentation: {
          label: "D/E",
          shiftName: "Day Shift / Evening Shift",
          focusAreaId: 2,
          focusAreaName: "ICU",
          displayFocusAreaName: "ICU",
          startTime: "07:30:00",
          endTime: "23:30:00",
          segments: [
            {
              shiftId: 1,
              jobId: 10,
              shiftName: "Day Shift",
              jobName: "Nurse",
              startTime: "07:30:00",
              endTime: "15:30:00",
              displayFocusAreaName: "ICU",
            },
            {
              shiftId: 2,
              jobId: 20,
              shiftName: "Evening Shift",
              jobName: "Lead",
              startTime: "14:30:00",
              endTime: "23:30:00",
              displayFocusAreaName: "Emergency",
            },
          ],
        },
      },
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };

    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
      data:
        queryKey[1] === "requests"
          ? { requests: [], openShifts: [] }
          : { entries: [selectedEntry] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    const detailCard = within(screen.getByTestId("shift-detail-card"));
    expect(detailCard.queryAllByLabelText("Shift changed")).toHaveLength(0);
    expect(detailCard.getByLabelText("Job Lead")).toBeInTheDocument();
    expect(detailCard.getByText("ICU")).toBeInTheDocument();
    expect(detailCard.getByText("Emergency")).toBeInTheDocument();
  });

  it("shows no New pill on a second shift added to the day", () => {
    const daySegment = {
      shiftId: 1,
      jobId: 10,
      shiftName: "Day Shift",
      jobName: "Nurse",
      startTime: "07:30:00",
      endTime: "15:30:00",
      displayFocusAreaName: "ICU",
    };
    const eveningSegment = {
      shiftId: 2,
      jobId: 20,
      shiftName: "Evening Shift",
      jobName: "Lead",
      startTime: "15:30:00",
      endTime: "23:30:00",
      displayFocusAreaName: "ICU",
    };
    const selectedEntry = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      assignmentIds: [1, 2],
      shiftLabel: "D/E",
      assignmentLabel: "D/E",
      shiftName: "Day Shift / Evening Shift",
      absenceTypeId: null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      displayFocusAreaName: "ICU",
      startTime: "07:30:00",
      endTime: "23:30:00",
      segments: [daySegment, eveningSegment],
      change: {
        kind: "modified",
        previousPresentation: {
          label: "D",
          shiftName: "Day Shift",
          focusAreaId: 2,
          focusAreaName: "ICU",
          displayFocusAreaName: "ICU",
          startTime: "07:30:00",
          endTime: "15:30:00",
          segments: [daySegment],
        },
      },
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };

    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
      data:
        queryKey[1] === "requests"
          ? { requests: [], openShifts: [] }
          : { entries: [selectedEntry] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    const detailCard = within(screen.getByTestId("shift-detail-card"));
    expect(detailCard.queryByLabelText("Shift new")).toBeNull();
    expect(detailCard.queryByLabelText("Shift changed")).toBeNull();
    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
  });

  it("does not show drop and swap split-shift guidance for another employee", () => {
    const selectedEntry = {
      employeeId: "emp-2",
      employeeName: "Bri Shaw",
      date: "2026-04-16",
      assignmentIds: [1, 2],
      shiftLabel: "D/E",
      assignmentLabel: "D/E",
      shiftName: "Day Shift / Evening Shift",
      absenceTypeId: null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      displayFocusAreaName: "ICU",
      employeeFocusAreaIds: [2],
      startTime: "07:30:00",
      endTime: "23:30:00",
      segments: [
        {
          shiftId: 1,
          shiftName: "Day Shift",
          jobName: "Nurse",
          startTime: "07:30:00",
          endTime: "15:30:00",
          displayFocusAreaName: "ICU",
        },
        {
          shiftId: 2,
          shiftName: "Evening Shift",
          jobName: "Lead",
          startTime: "15:30:00",
          endTime: "23:30:00",
          displayFocusAreaName: "ICU",
        },
      ],
      publishedAt: "2026-04-15T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    };

    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-2",
      date: "2026-04-16",
      rangeStart: "2026-04-16",
      rangeEnd: "2026-04-22",
      source: "team",
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [selectedEntry],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.getByText("2 shifts")).toBeInTheDocument();
    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    expect(
      screen.queryByText("Drop and swap actions apply to the shift you choose."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Drop shift")).not.toBeInTheDocument();
    expect(screen.queryByText("Swap")).not.toBeInTheDocument();
  });

  it("shows your own absence as a calm day, with none of a shift's details", () => {
    useQuery.mockImplementation(() => ({
      data: {
        entries: [
          {
            employeeId: "emp-1",
            employeeName: "Alex Kim",
            date: "2026-04-16",
            assignmentIds: [],
            shiftLabel: "Off",
            assignmentLabel: null,
            shiftName: "Off Day",
            absenceTypeId: 1,
            focusAreaId: null,
            focusAreaName: null,
            startTime: null,
            endTime: null,
            customStartTime: null,
            customEndTime: null,
            change: {
              kind: "new",
              previousPresentation: null,
            },
            publishedAt: "2026-04-15T18:30:00.000Z",
            publishedByName: "Mina Diaz",
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));

    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.queryByText("Focus Areas")).not.toBeInTheDocument();
    expect(screen.queryByText("Unassigned")).not.toBeInTheDocument();
    expect(screen.queryByText("Time")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Working with/)).not.toBeInTheDocument();
    expect(screen.queryByText("Shift actions unavailable")).not.toBeInTheDocument();
    expect(screen.queryByText("Custom times unavailable")).not.toBeInTheDocument();
    expect(screen.getByTestId("calm-day")).toBeInTheDocument();
    expect(screen.getByText("Off Day")).toBeInTheDocument();
    expect(screen.queryByText(/Published/)).not.toBeInTheDocument();
    expect(screen.queryByText("Absence")).not.toBeInTheDocument();
    expect(screen.queryByText("Away")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
    expect(screen.queryByText(/drop or swap/i)).not.toBeInTheDocument();
  });

  it("names the general shift in plain text, with no label or pill", () => {
    useQuery.mockImplementation(() => ({
      data: {
        entries: [
          {
            employeeId: "emp-1",
            employeeName: "Alex Kim",
            date: "2026-04-16",
            assignmentIds: [30],
            shiftLabel: "ADM",
            assignmentLabel: "ADM",
            shiftName: "Admin",
            absenceTypeId: null,
            focusAreaId: null,
            focusAreaName: null,
            startTime: "09:00:00",
            endTime: "17:00:00",
            customStartTime: null,
            customEndTime: null,
            segments: [
              {
                shiftId: null,
                jobId: 30,
                label: "ADM",
                shiftName: "Admin",
                jobName: "Admin",
                shiftStartTime: null,
                shiftEndTime: null,
                startTime: "09:00:00",
                endTime: "17:00:00",
                displayFocusAreaName: null,
              },
            ],
            change: {
              kind: "modified",
              previousPresentation: {
                label: "ADM",
                shiftName: "Admin",
                focusAreaId: 2,
                focusAreaName: "ICU",
                displayFocusAreaName: "ICU",
                startTime: "09:00:00",
                endTime: "17:00:00",
                segments: [
                  {
                    shiftId: null,
                    label: "ADM",
                    shiftName: "Admin",
                    startTime: "09:00:00",
                    endTime: "17:00:00",
                    // Simulates a payload cached before the server-side fix.
                    displayFocusAreaName: "ICU",
                  },
                ],
              },
            },
            publishedAt: "2026-04-15T18:30:00.000Z",
            publishedByName: "Mina Diaz",
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));

    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.queryByText("General shift")).not.toBeInTheDocument();
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.queryByLabelText("Job Admin")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Drop shift" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Swap" })).not.toBeInTheDocument();
    expect(screen.queryByText(/can be dropped/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Focus area ICU")).not.toBeInTheDocument();
  });

  it("filters swap options behind a horizontal date selector", () => {
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));

    expect(screen.getByText("Your shift")).toBeInTheDocument();
    // The list is the instruction: no sentence above it.
    expect(screen.queryByText(/Pick a teammate's shift/)).not.toBeInTheDocument();
    expect(screen.getByText("Who you can swap with")).toBeInTheDocument();
    expect(screen.getByLabelText("Eligible swap dates")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Show eligible teammates for Sunday, April 12, 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Show eligible teammates for Friday, April 17, 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Show eligible teammates for Saturday, April 18, 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Show eligible teammates for Friday, April 17, 2026"),
    ).toHaveAttribute("aria-selected", "true");
    // The count reads as the tile's value, so a screen reader hears it with
    // the date rather than as a stray figure.
    expect(
      screen.getByLabelText("Show eligible teammates for Friday, April 17, 2026"),
    ).toHaveAttribute("aria-valuetext", "1 eligible teammate");

    // Name, then the shift and its time, then the job and the focus area, all as text.
    expect(screen.getByText("Chris Hall")).toBeInTheDocument();
    const option = within(screen.getByRole("button", { name: /^Chris Hall, / }));
    expect(option.getByText("Lead · Emergency")).toBeInTheDocument();
    expect(option.queryByLabelText(/^Job /)).not.toBeInTheDocument();
    expect(screen.getByText("Evening Shift · 3:00 PM - 11:00 PM")).toBeInTheDocument();
    expect(screen.queryByText("Shift")).not.toBeInTheDocument();
    expect(screen.queryByText("E")).not.toBeInTheDocument();
    expect(screen.queryByText("Submit")).not.toBeInTheDocument();
    expect(screen.queryByText("Choose a teammate shift")).not.toBeInTheDocument();
  });

  it("keeps the swap teammate query within the mobile schedule range limit", () => {
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));

    const swapOptionsQueryKeys = useQuery.mock.calls
      .map(([options]) => (options as { queryKey?: unknown[] }).queryKey)
      .filter((queryKey) => queryKey?.[1] === "shift-swap-options");

    expect(swapOptionsQueryKeys.at(-1)).toEqual([
      "mobile",
      "shift-swap-options",
      ["unreadable", null, null],
      "emp-1",
      "2026-04-16",
      "2026-04-16",
      "2026-05-16",
    ]);
  });

  it("only navigates swap weeks that contain eligible teammates", () => {
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-1",
      date: "2026-04-16",
      rangeStart: "2026-04-12",
      rangeEnd: "2026-04-18",
      source: "mine",
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));

    expect(
      screen.getByLabelText("Show eligible teammates for Sunday, April 12, 2026"),
    ).toBeInTheDocument();
    expect(screen.getByText("Apr 12 - Apr 18")).toBeInTheDocument();
    const nextWeekButton = screen.getByRole("button", {
      name: "Go to next week",
    });
    expect(nextWeekButton).not.toBeDisabled();
    expect(
      screen.queryByLabelText("Show eligible teammates for Thursday, April 23, 2026"),
    ).not.toBeInTheDocument();

    fireEvent.click(nextWeekButton);

    const selectedDate = screen.getByLabelText(
      "Show eligible teammates for Thursday, April 30, 2026",
    );
    expect(selectedDate).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Apr 26 - May 2")).toBeInTheDocument();
    expect(screen.getByText("Sam Rivera")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go to next week" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Go to previous week" })).not.toBeDisabled();
  });

  it("shows shift actions when published-shift metadata is missing", () => {
    useQuery.mockImplementation(() => ({
      data: {
        entries: [
          {
            employeeId: "emp-1",
            employeeName: "Alex Kim",
            date: "2026-04-16",
            assignmentIds: [1],
            shiftLabel: "D",
            assignmentLabel: "D",
            shiftName: "Day Shift",
            absenceTypeId: null,
            focusAreaId: 2,
            focusAreaName: "ICU",
            displayFocusAreaName: "ICU",
            startTime: "07:00:00",
            endTime: "15:00:00",
            customStartTime: null,
            customEndTime: null,
            publishedAt: null,
            publishedByName: null,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));

    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.getByText("Drop shift")).toBeInTheDocument();
    expect(screen.getByText("Swap")).toBeInTheDocument();
  });

  it("names the absence for the rest of the day after the shift and keeps its actions", () => {
    const shift = {
      employeeId: "emp-1",
      employeeName: "Alex Kim",
      date: "2026-04-16",
      assignmentIds: [1],
      shiftLabel: "D",
      assignmentLabel: "D",
      shiftName: "Day Shift",
      absenceTypeId: null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      displayFocusAreaName: "ICU",
      startTime: "07:00:00",
      endTime: "15:00:00",
      customStartTime: null,
      customEndTime: null,
      publishedAt: null,
      publishedByName: null,
    };
    useQuery.mockImplementation(() => ({
      data: {
        entries: [
          {
            ...shift,
            presentation: {
              label: "D",
              shiftName: "Day Shift",
              focusAreaId: 2,
              focusAreaName: "ICU",
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              segments: [],
              restOfDayAbsence: {
                absenceTypeId: 8,
                label: "S",
                name: "Sick",
                color: "#FEE2E2",
                borderColor: "#FCA5A5",
                textColor: "#991B1B",
              },
            },
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.getByLabelText("Part of the day Sick")).toBeInTheDocument();
    // Its own row names it, so no pill beside the shift does.
    expect(screen.queryByLabelText("Absence Sick")).not.toBeInTheDocument();
    expect(screen.getByText("Drop shift")).toBeInTheDocument();
    expect(screen.getByText("Swap")).toBeInTheDocument();
  });

  it("shows deleted history without operational shift actions", () => {
    useQuery.mockImplementation(() => ({
      data: {
        entries: [
          {
            employeeId: "emp-1",
            employeeName: "Alex Kim",
            date: "2026-04-16",
            assignmentIds: [],
            shiftLabel: "",
            assignmentLabel: null,
            shiftName: "",
            absenceTypeId: null,
            focusAreaId: null,
            focusAreaName: null,
            displayFocusAreaName: null,
            startTime: null,
            endTime: null,
            customStartTime: null,
            customEndTime: null,
            change: {
              kind: "deleted",
              previousPresentation: {
                label: "D",
                shiftName: "Day Shift",
                focusAreaId: 2,
                focusAreaName: "ICU",
                displayFocusAreaName: "ICU",
                startTime: "07:00:00",
                endTime: "15:00:00",
                segments: [],
              },
            },
            publishedAt: "2026-04-15T18:30:00.000Z",
            publishedByName: "Mina Diaz",
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    }));
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    expect(screen.queryByRole("button", { name: "View previous shift" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Drop shift" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Swap" })).not.toBeInTheDocument();
    expect(screen.queryByText(/dropped or swapped/i)).not.toBeInTheDocument();
  });

  it("hides shift actions for an ongoing shift", () => {
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-1",
      date: "2026-04-15",
      rangeStart: "2026-04-15",
      rangeEnd: "2026-04-22",
      source: "mine",
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-17",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-15",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              employeeFocusAreaIds: [1, 2],
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              publishedAt: "2026-04-14T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    expect(screen.queryByText("Drop shift")).not.toBeInTheDocument();
    expect(screen.queryByText("Swap")).not.toBeInTheDocument();
    expect(screen.queryByText(/dropped or swapped/i)).not.toBeInTheDocument();
  });

  it("offers a retry when the request check fails", () => {
    const refetchRequests = vi.fn().mockResolvedValue(undefined);
    const defaultQuery = useQuery.getMockImplementation()!;
    useQuery.mockImplementation((options: { queryKey: unknown[] }) => {
      if (options.queryKey[1] === "requests") {
        return {
          data: undefined,
          error: new Error("offline"),
          isFetching: false,
          isLoading: false,
          refetch: refetchRequests,
        };
      }

      return defaultQuery(options);
    });
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    expect(screen.queryByRole("button", { name: "Drop shift" })).not.toBeInTheDocument();
    expect(screen.getByText("Couldn't check your requests for this shift.")).toBeInTheDocument();
    expect(pushToast).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetchRequests).toHaveBeenCalledTimes(1);
  });

  it("closes the shift's card with its waiting request in place of the actions", () => {
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [
              {
                id: "request-1",
                requesterEmpId: "emp-1",
                requesterShiftDate: "2026-04-16",
                status: "pending_approval",
                type: "calloff",
                adminNote: "Reviewing coverage now.",
              },
            ],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-17",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    // The request closes the shift's card in place of Drop shift and Swap.
    expect(screen.getByTestId("pending-request-banner")).toHaveTextContent(
      "Call-offWaiting for a manager",
    );
    expect(screen.queryByText("You already asked about this shift")).not.toBeInTheDocument();
    expect(screen.queryByText("Drop shift")).not.toBeInTheDocument();
    expect(screen.queryByText("Swap")).not.toBeInTheDocument();
    expect(screen.queryByText(/can't be dropped or swapped/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Call-off. Waiting for a manager" }));
    expect(routerPush).toHaveBeenCalledWith(
      { pathname: "/(tabs)/requests/[id]", params: { id: "request-1" } },
      { withAnchor: true },
    );
  });

  it("leaves cancelling to the request's page", () => {
    const defaultQuery = useQuery.getMockImplementation()!;
    const request = {
      id: "request-1",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-16",
      status: "open",
      type: "pickup",
      targetEmpId: null,
      targetName: null,
      adminNote: null,
    };
    useQuery.mockImplementation((options: { queryKey: unknown[] }) => {
      if (options.queryKey[1] === "requests") {
        return {
          data: { requests: [request], openShifts: [] },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return defaultQuery(options);
    });
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    expect(screen.getByTestId("pending-request-banner")).toHaveTextContent(
      "Waiting for someone to pick it up",
    );
    expect(screen.queryByRole("button", { name: "Cancel request" })).not.toBeInTheDocument();
  });

  describe("a waiting request the shift's owner is part of", () => {
    const showWithRequest = (overrides: Record<string, unknown>) => {
      const defaultQuery = useQuery.getMockImplementation()!;
      const request = {
        id: "request-1",
        requesterEmpId: "emp-1",
        requesterName: "Alex Kim",
        requesterShiftDate: "2026-04-16",
        status: "open",
        type: "pickup",
        targetEmpId: null,
        targetName: null,
        targetShiftDate: null,
        absenceTypeId: null,
        parentRequestId: null,
        adminNote: null,
        ...overrides,
      };
      useQuery.mockImplementation((options: { queryKey: unknown[] }) =>
        options.queryKey[1] === "requests"
          ? {
              data: { requests: [request], openShifts: [] },
              error: null,
              isFetching: false,
              isLoading: false,
              refetch: vi.fn(),
            }
          : defaultQuery(options),
      );
      useMutation.mockReturnValue({
        error: null,
        isPending: false,
        mutate: vi.fn(),
        reset: vi.fn(),
      });
      render(<ShiftDetailScreen />);
    };

    it.each([
      ["volunteered for", { status: "pending_approval" }],
      ["called off", { parentRequestId: "calloff-1" }],
    ])(
      "says nothing of another shift they %s that day, and offers all but a call-off",
      (_, ask) => {
        showWithRequest(ask);

        expect(screen.queryByTestId("pending-request-banner")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Swap" })).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Drop shift" }));
        expect(screen.getByText("Offer for pickup")).toBeInTheDocument();
        expect(screen.queryByText("Call off")).not.toBeInTheDocument();
      },
    );

    it("shows a teammate the swap waiting on their shift, with nothing the server refuses", () => {
      showWithRequest({
        type: "swap",
        requesterEmpId: "emp-3",
        requesterName: "Chris Hall",
        requesterShiftDate: "2026-04-17",
        targetEmpId: "emp-1",
        targetName: "Alex Kim",
        targetShiftDate: "2026-04-16",
      });

      expect(screen.getByTestId("pending-request-banner")).toHaveTextContent(
        "Swap with Chris HallWaiting for your answer",
      );
      expect(screen.queryByRole("button", { name: "Drop shift" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Swap" })).not.toBeInTheDocument();
    });

    it("offers no drop or swap while they hold a claim on another shift that day", () => {
      showWithRequest({
        status: "pending_approval",
        requesterEmpId: "emp-3",
        requesterName: "Chris Hall",
        targetEmpId: "emp-1",
        targetName: "Alex Kim",
        targetShiftDate: "2026-04-16",
      });

      expect(screen.queryByTestId("pending-request-banner")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Drop shift" })).not.toBeInTheDocument();
    });

    it("leaves a teammate already in a request that day out of the swap list", () => {
      showWithRequest({ requesterEmpId: "emp-3", requesterShiftDate: "2026-04-17" });

      fireEvent.click(screen.getByRole("button", { name: "Swap" }));
      expect(screen.queryByText("Chris Hall")).not.toBeInTheDocument();
    });
  });

  it("filters swap options to meaningful teammate worked shifts only", () => {
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-2",
                employeeName: "Bri Shaw",
                date: "2026-04-16",
                assignmentIds: [1],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                // A teammate's own published edit is noise in a swap list.
                change: {
                  kind: "modified",
                  previousPresentation: {
                    label: "D",
                    shiftName: "Day Shift",
                    focusAreaId: 1,
                    focusAreaName: "Emergency",
                    displayFocusAreaName: "Emergency",
                    startTime: "07:00:00",
                    endTime: "15:00:00",
                    segments: [],
                  },
                },
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-17",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-4",
                employeeName: "Dana Moss",
                date: "2026-04-17",
                assignmentIds: [3],
                shiftLabel: "N",
                assignmentLabel: "N",
                shiftName: "Night Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "23:00:00",
                endTime: "07:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: null,
                publishedByName: null,
              },
              {
                employeeId: "emp-5",
                employeeName: "Evan Cole",
                date: "2026-04-17",
                assignmentIds: [],
                shiftLabel: "OFF",
                assignmentLabel: null,
                shiftName: "Sick",
                absenceTypeId: 1,
                focusAreaId: null,
                focusAreaName: null,
                startTime: null,
                endTime: null,
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              employeeFocusAreaIds: [1, 2],
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });

    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));

    expect(
      screen.getByLabelText("Show eligible teammates for Thursday, April 16, 2026"),
    ).toBeInTheDocument();
    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    expect(screen.queryByText("Chris Hall")).not.toBeInTheDocument();
    expect(screen.queryByText("Dana Moss")).not.toBeInTheDocument();
    expect(screen.queryByText("Evan Cole")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Edited/)).toBeNull();
    expect(screen.queryByText(/Edited/)).toBeNull();

    fireEvent.click(screen.getByLabelText("Show eligible teammates for Friday, April 17, 2026"));

    expect(screen.queryByText("Bri Shaw")).not.toBeInTheDocument();
    expect(screen.getByText("Chris Hall")).toBeInTheDocument();
    expect(screen.getByText("Dana Moss")).toBeInTheDocument();
    expect(screen.queryByText("Evan Cole")).not.toBeInTheDocument();
  });

  it("omits teammate shifts that are already in progress from swap options", () => {
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-1",
      date: "2026-04-16",
      rangeStart: "2026-04-15",
      rangeEnd: "2026-04-22",
      source: "mine",
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-2",
                employeeName: "Bri Shaw",
                date: "2026-04-15",
                assignmentIds: [1],
                shiftLabel: "D",
                assignmentLabel: "D",
                shiftName: "Day Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "07:00:00",
                endTime: "15:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-14T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-17",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              employeeFocusAreaIds: [1, 2],
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));

    expect(screen.queryByText("Bri Shaw")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Eligible swap dates")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Show eligible teammates for Wednesday, April 15, 2026"),
    ).toBeInTheDocument();

    selectFridaySwapDate();

    expect(screen.getByText("Chris Hall")).toBeInTheDocument();
  });

  it("shows the selected swap as a give and get trade", () => {
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));
    selectFridaySwapDate();
    fireEvent.click(screen.getByText("Chris Hall"));

    expect(screen.getByText("You give")).toBeInTheDocument();
    expect(screen.getByText("You get")).toBeInTheDocument();
    expect(screen.getByText("From Chris Hall")).toBeInTheDocument();
    // The trade is read in full, so its jobs are text, never pills.
    const given = within(screen.getByText("You give").parentElement!);
    expect(given.getByText("Mentor (Mentored) · ICU")).toBeInTheDocument();
    expect(given.getByText("7:00 AM - 3:00 PM")).toBeInTheDocument();
    expect(given.queryByLabelText(/^Job /)).not.toBeInTheDocument();
    const received = within(screen.getByText("You get").parentElement!);
    expect(received.getByText(/Emergency$/)).toBeInTheDocument();
    expect(received.getByText("3:00 PM - 11:00 PM")).toBeInTheDocument();
    expect(screen.queryByLabelText("Eligible swap dates")).not.toBeInTheDocument();
    expect(screen.queryByText("Back to eligible teammates")).not.toBeInTheDocument();
    // The trade says it all, so the list it came from steps aside.
    expect(screen.queryByText("Who you can swap with")).not.toBeInTheDocument();
    expect(screen.getByText("Submit")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.getByText("Who you can swap with")).toBeInTheDocument();
    expect(screen.getByLabelText("Eligible swap dates")).toBeInTheDocument();
    expect(screen.queryByText("You get")).not.toBeInTheDocument();
    expect(screen.getByText("Chris Hall")).toBeInTheDocument();
  });

  it("does not seek into unloaded future swap weeks", () => {
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-3",
                employeeName: "Chris Hall",
                date: "2026-04-17",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[4] === "2026-04-29") {
        return {
          data: {
            entries: [],
          },
          error: null,
          isFetching: true,
          isLoading: true,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              employeeFocusAreaIds: [1, 2],
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));
    const nextWeekButton = screen.getByRole("button", {
      name: "Go to next week",
    });

    expect(nextWeekButton).toBeDisabled();
    fireEvent.click(nextWeekButton);

    expect(screen.queryByText("Refreshing shift details.")).not.toBeInTheDocument();
    expect(screen.getByText("Your shift")).toBeInTheDocument();
  });

  it("creates a pickup request from the coverage flow", () => {
    const mutate = vi.fn();
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Offer for pickup"));

    // The choice not taken steps aside; Everyone is already picked.
    expect(screen.queryByText("Call off")).not.toBeInTheDocument();
    expect(screen.getByText("Everyone")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Submit"));

    // Offering is a request teammates still have to accept, so the offer
    // itself is the commitment: no second popup.
    expect(screen.queryByText("Offer this shift for pickup?")).not.toBeInTheDocument();
    expect(mutate).toHaveBeenCalledWith({
      type: "pickup",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-16",
      targetEmpId: undefined,
      targetShiftDate: undefined,
      absenceTypeId: undefined,
    });
  });

  it("creates a pickup request for an upcoming segment when an earlier segment is in progress", () => {
    const mutate = vi.fn();
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-1",
      date: "2026-04-15",
      rangeStart: "2026-04-15",
      rangeEnd: "2026-04-21",
      source: "mine",
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      const entries = [
        {
          employeeId: "emp-1",
          employeeName: "Alex Kim",
          date: "2026-04-15",
          assignmentIds: [1, 2],
          shiftLabel: "D/E",
          assignmentLabel: "D/E",
          shiftName: "Day Shift / Evening Shift",
          absenceTypeId: null,
          focusAreaId: 2,
          focusAreaName: "ICU",
          employeeFocusAreaIds: [1, 2],
          displayFocusAreaName: "ICU",
          startTime: "07:00:00",
          endTime: "23:00:00",
          customStartTime: null,
          customEndTime: null,
          segments: [
            {
              shiftName: "Day Shift",
              jobName: "Mentor",
              startTime: "07:00:00",
              endTime: "15:00:00",
              displayFocusAreaName: "ICU",
            },
            {
              shiftName: "Evening Shift",
              jobName: "Mentor",
              startTime: "15:00:00",
              endTime: "23:00:00",
              displayFocusAreaName: "ICU",
            },
          ],
          publishedAt: "2026-04-14T18:30:00.000Z",
          publishedByName: "Mina Diaz",
        },
      ];

      return {
        data: { entries },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });

    render(<ShiftDetailScreen />);

    // Each shift has its own Drop shift; the one already under way has none.
    expect(screen.getAllByText("Drop shift")).toHaveLength(1);
    fireEvent.click(screen.getByText("Drop shift"));
    expect(screen.queryByRole("button", { name: /^Day Shift · 7:00 AM - 3:00 PM/i })).toBeNull();
    fireEvent.click(screen.getByText("Offer for pickup"));
    fireEvent.click(screen.getByText("Submit"));

    expect(mutate).toHaveBeenCalledWith({
      type: "pickup",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-15",
      requesterSegmentIndex: 1,
      targetEmpId: undefined,
      targetShiftDate: undefined,
      absenceTypeId: undefined,
    });
  });

  it("asks for the shift whose own Drop shift was chosen on a two-shift day", () => {
    const mutate = vi.fn();
    useLocalSearchParams.mockReturnValue({
      employeeId: "emp-1",
      date: "2026-04-16",
      rangeStart: "2026-04-16",
      rangeEnd: "2026-04-21",
      source: "mine",
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      const entries = [
        {
          employeeId: "emp-1",
          employeeName: "Alex Kim",
          date: "2026-04-16",
          assignmentIds: [1, 2],
          shiftLabel: "D/E",
          assignmentLabel: "D/E",
          shiftName: "Day Shift / Evening Shift",
          absenceTypeId: null,
          focusAreaId: 2,
          focusAreaName: "ICU",
          employeeFocusAreaIds: [1, 2],
          displayFocusAreaName: "ICU",
          startTime: "07:00:00",
          endTime: "23:00:00",
          customStartTime: null,
          customEndTime: null,
          segments: [
            {
              shiftName: "Day Shift",
              jobName: "Mentor",
              startTime: "07:00:00",
              endTime: "15:00:00",
              displayFocusAreaName: "ICU",
            },
            {
              shiftName: "Evening Shift",
              jobName: "Mentor",
              startTime: "15:00:00",
              endTime: "23:00:00",
              displayFocusAreaName: "ICU",
            },
          ],
          publishedAt: "2026-04-14T18:30:00.000Z",
          publishedByName: "Mina Diaz",
        },
      ];

      return {
        data: { entries },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });

    render(<ShiftDetailScreen />);

    const drops = screen.getAllByText("Drop shift");
    expect(drops).toHaveLength(2);
    expect(screen.getAllByText("Swap")).toHaveLength(2);
    fireEvent.click(drops[1]);
    fireEvent.click(screen.getByText("Offer for pickup"));
    fireEvent.click(screen.getByText("Submit"));

    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ type: "pickup", requesterSegmentIndex: 1 }),
    );
  });

  describe("roles and certifications", () => {
    const segment = (shiftName: string, jobId: number, startTime: string, endTime: string) => ({
      shiftName,
      jobId,
      jobName: null,
      startTime,
      endTime,
      displayFocusAreaName: "ICU",
    });
    const day = segment("Day Shift", 1, "07:00:00", "15:00:00");
    const evening = segment("Evening Shift", 2, "15:00:00", "23:00:00");
    const worked = (employeeId: string, employeeName: string, date: string) => ({
      employeeId,
      employeeName,
      date,
      assignmentIds: [1, 2],
      shiftLabel: "D/E",
      assignmentLabel: "D/E",
      shiftName: "Day Shift / Evening Shift",
      absenceTypeId: null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      employeeFocusAreaIds: [1, 2],
      displayFocusAreaName: "ICU",
      startTime: "07:00:00",
      endTime: "23:00:00",
      customStartTime: null,
      customEndTime: null,
      segments: [day, evening],
      publishedAt: "2026-04-14T18:30:00.000Z",
      publishedByName: "Mina Diaz",
    });
    const absent = (employeeId: string, employeeName: string) => ({
      ...worked(employeeId, employeeName, "2026-04-16"),
      assignmentIds: [],
      shiftLabel: "PTO",
      assignmentLabel: null,
      shiftName: "PTO",
      absenceTypeId: 1,
      startTime: null,
      endTime: null,
      segments: [],
    });

    function openTwoShiftDay(swapOptions: { data?: unknown; error?: unknown }) {
      useLocalSearchParams.mockReturnValue({
        employeeId: "emp-1",
        date: "2026-04-16",
        rangeStart: "2026-04-16",
        rangeEnd: "2026-04-21",
        source: "mine",
      });
      useMutation.mockReturnValue({
        error: null,
        isPending: false,
        mutate: vi.fn(),
        reset: vi.fn(),
      });
      const result = (data: unknown, error: unknown = null) => ({
        data,
        error,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      });
      useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
        if (queryKey[1] === "requests") return result({ requests: [], openShifts: [] });
        if (queryKey[1] === "shift-swap-options") {
          return result(swapOptions.data, swapOptions.error);
        }
        return result({
          entries: [
            worked("emp-1", "Alex Kim", "2026-04-16"),
            absent("emp-6", "Jordan Lee"),
            absent("emp-8", "Zoe Adams"),
          ],
        });
      });
      render(<ShiftDetailScreen />);
    }

    it("offers a cover only to absent teammates who can work that shift", () => {
      openTwoShiftDay({
        data: { entries: [], qualifiedJobIds: { "emp-1": [], "emp-6": [1], "emp-8": [2] } },
      });
      fireEvent.click(screen.getAllByText("Drop shift")[1]);
      fireEvent.click(screen.getByText("Offer for pickup"));

      expect(screen.getByText("Zoe Adams")).toBeInTheDocument();
      expect(screen.queryByText("Jordan Lee")).not.toBeInTheDocument();
    });

    it("leaves out a teammate whose own shift beside it would overlap", () => {
      openTwoShiftDay({
        data: {
          entries: [],
          qualifiedJobIds: { "emp-1": [], "emp-6": [1, 2], "emp-8": [1, 2] },
          coverableJobIds: { "emp-6": [1], "emp-8": [1, 2] },
        },
      });
      fireEvent.click(screen.getAllByText("Drop shift")[1]);
      fireEvent.click(screen.getByText("Offer for pickup"));

      expect(screen.getByText("Zoe Adams")).toBeInTheDocument();
      expect(screen.queryByText("Jordan Lee")).not.toBeInTheDocument();
    });

    it("lists no teammate to cover until it knows who can", () => {
      openTwoShiftDay({ error: new Error("offline") });
      fireEvent.click(screen.getAllByText("Drop shift")[1]);
      fireEvent.click(screen.getByText("Offer for pickup"));

      expect(screen.getByText("Everyone")).toBeInTheDocument();
      expect(screen.getByText("Couldn't load teammates")).toBeInTheDocument();
      expect(screen.queryByText("Zoe Adams")).not.toBeInTheDocument();
    });

    it("offers only the shifts of a teammate's day the reader can work", () => {
      openTwoShiftDay({
        data: {
          entries: [
            worked("emp-3", "Chris Hall", "2026-04-17"),
            worked("emp-4", "Dana Ross", "2026-04-17"),
          ],
          qualifiedJobIds: { "emp-1": [2], "emp-3": [2], "emp-4": [1] },
        },
      });
      fireEvent.click(screen.getAllByText("Swap")[1]);

      expect(screen.getAllByText("Chris Hall")).toHaveLength(1);
      expect(screen.queryByText("Dana Ross")).not.toBeInTheDocument();
    });
  });

  it("creates a targeted pickup request for an absent teammate", () => {
    const mutate = vi.fn();
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          data: {
            requests: [],
            openShifts: [],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      if (queryKey[2] === "team" || queryKey[1] === "shift-swap-options") {
        return {
          data: {
            entries: [
              {
                employeeId: "emp-6",
                employeeName: "Jordan Lee",
                employeeSeniority: null,
                date: "2026-04-16",
                assignmentIds: [],
                shiftLabel: "PTO",
                assignmentLabel: null,
                shiftName: "PTO",
                absenceTypeId: 1,
                focusAreaId: null,
                focusAreaName: null,
                employeeFocusAreaIds: [2],
                displayFocusAreaName: null,
                startTime: null,
                endTime: null,
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-8",
                employeeName: "Zoe Adams",
                employeeSeniority: null,
                date: "2026-04-16",
                assignmentIds: [],
                shiftLabel: "PTO",
                assignmentLabel: null,
                shiftName: "PTO",
                absenceTypeId: 1,
                focusAreaId: null,
                focusAreaName: null,
                employeeFocusAreaIds: [2],
                displayFocusAreaName: null,
                startTime: null,
                endTime: null,
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-6",
                employeeName: "Jordan Lee",
                employeeSeniority: 3,
                date: "2026-04-18",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 2,
                focusAreaName: "ICU",
                employeeFocusAreaIds: [2],
                displayFocusAreaName: "ICU",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-8",
                employeeName: "Zoe Adams",
                employeeSeniority: 1,
                date: "2026-04-18",
                assignmentIds: [1],
                shiftLabel: "D",
                assignmentLabel: "D",
                shiftName: "Day Shift",
                absenceTypeId: null,
                focusAreaId: 2,
                focusAreaName: "ICU",
                employeeFocusAreaIds: [2],
                displayFocusAreaName: "ICU",
                startTime: "07:00:00",
                endTime: "15:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
              {
                employeeId: "emp-7",
                employeeName: "Sam Worker",
                date: "2026-04-16",
                assignmentIds: [2],
                shiftLabel: "E",
                assignmentLabel: "E",
                shiftName: "Evening Shift",
                absenceTypeId: null,
                focusAreaId: 1,
                focusAreaName: "Emergency",
                employeeFocusAreaIds: [1, 2],
                displayFocusAreaName: "Emergency",
                startTime: "15:00:00",
                endTime: "23:00:00",
                customStartTime: null,
                customEndTime: null,
                publishedAt: "2026-04-15T18:30:00.000Z",
                publishedByName: "Mina Diaz",
              },
            ],
          },
          error: null,
          isFetching: false,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: {
          entries: [
            {
              employeeId: "emp-1",
              employeeName: "Alex Kim",
              date: "2026-04-16",
              assignmentIds: [1],
              shiftLabel: "D",
              assignmentLabel: "D",
              shiftName: "Day Shift",
              absenceTypeId: null,
              focusAreaId: 2,
              focusAreaName: "ICU",
              employeeFocusAreaIds: [1, 2],
              displayFocusAreaName: "ICU",
              startTime: "07:00:00",
              endTime: "15:00:00",
              customStartTime: null,
              customEndTime: null,
              publishedAt: "2026-04-15T18:30:00.000Z",
              publishedByName: "Mina Diaz",
            },
          ],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Offer for pickup"));

    expect(screen.getByText("Offer it to")).toBeInTheDocument();
    expect(screen.queryByText("Previous week")).not.toBeInTheDocument();
    expect(screen.queryByText("Next week")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Eligible pickup dates")).not.toBeInTheDocument();
    expect(screen.getByText("Jordan Lee")).toBeInTheDocument();
    expect(screen.getByText("Zoe Adams")).toBeInTheDocument();
    expect(screen.getAllByText("Sick").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Off · /)).toBeNull();
    expect(screen.queryByText("PTO")).not.toBeInTheDocument();
    expect(screen.queryByText("Sam Worker")).not.toBeInTheDocument();
    const zoeRow = screen.getByText("Zoe Adams");
    const jordanRow = screen.getByText("Jordan Lee");
    expect(
      zoeRow.compareDocumentPosition(jordanRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Jordan Lee"));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.queryByText("Send a pickup request?")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Submit"));

    expect(screen.queryByText("Send a pickup request?")).not.toBeInTheDocument();
    expect(mutate).toHaveBeenCalledWith({
      type: "pickup",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-16",
      targetEmpId: "emp-6",
      targetShiftDate: "2026-04-16",
      absenceTypeId: 1,
    });
  });

  it("creates a call-off request from the coverage flow", () => {
    const mutate = vi.fn();
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Call off"));
    fireEvent.click(screen.getByText("Sick"));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.queryByText("Call off this shift?")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Submit"));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Call off this shift?")).toBeInTheDocument();
    expect(screen.getByText(/You'll be marked Sick for your/)).toHaveTextContent(
      /It goes on the schedule right away\.$/,
    );

    confirmDialog("Call off");

    expect(mutate).toHaveBeenCalledWith({
      type: "calloff",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-16",
      targetEmpId: undefined,
      targetShiftDate: undefined,
      absenceTypeId: 1,
    });
  });

  it("says a call-off waits for approval when the requester can't approve", () => {
    const defaults = useBootstrap() as unknown as {
      data: { permissions: Record<string, boolean> };
    };
    useBootstrap.mockReturnValue({
      ...defaults,
      data: {
        ...defaults.data,
        permissions: { ...defaults.data.permissions, canApproveShiftRequests: false },
      },
    } as never);
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Call off"));
    fireEvent.click(screen.getByText("Sick"));
    fireEvent.click(screen.getByText("Submit"));

    expect(screen.getByText(/^Once approved, you'll be marked Sick for your/)).toBeInTheDocument();
    expect(screen.queryByText(/right away/)).not.toBeInTheDocument();
  });

  it("spells out absence reasons when the absence type has a full name", () => {
    const mutate = vi.fn();
    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: {
          id: "emp-1",
          firstName: "Alex",
          lastName: "Kim",
          status: "active",
          focusAreaIds: [2],
        },
        currentOrg: {
          timezone: "America/Los_Angeles",
          shiftDisplayMode: "code",
          labels: {
            focusArea: "Focus Areas",
          },
        },
        focusAreas: [
          {
            id: 1,
            name: "Emergency",
          },
          {
            id: 2,
            name: "ICU",
          },
        ],
        effectiveRole: "admin",
        permissions: {
          canViewSchedule: true,
          canApproveShiftRequests: true,
          canManageEmployees: true,
        },
        absenceTypes: [
          {
            id: 1,
            label: "PTO",
            name: "Paid time off",
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Call off"));
    fireEvent.click(screen.getByText("Paid time off"));
    fireEvent.click(screen.getByText("Submit"));

    expect(screen.getByText("Call off this shift?")).toBeInTheDocument();
    expect(screen.getByText(/You'll be marked Paid time off for your/)).toBeInTheDocument();
  });

  it("submits a swap request from the full-page sheet without a second popup", () => {
    const mutate = vi.fn();
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));
    selectFridaySwapDate();
    fireEvent.click(screen.getByText("Chris Hall"));
    fireEvent.click(screen.getByText("Submit"));

    expect(screen.queryByText("Send this swap request?")).not.toBeInTheDocument();
    expect(mutate).toHaveBeenCalledWith({
      type: "swap",
      requesterEmpId: "emp-1",
      requesterShiftDate: "2026-04-16",
      targetEmpId: "emp-3",
      targetShiftDate: "2026-04-17",
    });
  });

  it("closes the request sheet outright when nothing has been chosen yet", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));
    fireEvent.click(screen.getByLabelText("Close"));

    expect(screen.queryByText("Discard this request?")).not.toBeInTheDocument();
    expect(screen.queryByText("Back to eligible teammates")).not.toBeInTheDocument();
  });

  it("shows a failed request inside the sheet instead of a toast behind it", () => {
    useMutation.mockReturnValue({
      error: new Error("Shift already has a pending request"),
      isPending: false,
      mutate: vi.fn(),
      reset: vi.fn(),
    });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));

    // The sheet is its own native window; a toast would render behind it.
    expect(screen.getByText("Shift already has a pending request")).toBeInTheDocument();
    expect(pushToast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't create request" }),
    );
    // The close button stays: a failure must never strand the user.
    expect(screen.getByLabelText("Close")).toBeInTheDocument();
  });

  it("closes the request sheet on one tap before a request is ready to send", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    // Drop, then Call off: each one tap to redo and nothing yet to send, so
    // neither is worth a discard question.
    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Call off"));
    fireEvent.click(screen.getByLabelText("Close"));

    expect(screen.queryByText("Discard this request?")).not.toBeInTheDocument();
    expect(screen.queryByText("Call off")).not.toBeInTheDocument();
  });

  it("confirms before discarding a call-off that is ready to send", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Call off"));
    fireEvent.click(screen.getByText("Sick"));
    // The absence reason put Submit in the footer: the same moment the swap
    // sheet starts asking, so the drop sheet asks too.
    expect(screen.getByText("Submit")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Close"));

    expect(screen.getByText("Discard this request?")).toBeInTheDocument();
    expect(screen.getByText("Sick")).toBeInTheDocument();

    confirmDialog("Keep editing");

    expect(screen.queryByText("Discard this request?")).not.toBeInTheDocument();
    expect(screen.getByText("Sick")).toBeInTheDocument();
    expect(screen.getByText("Submit")).toBeInTheDocument();
  });

  it("forgets single-tap choices once the sheet has closed", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Drop shift"));
    fireEvent.click(screen.getByText("Call off"));
    fireEvent.click(screen.getByLabelText("Close"));
    fireEvent.click(screen.getByText("Drop shift"));

    // Reopened at the choice step, not on the absence list it was closed from.
    expect(screen.getByText("Call off")).toBeInTheDocument();
    expect(screen.queryByText("Sick")).not.toBeInTheDocument();
  });

  it("confirms before discarding a request sheet with selections in it", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));
    selectFridaySwapDate();
    fireEvent.click(screen.getByText("Chris Hall"));
    fireEvent.click(screen.getByLabelText("Close"));

    // The sheet is still open behind the confirmation — the swap the user
    // picked is right there to go back to.
    expect(screen.getByText("Discard this request?")).toBeInTheDocument();
    expect(screen.getByText("You give")).toBeInTheDocument();

    confirmDialog("Discard");

    // The confirmation leaves first, the selections reset at once, and the
    // sheet (its "Swap" title alongside the page's Swap button) follows only
    // once that transition is done; closing both in one commit strands it.
    expect(screen.queryByText("Discard this request?")).not.toBeInTheDocument();
    expect(screen.queryByText("You give")).not.toBeInTheDocument();
    expect(screen.getAllByText("Swap")).toHaveLength(2);

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getAllByText("Swap")).toHaveLength(1);
  });

  it("keeps the request sheet and its selections when the discard is cancelled", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() });

    render(<ShiftDetailScreen />);

    fireEvent.click(screen.getByText("Swap"));
    selectFridaySwapDate();
    fireEvent.click(screen.getByText("Chris Hall"));
    fireEvent.click(screen.getByLabelText("Close"));
    // Not "Cancel": the sheet's own dismiss button is Cancel, so the
    // confirmation would be asking the user to cancel their cancel.
    confirmDialog("Keep editing");

    expect(screen.queryByText("Discard this request?")).not.toBeInTheDocument();
    expect(screen.getByText("You give")).toBeInTheDocument();
  });
});
