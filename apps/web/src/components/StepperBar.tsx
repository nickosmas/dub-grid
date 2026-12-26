"use client";

import { TruncationHint } from "@/components/ui/truncation-hint";
import { Check } from "lucide-react";

export interface StepperStep {
  id: string;
  label: string;
}

interface StepperBarProps {
  steps: StepperStep[];
  currentStepIndex: number;
  /** Mark every step done, including the current one. */
  complete?: boolean;
}

export default function StepperBar({ steps, currentStepIndex, complete = false }: StepperBarProps) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
        width: "100%",
      }}
      role="progressbar"
      aria-valuenow={currentStepIndex + 1}
      aria-valuemin={1}
      aria-valuemax={steps.length}
      aria-label={`Step ${currentStepIndex + 1} of ${steps.length}: ${steps[currentStepIndex]?.label ?? ""}`}
    >
      {steps.map((step, i) => {
        const isCompleted = complete || i < currentStepIndex;
        const isCurrent = !complete && i === currentStepIndex;

        return (
          <div key={step.id} style={{ position: "relative", minWidth: 0 }}>
            {/* Step indicator */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 13,
                  fontWeight: 700,
                  transition: "all var(--dg-duration-standard) var(--dg-ease-out)",
                  ...(isCompleted
                    ? {
                        background: "var(--dg-color-brand)",
                        color: "white",
                        border: "2px solid var(--dg-color-brand)",
                      }
                    : isCurrent
                      ? {
                          background: "var(--dg-color-surface)",
                          color: "var(--dg-color-link)",
                          border: "2px solid var(--dg-color-brand)",
                          boxShadow: "0 0 0 3px rgba(59, 130, 246, 0.15)",
                        }
                      : {
                          background: "var(--dg-color-bg-secondary)",
                          color: "var(--dg-color-text-secondary)",
                          border: "2px solid var(--dg-color-border)",
                        }),
                }}
              >
                {isCompleted ? <Check size={16} strokeWidth={3} /> : i + 1}
              </div>
              <TruncationHint content={step.label}>
                <span
                  className="dg-stepper-label"
                  data-current={isCurrent || undefined}
                  style={{
                    fontSize: "var(--dg-type-field-title-size)",
                    fontWeight: isCurrent ? 600 : 500,
                    color: isCurrent
                      ? "var(--dg-color-text-primary)"
                      : isCompleted
                        ? "var(--dg-color-link)"
                        : "var(--dg-color-text-muted)",
                    whiteSpace: "nowrap",
                    maxWidth: "100%",
                    minWidth: 0,
                    overflowX: "clip",
                    textOverflow: "ellipsis",
                    textAlign: "center",
                  }}
                >
                  {step.label}
                </span>
              </TruncationHint>
            </div>

            {/* Connector line */}
            {i < steps.length - 1 && (
              <div
                style={{
                  position: "absolute",
                  // Between this circle and the next, 8px clear of each.
                  top: 15,
                  left: "calc(50% + 24px)",
                  width: "calc(100% - 48px)",
                  height: 2,
                  borderRadius: 1,
                  background: isCompleted ? "var(--dg-color-brand)" : "var(--dg-color-border)",
                  transition: "background var(--dg-duration-standard) var(--dg-ease-out)",
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
