"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import {
  canAnswerPeopleRequest,
  describePastPeopleRequest,
  describePeopleRequestAsk,
  groupPastByPeriod,
  PEOPLE_REQUEST_OUTCOMES,
  peopleRequestDay,
  peopleRequestNeedsReading,
  peopleRequestSettledAt,
  type PeopleRequestViewer,
} from "@dubgrid/domain";
import type { Department, Employee, FocusArea, NamedItem } from "@/types";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ListRowsSkeleton } from "@/components/LoadingSkeletons";
import ProgressBar from "@/components/ProgressBar";
import {
  PastPeopleRequestDetails,
  WaitingPeopleRequestDetails,
} from "@/components/people-requests/PeopleRequestDetails";
import { PeopleRequestsLoadError } from "@/components/people-requests/PeopleRequestsLoadError";
import { momentParts, weekdayOf } from "@/components/people-requests/request-moment";
import {
  usePastAccountRequests,
  useWaitingAccountRequests,
} from "@/components/people-requests/useAccountRequests";
import { usePeopleRequestAnswer } from "@/components/people-requests/usePeopleRequestAnswer";
import {
  REQUEST_LIST_INSET,
  RequestPeriodBand,
} from "@/components/shift-requests/RequestPeriodBand";
import { RequestPastRow, RequestWaitingRow } from "@/components/shift-requests/RequestRows";
import { CloseButton } from "@/components/ui/CloseButton";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import type { ProfileChangeRequest } from "@/features/account/client";
import { MOBILE, useMediaQuery } from "@/hooks";
import { useSlideoverClose } from "@/hooks/useSlideoverClose";

interface RequestReferenceData {
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  roles: NamedItem[];
  departments: Department[];
}

interface AccountRequestsPanelProps extends RequestReferenceData {
  /** Everyone who could have asked, for their avatars. */
  employees?: Employee[];
  orgId: string;
  timeZone?: string | null;
  viewer: Omit<PeopleRequestViewer, "userId">;
  onClose: () => void;
}

type Tab = "waiting" | "history";

const TABS: { value: Tab; label: string }[] = [
  { value: "waiting", label: "Waiting" },
  { value: "history", label: "History" },
];

const askerName = (request: ProfileChangeRequest) =>
  request.requesterName || request.requesterEmail || "Someone";

function RequesterFace({
  request,
  employees,
  size,
}: {
  request: ProfileChangeRequest;
  employees: Employee[];
  size: number;
}) {
  return (
    <PersonAvatar
      person={
        employees.find((employee) => employee.id === request.requesterEmployeeId) ?? {
          id: request.requesterEmployeeId ?? request.id,
          userId: request.requesterUserId,
        }
      }
      name={askerName(request)}
      size={size}
    />
  );
}

