import type { Breadcrumb, ErrorEvent } from "@sentry/react-native";
import { isNetworkConnectionError } from "./errors";

const EMAIL = /[^\s@"'<>()=,;:]+@[^\s@"'<>()=,;:]+\.[a-z]{2,}/gi;
const BEARER = /\bBearer\s+[^\s"',;]+/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const URL_QUERY = /(https?:\/\/[^\s?#"']+)[?#][^\s"')]*/gi;

export function redactText(text: string): string {
  return text
    .replace(URL_QUERY, "$1")
    .replace(BEARER, "Bearer [redacted]")
    .replace(JWT, "[redacted]")
    .replace(EMAIL, "[email]");
}

/**
 * Error reporting runs without analytics consent, so a report says what broke
 * and on which phone, and never who by name (F-207). Null drops the report.
 */
export function scrubCrashReport(
  event: ErrorEvent,
  hint?: { originalException?: unknown },
): ErrorEvent | null {
  // A lost connection reaches here as an error, and is not a fault in the app.
  if (isNetworkConnectionError(hint?.originalException)) return null;

  if (event.user) event.user = event.user.id === undefined ? {} : { id: event.user.id };
  // `extra` holds a copy of anything thrown that isn't an Error, server answers included.
  delete event.extra;
  delete event.request;
  // On Android this can be the name the owner gave the phone.
  if (event.contexts?.device) delete event.contexts.device.name;

  if (event.message) event.message = redactText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = redactText(exception.value);
  }
  return event;
}

const REQUEST_CATEGORIES = new Set(["fetch", "xhr"]);

/** Keeps the steps that lead to a crash: requests by address, never what was in them. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const { category } = breadcrumb;
  // Console output can hold anything, and a touched control is named by its label.
  if (category === "console" || category?.startsWith("ui.") || category === "touch") return null;

  if (category && REQUEST_CATEGORIES.has(category)) {
    const { method, status_code, url } = breadcrumb.data ?? {};
    return {
      ...breadcrumb,
      data: { method, status_code, url: typeof url === "string" ? redactText(url) : undefined },
    };
  }
  return breadcrumb.message
    ? { ...breadcrumb, message: redactText(breadcrumb.message) }
    : breadcrumb;
}
