"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Check } from "lucide-react";
import { MaybeHint } from "@/components/ui/hint";
import { cn } from "@/lib/utils";

type SelectableTagProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children: ReactNode;
  selected: boolean;
};

/** A pill that can be chosen: its circle is empty, and fills with a check once it is. */
export function SelectableTag({
  children,
  selected,
  type = "button",
  className,
  title,
  ...buttonProps
}: SelectableTagProps) {
  const fullLabel = title ?? (typeof children === "string" ? children : undefined);

  return (
    <MaybeHint content={fullLabel}>
      <button
        {...buttonProps}
        type={type}
        aria-pressed={selected}
        className={cn("dg-pill-action", className)}
      >
        <span className="dg-pill-action-circle" aria-hidden="true">
          <Check size={11} strokeWidth={3} />
        </span>
        <span className="dg-pill-action-label">{children}</span>
      </button>
    </MaybeHint>
  );
}
