"use client";

import { describeApprovalDraftWarning } from "@dubgrid/domain";
import type { NamedRequestWorkLimitPerson } from "@dubgrid/schedule-core";
import { WorkLimitBox } from "@/components/schedule/work-limit-box";
import { SectionNotice } from "@/components/ui/SectionNotice";
import {
  fetchShiftRequestDraftCells,
  fetchShiftRequestWorkLimits,
} from "@/features/schedule/client/api";
import type { ShiftRequest } from "@/types";

/** What an approval's confirmation warns about. */
export interface ApprovalWarningContent {
  /** The unpublished changes it replaces, and any check that failed. */
  drafts: string[];
  /** Everyone it leaves past a work limit; the approver is named "You". */
  workLimits: Array<NamedRequestWorkLimitPerson & { fullName?: string }>;
}

const WORK_LIMITS_UNKNOWN =
  "Couldn't check whether this takes anyone past 5 days in a row, 5 days in a week or 40 hours.";

export const NO_APPROVAL_WARNING: ApprovalWarningContent = { drafts: [], workLimits: [] };

export function hasApprovalWarning({ drafts, workLimits }: ApprovalWarningContent): boolean {
  return drafts.length > 0 || workLimits.length > 0;
}

/**
 * The warning for approving `request`, read before the confirmation
 * opens so it can never be approved ahead of its warning. An approval
 * publishes at once and replaces the earlier drafts of the days it publishes,
 * and it may put the person who gets the shift over a work limit (60c), which
 * warns without blocking. A check that fails says so.
 */
export async function loadApprovalDraftWarning(
  orgId: string | null,
  request: Pick<
    ShiftRequest,
    "id" | "requesterEmpId" | "requesterName" | "targetEmpId" | "targetName"
  >,
  /** The approver's own employee, who reads "You". */
  selfId: string | null = null,
): Promise<ApprovalWarningContent> {
  if (!orgId) return { drafts: describeApprovalDraftWarning(request, null), workLimits: [] };
  const [cells, people] = await Promise.all([
    fetchShiftRequestDraftCells(request.id, orgId),
    fetchShiftRequestWorkLimits(request.id, orgId),
  ]);
  return {
    drafts: [
      ...describeApprovalDraftWarning(request, cells, selfId),
      ...(people === null ? [WORK_LIMITS_UNKNOWN] : []),
    ],
    workLimits: (people ?? []).map((person) =>
      person.employeeId === selfId ? { ...person, name: "You", fullName: person.name } : person,
    ),
  };
}

export function ApprovalDraftWarning({ warning }: { warning: ApprovalWarningContent }) {
  if (!hasApprovalWarning(warning)) return null;
  const people = new Map(warning.workLimits.map((person) => [person.employeeId, person]));
  return (
    <div className="mt-3 flex flex-col gap-2.5 text-left first:mt-0">
      <SectionNotice messages={warning.drafts} tone="warning" />
      <WorkLimitBox
        people={warning.workLimits}
        words={{
          personName: (id) => people.get(id)?.name ?? "Someone",
          personAvatar: (id) => ({
            id,
            avatarColor: people.get(id)?.avatarColor,
            fullName: people.get(id)?.fullName,
          }),
        }}
      />
    </div>
  );
}
