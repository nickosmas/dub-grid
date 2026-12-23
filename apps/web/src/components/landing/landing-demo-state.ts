/** Which button was pressed in a landing page demo, as `key: value`. */
export type DemoState = Readonly<Record<string, string>>;

/** Applies a button's `data-do`, for example `claim=done&card=none`. */
export function applyDemoAction(state: DemoState, action: string): DemoState {
  const next = { ...state };
  for (const part of action.split("&")) {
    const [key, value = ""] = part.split("=");
    next[key] = value;
  }
  return next;
}

/** Whether a piece marked `data-if` shows: `a=1&b=` needs every part. */
export function matchesDemoCondition(state: DemoState, condition: string): boolean {
  return condition.split("&").every((part) => {
    const [key, value = ""] = part.split("=");
    return (state[key] ?? "") === value;
  });
}
