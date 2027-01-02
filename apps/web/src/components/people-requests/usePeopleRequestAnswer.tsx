"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  describePeopleRequestConfirmation,
  peopleRequestFirstName,
  type PeopleRequestAnswer,
} from "@dubgrid/domain";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import {
  cancelOwnProfileChangeRequest,
  requireCredentialAssurance,
  resolvePeopleProfileChangeRequest,
  type ProfileChangeRequest,
} from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { extractErrorMessage } from "@/lib/error-handling";
import { queryKeys } from "@/lib/query-keys";

export const PEOPLE_REQUEST_NOTE_MAX_LENGTH = 1000;

export const peopleRequestNoteLabel = (request: ProfileChangeRequest) =>
  `Note to ${peopleRequestFirstName(request)} (optional)`;

interface PendingAnswer {
  request: ProfileChangeRequest;
  action: PeopleRequestAnswer;
  /** The note is written in the popup, where the page has no field for it. */
  asksForNote: boolean;
}

export interface PeopleRequestAnswers {
  /** Opens the confirmation; nothing is answered until it is confirmed. */
  ask: (
    request: ProfileChangeRequest,
    action: PeopleRequestAnswer,
    options?: { asksForNote?: boolean },
  ) => void;
  cancelOwn: (request: ProfileChangeRequest) => void;
  /** What is typed so far for each request, sent with whichever answer is confirmed. */
  noteFor: (requestId: string) => string;
  setNote: (requestId: string, note: string) => void;
  /** Something typed hasn't been sent, so leaving should ask. */
  hasNotes: boolean;
  /** The request being answered or canceled right now. */
  busyId: string | null;
  dialog: ReactNode;
}

/** Answering an account request, the same from every page: one confirmation, then the answer. */
export function usePeopleRequestAnswer(orgId: string): PeopleRequestAnswers {
  const queryClient = useQueryClient();
  const stepUp = useStepUpAction();
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const noteFor = (requestId: string) => notes[requestId] ?? "";
  const setNote = (requestId: string, note: string) =>
    setNotes((current) => ({ ...current, [requestId]: note }));
  const hasNotes = Object.values(notes).some((note) => note.trim() !== "");
  useNavigationGuard("people-request-note", {
    isDirty: () => hasNotes,
    onDiscard: () => setNotes({}),
  });

  function settle(request: ProfileChangeRequest) {
    // Gone from the waiting list at once; the reads behind it follow.
    queryClient.setQueryData<ProfileChangeRequest[]>(
      queryKeys.org.peopleChangeRequests(orgId, "pending"),
      (current) => current?.filter((entry) => entry.id !== request.id),
    );
    // An approved one changed the person too.
    for (const queryKey of [
      queryKeys.org.peopleChangeRequestsAll(orgId),
      queryKeys.employees.all(orgId),
      queryKeys.org.directory(orgId),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    setNote(request.id, "");
  }

  const answerMutation = useMutation({
    mutationFn: ({ answer, accessToken }: { answer: PendingAnswer; accessToken?: string }) => {
      // An approved deletion leaves no one to read a note.
      const deletes = answer.request.type === "account_deletion" && answer.action === "approve";
      const note = deletes ? "" : noteFor(answer.request.id).trim();
      return resolvePeopleProfileChangeRequest({
        orgId,
        requestId: answer.request.id,
        action: answer.action,
        ...(note ? { resolverNote: note } : {}),
        ...(accessToken ? { accessToken } : {}),
      });
    },
    onSuccess: (_, { answer }) => {
      settle(answer.request);
      setPending(null);
      toast.success(answer.action === "approve" ? "Request approved." : "Request declined.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (request: ProfileChangeRequest) => cancelOwnProfileChangeRequest(request.id),
    onSuccess: (_, request) => {
      settle(request);
      toast.success("Request canceled.");
    },
    onError: (error) =>
      toast.error(extractErrorMessage(error, "Couldn't cancel that request. Try again.")),
  });

  async function confirm() {
    if (!pending || answerMutation.isPending) return;
    const deletesAccount =
      pending.request.type === "account_deletion" && pending.action === "approve";
    try {
      if (!deletesAccount) {
        await answerMutation.mutateAsync({ answer: pending });
        return;
      }
      await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await answerMutation.mutateAsync({ answer: pending, accessToken });
      });
    } catch (error) {
      // The popup stays, with the note in it.
      toast.error(extractErrorMessage(error, "Couldn't answer that request. Try again."));
    }
  }

  const copy = pending ? describePeopleRequestConfirmation(pending.request, pending.action) : null;
  const note = pending ? noteFor(pending.request.id).trim() : "";
  const takesNote = Boolean(pending?.asksForNote) && !copy?.destructive;

  return {
    ask: (request, action, options) =>
      setPending({ request, action, asksForNote: options?.asksForNote ?? false }),
    cancelOwn: (request) => cancelMutation.mutate(request),
    noteFor,
    setNote,
    hasNotes,
    busyId: answerMutation.isPending
      ? (answerMutation.variables?.answer.request.id ?? null)
      : cancelMutation.isPending
        ? (cancelMutation.variables?.id ?? null)
        : null,
    dialog: (
      <>
        {pending && copy && !stepUp.dialog ? (
          <ConfirmDialog
            title={copy.title}
            message={
              <>
                <div>{copy.message}</div>
                {takesNote ? (
                  <textarea
                    aria-label={peopleRequestNoteLabel(pending.request)}
                    className="dg-input dg-input-multiline"
                    maxLength={PEOPLE_REQUEST_NOTE_MAX_LENGTH}
                    placeholder={peopleRequestNoteLabel(pending.request)}
                    value={noteFor(pending.request.id)}
                    onChange={(event) => setNote(pending.request.id, event.target.value)}
                  />
                ) : note && !copy.destructive ? (
                  <div>
                    Your note: <em>{note}</em>
                  </div>
                ) : null}
              </>
            }
            hasUnsavedChanges={takesNote && note !== ""}
            confirmLabel={copy.confirmLabel}
            variant={copy.destructive ? "danger" : pending.action === "reject" ? "warning" : "info"}
            isLoading={answerMutation.isPending}
            onConfirm={confirm}
            onCancel={() => {
              if (answerMutation.isPending) return;
              if (takesNote) setNote(pending.request.id, "");
              setPending(null);
            }}
          />
        ) : null}
        {stepUp.dialog}
      </>
    ),
  };
}
