import "./fonts.css";

import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describeShiftChange } from "@dubgrid/schedule-core";

import { HomeGlassHeader } from "../../../apps/mobile/src/features/dashboard/components/HomeGlassHeader";
import { HomeGlassWash } from "../../../apps/mobile/src/features/dashboard/components/HomeGlassWash";
import { PreviewStatusIcons } from "../../../apps/mobile/src/features/onboarding/components/previews/PreviewStatusIcons";
import {
  MeHeroCard,
  UpcomingShiftsSection,
} from "../../../apps/mobile/src/features/schedule/components/MyScheduleSections";
import {
  ChangedDayList,
  ShiftChangeDay,
} from "../../../apps/mobile/src/features/schedule/components/ScheduleChanges";
import {
  buildScheduleWeekDays,
  buildUpcomingMeScheduleItems,
  getScheduleRangeForDate,
} from "../../../apps/mobile/src/features/schedule/lib/schedule";
import { getHeroTiming } from "../../../apps/mobile/src/features/schedule/lib/scheduleScreenHelpers";
import { RequestSheet } from "../../../apps/mobile/src/features/shift-requests/components/RequestSheet";
import { REQUEST_SEARCH_PLACEHOLDER } from "../../../apps/mobile/src/features/shift-requests/lib/request-search-placeholder";
import RequestsScreen, {
  buildRequestActions,
} from "../../../apps/mobile/src/features/shift-requests/screens/RequestsScreen";
import {
  BottomSheetModal,
  SheetHeader,
} from "../../../apps/mobile/src/shared/components/BottomSheetModal.native";
import { Button } from "../../../apps/mobile/src/shared/components/Button";
import { Text } from "../../../apps/mobile/src/shared/components/Text";
import { APP_TABS } from "../../../apps/mobile/src/shared/navigation/app-tabs";
import { mobileQueryKeys } from "../../../apps/mobile/src/shared/lib/mobile-query-keys";
import { ThemeScope } from "../../../apps/mobile/src/shared/providers/ThemeModeProvider";
import { NetworkStateProvider } from "../../../apps/mobile/src/shared/providers/NetworkStateProvider";
import { ToastProvider } from "../../../apps/mobile/src/shared/providers/ToastProvider";
import {
  darkMobileColors,
  mobileColors,
  mobileSpace,
  mobileSpacing,
  mobileTextWeighted,
} from "../../../apps/mobile/src/shared/theme/tokens";
import { Session, SymbolView } from "./native-stand-ins.jsx";

const isDark = new URLSearchParams(location.search).get("theme") === "dark";
const colors = isDark ? darkMobileColors : mobileColors;

const TODAY = "2027-01-12";
const NOW = new Date("2027-01-12T17:41:00Z");
const TIME_ZONE = "America/Los_Angeles";
const SCREEN = { width: 440, height: 956, overflow: "hidden", backgroundColor: colors.background };
const GUTTER = 20;
const noop = () => {};

const uuid = (number) => `00000000-0000-4000-8000-0000000000${number}`;
const PEOPLE = {
  ava: { id: uuid(11), name: "Ava Nguyen", color: 5 },
  chloe: { id: uuid(12), name: "Chloe Park", color: 12 },
  timothy: { id: uuid(14), name: "Timothy Walsh", color: 3 },
  kevin: { id: uuid(15), name: "Kevin Donovan", color: 4 },
  janet: { id: uuid(16), name: "Janet Morrison", color: 9 },
  marcus: { id: uuid(17), name: "Marcus Owens", color: 17 },
  grace: { id: uuid(18), name: "Grace Holloway", color: 7 },
  peter: { id: uuid(19), name: "Peter Lindqvist", color: 14 },
};
const SHIFTS = {
  day: { id: 1, name: "Day Shift", start: "07:00:00", end: "15:00:00" },
  evening: { id: 2, name: "Evening Shift", start: "15:00:00", end: "23:00:00" },
};

