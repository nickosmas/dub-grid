"use client";

import { keepLesson } from "@/features/guides/guide-store";
import { opensOnNextWeek, pathOf, type LessonId } from "@/features/guides/guides";
import { setUserViewActive } from "@/hooks";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { formatDateKey } from "@/lib/utils";

const FALLBACK = {
  exit: "We couldn't exit the test sandbox. Try again.",
  reset: "We couldn't reset the test sandbox. Try again.",
};

function nextSunday(): Date {
  const date = new Date();
  date.setDate(date.getDate() + 7 - date.getDay());
  return date;
}

/**
 * Opens the page again as the organization the session is now in, for a lesson
 * or as it was.
 *
 * A full load is deliberate: clearing the query cache left old values in forms
 * and providers that keep their own state, and showed one organization's data
 * in the other. User view is a per-tab flag that would survive it, and show the
 * other organization as a regular user sees it.
 */
export function reopenPage(lesson?: LessonId) {
  setUserViewActive(false);
  if (!lesson) {
    // The other organization has no page for this person.
    if (window.location.pathname.startsWith("/people/")) window.location.assign("/people");
    else window.location.reload();
    return;
  }
  keepLesson(lesson);
  const date = opensOnNextWeek(lesson) ? `?date=${formatDateKey(nextSunday())}` : "";
  window.location.assign(`${pathOf(lesson)}${date}`);
}

/**
 * Leaves the sandbox or starts it over, then opens the page again. Returns
 * what went wrong, or null once that is on its way.
 */
export async function changeSandbox(
  action: "exit" | "reset",
  lesson?: LessonId,
): Promise<string | null> {
  try {
    const response = await fetch("/api/test-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!response.ok) {
      // An error page from the platform (a 502, say) is not JSON; that is
      // still a failed action, not an unreachable server.
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      return formatClientErrorMessage(body?.error, FALLBACK[action]);
    }
    reopenPage(lesson);
    return null;
  } catch {
    return "We couldn't reach the server. Try again in a moment.";
  }
}
