import type { MobileCoverageWindow } from "@dubgrid/contracts";

// Open shifts count published dates only, so an empty list says which kind
// of empty it is, in web's words (OpenShiftsCard.tsx).
export function getOpenShiftsEmptyCopy(coverageWindow: MobileCoverageWindow = "published"): {
  title: string;
  body?: string;
} {
  if (coverageWindow === "unpublished") {
    return {
      title: "Not published yet",
      body: "Open shifts show here once this period is published.",
    };
  }
  if (coverageWindow === "partial") {
    return { title: "No open shifts on published dates" };
  }
  return { title: "No open shifts right now", body: "Every published shift is covered." };
}