const shiftState = (shift) => ({
  kind: "worked",
  segments: [{ shiftId: shift.id, jobId: 1, position: 0 }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
});
const shiftPresentation = (shift, area) => ({
  label: shift.name,
  shiftName: shift.name,
  focusAreaId: 1,
  focusAreaName: area,
  displayFocusAreaName: area,
  startTime: shift.start,
  endTime: shift.end,
  segments: [
    {
      shiftId: shift.id,
      jobId: 1,
      shiftName: shift.name,
      shiftStartTime: shift.start,
      shiftEndTime: shift.end,
      startTime: shift.start,
      endTime: shift.end,
      focusAreaId: 1,
      displayFocusAreaName: area,
    },
  ],
});

const request = (id, type, status, person, date, shift, area) => ({
  id: uuid(id),
  orgId: uuid(99),
  type,
  status,
  requesterEmpId: person.id,
  requesterName: person.name,
  requesterAvatarColor: person.color,
  requesterShiftDate: date,
  requesterState: shiftState(shift),
  requesterPresentation: shiftPresentation(shift, area),
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
  absenceTypeId: null,
  parentRequestId: null,
  adminUserId: null,
  adminNote: null,
  expiresAt: "2027-01-21T00:00:00Z",
  resolvedAt: null,
  createdAt: "2027-01-12T00:00:00Z",
  updatedAt: "2027-01-12T00:00:00Z",
});
const tradedFor = (person, date, shift, area) => ({
  targetEmpId: person.id,
  targetName: person.name,
  targetAvatarColor: person.color,
  targetShiftDate: date,
  targetState: shiftState(shift),
  targetPresentation: shiftPresentation(shift, area),
});

const inSkilledNursing = (id, type, status, person, date, shift) =>
  request(id, type, status, person, date, shift, "Skilled Nursing");
/** Chloe asks Ava for a swap: Ava answers on one phone, then a manager on the other. */
const trade = (status) => ({
  ...inSkilledNursing(20, "swap", status, PEOPLE.chloe, "2027-01-13", SHIFTS.evening),
  ...tradedFor(PEOPLE.ava, "2027-01-14", SHIFTS.day, "Skilled Nursing"),
});
const claim = inSkilledNursing(
  22,
  "pickup",
  "pending_approval",
  PEOPLE.ava,
  "2027-01-15",
  SHIFTS.evening,
);
/** Swaps that wait on a teammate first, so the manager only sees them. */
const teamSwaps = [
  [24, PEOPLE.grace, "2027-01-16", PEOPLE.peter, "2027-01-17"],
  [25, PEOPLE.janet, "2027-01-19", PEOPLE.marcus, "2027-01-21"],
  [26, PEOPLE.peter, "2027-01-22", PEOPLE.chloe, "2027-01-23"],
].map(([id, asker, date, target, targetDate]) => ({
  ...inSkilledNursing(id, "swap", "open", asker, date, SHIFTS.day),
  ...tradedFor(target, targetDate, SHIFTS.evening, "Skilled Nursing"),
}));
const step = (kind, at, by, name = null) => ({ kind, at, by, name });
/** A finished request: when it was asked, when a teammate said yes, and when it ended. */
const finished = (request, asked, answered, accepted) => ({
  ...request,
  history: [
    step("asked", asked, "requester"),
    ...(accepted ? [step("accepted", accepted, "target")] : []),
    request.status === "approved"
      ? step("approved", answered, "manager", "Margaret Sullivan")
      : step("expired", answered, null),
  ],
  createdAt: asked,
  updatedAt: answered,
  resolvedAt: answered,
  ...(request.status === "approved"
    ? { adminUserId: uuid(10), adminName: "Margaret Sullivan" }
    : { expiresAt: answered }),
});
const AVA_PICKUP = finished(
  inSkilledNursing(27, "pickup", "approved", PEOPLE.ava, "2027-01-08", SHIFTS.day),
  "2027-01-05T16:12:00Z",
  "2027-01-05T18:05:00Z",
);
const AVA_SWAP = finished(
  {
    ...inSkilledNursing(28, "swap", "approved", PEOPLE.ava, "2026-12-19", SHIFTS.day),
    ...tradedFor(PEOPLE.chloe, "2026-12-20", SHIFTS.evening, "Skilled Nursing"),
  },
  "2026-12-14T17:20:00Z",
  "2026-12-15T16:45:00Z",
  "2026-12-14T21:05:00Z",
);
const AVA_OFFER = finished(
  {
    ...inSkilledNursing(29, "pickup", "expired", PEOPLE.ava, "2026-12-12", SHIFTS.evening),
    targetEmpId: PEOPLE.kevin.id,
    targetName: PEOPLE.kevin.name,
    targetAvatarColor: PEOPLE.kevin.color,
  },
  "2026-12-09T19:30:00Z",
  "2026-12-11T01:00:00Z",
  "2026-12-10T17:10:00Z",
);
const TEAM_SWAP = finished(
  {
    ...inSkilledNursing(30, "swap", "approved", PEOPLE.grace, "2027-01-09", SHIFTS.day),
    ...tradedFor(PEOPLE.marcus, "2027-01-10", SHIFTS.evening, "Skilled Nursing"),
  },
  "2027-01-04T20:10:00Z",
  "2027-01-06T17:30:00Z",
  "2027-01-05T15:40:00Z",
);
const TEAM_OFFER = finished(
  {
    ...inSkilledNursing(31, "pickup", "approved", PEOPLE.peter, "2026-12-23", SHIFTS.evening),
    targetEmpId: PEOPLE.janet.id,
    targetName: PEOPLE.janet.name,
    targetAvatarColor: PEOPLE.janet.color,
  },
  "2026-12-17T18:40:00Z",
  "2026-12-18T17:15:00Z",
  "2026-12-17T22:25:00Z",
);
/** Past requests as each phone lists them; a row's place names its receipt. */
const PAST = {
  staff: [AVA_PICKUP, AVA_SWAP, AVA_OFFER],
  manager: [TEAM_SWAP, AVA_PICKUP, TEAM_OFFER, AVA_SWAP, AVA_OFFER],
};
const openShift = (date, shift) => ({
  id: `open-${date}`,
  date,
  focusAreaId: 1,
  focusAreaName: "Skilled Nursing",
  needed: 1,
  urgency: null,
  state: shiftState(shift),
  presentation: shiftPresentation(shift, "Skilled Nursing"),
  canVolunteer: true,
  volunteerBlockReason: null,
});
const claimable = openShift("2027-01-15", SHIFTS.evening);
const otherOpenShifts = [
  openShift("2027-01-17", SHIFTS.day),
  openShift("2027-01-23", SHIFTS.evening),
];

const TOKEN = "signed-in";
const bootstrap = (employee, isManager) => ({
  linkedEmployee: { id: employee.id, focusAreaIds: isManager ? [] : [1] },
  currentOrg: {
    timezone: TIME_ZONE,
    labels: { focusArea: "Focus Areas" },
    openShiftVisibility: {},
  },
  permissions: { canViewSchedule: true, canApproveShiftRequests: isManager },
  absenceTypes: [],
  focusAreas: [{ id: 1, name: "Skilled Nursing" }],
});
const AVA = bootstrap(PEOPLE.ava, false);
const MANAGER = bootstrap({ id: uuid(10) }, true);

/** The app signed in as someone, its answers from the server already in. */
function SignedIn({ as, requests = [], openShifts = [], children }) {
  const past = as === MANAGER ? PAST.manager : PAST.staff;
  const approved = past.filter((request) => request.status === "approved").length;
  const range = { startDate: TODAY, endDate: "2027-01-25" };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(mobileQueryKeys.shiftRequests(TOKEN, range), { requests, openShifts });
  client.setQueryData(mobileQueryKeys.shiftRequestHistory(TOKEN, 25), {
    pages: [{ requests: past, nextCursor: null, counts: { all: past.length, approved } }],
    pageParams: [null],
  });
  client.setQueryData(mobileQueryKeys.mySchedule(TOKEN, range), { entries: [] });
  client.setQueryData(mobileQueryKeys.schedule(TOKEN, "team", getScheduleRangeForDate(TODAY)), {
    entries: teamSchedule,
  });
  return (
    <Session.Provider value={{ accessToken: TOKEN, bootstrap: as }}>
      <QueryClientProvider client={client}>
        <NetworkStateProvider>
          <ToastProvider>{children}</ToastProvider>
        </NetworkStateProvider>
      </QueryClientProvider>
    </Session.Provider>
  );
}

function StatusBar({ color, invertIcons = false }) {
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        boxSizing: "border-box",
        width: SCREEN.width,
        height: 54,
        padding: "8px 32px 0 44px",
      }}
    >
      <Text style={{ ...mobileTextWeighted("cardTitle", "semibold"), color }}>9:41</Text>
      <div style={invertIcons ? { filter: "invert(1)" } : undefined}>
        <PreviewStatusIcons kind="iphone" />
      </div>
    </div>
  );
}