/** Staff asking to change their name or delete their account: what waits, and what was answered. */
export function AccountRequestsPanel({
  orgId,
  employees = [],
  timeZone = null,
  viewer: rights,
  focusAreas,
  certifications,
  roles,
  departments,
  onClose,
}: AccountRequestsPanelProps) {
  const { user } = useAuth();
  const compact = useMediaQuery(MOBILE);
  const answers = usePeopleRequestAnswer(orgId);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { closing, close, unsavedChangesDialog, panelProps } = useSlideoverClose(onClose, {
    unsaved: { hasUnsavedChanges: answers.hasNotes },
  });
  const linkedId = useSearchParams()?.get("requestId") ?? null;
  const [tab, setTab] = useState<Tab>("waiting");
  const [openId, setOpenId] = useState<string | null>(linkedId);
  const viewer: PeopleRequestViewer = { ...rights, userId: user?.id ?? null };
  const references = { focusAreas, certifications, roles, departments };

  const waitingQuery = useWaitingAccountRequests(orgId);
  const waiting = [...(waitingQuery.data ?? [])].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  // An alert may be opened after someone else answered.
  const linkedIsPast =
    linkedId !== null &&
    waitingQuery.isSuccess &&
    !waiting.some((request) => request.id === linkedId);
  const pastQuery = usePastAccountRequests(orgId, tab === "history" || linkedIsPast);
  const past = [...(pastQuery.data ?? [])].sort(
    (a, b) => Date.parse(peopleRequestSettledAt(b)) - Date.parse(peopleRequestSettledAt(a)),
  );

  // Each link opens its request once; after that the panel is the reader's.
  const [handledLink, setHandledLink] = useState<string | null>(null);
  const linkedInHistory = linkedIsPast && past.some((request) => request.id === linkedId);
  useEffect(() => {
    if (linkedId === null || handledLink === linkedId || !waitingQuery.isSuccess) return;
    if (linkedIsPast && !linkedInHistory) return;
    setTab(linkedInHistory ? "history" : "waiting");
    setOpenId(linkedId);
    setHandledLink(linkedId);
  }, [handledLink, linkedId, linkedInHistory, linkedIsPast, waitingQuery.isSuccess]);

  const toggle = (id: string) => setOpenId((current) => (current === id ? null : id));
  const query = tab === "waiting" ? waitingQuery : pastQuery;
  const rows = tab === "waiting" ? waiting : past;

  function rowAction(request: ProfileChangeRequest) {
    if (openId === request.id || !canAnswerPeopleRequest(request, viewer)) return null;
    if (peopleRequestNeedsReading(request)) {
      return (
        <Button
          type="button"
          className="dg-btn dg-btn-secondary dg-btn-sm"
          aria-label={`Review ${askerName(request)}'s request`}
          onClick={() => setOpenId(request.id)}
        >
          Review
        </Button>
      );
    }
    return (
      <Button
        type="button"
        className="dg-btn dg-btn-primary dg-btn-sm"
        aria-label={`Approve ${askerName(request)}'s request`}
        disabled={answers.busyId === request.id}
        onClick={() => answers.ask(request, "approve")}
      >
        Approve
      </Button>
    );
  }

  return (
    <>
      <div className={`dg-panel-overlay${closing ? " closing" : ""}`} onClick={close} />
      <div
        {...panelProps}
        className={`dg-panel dg-panel--cols-2 outline-none${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Account requests"
      >
        <div
          className={`flex shrink-0 items-center gap-3 bg-[var(--dg-color-surface)] ${
            compact ? "px-4 pt-4 pb-2" : "px-5 pt-5 pb-3"
          }`}
        >
          {compact ? (
            <Button
              type="button"
              onClick={close}
              aria-label="Back"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--dg-radius-md)] border-0 bg-transparent p-0"
            >
              <ChevronLeft size={20} color="var(--dg-color-text-primary)" aria-hidden />
            </Button>
          ) : null}
          <div className="dg-overlay-title min-w-0 flex-1">Account requests</div>
          {compact ? null : <CloseButton size="lg" onClick={close} aria-label="Close panel" />}
        </div>
        <div className="shrink-0 bg-[var(--dg-color-surface)] px-5">
          <UnderlineTabs<Tab>
            compact
            aria-label="Account requests"
            idPrefix="people-requests"
            items={TABS}
            value={tab}
            onChange={(next) => {
              setTab(next);
              setOpenId(null);
              bodyRef.current?.scrollTo?.({ top: 0 });
            }}
          />
        </div>
        <ProgressBar loading={query.isPending} />
        <div
          {...underlineTabPanelProps("people-requests", tab)}
          ref={bodyRef}
          className={`flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto ${
            compact ? "p-4" : "px-6 py-5"
          }`}
          // Pinned headings reach over the padding, so no row shows above one.
          style={{ [REQUEST_LIST_INSET as string]: compact ? "16px" : "20px" }}
        >
          {query.isError ? (
            <PeopleRequestsLoadError
              hasRequests={rows.length > 0}
              onRetry={() => void query.refetch()}
            />
          ) : null}
          {query.isPending ? (
            <ListRowsSkeleton rows={3} label="Loading requests" />
          ) : rows.length === 0 ? (
            query.isError ? null : (
              <EmptyState
                size="compact"
                heading={tab === "waiting" ? "No requests waiting" : "No past requests"}
              />
            )
          ) : tab === "waiting" ? (
            <ul className="m-0 list-none p-0">
              {waiting.map((request) => {
                const isOwn = request.requesterUserId === viewer.userId;
                return (
                  <RequestWaitingRow
                    key={request.id}
                    requestId={request.id}
                    detailsId={`people-request-${request.id}`}
                    weekday={weekdayOf(request.createdAt, timeZone)}
                    date={momentParts(request.createdAt, timeZone).date}
                    face={<RequesterFace request={request} employees={employees} size={32} />}
                    who={isOwn ? "You" : askerName(request)}
                    spoken={`${askerName(request)}, ${describePeopleRequestAsk(request)}`}
                    summary={
                      isOwn && request.type === "account_deletion"
                        ? "Delete your account"
                        : describePeopleRequestAsk(request)
                    }
                    // A phone's rows have no room for an answer; opening one has it.
                    actions={compact ? null : rowAction(request)}
                    isOpen={openId === request.id}
                    onToggle={() => toggle(request.id)}
                    compact={compact}
                  >
                    <WaitingPeopleRequestDetails
                      request={request}
                      answers={answers}
                      isOwn={isOwn}
                      timeZone={timeZone}
                      references={references}
                    />
                  </RequestWaitingRow>
                );
              })}
            </ul>
          ) : (
            groupPastByPeriod(past, {
              today: getIsoDateInTimeZone(new Date(), timeZone),
              answeredOn: (request) => peopleRequestDay(peopleRequestSettledAt(request), timeZone),
              hasMore: false,
            }).map((period) => (
              <section key={period.key} aria-labelledby={`people-history-${period.key}`}>
                <RequestPeriodBand
                  as="h3"
                  count={period.count}
                  headingId={`people-history-${period.key}`}
                  title={period.title}
                />
                <ul className="m-0 list-none p-0">
                  {period.items.map((request) => {
                    const { date, time } = momentParts(peopleRequestSettledAt(request), timeZone);
                    return (
                      <RequestPastRow
                        key={request.id}
                        requestId={request.id}
                        detailsId={`people-request-${request.id}`}
                        date={date}
                        time={time}
                        face={
                          <RequesterFace
                            request={request}
                            employees={employees}
                            size={compact ? 28 : 32}
                          />
                        }
                        title={
                          request.requesterUserId !== null &&
                          request.requesterUserId === viewer.userId
                            ? "You"
                            : askerName(request)
                        }
                        summary={describePastPeopleRequest(request)}
                        pill={
                          <StatusPill
                            dot={false}
                            tone={request.status === "approved" ? "success" : "neutral"}
                          >
                            {PEOPLE_REQUEST_OUTCOMES[request.status]}
                          </StatusPill>
                        }
                        isOpen={openId === request.id}
                        onToggle={() => toggle(request.id)}
                        compact={compact}
                      >
                        <PastPeopleRequestDetails
                          request={request}
                          viewerUserId={viewer.userId}
                          timeZone={timeZone}
                        />
                      </RequestPastRow>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
      {answers.dialog}
      {unsavedChangesDialog}
    </>
  );
}
