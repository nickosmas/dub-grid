import "./fonts.css";

import { createRoot } from "react-dom/client";
import { View } from "react-native";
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
import { RequestListSection } from "../../../apps/mobile/src/features/shift-requests/components/RequestListSection";
import {
  buildRequestActions,
  buildVolunteerAction,
  OpenShiftCard,
  RequestCard,
} from "../../../apps/mobile/src/features/shift-requests/screens/RequestsScreen";
import {
  BottomSheetModal,
  SheetHeader,
} from "../../../apps/mobile/src/shared/components/BottomSheetModal.native";
import { Button } from "../../../apps/mobile/src/shared/components/Button";
import { Text } from "../../../apps/mobile/src/shared/components/Text";
import { APP_TABS } from "../../../apps/mobile/src/shared/navigation/app-tabs";
import { ThemeScope } from "../../../apps/mobile/src/shared/providers/ThemeModeProvider";
import {
  darkMobileColors,
  mobileColors,
  mobileSpace,
  mobileSpacing,
  mobileTextWeighted,
} from "../../../apps/mobile/src/shared/theme/tokens";
import { SymbolView } from "./native-stand-ins.jsx";

const isDark = new URLSearchParams(location.search).get("theme") === "dark";
const colors = isDark ? darkMobileColors : mobileColors;

const TODAY = "2026-12-22";
const NOW = new Date("2026-12-22T17:41:00Z");
const TIME_ZONE = "America/Los_Angeles";
const SCREEN = { width: 440, height: 956, overflow: "hidden", backgroundColor: colors.background };
const GUTTER = 20;
const noop = () => {};

const uuid = (number) => `00000000-0000-4000-8000-0000000000${number}`;
const PEOPLE = {
  ava: { id: uuid(11), name: "Ava Nguyen", color: 5 },
  chloe: { id: uuid(12), name: "Chloe Park", color: 12 },
  barbara: { id: uuid(13), name: "Barbara Trent", color: 18 },
  timothy: { id: uuid(14), name: "Timothy Walsh", color: 3 },
  kevin: { id: uuid(15), name: "Kevin Donovan", color: 4 },
  janet: { id: uuid(16), name: "Janet Morrison", color: 9 },
  marcus: { id: uuid(17), name: "Marcus Owens", color: 17 },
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
  expiresAt: "2026-12-31T00:00:00Z",
  resolvedAt: null,
  createdAt: "2026-12-22T00:00:00Z",
  updatedAt: "2026-12-22T00:00:00Z",
});
const tradedFor = (person, date, shift, area) => ({
  targetEmpId: person.id,
  targetName: person.name,
  targetAvatarColor: person.color,
  targetShiftDate: date,
  targetState: shiftState(shift),
  targetPresentation: shiftPresentation(shift, area),
});

const staffSwap = (status) => ({
  ...request(20, "swap", status, PEOPLE.chloe, "2026-12-23", SHIFTS.evening, "Sheltered Care"),
  ...tradedFor(PEOPLE.ava, "2026-12-24", SHIFTS.day, "Sheltered Care"),
});
const managerSwap = (status) => ({
  ...request(21, "swap", status, PEOPLE.barbara, "2026-12-28", SHIFTS.day, "Skilled Nursing"),
  ...tradedFor(PEOPLE.timothy, "2026-12-29", SHIFTS.evening, "Skilled Nursing"),
});
const claim = (status) =>
  request(22, "pickup", status, PEOPLE.ava, "2026-12-25", SHIFTS.evening, "Skilled Nursing");
const callOff = (status) => ({
  ...request(23, "calloff", status, PEOPLE.kevin, "2026-12-30", SHIFTS.evening, "Skilled Nursing"),
  absenceTypeId: 1,
});
const openShift = {
  id: "open-shift",
  date: "2026-12-25",
  focusAreaId: 1,
  focusAreaName: "Skilled Nursing",
  needed: 1,
  urgency: null,
  state: shiftState(SHIFTS.evening),
  presentation: shiftPresentation(SHIFTS.evening, "Skilled Nursing"),
  canVolunteer: true,
  volunteerBlockReason: null,
};

function Captured({ id, children }) {
  return (
    <View nativeID={id} style={{ width: SCREEN.width - 2 * GUTTER }}>
      {children}
    </View>
  );
}