// iOS draws the tab bar and the large title itself, so these two are measured
// from an iPhone rather than rendered by the app.
const TAB_BAR = isDark
  ? {
      background: "rgba(28,28,30,0.94)",
      edge: "rgba(255,255,255,0.18)",
      chosen: "rgba(255,255,255,0.14)",
      ink: "#FFFFFF",
    }
  : {
      background: "rgba(251,251,252,0.94)",
      edge: "rgba(0,0,0,0.14)",
      chosen: "rgba(0,0,0,0.08)",
      ink: "#101012",
    };
const TAB_ICON_SIZE = { home: 24, team: 23, requests: 25, people: 32, profile: 24 };

const GLASS_BLUR = "blur(12px)";
/** Past requests floats on the same glass, which a browser can't draw. */
const PILL_GLASS = `[aria-label="Past requests"] {
  background: ${TAB_BAR.background} !important;
  border: 0.5px solid ${TAB_BAR.edge} !important;
  backdrop-filter: ${GLASS_BLUR};
}`;

function TabBar({ selected }) {
  return (
    <div
      data-tab-bar=""
      style={{
        position: "absolute",
        right: 21,
        bottom: 21,
        left: 21,
        boxSizing: "border-box",
        height: 62,
        border: `0.5px solid ${TAB_BAR.edge}`,
        borderRadius: 31,
        background: TAB_BAR.background,
        backdropFilter: GLASS_BLUR,
        boxShadow: "0 6px 20px rgba(0,0,0,0.08)",
      }}
    >
      {APP_TABS.map((tab, index) => {
        const isSelected = tab.name === selected;
        const color = isSelected ? colors.brand : TAB_BAR.ink;
        return (
          <div
            key={tab.name}
            style={{
              position: "absolute",
              top: 3.5,
              left: 4 + 75 * index,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: 90,
              height: 54,
              borderRadius: 27,
              background: isSelected ? TAB_BAR.chosen : "transparent",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", height: 32, marginTop: 5 }}>
              <SymbolView
                name={isSelected ? tab.sf.selected : tab.sf.default}
                size={TAB_ICON_SIZE[tab.name]}
                tintColor={color}
              />
            </div>
            <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 11, lineHeight: 13, color }}>
              {tab.label}
            </Text>
          </div>
        );
      })}
    </div>
  );
}

