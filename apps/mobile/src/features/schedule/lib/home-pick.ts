/**
 * A shift whose page stepped back into Home's split as an iPhone Duo opened,
 * for Home to pick that day beside the week. Module state: one page hands it
 * to the next screen in the same app session, and Home takes it once.
 */
let pending: { employeeId: string; date: string } | null = null;

export function requestHomePick(pick: { employeeId: string; date: string }) {
  pending = pick;
}

/** The waiting pick, cleared as it's taken. */
export function takeHomePick(): { employeeId: string; date: string } | null {
  const pick = pending;
  pending = null;
  return pick;
}