function Card({ id, of, viewer = null, canApprove = false }) {
  const actions = buildRequestActions(of, {
    canApprove,
    linkedEmployeeId: viewer?.id ?? null,
    onAction: noop,
    pendingAction: null,
  });
  return (
    <Captured id={id}>
      <RequestCard
        actions={actions}
        highlighted={false}
        linkedEmployeeId={viewer?.id ?? null}
        now={NOW}
        onOpen={noop}
        request={of}
        timeZone={TIME_ZONE}
      />
    </Captured>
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

function RequestsScreen({ id, children }) {
  return (
    <View dataSet={{ captureKeepsHeight: "" }} nativeID={id} style={SCREEN}>
      <div style={{ height: 8 }} />
      <StatusBar color={colors.textPrimary} invertIcons={!isDark} />
      <div
        data-capture-keeps-height=""
        style={{ height: 894, overflowX: "hidden", overflowY: "auto", scrollbarWidth: "none" }}
      >
        <div style={{ padding: `71px ${GUTTER}px 8px` }}>
          <Text
            style={{
              fontFamily: "Inter_700Bold",
              fontSize: 34,
              lineHeight: 41,
              color: colors.textPrimary,
            }}
          >
            Requests
          </Text>
        </div>
        {children}
      </div>
      <TabBar selected="requests" />
    </View>
  );
}

const sectionList = {
  paddingHorizontal: GUTTER,
  paddingBottom: 100,
  gap: mobileSpacing.sectionGap,
};

function Section({ title, children }) {
  return (
    <RequestListSection title={title}>
      <View style={{ gap: mobileSpace.md }}>{children}</View>
    </RequestListSection>
  );
}

function StaffRequests() {
  return (
    <RequestsScreen id="staff">
      <View nativeID="staff-sections" style={sectionList}>
        <View nativeID="section-needs-you">
          <Section title="Needs you">
            <Card id="staff-swap" of={staffSwap("open")} viewer={PEOPLE.ava} />
          </Section>
        </View>
        <View nativeID="section-yours">
          <Section title="Your requests">
            <Captured id="staff-yours">
              <View style={{ height: 9 }} />
            </Captured>
          </Section>
        </View>
        <View nativeID="section-open-shifts">
          <Section title="Open shifts">
            <Captured id="staff-claim">
              <OpenShiftCard
                claim={buildVolunteerAction(openShift, {
                  linkedEmployeeId: PEOPLE.ava.id,
                  onAction: noop,
                  pendingAction: null,
                })}
                onOpen={noop}
                openShift={openShift}
                todayDate={TODAY}
              />
            </Captured>
          </Section>
        </View>
      </View>
    </RequestsScreen>
  );
}

function ManagerRequests() {
  return (
    <RequestsScreen id="manager">
      <View style={sectionList}>
        <Section title="Needs you">
          <Card canApprove id="manager-swap" of={managerSwap("pending_approval")} />
          <Card canApprove id="manager-call-off" of={callOff("pending_approval")} />
        </Section>
      </View>
    </RequestsScreen>
  );
}

/** Each card as it reads after a press, for the page to swap in. */
function AnsweredCards() {
  return (
    <>
      <Card id="staff-swap-accepted" of={staffSwap("pending_approval")} viewer={PEOPLE.ava} />
      <Card id="staff-swap-declined" of={staffSwap("rejected")} viewer={PEOPLE.ava} />
      <Card id="staff-claim-waiting" of={claim("pending_approval")} viewer={PEOPLE.ava} />
      <Card id="staff-claim-approved" of={claim("approved")} viewer={PEOPLE.ava} />
      <Card id="staff-claim-rejected" of={claim("rejected")} viewer={PEOPLE.ava} />
      <Card canApprove id="manager-claim" of={claim("pending_approval")} />
      <Card id="manager-claim-approved" of={claim("approved")} />
      <Card id="manager-claim-rejected" of={claim("rejected")} />
      <Card id="manager-swap-approved" of={managerSwap("approved")} />
      <Card id="manager-swap-rejected" of={managerSwap("rejected")} />
      <Card id="manager-call-off-approved" of={callOff("approved")} />
      <Card id="manager-call-off-rejected" of={callOff("rejected")} />
    </>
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

function Home() {
  const range = getScheduleRangeForDate(TODAY);
  const weekDays = buildScheduleWeekDays(range, TODAY, TIME_ZONE);
  const items = buildUpcomingMeScheduleItems({
    entries: [
      scheduleEntry("2026-12-22", SHIFTS.day),
      scheduleEntry("2026-12-23", SHIFTS.evening),
      scheduleEntry("2026-12-24", SHIFTS.day),
      scheduleEntry("2026-12-26", SHIFTS.evening),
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
            hours={32}
            onNextWeek={noop}
            onPreviousWeek={noop}
            onToday={noop}
            ownsStatusBar={false}
            range={range}
            shiftCount={4}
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
    { date: "2026-12-26", before: SHIFTS.day, after: SHIFTS.evening },
    { date: "2026-12-28", before: null, after: SHIFTS.day },
    { date: "2026-12-30", before: SHIFTS.evening, after: SHIFTS.day },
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
    </View>
  );
}

createRoot(document.getElementById("root")).render(
  <ThemeScope theme={isDark ? "dark" : "light"}>
    <StaffRequests />
    <ManagerRequests />
    <AnsweredCards />
    <Home />
    <WhatChanged />
  </ThemeScope>,
);
