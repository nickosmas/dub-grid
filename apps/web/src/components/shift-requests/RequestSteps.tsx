import { Check } from "lucide-react";
import type { ShiftRequestStep } from "@dubgrid/domain";

/**
 * A finished request's steps, oldest first: who asked and when, a teammate's
 * answer, and how it ended. A request settled by itself adds its reason, and
 * a story of one step is that reason alone, since the row dates the outcome.
 */
export function RequestSteps({
  steps,
  reason,
  approved,
}: {
  steps: readonly ShiftRequestStep[];
  reason: string | null;
  approved: boolean;
}) {
  if (steps.length === 0 && !reason) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {reason ? (
        <p
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            margin: 0,
            fontSize: "var(--dg-fs-caption)",
            color: "var(--dg-color-text-secondary)",
          }}
        >
          {approved ? (
            <Check
              size={16}
              aria-hidden="true"
              color="var(--dg-color-success-text)"
              style={{ flexShrink: 0, marginTop: 1 }}
            />
          ) : null}
          {reason}
        </p>
      ) : null}
      {steps.length > 0 ? <StepList steps={steps} /> : null}
    </div>
  );
}

function StepList({ steps }: { steps: readonly ShiftRequestStep[] }) {
  return (
    <ol aria-label="What happened" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <li
            key={`${index}-${step.title}`}
            style={{ display: "grid", gridTemplateColumns: "14px minmax(0, 1fr)", columnGap: 10 }}
          >
            <span
              aria-hidden="true"
              style={{ display: "flex", flexDirection: "column", alignItems: "center" }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  marginTop: 6,
                  borderRadius: "50%",
                  flexShrink: 0,
                  background: step.changedShifts
                    ? "var(--dg-color-success-text)"
                    : "var(--dg-color-text-muted)",
                }}
              />
              {last ? null : (
                <span
                  style={{
                    width: 2,
                    flex: 1,
                    minHeight: 12,
                    marginTop: 4,
                    background: "var(--dg-color-border)",
                  }}
                />
              )}
            </span>
            <span
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 2,
                paddingBottom: last ? 0 : 12,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: "var(--dg-fs-caption)",
                  fontWeight: 500,
                  color: "var(--dg-color-text-primary)",
                }}
              >
                {step.title}
              </span>
              <span
                className="dg-tabular-nums"
                style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}
              >
                {step.when}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
