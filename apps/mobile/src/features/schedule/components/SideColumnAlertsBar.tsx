import { Stack, router } from "expo-router";

const NO_BAR_OPTIONS = { headerShown: false } as const;

// No title and no edge blur: the bar exists only for the side column's
// buttons, and each pane draws its own top.
const SPLIT_BAR_OPTIONS = {
  headerShown: true,
  headerTransparent: true,
  // A stack's common options paint the bar; this one has nothing to show.
  headerStyle: { backgroundColor: "transparent" },
  headerShadowVisible: false,
  title: "",
  scrollEdgeEffects: { top: "hidden" },
} as const;

const TODAY_SYMBOLS = {
  horizontal: { ahead: "arrow.uturn.forward", behind: "arrow.uturn.backward" },
  vertical: { ahead: "arrow.uturn.down", behind: "arrow.uturn.up" },
} as const;

/** The page's steps, which stand in the side column under the bell. */
export type SideColumnStepper = {
  previousLabel: string;
  nextLabel: string;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  /** Null while the page already shows today. */
  onToday: (() => void) | null;
  /** Which way the Today arrow turns. */
  todayLies: "ahead" | "behind";
  /** Up and down, for a page that scrolls through months. */
  vertical?: boolean;
};

/**
 * On an iPhone Duo, open or closed, the alerts bell stands in the side column
 * with the tab bar, where the Duo puts a page's bar buttons; that takes a bar
 * of its own, with no title. For a route that otherwise has no bar. A page
 * that steps through weeks or months puts its arrows and Today there too, so
 * no button sits in the page itself. Home keeps its bell in the page, beside
 * the greeting (owner, 2026-12-01), so it passes `bell={false}` there.
 */
export function SideColumnAlertsBar({
  shown,
  unreadCount,
  stepper,
  back,
  bell = true,
  glassTint = null,
}: {
  shown: boolean;
  /** The color the buttons take from the sky behind them; without one iOS picks its own. */
  glassTint?: string | null;
  /** False where the page draws its own bell. */
  bell?: boolean;
  unreadCount: number;
  stepper?: SideColumnStepper;
  /** A shift open beside the list: Back returns to its day, in place of the steps. */
  back?: { label: string; onPress: () => void };
}) {
  const glass = glassTint ? ({ variant: "prominent", tintColor: glassTint } as const) : null;
  return (
    <>
      <Stack.Screen options={shown ? SPLIT_BAR_OPTIONS : NO_BAR_OPTIONS} />
      {shown ? (
        <Stack.Toolbar placement="right">
          {/* The bell, the arrows and Today each have a capsule; the arrows share one, or stand apart in the sky's color. */}
          {bell ? (
            <Stack.Toolbar.Button
              {...glass}
              accessibilityLabel={
                unreadCount > 0 ? `Open alerts, ${unreadCount} unread` : "Open alerts"
              }
              onPress={() => router.push("/alerts")}
              separateBackground={stepper !== undefined}
            >
              <Stack.Toolbar.Icon sf="bell" />
              {unreadCount > 0 ? (
                <Stack.Toolbar.Badge>
                  {unreadCount > 9 ? "9+" : String(unreadCount)}
                </Stack.Toolbar.Badge>
              ) : null}
            </Stack.Toolbar.Button>
          ) : null}
          {back ? (
            <Stack.Toolbar.Button
              {...glass}
              accessibilityLabel={back.label}
              onPress={back.onPress}
              separateBackground
            >
              <Stack.Toolbar.Icon sf="chevron.backward" />
            </Stack.Toolbar.Button>
          ) : null}
          {stepper?.onPrevious ? (
            <Stack.Toolbar.Button
              {...glass}
              accessibilityLabel={stepper.previousLabel}
              onPress={stepper.onPrevious}
            >
              <Stack.Toolbar.Icon sf={stepper.vertical ? "chevron.up" : "chevron.left"} />
            </Stack.Toolbar.Button>
          ) : null}
          {stepper?.onNext ? (
            <Stack.Toolbar.Button
              {...glass}
              accessibilityLabel={stepper.nextLabel}
              onPress={stepper.onNext}
            >
              <Stack.Toolbar.Icon sf={stepper.vertical ? "chevron.down" : "chevron.right"} />
            </Stack.Toolbar.Button>
          ) : null}
          {stepper?.onToday ? (
            // A return arrow, not a calendar: the Schedule tab below is one.
            <Stack.Toolbar.Button
              {...glass}
              accessibilityLabel="Today"
              onPress={stepper.onToday}
              separateBackground
            >
              <Stack.Toolbar.Icon
                sf={TODAY_SYMBOLS[stepper.vertical ? "vertical" : "horizontal"][stepper.todayLies]}
              />
            </Stack.Toolbar.Button>
          ) : null}
        </Stack.Toolbar>
      ) : null}
    </>
  );
}
