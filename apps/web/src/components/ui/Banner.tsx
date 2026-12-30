import type { ButtonHTMLAttributes, ReactNode } from "react";
import { CloseButton } from "./CloseButton";
import { NaturalIcon, type NaturalIconName } from "./NaturalIcon";

export type BannerTone = "info" | "success" | "warning" | "danger";

const ICON_SIZE = { box: 30, strip: 24, bar: 28 } as const;

const TONE_ICONS: Record<BannerTone, NaturalIconName> = {
  info: "info",
  success: "done",
  warning: "warning",
  danger: "error",
};

const STRIP_TONE_CLASSES: Record<BannerTone, string> = {
  info: "border-[var(--dg-color-banner-info-border)] bg-[var(--dg-color-banner-info-bg)]",
  success: "border-[var(--dg-color-banner-success-border)] bg-[var(--dg-color-banner-success-bg)]",
  warning: "border-[var(--dg-color-banner-warning-border)] bg-[var(--dg-color-banner-warning-bg)]",
  danger: "border-[var(--dg-color-banner-danger-border)] bg-[var(--dg-color-banner-danger-bg)]",
};

const BAR_TONE_CLASSES: Record<BannerTone, string> = {
  info: "bg-[var(--dg-color-banner-info-vivid-bg)] text-[var(--dg-color-banner-info-vivid-text)]",
  success:
    "bg-[var(--dg-color-banner-success-vivid-bg)] text-[var(--dg-color-banner-success-vivid-text)]",
  warning:
    "bg-[var(--dg-color-banner-warning-vivid-bg)] text-[var(--dg-color-banner-warning-vivid-text)]",
  danger:
    "bg-[var(--dg-color-banner-danger-vivid-bg)] text-[var(--dg-color-banner-danger-vivid-text)]",
};

/** The card a box banner sits on, for a notice that lays out its own content. */
export const BANNER_SURFACE =
  "rounded-[var(--dg-btn-radius)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] shadow-[var(--dg-shadow-banner)] text-[var(--dg-color-text-primary)]";

export interface BannerProps {
  tone: BannerTone;
  /** A drawing that fits the meaning, such as `pending` for a time limit. Defaults to the tone's own. */
  icon?: NaturalIconName;
  /** Optional bold first line. */
  title?: ReactNode;
  children?: ReactNode;
  /** A control on the right, such as a button or link. */
  action?: ReactNode;
  /**
   * `bar` spans the top of a page edge to edge in a solid fill that calls for
   * attention; `strip` spans it in a quiet tint, for what DubGrid itself says.
   */
  layout?: "box" | "bar" | "strip";
  /** Puts a bar's action under its message on a phone, where both don't fit in one row. */
  stackOnPhone?: boolean;
  role?: "note" | "status" | "alert";
  "aria-label"?: string;
  className?: string;
}

/** Every banner and notice in the app: a plain card whose icon carries the tone, with neutral text. */
export function Banner({
  tone,
  icon,
  title,
  children,
  action,
  layout = "box",
  stackOnPhone = false,
  role = "note",
  "aria-label": ariaLabel,
  className,
}: BannerProps) {
  const look =
    layout === "bar"
      ? `min-h-[50px] justify-center gap-2.5 px-4 py-2 ${stackOnPhone ? "max-sm:flex-wrap" : ""} ${BAR_TONE_CLASSES[tone]}`
      : layout === "strip"
        ? `min-h-11 justify-center gap-2.5 border-b px-[var(--dg-page-gutter)] py-[5px] text-[var(--dg-color-text-primary)] ${STRIP_TONE_CLASSES[tone]}`
        : `min-h-[50px] gap-3 py-2 pl-3.5 pr-3 ${action ? "max-sm:flex-wrap" : ""} ${BANNER_SURFACE}`;

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      data-tone={tone}
      className={`flex items-center text-[13px] font-normal leading-[1.5] ${look} ${className ?? ""}`}
    >
      <NaturalIcon name={icon ?? TONE_ICONS[tone]} size={ICON_SIZE[layout]} />
      <div
        className={`flex min-w-0 flex-col gap-1 py-1 [overflow-wrap:anywhere] ${layout === "box" ? "flex-1" : stackOnPhone ? "max-sm:flex-1" : ""}`}
      >
        {title ? <span className="font-semibold">{title}</span> : null}
        {children}
      </div>
      {action ? (
        <div
          className={`flex shrink-0 items-center ${layout === "box" ? "max-sm:w-full max-sm:*:flex-1" : stackOnPhone ? "max-sm:w-full max-sm:justify-center" : ""}`}
        >
          {action}
        </div>
      ) : null}
    </div>
  );
}

/** A banner's icon on its own, for a notice that lays out its own row on a banner surface. */
export function BannerIcon({ tone, icon }: { tone: BannerTone; icon?: NaturalIconName }) {
  return <NaturalIcon name={icon ?? TONE_ICONS[tone]} size={ICON_SIZE.box} />;
}

export function BannerDismissButton({
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <CloseButton
      size="md"
      aria-label="Dismiss"
      className={`dg-banner-dismiss ${className ?? ""}`}
      {...props}
    />
  );
}
