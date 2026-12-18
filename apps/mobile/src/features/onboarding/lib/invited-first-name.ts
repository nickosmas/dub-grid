import { useEffect, useState } from "react";
import {
  clearInvitedFirstName,
  loadInvitedFirstName,
  saveInvitedFirstName,
} from "../../../shared/lib/session";

let rememberedThisLaunch: string | null = null;

/**
 * The first name of the person an invite was sent to, when the app was opened
 * from that invite's link. Before sign-in the app knows nothing else about
 * who is holding the phone, so the tour greets by name only through this.
 * Null while the stored name loads, so the greeting never shows a wrong one.
 */
export function useInvitedFirstName(): string | null {
  const [firstName, setFirstName] = useState(rememberedThisLaunch);

  useEffect(() => {
    if (firstName) return;
    let active = true;
    void loadInvitedFirstName()
      .then((stored) => {
        if (active && stored) setFirstName(stored);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [firstName]);

  return firstName;
}

export async function rememberInvitedFirstName(
  firstName: string | null | undefined,
): Promise<void> {
  rememberedThisLaunch = firstName?.trim() || null;
  await saveInvitedFirstName(rememberedThisLaunch);
}

/** Once someone signs in the app knows them, so the device stops keeping it. */
export async function forgetInvitedFirstName(): Promise<void> {
  rememberedThisLaunch = null;
  await clearInvitedFirstName();
}