// iOS draws the search field too; measured from the app on an iPhone.
const SEARCH = isDark
  ? { fill: "rgba(118,118,128,0.24)", icon: "#FFFFFF", text: "rgba(235,235,245,0.6)" }
  : { fill: "#EDEDED", icon: "#101012", text: "#858589" };
const TITLE_TOP = 133;
const SEARCH_TOP = TITLE_TOP + 54;
const PLAIN_TOP = TITLE_TOP + 49;
const SEARCHED_TOP = SEARCH_TOP + 54;
// iOS's bar once a page is scrolled, its title small and centered.
const BAR = { top: 62, height: 44 };

function PageTitle({ top, children }) {
  return (
    <div style={{ position: "absolute", top, right: GUTTER, left: GUTTER }}>
      <Text
        style={{
          fontFamily: "Inter_700Bold",
          fontSize: 34,
          lineHeight: 41,
          color: colors.textPrimary,
        }}
      >
        {children}
      </Text>
    </div>
  );
}

function SearchField({ top }) {
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: GUTTER,
        display: "flex",
        alignItems: "center",
        gap: 9,
        boxSizing: "border-box",
        width: SCREEN.width - 2 * GUTTER,
        height: 44,
        paddingLeft: 14,
        borderRadius: 22,
        background: SEARCH.fill,
      }}
    >
      <SymbolView name="magnifyingglass" size={17} tintColor={SEARCH.icon} />
      <Text style={{ fontFamily: "Inter_400Regular", fontSize: 17, color: SEARCH.text }}>
        {REQUEST_SEARCH_PLACEHOLDER}
      </Text>
    </div>
  );
}

