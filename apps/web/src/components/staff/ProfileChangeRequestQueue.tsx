"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Department, Employee, FocusArea, NamedItem } from "@/types";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import {
  cancelOwnProfileChangeRequest,
  fetchPeopleProfileChangeRequests,
  requireCredentialAssurance,
  resolvePeopleProfileChangeRequest,
  type ProfileChangeRequest,
} from "@/features/account/client";
import ConfirmDialog from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { PersonAvatar } from "@/components/ui/person-avatar";
import ProgressBar from "@/components/ProgressBar";
import { extractErrorMessage } from "@/lib/error-handling";
import { queryKeys } from "@/lib/query-keys";
import { Inbox, Trash2 } from "lucide-react";
import { Banner } from "@/components/ui/Banner";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { useStepUpAction } from "@/hooks/useStepUpAction";

interface ReferenceItem {
  id: number;
  name: string;
  abbr?: string | null;
}

function formatRequestType(type: ProfileChangeRequest["type"]) {
  return type === "account_deletion" ? "Account deletion" : "Profile update";
}

function requesterLabel(request: ProfileChangeRequest): string {
  return request.requesterName || request.requesterEmail || "this person";
}

function resolutionMessage({
  request,
  action,
}: {
  request: ProfileChangeRequest;
  action: "approve" | "reject";
}) {
  const deletion = request.type === "account_deletion";
  if (action === "approve") {
    return deletion
      ? "Their account is deleted and they're removed from your organization. This can't be undone. If they also use this account with another organization, they're offboarded from your organization and the account stays."
      : undefined;
  }
  return undefined;
}

const FIELD_LABELS: Record<string, string> = {
  firstName: "First name",
  lastName: "Last name",
  employmentType: "Employment",
  certificationId: "Certification",
  focusAreaIds: "Schedule areas",
  roleIds: "Roles",
  departmentIds: "Departments",
};

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
  }).format(date);
}

function formatEmploymentType(value: unknown): string {
  if (value === "part_time") return "Part-time";
  if (value === "full_time") return "Full-time";
  return formatPlainValue(value);
}

function formatPlainValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map(formatPlainValue).join(", ") : "None";
  }
  return JSON.stringify(value);
}

function formatReferenceList(ids: unknown, items: ReferenceItem[]): string {
  if (!Array.isArray(ids) || ids.length === 0) return "None";
  const known = items.filter((item) => ids.includes(item.id)).map((item) => item.name);
  const unknown = ids.filter((id) => !items.some((item) => item.id === id)).map((id) => String(id));
  return [...known, ...unknown].join(", ");
}

function formatReferenceValue(value: unknown, items: ReferenceItem[]): string {
  if (value === null || value === undefined || value === "") return "Not set";
  const match = items.find((item) => item.id === value);
  return match?.name ?? match?.abbr ?? String(value);
}

function formatFieldValue(field: string, value: unknown, references: RequestReferenceData): string {
  switch (field) {
    case "employmentType":
      return formatEmploymentType(value);
    case "certificationId":
      return formatReferenceValue(value, references.certifications);
    case "focusAreaIds":
      return formatReferenceList(value, references.focusAreas);
    case "roleIds":
      return formatReferenceList(value, references.roles);
    case "departmentIds":
      return formatReferenceList(value, references.departments);
    default:
      return formatPlainValue(value);
  }
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <div className="dg-type-field-title">{label}</div>
      <div className="mt-1 break-words text-[13px] text-[var(--dg-color-text-primary)]">
        {value || "Not recorded"}
      </div>
    </div>
  );
}

interface RequestReferenceData {
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  roles: NamedItem[];
  departments: Department[];
}

interface ProfileChangeRequestQueueProps extends RequestReferenceData {
  /** Everyone who could have asked, for their avatars. */
  employees?: Employee[];
  orgId: string;
}

