import type { MobileProfileChangeRequest } from "@dubgrid/contracts";

/** The name a request asks for, or null when it doesn't change the name. */
export function requestedName(
  request: Pick<MobileProfileChangeRequest, "requestedChanges" | "currentValues">,
): string | null {
  const { firstName, lastName } = request.requestedChanges;
  if (firstName === undefined && lastName === undefined) return null;
  const current = (key: "firstName" | "lastName") => {
    const value = request.currentValues[key];
    return typeof value === "string" ? value : "";
  };
  const name = `${firstName ?? current("firstName")} ${lastName ?? current("lastName")}`.trim();
  return name || null;
}