/** Requests with an empty place, filled by the page as each state is pressed. */
function RequestsFrame({ id, hasSearch = false, children }) {
  return (
    <View dataSet={{ captureKeepsHeight: "" }} nativeID={id} style={SCREEN}>
      <div style={{ height: 8 }} />
      <StatusBar color={colors.textPrimary} invertIcons={!isDark} />
      <PageTitle top={TITLE_TOP}>Requests</PageTitle>
      {hasSearch ? <SearchField top={SEARCH_TOP} /> : null}
      <div style={{ position: "absolute", top: hasSearch ? SEARCHED_TOP : PLAIN_TOP, left: 0 }}>
        <View nativeID={`${id}-page`} style={{ width: 9, height: 9 }} />
      </div>
      <TabBar selected="requests" />
      {children}
    </View>
  );
}

const PAST_TITLE_TOP = 119;
const PAST_SEARCH_TOP = 168;
const PAST_TOP = PAST_SEARCH_TOP + 54;

/** Past requests under the bar iOS gives it, with a place for a receipt. */
function PastRequestsPage({ id, as }) {
  return (
    <View dataSet={{ captureKeepsHeight: "" }} nativeID={id} style={SCREEN}>
      <div style={{ height: 8 }} />
      <StatusBar color={colors.textPrimary} invertIcons={!isDark} />
      <View
        accessibilityLabel="Back to Requests"
        role="button"
        style={{
          position: "absolute",
          top: 62,
          left: GUTTER,
          alignItems: "center",
          justifyContent: "center",
          width: 44,
          height: 44,
          borderWidth: 0.5,
          borderColor: TAB_BAR.edge,
          borderRadius: 22,
          backgroundColor: TAB_BAR.background,
          boxShadow: "0 6px 20px rgba(0,0,0,0.08)",
        }}
      >
        <SymbolView name="chevron.backward" size={20} tintColor={TAB_BAR.ink} />
      </View>
      <PageTitle top={PAST_TITLE_TOP}>Past requests</PageTitle>
      <SearchField top={PAST_SEARCH_TOP} />
      <div style={{ position: "absolute", top: PAST_TOP, left: 0 }}>
        <SignedIn as={as}>
          <View style={{ width: SCREEN.width, height: SCREEN.height - PAST_TOP }}>
            <RequestsScreen view="history" />
          </View>
        </SignedIn>
      </div>
      <TabBar selected="requests" />
      <div style={{ position: "absolute", top: 0, left: 0 }}>
        <View nativeID={`${id}-receipt`} style={{ width: 9, height: 9 }} />
      </div>
    </View>
  );
}

/** The app's own Requests page under its title, with what waits in this state. */
function RequestsPage({ id, top, ...session }) {
  return (
    <SignedIn {...session}>
      <View nativeID={id} style={{ width: SCREEN.width, height: SCREEN.height - top }}>
        <RequestsScreen />
      </View>
    </SignedIn>
  );
}

/**
 * The same page scrolled to its end, as the app shows it: it covers the large
 * title with its own small one.
 */
function ScrolledRequestsPage({ id, top, ...session }) {
  return (
    <SignedIn {...session}>
      {/* Room above, so its picture is taken clear of the page before it. */}
      <View style={{ paddingTop: top - BAR.top }}>
        <View
          nativeID={id}
          style={{
            width: SCREEN.width,
            height: SCREEN.height - BAR.top,
            marginTop: BAR.top - top,
            backgroundColor: SCREEN.backgroundColor,
          }}
        >
          <View style={{ height: BAR.height, alignItems: "center", justifyContent: "center" }}>
            <Text
              style={{ fontFamily: "Inter_600SemiBold", fontSize: 17, color: colors.textPrimary }}
            >
              Requests
            </Text>
          </View>
          <RequestsScreen />
        </View>
      </View>
    </SignedIn>
  );
}

