import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import type { PeopleRequestAnswer, PeopleRequestReferences } from "@dubgrid/domain";
import { useState } from "react";
import { updateProfileChangeRequest } from "../../../shared/lib/api";
import { getClientFriendlyErrorMessage } from "../../../shared/lib/errors";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useToast } from "../../../shared/providers/ToastProvider";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useMobileStepUpAction } from "../../profile/hooks/useMobileStepUpAction";
import { PeopleRequestSheet } from "../components/PeopleRequestSheet";
import type { RequesterFace } from "../lib/requesterFace";

type Opened = { request: MobileProfileChangeRequest; startsAt: PeopleRequestAnswer | null };
type Action = { action: "cancel" } | { action: PeopleRequestAnswer; resolverNote?: string };

/** The sheet an account request opens in, and everything it can answer. */
export function usePeopleRequestSheet({
  faceOf,
  viewerUserId,
  timeZone,
  references,
}: {
  faceOf: (request: MobileProfileChangeRequest) => RequesterFace;
  viewerUserId: string | null;
  timeZone: string | null;
  references: PeopleRequestReferences;
}) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const stepUp = useMobileStepUpAction();
  // The last one stays drawn while the sheet slides away.
  const [opened, setOpened] = useState<Opened | null>(null);
  const [visible, setVisible] = useState(false);
  const [openings, setOpenings] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async ({
      request,
      body,
    }: {
      request: MobileProfileChangeRequest;
      body: Action;
    }): Promise<boolean> => {
      const send = (token: string) => updateProfileChangeRequest(token, request.id, body);
      // Deleting someone's account takes fresh proof of who is asking.
      if (request.type === "account_deletion" && body.action === "approve") return stepUp.run(send);
      await send(accessToken!);
      return true;
    },
    onMutate: () => setError(null),
    onSuccess: (done, { body }) => {
      if (!done) return;
      setVisible(false);
      pushToast({
        tone: "success",
        message: {
          approve: "Request approved",
          reject: "Request declined",
          cancel: "Request canceled",
        }[body.action],
      });
    },
    onError: (failure) => {
      const message = getClientFriendlyErrorMessage(
        failure,
        "Couldn't update the request. Try again.",
      );
      setError(message);
      // Canceled from beside the list, there is no sheet to say it on.
      if (!visible) pushToast({ tone: "error", message });
    },
    // Someone else may have answered first, so a failure refreshes them too.
    onSettled: () => {
      for (const queryKey of [
        mobileQueryKeys.adminProfileChangeRequests(accessToken),
        mobileQueryKeys.profileChangeRequests(accessToken),
        mobileQueryKeys.people(accessToken),
        mobileQueryKeys.personPrefix(accessToken),
        mobileQueryKeys.managementUsers(accessToken),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  function open(request: MobileProfileChangeRequest, startsAt: PeopleRequestAnswer | null = null) {
    setError(null);
    setOpened({ request, startsAt });
    setOpenings((count) => count + 1);
    setVisible(true);
  }

  const cancelOwn = (request: MobileProfileChangeRequest) =>
    mutation.mutate({ request, body: { action: "cancel" } });

  return {
    open,
    cancelOwn,
    busy: mutation.isPending,
    sheet: (
      <>
        {opened ? (
          <PeopleRequestSheet
            key={openings}
            busy={mutation.isPending}
            error={error}
            face={faceOf(opened.request)}
            hidden={stepUp.active}
            references={references}
            request={opened.request}
            startsAt={opened.startsAt}
            timeZone={timeZone}
            viewerUserId={viewerUserId}
            visible={visible}
            onAnswer={(answer, note) =>
              mutation.mutate({
                request: opened.request,
                body: { action: answer, ...(note ? { resolverNote: note } : {}) },
              })
            }
            onCancelOwn={() => cancelOwn(opened.request)}
            onDismiss={() => setVisible(false)}
          />
        ) : null}
        {stepUp.sheet}
      </>
    ),
  };
}
