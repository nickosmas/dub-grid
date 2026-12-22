import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MobileDepartment, MobileManagementUser } from "@dubgrid/contracts";
import { AppText } from "../../../shared/components/AppText";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { InlineError } from "../../../shared/components/InlineError";
import {
  removeMobileManagementUser,
  updateMobileManagementUser,
  updateMobileManagementUserInvitation,
} from "../../../shared/lib/api";
import { getDepartmentNames } from "../../../shared/lib/departments";
import { mobileSpace } from "../../../shared/theme/tokens";
import { getClientFriendlyErrorMessage } from "../../../shared/lib/errors";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { useToast } from "../../../shared/providers/ToastProvider";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { ManagementUserAccessSheet } from "./ManagementUserAccessSheet";
import { OrgRoleSheet } from "./OrgRoleSheet";
import { useMobileStepUpAction } from "../../profile/hooks/useMobileStepUpAction";
import { ApiResponseError } from "@dubgrid/api-client";
import { ADMINISTRATIVE_TEAM_LABELS } from "@dubgrid/domain";

type InvitationConfirmAction = "resend" | "revoke" | null;

function getFullName(managementUser: MobileManagementUser): string {
  return (
    `${managementUser.firstName} ${managementUser.lastName}`.trim() ||
    managementUser.email ||
    "Unnamed person"
  );
}

/**
 * Everything you can do to a management user who has no staff profile to do it
 * from.
 *
 * Every other roster row opens the staff profile, which is the one page that
 * holds a person's settings. What is left over cannot: a management-only
 * invitation has no `employees` row until it is accepted, so there is no
 * person to open. Rather than keep a second profile screen alive for that
 * case, its two or three actions come up as a sheet on the roster itself.
 *
 * It owns its own mutations, unlike the presentational sheets beside it: the
 * alternative was moving the whole of the retired management profile's write
 * logic into the People screen, which is long enough already.
 */
