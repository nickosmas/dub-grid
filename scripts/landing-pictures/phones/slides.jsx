// The first run's slides, and the app's own screens with the same sample data,
// one at a time: `?slide=home&side=app&device=duo&theme=dark`.
import "./fonts.css";

import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { CoverShiftsPreview } from "../../../apps/mobile/src/features/onboarding/components/previews/CoverShiftsPreview";
import { HomePhonePreview } from "../../../apps/mobile/src/features/onboarding/components/previews/HomePhonePreview";
import { TeamPreview } from "../../../apps/mobile/src/features/onboarding/components/previews/TeamPreview";
import {
  PREVIEW_EMPLOYEE_ID,
  PREVIEW_REQUEST_EMPLOYEE_ID,
  buildPreviewHomeWeek,
  buildPreviewNeedsYou,
  buildPreviewShiftmates,
  buildPreviewSwapRequest,
  buildPreviewSwapRoster,
  getPreviewToday,
} from "../../../apps/mobile/src/features/onboarding/components/previews/sample-data";
import {
  addDaysToIsoDate,
  getScheduleRangeForDate,
} from "../../../apps/mobile/src/features/schedule/lib/schedule";
import { ScheduleScreen } from "../../../apps/mobile/src/features/schedule/screens/ScheduleScreen";
import ShiftDetailScreen from "../../../apps/mobile/src/features/schedule/screens/ShiftDetailScreen";
import RequestsScreen from "../../../apps/mobile/src/features/shift-requests/screens/RequestsScreen";
import { mobileQueryKeys } from "../../../apps/mobile/src/shared/lib/mobile-query-keys";
import { NetworkStateProvider } from "../../../apps/mobile/src/shared/providers/NetworkStateProvider";
import { ThemeScope } from "../../../apps/mobile/src/shared/providers/ThemeModeProvider";
import { ToastProvider } from "../../../apps/mobile/src/shared/providers/ToastProvider";
import { ScreenStack, ScreenStackItem, Session } from "./native-stand-ins.jsx";

window.nativeScreens = { ScreenStack, ScreenStackItem };

const params = new URLSearchParams(location.search);
const slide = params.get("slide");
const isDuo = params.get("device") === "duo";
const TOKEN = "signed-in";
const today = getPreviewToday();
const week = buildPreviewHomeWeek(today);
const nextTwoWeeks = { startDate: today, endDate: addDaysToIsoDate(today, 13) };

const you = slide === "requests" ? PREVIEW_REQUEST_EMPLOYEE_ID : PREVIEW_EMPLOYEE_ID;
const bootstrap = {
  linkedEmployee: { id: you, focusAreaIds: [1] },
  currentOrg: {
    timezone: "America/Los_Angeles",
    labels: { focusArea: "Schedule Areas" },
    openShiftVisibility: {},
  },
  permissions: { canViewSchedule: true },
  effectiveRole: "user",
  absenceTypes: [],
  focusAreas: [{ id: 1, name: "Sheltered Care" }],
  unreadNotificationCount: 0,
};

// The open Duo's list has room for one over Past requests.
const needsYou = buildPreviewNeedsYou(today).slice(0, isDuo ? 1 : 2);
const [swap] = needsYou;
const openShift = (daysAhead) => ({
  id: `open-${daysAhead}`,
  date: addDaysToIsoDate(today, daysAhead),
  focusAreaId: 1,
  focusAreaName: "Sheltered Care",
  needed: 1,
  urgency: null,
  state: swap.targetState,
  presentation: swap.targetPresentation,
  canVolunteer: true,
  volunteerBlockReason: null,
});
/** The swap turned around: one you asked for, waiting on someone else. */
const asked = {
  ...buildPreviewSwapRequest(today),
  id: "00000000-0000-4000-8000-000000000012",
  type: "pickup",
  requesterEmpId: PREVIEW_REQUEST_EMPLOYEE_ID,
  requesterShiftDate: addDaysToIsoDate(today, 9),
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
};

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity, retry: false } },
});
const teamThisWeek =
  slide === "requests"
    ? buildPreviewSwapRoster(today)
    : [...week.entries, ...buildPreviewShiftmates(today)];
const approved = { ...asked, id: "00000000-0000-4000-8000-000000000013", status: "approved" };
const nextWeek = getScheduleRangeForDate(addDaysToIsoDate(today, 7));
const NO_REQUESTS = { requests: [], openShifts: [] };
const answers = [
  [mobileQueryKeys.mySchedule(TOKEN, week.range), { entries: week.entries }],
  [mobileQueryKeys.schedule(TOKEN, "team", week.range), { entries: teamThisWeek }],
  [mobileQueryKeys.schedule(TOKEN, "team", nextWeek), { entries: buildPreviewSwapRoster(today) }],
  [mobileQueryKeys.shiftRequests(TOKEN, week.range), NO_REQUESTS],
  [
    mobileQueryKeys.shiftRequests(TOKEN, nextTwoWeeks),
    {
      requests: [...needsYou, asked],
      openShifts: [openShift(4), openShift(6)],
    },
  ],
  [mobileQueryKeys.mySchedule(TOKEN, nextTwoWeeks), { entries: [] }],
  [
    mobileQueryKeys.shiftRequestHistory(TOKEN, 25),
    {
      pages: [{ requests: [approved], nextCursor: null, counts: { all: 1, approved: 1 } }],
      pageParams: [null],
    },
  ],
];
for (const [key, answer] of answers) client.setQueryData(key, answer);

const shift = {
  employeeId: you,
  date: today,
  rangeStart: week.range.startDate,
  rangeEnd: week.range.endDate,
  source: "mine",
};
const SLIDES = {
  home: { slide: <HomePhonePreview />, app: <ScheduleScreen scope="mine" /> },
  // On the open Duo a shift opens beside Home's week, from a press on its card.
  shift: {
    slide: <TeamPreview />,
    app: isDuo ? <ScheduleScreen scope="mine" /> : <ShiftDetailScreen shift={shift} />,
  },
  requests: { slide: <CoverShiftsPreview />, app: <RequestsScreen /> },
};

createRoot(document.getElementById("root")).render(
  <ThemeScope theme={params.get("theme") === "dark" ? "dark" : "light"}>
    <Session.Provider value={{ accessToken: TOKEN, bootstrap }}>
      <QueryClientProvider client={client}>
        <NetworkStateProvider>
          <ToastProvider>
            <View nativeID="shown" style={{ width: "100vw", height: "100vh", overflow: "hidden" }}>
              {SLIDES[slide][params.get("side")]}
            </View>
          </ToastProvider>
        </NetworkStateProvider>
      </QueryClientProvider>
    </Session.Provider>
  </ThemeScope>,
);
