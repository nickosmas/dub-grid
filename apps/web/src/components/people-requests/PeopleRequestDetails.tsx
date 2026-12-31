"use client";

import type { ReactNode } from "react";
import {
  describeDeletionConsequence,
  describePeopleRequestChanges,
  describePeopleRequestSteps,
  formatPeopleRequestMoment,
  peopleRequestFirstName,
  peopleRequestNote,
  possessive,
  type PeopleRequestReferences,
} from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { Banner } from "@/components/ui/Banner";
import { RequestSteps } from "@/components/shift-requests/RequestSteps";
import type { ProfileChangeRequest } from "@/features/account/client";
import {
  PEOPLE_REQUEST_NOTE_MAX_LENGTH,
  peopleRequestNoteLabel,
  type PeopleRequestAnswers,
} from "./usePeopleRequestAnswer";

/** An opened request's one column, under its row's words. */
export function RequestDetailColumn({ children }: { children: ReactNode }) {
  return (
    <div className="ml-[var(--dg-request-inset,auto)] mr-auto flex max-w-[480px] flex-col gap-3 pt-2">
      {children}
    </div>
  );
}

/** Someone's own words, under whose they are. */
export function QuotedNote({ heading, text }: { heading: string; text: string }) {
  return (
    <div className="flex flex-col gap-0.5 [overflow-wrap:anywhere]">
      <span className="text-[length:var(--dg-fs-footnote)] text-[var(--dg-color-text-secondary)]">
        {heading}
      </span>
      <span className="whitespace-pre-wrap text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-primary)]">
        {text}
      </span>
    </div>
  );
}

/** A waiting request opened: their note, the answers with a note back, and when they asked. */
export function WaitingPeopleRequestDetails({
  request,
  answers,
  isOwn,
  timeZone,
  references,
}: {
  request: ProfileChangeRequest;
  answers: PeopleRequestAnswers;
  isOwn: boolean;
  timeZone: string | null;
  references: PeopleRequestReferences;
}) {
  const note = peopleRequestNote(request);
  const deletes = request.type === "account_deletion";
  const busy = answers.busyId === request.id;
  const consequence = describeDeletionConsequence(request);
  const changes = describePeopleRequestChanges(request, references);
  return (
    <RequestDetailColumn>
      {deletes && !isOwn ? (
        <Banner tone="danger" icon="delete" title={consequence.title}>
          {consequence.message}
        </Banner>
      ) : null}
      {changes.length > 0 ? (
        <dl className="m-0 flex flex-col gap-1 text-[length:var(--dg-fs-caption)]">
          {changes.map((change) => (
            <div key={change.label} className="flex flex-wrap gap-x-2">
              <dt className="text-[var(--dg-color-text-secondary)]">{change.label}</dt>
              <dd className="m-0 text-[var(--dg-color-text-primary)]">{change.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {note ? (
        <QuotedNote
          heading={isOwn ? "Your note" : `${possessive(peopleRequestFirstName(request))} note`}
          text={note}
        />
      ) : null}
      {isOwn ? (
        <>
          <span className="text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-primary)]">
            Someone else has to answer your request.
          </span>
          <div>
            <Button
              type="button"
              className="dg-btn dg-btn-secondary dg-btn-sm"
              disabled={busy}
              onClick={() => answers.cancelOwn(request)}
            >
              <ButtonLoading loading={busy}>Cancel request</ButtonLoading>
            </Button>
          </div>
        </>
      ) : (
        <>
          <textarea
            aria-label={peopleRequestNoteLabel(request)}
            className="dg-input dg-input-multiline"
            maxLength={PEOPLE_REQUEST_NOTE_MAX_LENGTH}
            placeholder={peopleRequestNoteLabel(request)}
            value={answers.noteFor(request.id)}
            onChange={(event) => answers.setNote(request.id, event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="dg-btn dg-btn-secondary dg-btn-sm"
              disabled={busy}
              onClick={() => answers.ask(request, "reject")}
            >
              Decline
            </Button>
            <Button
              type="button"
              className={`dg-btn dg-btn-sm ${deletes ? "dg-btn-danger" : "dg-btn-primary"}`}
              disabled={busy}
              onClick={() => answers.ask(request, "approve")}
            >
              Approve
            </Button>
          </div>
        </>
      )}
      <span className="dg-tabular-nums text-[length:var(--dg-fs-footnote)] text-[var(--dg-color-text-muted)]">
        Asked {formatPeopleRequestMoment(request.createdAt, timeZone)}
      </span>
    </RequestDetailColumn>
  );
}

/** An answered request opened: both notes, then who did what and when. */
export function PastPeopleRequestDetails({
  request,
  viewerUserId,
  timeZone,
}: {
  request: ProfileChangeRequest;
  viewerUserId: string | null;
  timeZone: string | null;
}) {
  const note = peopleRequestNote(request);
  const answer = request.resolverNote.trim();
  return (
    <RequestDetailColumn>
      {note ? (
        <QuotedNote heading={`${possessive(peopleRequestFirstName(request))} note`} text={note} />
      ) : null}
      {answer ? (
        <QuotedNote
          heading={
            viewerUserId !== null && request.resolverUserId === viewerUserId
              ? "Your note"
              : request.resolverName
                ? `Note from ${request.resolverName}`
                : "Note with the answer"
          }
          text={answer}
        />
      ) : null}
      <RequestSteps
        steps={describePeopleRequestSteps(request, viewerUserId, timeZone)}
        reason={null}
        approved={request.status === "approved"}
      />
    </RequestDetailColumn>
  );
}
