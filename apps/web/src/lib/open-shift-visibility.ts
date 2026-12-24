import type { OpenShiftVisibility } from "@dubgrid/domain";

interface OpenShiftViewerPermissions {
  isGridmaster?: boolean;
  isSuperAdmin?: boolean;
  canManageEmployees?: boolean;
  canEditShifts?: boolean;
}

/** Whoever staffs the schedule sees every open shift, whatever the setting says. */
export function canSeeAllOpenShifts(permissions: OpenShiftViewerPermissions): boolean {
  return Boolean(
    permissions.isGridmaster ||
    permissions.isSuperAdmin ||
    permissions.canManageEmployees ||
    permissions.canEditShifts,
  );
}

/**
 * Settings can hide the open shifts call-offs leave from staff. A shift a
 * teammate offered isn't one of them, and neither is one already claimed.
 */
export function isCalloffShiftHidden(
  request: { status: string; parentRequestId: string | null },
  visibility: OpenShiftVisibility | null | undefined,
  permissions: OpenShiftViewerPermissions,
): boolean {
  return (
    visibility?.calloff === "hidden" &&
    request.status === "open" &&
    request.parentRequestId != null &&
    !canSeeAllOpenShifts(permissions)
  );
}

/** Who sees everyone's requests, as the server's own read decides it. */
export function canReviewEveryRequest(
  permissions: OpenShiftViewerPermissions & { canApproveShiftRequests?: boolean },
): boolean {
  return canSeeAllOpenShifts(permissions) || permissions.canApproveShiftRequests === true;
}
