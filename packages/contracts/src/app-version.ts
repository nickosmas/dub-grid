/** The app sends its version on every request in this header. */
export const MOBILE_APP_VERSION_HEADER = "x-dubgrid-app-version";

/** The `code` the server answers, with status 426, to an app below the minimum. */
export const MOBILE_UPDATE_REQUIRED_CODE = "app_update_required";

/** The `code` the server answers, with status 503, while the phone app is switched off. */
export const MOBILE_APP_UNAVAILABLE_CODE = "app_unavailable";

function parts(version: string): number[] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  return match ? match.slice(1, 4).map(Number) : null;
}

/**
 * Whether an app at `version` must update to reach `minimum`. An app sending
 * no version, or one that can't be read, predates the header and must
 * update; a minimum that can't be read gates nobody.
 */
export function isMobileAppVersionBelow(
  version: string | null | undefined,
  minimum: string | null | undefined,
): boolean {
  const floor = minimum ? parts(minimum) : null;
  if (!floor) return false;
  const current = version ? parts(version) : null;
  if (!current) return true;
  for (let index = 0; index < 3; index += 1) {
    if (current[index]! !== floor[index]!) return current[index]! < floor[index]!;
  }
  return false;
}
