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
      style={{ display: "flex", alignItems: "center", gap: 0, width: "100%" }}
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
          <div
            key={step.id}
            style={{
              display: "flex",
              alignItems: "center",
              flex: i < steps.length - 1 ? 1 : "0 0 auto",
            }}
          >
            {/* Step indicator */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
                flexShrink: 0,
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
                          color: "var(--dg-color-text-faint)",
                          border: "2px solid var(--dg-color-border)",
                        }),
                }}
              >
                {isCompleted ? <Check size={16} strokeWidth={3} /> : i + 1}
              </div>
              <TruncationHint content={step.label}>
                <span
                  style={{
                    fontSize: "var(--dg-type-field-title-size)",
                    fontWeight: isCurrent ? 600 : 500,
                    color: isCurrent
                      ? "var(--dg-color-text-primary)"
                      : isCompleted
                        ? "var(--dg-color-brand)"
                        : "var(--dg-color-text-faint)",
                    whiteSpace: "nowrap",
                    maxWidth: "clamp(80px, 14vw, 160px)",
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
                  flex: 1,
                  height: 2,
                  marginBottom: 22,
                  marginLeft: 8,
                  marginRight: 8,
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