// Every state the two phones' buttons reach; compose.mjs shows one at a time.
const TRADES = { asked: [trade("open")], waiting: [trade("pending_approval")], done: [] };
const CLAIMS = {
  open: { requests: [], openShifts: [claimable] },
  waiting: { requests: [claim], openShifts: [] },
  done: { requests: [], openShifts: [] },
};
const eachState = (render) =>
  Object.entries(TRADES).flatMap(([traded, trades]) =>
    Object.entries(CLAIMS).map(([claimed, { requests, openShifts }]) =>
      render(`${traded}-${claimed}`, [...trades, ...requests], openShifts),
    ),
  );

// A swap to answer over your own claim is taller than the phone, so the button
// at its end would sit under Past requests.
const TOO_TALL = "asked-waiting";

const StaffPages = () =>
  eachState((state, requests, openShifts) => {
    const Page = state === TOO_TALL ? ScrolledRequestsPage : RequestsPage;
    return (
      <Page
        as={AVA}
        id={`staff-${state}`}
        key={state}
        openShifts={openShifts}
        requests={requests}
        top={PLAIN_TOP}
      />
    );
  });

const ManagerPages = () =>
  eachState((state, requests, openShifts) => (
    <RequestsPage
      as={MANAGER}
      id={`manager-${state}`}
      key={state}
      openShifts={[...openShifts, ...otherOpenShifts]}
      requests={[...requests, ...teamSwaps]}
      top={SEARCHED_TOP}
    />
  ));

/** The card a request opens as, over the dimmed page. */
function RequestCardSheet({ id, of, as = MANAGER, closes = "closeCard" }) {
  const linkedEmployeeId = as === MANAGER ? null : as.linkedEmployee.id;
  return (
    <SignedIn as={as}>
      <View nativeID={id} style={{ width: SCREEN.width, height: SCREEN.height }}>
        <div
          data-capture-action={closes}
          style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)" }}
        />
        <div style={{ position: "absolute", right: 8, bottom: 8, left: 8 }}>
          <RequestSheet
            absenceName={null}
            actions={buildRequestActions(of, {
              canApprove: as === MANAGER,
              linkedEmployeeId,
              onAction: noop,
              pendingAction: null,
            })}
            item={{ kind: "request", request: of }}
            linkedEmployeeId={linkedEmployeeId}
            now={NOW}
            onDismiss={noop}
            timeZone={TIME_ZONE}
            viewerCanApprove={as === MANAGER}
          />
        </div>
      </View>
    </SignedIn>
  );
}

const scheduleEntry = (date, shift, person) => ({
  employeeId: person?.id ?? "you",
  employeeName: person?.name ?? "You",
  employeeAvatarColor: person?.color ?? null,
  avatarColor: person?.color ?? null,
  employeeFocusAreaIds: [1],
  date,
  state: shiftState(shift),
  presentation: shiftPresentation(shift, "Sheltered Care"),
  change: null,
  publishedAt: null,
  publishedByName: null,
  indicators: [],
});
/** Who else works the days Ava's requests touch. */
const teamSchedule = [
  ["2027-01-15", SHIFTS.evening, PEOPLE.janet, PEOPLE.marcus],
  ["2027-01-13", SHIFTS.evening, PEOPLE.janet, PEOPLE.kevin],
  ["2027-01-14", SHIFTS.day, PEOPLE.grace, PEOPLE.marcus],
].flatMap(([date, shift, ...people]) =>
  people.map((person) => {
    const entry = scheduleEntry(date, shift, person);
    return { ...entry, presentation: shiftPresentation(shift, "Skilled Nursing") };
  }),
);

