"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { getAvatarTypography } from "@dubgrid/design-tokens";
import { buildInitialPermissions, countPermissionLevels } from "@dubgrid/authz";
import { CloseButton } from "@/components/ui/CloseButton";
import { useAvatarTone } from "@/hooks/useAvatarTone";
import { getInitials } from "@/lib/utils";
import type { AdminPermissions } from "@/types";

interface StaffPanelHeaderProps {
  name: string;
  avatarSeed: string;
  avatarColor?: number | null;
  /** Someone who hasn't joined yet has no color of their own. */
  plainAvatar?: boolean;
  /** The access and status marks beside the name. */
  marks?: ReactNode;
  /** Where View full profile goes, or null when the viewer can't open it. */
  profileHref?: string | null;
  /** Runs before the profile opens; it may stop the navigation. */
  onProfileClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  onClose: () => void;
  closeLabel: string;
}

/** Who a People side panel is about, with the way to their own page. */
export function StaffPanelHeader({
  name,
  avatarSeed,
  avatarColor,
  plainAvatar = false,
  marks,
  profileHref,
  onProfileClick,
  onClose,
  closeLabel,
}: StaffPanelHeaderProps) {
  const avatarTone = useAvatarTone(avatarSeed, avatarColor);
  return (
    <div className="staff-detail-header">
      <CloseButton
        size="lg"
        className="staff-detail-header__close"
        onClick={onClose}
        aria-label={closeLabel}
      />
      <div className="staff-detail-header__profile">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
            plainAvatar ? "border border-[var(--dg-color-border-light)]" : ""
          }`}
          style={{
            ...getAvatarTypography(44),
            background: plainAvatar ? "var(--dg-color-surface)" : avatarTone.background,
            color: plainAvatar ? "var(--dg-color-text-muted)" : avatarTone.textColor,
          }}
        >
          {getInitials(name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="dg-overlay-title staff-detail-header__name">{name}</span>
            {marks}
          </div>
          {profileHref ? (
            <Link
              href={profileHref}
              onClick={onProfileClick}
              className="mt-0.5 inline-flex items-center gap-1 text-[length:var(--dg-fs-caption)] font-medium text-[var(--dg-color-link)] no-underline hover:underline"
            >
              View full profile
              <ChevronRight size={13} aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** The panel's facts, one to a line: the name at the left, the value or control at the right. */
export function StaffPanelRows({ children }: { children: ReactNode }) {
  return <dl className="m-0 mt-1.5">{children}</dl>;
}

export function StaffPanelRow({
  label,
  slot,
  children,
}: {
  label: string;
  slot?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-slot={slot}
      className="flex min-h-12 items-center justify-between gap-4 border-b border-[var(--dg-color-border-light)] py-1.5"
    >
      <dt className="dg-type-field-title shrink-0">{label}</dt>
      <dd className="m-0 flex min-w-0 flex-wrap items-center justify-end gap-x-3 text-right text-[length:var(--dg-fs-caption)] font-medium text-[var(--dg-color-text-primary)] [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  );
}

/** An edit that opens beside the value it changes. */
export function StaffPanelLinkButton({
  onClick,
  "aria-label": ariaLabel,
  children,
}: {
  onClick: () => void;
  "aria-label"?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="cursor-pointer border-0 bg-transparent p-0 py-1 text-[length:var(--dg-fs-caption)] font-medium text-[var(--dg-color-link)] hover:underline"
    >
      {children}
    </button>
  );
}

/** "14 of 25", counted as the permissions editor shows them. */
export function PermissionCount({ permissions }: { permissions?: AdminPermissions | null }) {
  const { enabled, total } = countPermissionLevels(buildInitialPermissions(permissions));
  return (
    <span className="dg-tabular-nums">
      {enabled} of {total}
    </span>
  );
}
