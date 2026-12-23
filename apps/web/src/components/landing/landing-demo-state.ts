/** Which button was pressed in a landing page demo, as `key: value`. */
export type DemoState = Readonly<Record<string, string>>;

/** Applies a button's `data-do`, for example `cl=y&m2=`. */
export function applyDemoAction(state: DemoState, action: string): DemoState {
  const next = { ...state };
  for (const part of action.split("&")) {
    const [key, value = ""] = part.split("=");
    next[key] = value;
  }
  return next;
}

/**
 * Whether a piece marked `data-if` shows. `a=1&b=` needs every part; `a|b`
 * needs any of those keys to be set.
 */
export function matchesDemoCondition(state: DemoState, condition: string): boolean {
  if (condition.includes("|")) return condition.split("|").some((key) => Boolean(state[key]));
  return condition.split("&").every((part) => {
    const [key, value = ""] = part.split("=");
    return (state[key] ?? "") === value;
  });
}