export function ManagementUserActionsSheet({
  managementUser,
  managementDepartments,
  onDismiss,
}: {
  /** The roster row being acted on, or null while the sheet is closed. */
  managementUser: MobileManagementUser | null;
  managementDepartments: MobileDepartment[];
  onDismiss: () => void;
}) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const handoff = useModalHandoff();
  const stepUp = useMobileStepUpAction();
  const [showAccessSheet, setShowAccessSheet] = useState(false);
  const [showRoleSheet, setShowRoleSheet] = useState(false);
  const [isActionsHidden, setIsActionsHidden] = useState(false);
  const [showRemoveConfirmation, setShowRemoveConfirmation] = useState(false);
  const [invitationConfirmAction, setInvitationConfirmAction] =
    useState<InvitationConfirmAction>(null);
  const [error, setError] = useState<string | null>(null);
  // The last person this sheet was opened for, kept so it has something to draw
  // while it animates out. Rendering straight off `managementUser` unmounted the
  // `<Modal>` the moment the parent cleared it, so this one sheet vanished
  // instantly while every other sheet in the app faded.
  const [displayed, setDisplayed] = useState(managementUser);

  useEffect(() => {
    if (managementUser) {
      setDisplayed(managementUser);
      return;
    }

    // Fully closed. Forget which sub-sheet was on top so the next person opens
    // on the actions list rather than wherever the last one left off.
    setIsActionsHidden(false);
    setShowAccessSheet(false);
    setShowRoleSheet(false);
    setError(null);
  }, [managementUser]);

  function invalidateRoster() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["mobile", "management-users"] }),
      queryClient.invalidateQueries({ queryKey: ["mobile", "people"] }),
    ]);
  }

  function closeEverything() {
    // Whatever is on top leaves first, then the sheet underneath it. Both in one
    // commit is the case iOS drops, which left the actions sheet on screen with
    // a live backdrop after a successful save.
    setShowAccessSheet(false);
    setShowRoleSheet(false);
    setShowRemoveConfirmation(false);
    setInvitationConfirmAction(null);
    handoff(onDismiss);
  }

  const accessMutation = useMutation({
    mutationFn: async (
      input:
        | {
            orgRole: MobileManagementUser["orgRole"];
            managementDepartmentIds: number[];
            /** A fresh token from the identity check a role change needs (F-249). */
            accessToken?: string;
          }
        | { remove: true },
    ) => {
      if (!managementUser) throw new Error("Management user unavailable");
      if ("remove" in input) {
        return removeMobileManagementUser(accessToken!, managementUser.id, {
          expectedUpdatedAt: managementUser.updatedAt,
        });
      }
      return updateMobileManagementUser(input.accessToken ?? accessToken!, managementUser.id, {
        orgRole: input.orgRole ?? "user",
        managementDepartmentIds: input.managementDepartmentIds,
        expectedUpdatedAt: managementUser.updatedAt,
      });
    },
    // Inline, not a toast. This sheet stays open on failure, and a toast pushed
    // from inside a `<Modal>` renders in the root window behind it — so the
    // whole of the feedback was invisible and the button just stopped spinning.
    onError: (mutationError) => {
      // A role change asks who they are first (F-249); that isn't a failure.
      if (isStepUpRequired(mutationError)) return;
      setError(
        getClientFriendlyErrorMessage(
          mutationError,
          "We couldn't update their administrative teams right now.",
        ),
      );
    },
    onMutate: () => setError(null),
    onSuccess: async (result, input) => {
      // Closed either way: the roster behind this sheet is what shows the
      // result, and a sheet left open over it would be showing the old row.
      closeEverything();
      await invalidateRoster();
      // The same write carries a department edit and an access-level change,
      // so the input is what says which one just happened.
      const roleChanged =
        !("remove" in input) && managementUser != null && input.orgRole !== managementUser.orgRole;
      pushToast({
        tone: "success",
        title:
          result.result === "access_removed"
            ? "Removed from administrative teams"
            : roleChanged
              ? "Access role updated"
              : "Administrative teams updated",
        message: roleChanged
          ? "Their access role was updated."
          : "Their administrative teams were updated.",
      });
    },
  });

  const invitationMutation = useMutation({
    mutationFn: async (action: "resend" | "revoke") => {
      if (!managementUser) throw new Error("Management user unavailable");
      return updateMobileManagementUserInvitation(accessToken!, managementUser.id, {
        action,
        expectedUpdatedAt: managementUser.updatedAt,
      });
    },
    onError: (mutationError) => {
      setError(
        getClientFriendlyErrorMessage(
          mutationError,
          "We couldn't update that invitation right now.",
        ),
      );
      // A failed send restores the previous link and changes the row's
      // version, so refresh before the next attempt checks it.
      void invalidateRoster();
    },
    onMutate: () => setError(null),
    onSuccess: async (result) => {
      closeEverything();
      await invalidateRoster();
      pushToast({
        tone: "success",
        title: result.result === "invitation_revoked" ? "Invitation revoked" : "Invitation resent",
        message: "Their invitation was updated.",
      });
    },
  });

  if (!displayed) return null;

  const fullName = getFullName(displayed);
  const isPendingInvite = displayed.source === "pending_invite";
  const departmentNames = getDepartmentNames(
    displayed.managementDepartmentIds,
    managementDepartments,
  );
  const isPending = accessMutation.isPending || invitationMutation.isPending;

  // Both prompts ride inside whichever sheet is on top, this one or the access
  // sheet that can raise the removal: iOS refuses a second Modal while a sheet
  // is up, so as siblings neither ever appeared.
  const confirmationOverlay = (
    <>
      <ConfirmationModal
        presentation="inline"
        confirmLabel="Remove access"
        error={error}
        confirmTone="danger"
        loading={accessMutation.isPending}
        onCancel={() => {
          setError(null);
          setShowRemoveConfirmation(false);
        }}
        onConfirm={() =>
          new Promise<void>((resolve) => {
            accessMutation.mutate({ remove: true }, { onSettled: () => resolve() });
          })
        }
        title={`Remove ${fullName} from management?`}
        visible={showRemoveConfirmation}
      />

      <ConfirmationModal
        presentation="inline"
        body={
          invitationConfirmAction === "resend"
            ? "A new invitation link is sent, and the current one stops working."
            : "The invite link stops working."
        }
        confirmLabel={invitationConfirmAction === "resend" ? "Resend" : "Revoke"}
        confirmTone={invitationConfirmAction === "revoke" ? "danger" : "primary"}
        error={error}
        loading={invitationMutation.isPending}
        onCancel={() => {
          setError(null);
          setInvitationConfirmAction(null);
        }}
        onConfirm={() => {
          if (invitationConfirmAction)
            return invitationMutation.mutateAsync(invitationConfirmAction);
        }}
        title={
          invitationConfirmAction === "resend"
            ? `Resend the invitation to ${displayed.email}?`
            : `Revoke the invitation to ${displayed.email}?`
        }
        visible={invitationConfirmAction != null}
      />
    </>
  );

  return (
    <>
      <BottomSheetModal
        overlay={confirmationOverlay}
        footer={
          <>
            {error && !showAccessSheet && !showRoleSheet ? <InlineError message={error} /> : null}
            <SheetActions>
              {isPendingInvite ? (
                <Button
                  disabled={isPending}
                  label="Resend invite"
                  loading={invitationMutation.isPending}
                  onPress={() => setInvitationConfirmAction("resend")}
                  tone="secondary"
                />
              ) : null}
              <Button
                disabled={isPending}
                label="Edit administrative teams"
                // Sequenced, not swapped: presenting the access sheet in the same
                // commit that dismisses this one is the case iOS refuses, and the
                // access sheet could come up unreachable behind a dead backdrop.
                onPress={() => {
                  setIsActionsHidden(true);
                  handoff(() => setShowAccessSheet(true));
                }}
                tone="secondary"
              />
              <Button
                disabled={isPending}
                label="Change access role"
                onPress={() => {
                  setIsActionsHidden(true);
                  handoff(() => setShowRoleSheet(true));
                }}
                tone="secondary"
              />
              <Button
                disabled={isPending}
                label={isPendingInvite ? "Revoke invite" : "Remove from administrative teams"}
                onPress={() =>
                  isPendingInvite
                    ? setInvitationConfirmAction("revoke")
                    : setShowRemoveConfirmation(true)
                }
                tone="danger"
              />
            </SheetActions>
          </>
        }
        header={
          <SheetHeader
            subtitle={
              isPendingInvite
                ? `Invitation pending · ${displayed.email}`
                : displayed.email || "Not on the schedule"
            }
            title={fullName}
          />
        }
        visible={managementUser != null && !isActionsHidden}
        onDismiss={onDismiss}
      >
        {/* One field, wrapped: the sheet body puts 16 between its direct
            children, which would break a label off from its own value. */}
        <View style={styles.identity}>
          <PersonAvatar
            avatarColor={displayed.avatarColor}
            id={displayed.userId ?? displayed.id}
            name={fullName}
            size={48}
          />
          <View style={styles.field}>
            <AppText tone="secondary" variant="meta">
              {ADMINISTRATIVE_TEAM_LABELS.plural}
            </AppText>
            <AppText tone="muted">{departmentNames.join(", ") || "None"}</AppText>
          </View>
        </View>
      </BottomSheetModal>

      <ManagementUserAccessSheet
        overlay={confirmationOverlay}
        // The access sheet is the surface that failed while it is open, so the
        // message belongs there rather than on the actions sheet behind it.
        error={showAccessSheet ? error : null}
        isPending={accessMutation.isPending}
        managementDepartments={managementDepartments}
        managementUser={displayed}
        onDismiss={() => {
          setShowAccessSheet(false);
          handoff(() => setIsActionsHidden(false));
        }}
        // Saving with no departments left means the same thing the Remove
        // button below means, so it raises the same prompt and the same
        // mutation rather than a second copy of either. Safe on top of the
        // access sheet, while the actions sheet underneath is hidden.
        onRemove={() =>
          isPendingInvite ? setInvitationConfirmAction("revoke") : setShowRemoveConfirmation(true)
        }
        onSubmit={(draft) =>
          new Promise<boolean>((resolve) => {
            accessMutation.mutate(draft, { onSettled: (_data, error) => resolve(!error) });
          })
        }
        visible={showAccessSheet}
      />

      {/* The role lives here rather than in the access sheet, so that sheet is
          the same departments editor a person with a profile gets. Someone on
          the roster with no profile has no badge to change it from, so this is
          their one route to it. */}
      <OrgRoleSheet
        error={showRoleSheet ? error : null}
        isPending={accessMutation.isPending}
        subject={{
          currentRole: displayed.orgRole ?? "user",
          invitationEmail: isPendingInvite ? displayed.email : null,
          displayName: fullName,
        }}
        visible={showRoleSheet}
        onDismiss={() => {
          setShowRoleSheet(false);
          handoff(() => setIsActionsHidden(false));
        }}
        hidden={stepUp.active}
        onSubmit={async (orgRole) => {
          try {
            await stepUp.run((actionAccessToken) =>
              accessMutation.mutateAsync({
                orgRole,
                managementDepartmentIds: displayed.managementDepartmentIds,
                accessToken: actionAccessToken,
              }),
            );
          } catch {
            // Shown in the sheet by the mutation's onError.
          }
        }}
      />
      {stepUp.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.md,
  },
  field: {
    flex: 1,
    minWidth: 0,
    gap: mobileSpace.xs,
  },
});

/** The server's answer when a role change needs the identity check first (F-249). */
function isStepUpRequired(error: unknown): boolean {
  return (
    error instanceof ApiResponseError &&
    error.status === 403 &&
    (error.payload as { code?: unknown } | null)?.code === "STEP_UP_REQUIRED"
  );
}
