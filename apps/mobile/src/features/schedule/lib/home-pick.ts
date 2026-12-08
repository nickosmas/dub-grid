type HomePick = { date: string; employeeId?: string };

/**
 * A day or shift whose page stepped back into Home's split as an iPhone Duo
 * opened, for Home to pick that day beside the week. Module state: one page
 * hands it to the next screen in the same app session, and Home takes it once.
 */
let pending: HomePick | null = null;

export function requestHomePick(pick: HomePick) {
  pending = pick;
}

/** The waiting pick, cleared as it's taken. */
export function takeHomePick(): HomePick | null {
  const pick = pending;
  pending = null;
  return pick;
}
