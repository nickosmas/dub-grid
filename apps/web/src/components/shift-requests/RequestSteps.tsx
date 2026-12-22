import type { ShiftRequestStep } from "@dubgrid/domain";

/**
 * A finished request's steps, oldest first: who asked and when, a teammate's
 * answer, and how it ended. The phone's receipt reads the same.
 */
export function RequestSteps({ steps }: { steps: readonly ShiftRequestStep[] }) {
  if (steps.length === 0) return null;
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