function ProfileUpdateDetails({
  request,
  references,
}: {
  request: ProfileChangeRequest;
  references: RequestReferenceData;
}) {
  const changeKeys = Object.keys(request.requestedChanges);

  if (changeKeys.length === 0) {
    return <EmptyState size="inline" title="This request doesn't list any changes" />;
  }

  return (
    <div className="overflow-hidden rounded-[var(--dg-radius-md)] border border-[var(--dg-color-border-light)]">
      <div className="dg-type-table-heading grid grid-cols-[1fr_1fr_1fr] bg-[var(--dg-color-bg)]">
        <div className="border-r border-[var(--dg-color-border-light)] px-3 py-2">Field</div>
        <div className="border-r border-[var(--dg-color-border-light)] px-3 py-2">Current</div>
        <div className="px-3 py-2">Requested</div>
      </div>
      {changeKeys.map((field) => (
        <div
          key={field}
          className="grid grid-cols-[1fr_1fr_1fr] border-t border-[var(--dg-color-border-light)] text-[13px]"
        >
          <div className="border-r border-[var(--dg-color-border-light)] px-3 py-2 font-semibold text-[var(--dg-color-text-primary)]">
            {FIELD_LABELS[field] ?? field}
          </div>
          <div className="border-r border-[var(--dg-color-border-light)] px-3 py-2 text-[var(--dg-color-text-muted)]">
            {formatFieldValue(field, request.currentValues[field], references)}
          </div>
          <div className="px-3 py-2 font-semibold text-[var(--dg-color-text-primary)]">
            {formatFieldValue(
              field,
              request.requestedChanges[field as keyof typeof request.requestedChanges],
              references,
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function AccountDeletionDetails({ request }: { request: ProfileChangeRequest }) {
  return (
    <Banner tone="danger" icon={Trash2} title="Account deletion request">
      Approving will permanently delete this user&apos;s account and remove them from your
      organization. This can&apos;t be undone. If they also use this account with another
      organization, they&apos;re offboarded from your organization and the account stays.
    </Banner>
  );
}

function RequestQueueSkeleton() {
  return (
    <>
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="dg-card" aria-hidden>
          <div className="dg-card-header">
            <div className="flex flex-col gap-2">
              <div
                className="dg-skeleton"
                style={{ width: 140, height: 14, borderRadius: "var(--dg-radius-xs)" }}
              />
              <div
                className="dg-skeleton"
                style={{ width: 200, height: 12, borderRadius: "var(--dg-radius-xs)" }}
              />
            </div>
            <div className="dg-skeleton" style={{ width: 64, height: 18, borderRadius: 999 }} />
          </div>
          <div className="dg-card-body flex flex-col gap-3">
            <div className="grid gap-3 rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg)] p-3 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((__, j) => (
                <div key={j} className="flex flex-col gap-2">
                  <div
                    className="dg-skeleton"
                    style={{ width: 90, height: 10, borderRadius: "var(--dg-radius-xs)" }}
                  />
                  <div
                    className="dg-skeleton"
                    style={{ width: "80%", height: 12, borderRadius: "var(--dg-radius-xs)" }}
                  />
                </div>
              ))}
            </div>
            <div
              className="dg-skeleton"
              style={{ width: "100%", height: 96, borderRadius: "var(--dg-radius-md)" }}
            />
            <div className="flex gap-2">
              <div
                className="dg-skeleton"
                style={{ width: 96, height: 32, borderRadius: "var(--dg-radius-sm)" }}
              />
              <div
                className="dg-skeleton"
                style={{ width: 96, height: 32, borderRadius: "var(--dg-radius-sm)" }}
              />
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

export function ProfileChangeRequestQueue({
  orgId,
  employees = [],
  focusAreas,
  certifications,
  roles,
  departments,
}: ProfileChangeRequestQueueProps) {
  const queryClient = useQueryClient();
  const stepUp = useStepUpAction();
  const { user } = useAuth();
  const [pendingResolution, setPendingResolution] = useState<{
    request: ProfileChangeRequest;
    action: "approve" | "reject";
  } | null>(null);
  const references = { focusAreas, certifications, roles, departments };

  const requestsQuery = useQuery({
    queryKey: queryKeys.org.peopleChangeRequests(orgId, "pending"),
    queryFn: async () => {
      const result = await fetchPeopleProfileChangeRequests(orgId, "pending");
      return result.requests;
    },
  });

  useEffect(() => {
    if (requestsQuery.isError) {
      toast.error(
        extractErrorMessage(
          requestsQuery.error,
          "Couldn't load profile requests. Refresh and try again.",
        ),
      );
    }
  }, [requestsQuery.isError, requestsQuery.error]);

  const requests = requestsQuery.data ?? [];
  const loading = requestsQuery.isPending;

  const resolveMutation = useMutation({
    mutationFn: (input: {
      requestId: string;
      action: "approve" | "reject";
      accessToken?: string;
    }) =>
      resolvePeopleProfileChangeRequest({
        orgId,
        requestId: input.requestId,
        action: input.action,
        accessToken: input.accessToken,
      }),
    onSuccess: (_, variables) => {
      queryClient.setQueryData<ProfileChangeRequest[]>(
        queryKeys.org.peopleChangeRequests(orgId, "pending"),
        (current) => (current ?? []).filter((request) => request.id !== variables.requestId),
      );
      setPendingResolution(null);
      toast.success(variables.action === "approve" ? "Request approved." : "Request declined.");
    },
    onError: (error) => {
      toast.error(extractErrorMessage(error, "Couldn't update that request. Try again."));
    },
  });

  // Nobody answers their own: they can only take it back.
  const cancelMutation = useMutation({
    mutationFn: (requestId: string) => cancelOwnProfileChangeRequest(requestId),
    onSuccess: (_, requestId) => {
      queryClient.setQueryData<ProfileChangeRequest[]>(
        queryKeys.org.peopleChangeRequests(orgId, "pending"),
        (current) => (current ?? []).filter((request) => request.id !== requestId),
      );
      toast.success("Request canceled.");
    },
    onError: (error) => {
      toast.error(extractErrorMessage(error, "Couldn't cancel that request. Try again."));
    },
  });

  const resolvingId = resolveMutation.isPending
    ? (resolveMutation.variables?.requestId ?? null)
    : null;

  async function confirmResolution() {
    if (!pendingResolution) return;
    const input = {
      requestId: pendingResolution.request.id,
      action: pendingResolution.action,
    };
    const deletesAccount =
      pendingResolution.request.type === "account_deletion" &&
      pendingResolution.action === "approve";
    if (!deletesAccount) {
      await resolveMutation.mutateAsync(input);
      return;
    }

    await stepUp.run(async (accessToken) => {
      await requireCredentialAssurance(accessToken);
      await resolveMutation.mutateAsync({ ...input, accessToken });
    });
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div>
        <h1
          data-tour="people-requests-title"
          className="m-0 text-[length:var(--dg-type-page-title-size)] font-bold tracking-tight text-[var(--dg-color-text-primary)]"
        >
          Requests
        </h1>
      </div>

      <ProgressBar loading={loading} />

      {loading ? (
        <RequestQueueSkeleton />
      ) : requests.length === 0 ? (
        <EmptyState size="compact" heading="No requests waiting" />
      ) : (
        requests.map((request) => (
          <div key={request.id} className="dg-card">
            <div className="dg-card-header">
              <div className="flex min-w-0 items-center gap-3">
                <PersonAvatar
                  person={
                    employees.find((employee) => employee.id === request.requesterEmployeeId) ?? {
                      id: request.requesterEmployeeId ?? request.id,
                      userId: request.requesterUserId,
                    }
                  }
                  name={request.requesterName || request.requesterEmail || "Unknown user"}
                  size={36}
                />
                <div className="min-w-0">
                  <div className="dg-card-title">{formatRequestType(request.type)}</div>
                  <div className="dg-card-subtitle">
                    {request.requesterName || request.requesterEmail || "Unknown user"}
                  </div>
                </div>
              </div>
            </div>
            <div className="dg-card-body flex flex-col gap-3">
              <div className="grid gap-3 rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg)] p-3 sm:grid-cols-3">
                <DetailRow label="Email" value={request.requesterEmail} />
                <DetailRow label="Submitted" value={formatDate(request.createdAt)} />
                <DetailRow label="Last updated" value={formatDate(request.updatedAt)} />
              </div>

              {request.type === "account_deletion" ? (
                <AccountDeletionDetails request={request} />
              ) : (
                <ProfileUpdateDetails request={request} references={references} />
              )}

              {request.requestNote ? (
                <div className="rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg)] p-3">
                  <div className="dg-type-field-title">Request note</div>
                  <p className="m-0 mt-1 whitespace-pre-wrap text-[13px] leading-5 text-[var(--dg-color-text-muted)]">
                    {request.requestNote}
                  </p>
                </div>
              ) : null}

              {request.resolverNote || request.resolvedAt || request.cancelledAt ? (
                <div className="rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg)] p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <DetailRow label="Answered" value={formatDate(request.resolvedAt)} />
                    <DetailRow label="Canceled" value={formatDate(request.cancelledAt)} />
                  </div>
                  {request.resolverNote ? (
                    <p className="m-0 mt-3 whitespace-pre-wrap text-[13px] leading-5 text-[var(--dg-color-text-muted)]">
                      {request.resolverNote}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {request.requesterUserId === user?.id ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    disabled={cancelMutation.isPending}
                    className="dg-btn dg-btn-secondary dg-btn-sm"
                    onClick={() => cancelMutation.mutate(request.id)}
                  >
                    <ButtonLoading loading={cancelMutation.isPending}>Cancel request</ButtonLoading>
                  </Button>
                  <span className="text-[13px] text-[var(--dg-color-text-muted)]">
                    Someone else has to answer your request.
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={resolvingId === request.id}
                    className="dg-btn dg-btn-secondary dg-btn-sm"
                    onClick={() => setPendingResolution({ request, action: "reject" })}
                  >
                    Decline
                  </Button>
                  <Button
                    type="button"
                    disabled={resolvingId === request.id}
                    className={`dg-btn dg-btn-sm ${request.type === "account_deletion" ? "dg-btn-danger" : "dg-btn-primary"}`}
                    onClick={() => setPendingResolution({ request, action: "approve" })}
                  >
                    <ButtonLoading loading={resolvingId === request.id}>Approve</ButtonLoading>
                  </Button>
                </div>
              )}
            </div>
          </div>
        ))
      )}
      {pendingResolution && !stepUp.dialog ? (
        <ConfirmDialog
          title={
            pendingResolution.action === "approve"
              ? `Approve ${requesterLabel(pendingResolution.request)}'s ${formatRequestType(pendingResolution.request.type).toLowerCase()}?`
              : `Decline ${requesterLabel(pendingResolution.request)}'s ${formatRequestType(pendingResolution.request.type).toLowerCase()}?`
          }
          message={resolutionMessage(pendingResolution)}
          confirmLabel={pendingResolution.action === "approve" ? "Approve" : "Decline"}
          variant={
            pendingResolution.request.type === "account_deletion" &&
            pendingResolution.action === "approve"
              ? "danger"
              : "warning"
          }
          isLoading={resolvingId === pendingResolution.request.id}
          onConfirm={confirmResolution}
          onCancel={() => {
            if (!resolvingId) setPendingResolution(null);
          }}
        />
      ) : null}
      {stepUp.dialog}
    </div>
  );
}
