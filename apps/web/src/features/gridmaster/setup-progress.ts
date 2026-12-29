/** The steps a new organization takes, in order, up to its first published schedule. */
export const SETUP_STEPS = [
  "super_admin",
  "sign_in",
  "focusAreas",
  "scheduleDefinitions",
  "certifications",
  "orgRoles",
  "staff",
  "publish",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** What each step still waits for, as a table and a sentence can both read it. */
export const SETUP_STEP_LABELS: Record<SetupStep, string> = {
  super_admin: "No Super Admin has joined",
  sign_in: "Its Super Admin hasn't signed in",
  focusAreas: "Schedule areas aren't set up",
  scheduleDefinitions: "Shifts and jobs aren't set up",
  certifications: "Certifications aren't set up",
  orgRoles: "Roles aren't set up",
  staff: "No staff added",
  publish: "No schedule published",
};

export interface SetupProgress {
  step: SetupStep;
  /** When anything last moved forward: something was set up, or someone was added or signed in. */
  since: string;
}

/** The first step not done, and since when. Null once everything is. */
export function setupProgress(
  done: Record<SetupStep, boolean>,
  progressDates: readonly (string | null | undefined)[],
): SetupProgress | null {
  const step = SETUP_STEPS.find((item) => !done[item]);
  if (!step) return null;
  const times = progressDates.flatMap((date) => (date ? [Date.parse(date)] : []));
  return { step, since: new Date(Math.max(0, ...times)).toISOString() };
}
