"use client";

import { ButtonLoading } from "@/components/ButtonSpinner";
import { Button } from "@/components/Button";

interface StepLayoutProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  onNext?: () => void;
  onBack?: () => void;
  nextLabel?: string;
  backLabel?: string;
  nextDisabled?: boolean;
  nextLoading?: boolean;
  showBack?: boolean;
  /** Wider layout for steps with settings components */
  wide?: boolean;
}

export default function StepLayout({
  title,
  description,
  children,
  onNext,
  onBack,
  nextLabel = "Continue",
  backLabel = "Back",
  nextDisabled = false,
  nextLoading = false,
  showBack = true,
  wide = false,
}: StepLayoutProps) {
  const hasBack = showBack && Boolean(onBack);
  return (
    <div className={`dg-onb-step${wide ? " dg-onb-step--wide" : ""}`}>
      <div className="dg-onb-step-header">
        <h2 className="dg-onb-title">{title}</h2>
        {description && <p className="dg-onb-description">{description}</p>}
      </div>

      <div className="dg-onb-step-content">{children}</div>

      <div className={`dg-onb-nav${hasBack ? "" : " dg-onb-nav--end"}`}>
        {hasBack && (
          <Button onClick={onBack} type="button" className="dg-btn dg-btn-secondary">
            {backLabel}
          </Button>
        )}
        {onNext && (
          <Button
            onClick={onNext}
            disabled={nextDisabled || nextLoading}
            type="button"
            className="dg-btn dg-btn-primary"
          >
            <ButtonLoading loading={nextLoading}>{nextLabel}</ButtonLoading>
          </Button>
        )}
      </div>
    </div>
  );
}
