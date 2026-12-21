import { AppState, type AppStateStatus } from "react-native";

type AppStateSource = {
  currentState: AppStateStatus | null;
  addEventListener: (
    type: "change",
    listener: (status: AppStateStatus) => void,
  ) => { remove: () => void };
};

/**
 * A deadline that runs only while the app is in front. iOS suspends the app
 * soon after it leaves, request and timer alike, and on return every overdue
 * timer fires at once, so a wall-clock deadline aborted a request the
 * background had started (a realtime refetch) the moment the person came
 * back, as "taking longer than it should" from a server that was never slow.
 */
export function startForegroundDeadline(
  ms: number,
  onExpire: () => void,
  appState: AppStateSource = AppState,
): () => void {
  let remaining = ms;
  let runningSince: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let done = false;

  const pause = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (runningSince !== null) remaining -= Date.now() - runningSince;
    runningSince = null;
  };
  const run = () => {
    if (done || timer) return;
    runningSince = Date.now();
    timer = setTimeout(
      () => {
        timer = null;
        runningSince = null;
        // A timer can still fire late on the way back, before the change
        // event says the app is in front; it waits for that event instead.
        if (appState.currentState !== "active" && appState.currentState !== null) {
          remaining = ms;
          return;
        }
        done = true;
        subscription.remove();
        onExpire();
      },
      Math.max(0, remaining),
    );
  };

  const subscription = appState.addEventListener("change", (status) => {
    if (status === "active") run();
    else pause();
  });
  if (appState.currentState === "active" || appState.currentState === null) run();

  return () => {
    done = true;
    pause();
    subscription.remove();
  };
}
