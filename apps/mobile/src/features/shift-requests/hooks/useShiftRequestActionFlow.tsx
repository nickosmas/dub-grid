import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MobileOpenShift } from "@dubgrid/contracts";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { updateShiftRequest } from "../../../shared/lib/api";
import { pushClientFriendlyErrorToast } from "../../../shared/lib/errors";
import { useToast } from "../../../shared/providers/ToastProvider";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import {
  announceShiftRequestSent,
  sentRequestFromAction,
} from "../../notifications/lib/request-sent-signal";
import {
  getMobileRequestActionFeedback,
  getMobileRequestActionSuccessToast,
  type MobileRequestActionFeedback,
  type MobileRequestActionSubject,
} from "../lib/request-action-feedback";

export type RequestActionBody =
  | { action: "cancel"; empId: string }
  | { action: "claim"; claimerEmpId: string }
  | {
      action: "volunteer_open_shift";
      empId: string;
      shiftDate: string;
      focusAreaId: number;
      state: MobileOpenShift["state"];
    }
  | { action: "respond"; empId: string; accept: boolean };

export type PendingRequestAction = {
  key: string;
} | null;

type RequestActionConfirmation = {
  requestId: string;
  body: RequestActionBody;
  feedback: MobileRequestActionFeedback;
  requestType: MobileRequestActionSubject["type"] | null;
} | null;

/**
 * Claim, volunteer, respond and cancel, each confirmed first, as Home's
 * personal sections and a shift's detail page run them. `onSucceeded`
 * refetches the screen that asked.
 */
export function useShiftRequestActionFlow({
  accessToken,
  viewerCanApprove,
  requests,
  onSucceeded,
}: {
  accessToken: string | null;
  viewerCanApprove: boolean;
  /** The loaded requests, so the confirm and toast can name what was acted on. */
  requests?: ReadonlyArray<MobileRequestActionSubject & { id: string }>;
  onSucceeded: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const bootstrap = useBootstrap(accessToken).data;
  const viewerEmpId = bootstrap?.linkedEmployee?.id ?? null;
  const approvalRequired = bootstrap?.currentOrg?.requestsNeedApproval !== false;
  const [pendingAction, setPendingAction] = useState<PendingRequestAction>(null);
  const [confirmation, setConfirmation] = useState<RequestActionConfirmation>(null);
  const mutation = useMutation({
    mutationFn: async (input: {
      requestId: string;
      body: RequestActionBody;
      requestType: MobileRequestActionSubject["type"] | null;
    }) => updateShiftRequest(accessToken!, input.requestId, input.body),
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't update request",
        fallbackMessage: "We couldn't update that shift request right now.",
      });
    },
    onSuccess: async (data, variables) => {
      await Promise.all([
        onSucceeded(),
        // The screen's own refresh is usually already fetching its requests;
        // without this the invalidation cancelled it and sent the same request
        // again (F-152).
        queryClient.invalidateQueries(
          { queryKey: ["mobile", "requests"] },
          { cancelRefetch: false },
        ),
      ]);
      pushToast({
        tone: "success",
        ...getMobileRequestActionSuccessToast(variables.body, data, variables.requestType),
      });
      const sent = sentRequestFromAction(
        variables.body,
        data,
        requests?.find((request) => request.id === variables.requestId)?.requesterShiftDate,
      );
      if (sent) announceShiftRequestSent(sent);
    },
  });

  const runRequestAction = useCallback(
    (requestId: string, body: RequestActionBody) => {
      if (mutation.isPending || pendingAction) {
        return;
      }

      const request = requests?.find((candidate) => candidate.id === requestId);
      const feedback = getMobileRequestActionFeedback({
        requestId,
        body,
        request,
        viewerCanApprove,
        approvalRequired,
        viewerEmpId,
      });
      setConfirmation({ requestId, body, feedback, requestType: request?.type ?? null });
    },
    [approvalRequired, viewerCanApprove, viewerEmpId, pendingAction, mutation.isPending, requests],
  );

  const confirmRequestAction = useCallback(() => {
    if (!confirmation) return;

    const { requestId, body, feedback, requestType } = confirmation;
    setConfirmation(null);
    setPendingAction({ key: feedback.key });
    // Returned so `ConfirmationModal` can latch on it. The guard above reads
    // state that a same-tick second tap has not seen cleared yet, so without
    // the promise a double-tap approves the request twice. Settling resolves
    // rather than rejects: the mutation's own `onError` already toasts.
    return new Promise<void>((resolve) => {
      mutation.mutate(
        { requestId, body, requestType },
        {
          onSettled: () => {
            setPendingAction(null);
            resolve();
          },
        },
      );
    });
  }, [confirmation, mutation]);

  const confirmationModal = (
    <ConfirmationModal
      body={confirmation?.feedback.message}
      cancelLabel={confirmation?.feedback.dismissLabel}
      confirmLabel={confirmation?.feedback.confirmLabel ?? "Confirm"}
      confirmTone={confirmation?.feedback.confirmStyle === "destructive" ? "danger" : "primary"}
      onCancel={() => setConfirmation(null)}
      onConfirm={confirmRequestAction}
      title={confirmation?.feedback.title ?? "Confirm action?"}
      visible={Boolean(confirmation)}
    />
  );

  return { pendingAction, runRequestAction, confirmationModal };
}
