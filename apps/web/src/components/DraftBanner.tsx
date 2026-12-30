"use client";

import type { DraftBreakdown } from "@/lib/draft-utils";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import ChangeCountChips from "@/components/ChangeCountChips";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { BannerPeriodMenu, type BannerPeriod } from "@/components/ui/BannerPeriodButtons";
import { BannerDismissButton, BannerIcon } from "@/components/ui/Banner";

interface DraftBannerProps {
  onPublish: () => void;
  onCancel: () => void;
  isPublishing?: boolean;
  isCanceling?: boolean;
  /** Changes on published days; a draft on a day never published has nothing to compare with. */
  breakdown?: DraftBreakdown;
  /** "Staff can't see Dec 20 - 26 until you publish.", when some days on screen were never published. */
  unpublishedNote?: string | null;
  canPublish?: boolean;
  /** Why Publish is off when the viewer may publish but the period can't be: its days have passed. */
  publishBlockedReason?: string | null;
  /** Other periods holding drafts, listed in a menu beside the counts. */
  otherPeriods?: readonly BannerPeriod[];
  /** What those periods are called: "week", "pay period". */
  periodNoun?: string;
  /**
   * Optional dismiss handler. When provided, an "×" button hides the banner
   * until the underlying draft data changes again. Hiding is a UI affordance
   * only — drafts are not discarded.
   */
  onDismiss?: () => void;
}

export default function DraftBanner({
  onPublish,
  onCancel,
  isPublishing,
  isCanceling,
  breakdown,
  unpublishedNote = null,
  canPublish = true,
  publishBlockedReason = null,
  otherPeriods = [],
  periodNoun = "week",
  onDismiss,
}: DraftBannerProps) {
  const isDisabled = isPublishing || isCanceling;
  const onlyUnpublished = !!unpublishedNote && (breakdown?.totalChanges ?? 0) === 0;
  const publishHint = !canPublish
    ? "You don't have permission to publish schedules."
    : (publishBlockedReason ?? "Let staff see these changes");

  return (
    <div className="dg-draft-banner no-print" data-tour="draft-banner">
      <BannerIcon tone="warning" icon="draft" />
      <span style={{ fontWeight: 700 }}>
        {onlyUnpublished ? "Not published yet" : "Draft changes"}
      </span>
      {onlyUnpublished && (
        <span style={{ color: "var(--dg-color-text-secondary)" }}>{unpublishedNote}</span>
      )}
      {/* Every draft change is highlighted on the grid, with no toggle to
          switch that off, so these counts are also the key for what is
          already showing. */}
      {breakdown && !onlyUnpublished && (
        <ChangeCountChips
          counts={{
            // The chip reads "N new", which covers new absences as well.
            newShifts: breakdown.newShifts + breakdown.newAbsences,
            modifiedShifts: breakdown.modifiedShifts,
            deletedShifts: breakdown.deletedShifts,
            notes: breakdown.newNotes + breakdown.deletedNotes,
          }}
        />
      )}
      <BannerPeriodMenu periods={otherPeriods} countNoun="draft" periodNoun={periodNoun} />
      <div className="dg-draft-banner-actions">
        <Hint content={hint("Choose drafts to discard")} side="bottom">
          <Button
            data-tour="draft-banner-discard"
            onClick={onCancel}
            disabled={isDisabled}
            className="dg-btn dg-btn-danger dg-btn-sm"
          >
            <ButtonLoading loading={Boolean(isCanceling)} spinnerSize={12}>
              Discard
            </ButtonLoading>
          </Button>
        </Hint>
        <Hint content={hint(publishHint)} side="bottom">
          <Button
            data-tour="draft-banner-publish"
            onClick={onPublish}
            disabled={isDisabled || !canPublish || publishBlockedReason != null}
            className="dg-btn dg-btn-primary dg-btn-sm"
          >
            <ButtonLoading loading={Boolean(isPublishing)} spinnerSize={12}>
              Publish
            </ButtonLoading>
          </Button>
        </Hint>
        {onDismiss && (
          <Hint content={hint("Hide this banner for the rest of this session")} side="bottom">
            <BannerDismissButton onClick={onDismiss} />
          </Hint>
        )}
      </div>
    </div>
  );
}
