import { workLimitSentences, type WorkLimitBreak } from "@dubgrid/schedule-core";
import {
  preferenceWarnings,
  type PreferenceLookups,
  type ShiftEditorPreferences,
} from "./shift-preference-notes";

export interface PlacementWarning {
  lead: string;
  detail: string | null;
}

/** What to know about work just dropped or pasted on someone: Only preferences, then work limits. */
export function placementWarnings(
  preferences: ShiftEditorPreferences,
  segments: ReadonlyArray<{ shiftId: number | null; jobId: number | null }>,
  workLimits: ReadonlyArray<WorkLimitBreak>,
  lookups: PreferenceLookups,
): PlacementWarning[] {
  const warnings: PlacementWarning[] = [
    ...segments
      .flatMap((segment) => preferenceWarnings(preferences, segment, lookups))
      .map(({ lead, label, value }) => ({ lead, detail: value ? `${label}: ${value}` : null })),
    ...workLimitSentences(workLimits, preferences.isSelf).map(({ does, when }) => ({
      lead: `${preferences.isSelf ? "You" : preferences.firstName} ${does}`,
      detail: when,
    })),
  ];
  return [...new Map(warnings.map((warning) => [warning.lead, warning])).values()];
}

/** The warnings after a toast's title, which is the first one's lead. */
export function PlacementWarningDetails({ warnings }: { warnings: PlacementWarning[] }) {
  const [first, ...rest] = warnings;
  return (
    <span className="flex flex-col gap-2">
      {first?.detail ? <span>{first.detail}</span> : null}
      {rest.map(({ lead, detail }) => (
        <span key={lead} className="flex flex-col">
          <strong className="font-semibold text-[var(--dg-color-text-primary)]">{lead}</strong>
          {detail ? <span>{detail}</span> : null}
        </span>
      ))}
    </span>
  );
}