function Home() {
  const range = getScheduleRangeForDate(TODAY);
  const weekDays = buildScheduleWeekDays(range, TODAY, TIME_ZONE);
  const items = buildUpcomingMeScheduleItems({
    entries: [
      scheduleEntry("2027-01-10", SHIFTS.day),
      scheduleEntry("2027-01-11", SHIFTS.day),
      scheduleEntry("2027-01-12", SHIFTS.day),
      scheduleEntry("2027-01-14", SHIFTS.day),
      scheduleEntry("2027-01-16", SHIFTS.evening),
    ],
    featuredItem: null,
    selectedDate: TODAY,
  });
  const featured = items.find((item) => item.date === TODAY);
  const { startTime, endTime } = featured.segment;
  const shiftmates = [PEOPLE.chloe, PEOPLE.timothy, PEOPLE.janet, PEOPLE.marcus];
  return (
    <View nativeID="home" style={SCREEN}>
      <HomeGlassWash height={SCREEN.height} />
      <StatusBar color="#fff" />
      <View style={{ paddingTop: 4, paddingHorizontal: GUTTER }}>
        <View style={{ marginBottom: mobileSpacing.sectionGap }}>
          <HomeGlassHeader
            firstName="Ava"
            greeting="Good morning,"
            hours={40}
            onNextWeek={noop}
            onPreviousWeek={noop}
            onToday={noop}
            ownsStatusBar={false}
            range={range}
            shiftCount={5}
            todayDate={TODAY}
            unreadCount={0}
          />
        </View>
        <View style={{ gap: mobileSpace["2xl"], paddingTop: mobileSpace.sm }}>
          <MeHeroCard
            currentDate={TODAY}
            currentTime="09:41:00"
            featuredItem={featured}
            hasWeekItems
            shiftmates={shiftmates.map((person) => scheduleEntry(TODAY, SHIFTS.day, person))}
            status="active"
            surface
            timing={getHeroTiming(featured.entry, startTime, endTime, "active", TODAY, "09:41:00")}
            weekDays={weekDays}
          />
          <UpcomingShiftsSection
            items={items}
            onPressEntry={noop}
            todayDate={TODAY}
            weekDays={weekDays}
          />
        </View>
      </View>
      <TabBar selected="home" />
    </View>
  );
}

const changeSide = (shift) => ({
  items: shift
    ? [
        {
          kind: "shift",
          key: "same-shift",
          shiftName: shift.name,
          jobName: "Staff",
          focusAreaName: "Sheltered Care",
          start: shift.start.slice(0, 5),
          end: shift.end.slice(0, 5),
        },
      ]
    : [],
});

function WhatChanged() {
  const days = [
    { date: "2027-01-16", before: SHIFTS.day, after: SHIFTS.evening },
    { date: "2027-01-18", before: null, after: SHIFTS.day },
    { date: "2027-01-20", before: SHIFTS.evening, after: SHIFTS.day },
  ].map(({ date, before, after }) => ({
    date,
    change: describeShiftChange(changeSide(before), changeSide(after), { date }),
  }));
  const grabber = {
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(60,60,67,0.3)",
  };
  return (
    <View nativeID="changes" style={{ width: SCREEN.width, backgroundColor: colors.background }}>
      <View style={{ alignItems: "center", paddingTop: 5, paddingBottom: 11 }}>
        <View style={grabber} />
      </View>
      <BottomSheetModal
        debugName="What changed"
        footer={<Button fullWidth label="Done" onPress={noop} tone="primary" />}
        header={<SheetHeader title="What changed" />}
        onDismiss={noop}
        scrollable
        visible
      >
        <ChangedDayList
          days={days}
          renderDay={(day, today) => (
            <ShiftChangeDay change={day.change} date={day.date} todayDate={today} />
          )}
          todayDate={TODAY}
        />
      </BottomSheetModal>
      {/* The iPhone's own space under a sheet's last button. */}
      <View style={{ height: 26 }} />
    </View>
  );
}

createRoot(document.getElementById("root")).render(
  <ThemeScope theme={isDark ? "dark" : "light"}>
    <style>{PILL_GLASS}</style>
    <RequestsFrame id="staff" />
    <RequestsFrame hasSearch id="manager">
      <div style={{ position: "absolute", top: 0, left: 0 }}>
        <View nativeID="manager-card" style={{ width: 9, height: 9 }} />
      </div>
    </RequestsFrame>
    <StaffPages />
    <ManagerPages />
    <RequestCardSheet id="card-claim" of={claim} />
    <RequestCardSheet id="card-trade" of={trade("pending_approval")} />
    {Object.entries({ staff: AVA, manager: MANAGER }).flatMap(([phone, as]) => [
      <PastRequestsPage as={as} id={`${phone}-past`} key={phone} />,
      ...PAST[phone].map((request, index) => (
        <RequestCardSheet
          as={as}
          closes={`closeReceipt-${phone}`}
          id={`${phone}-receipt-${index + 1}`}
          key={`${phone}-${request.id}`}
          of={request}
        />
      )),
    ])}
    <Home />
    <WhatChanged />
  </ThemeScope>,
);
