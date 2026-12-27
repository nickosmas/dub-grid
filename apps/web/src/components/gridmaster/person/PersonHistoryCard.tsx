"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { SectionNotice } from "@/components/ui/SectionNotice";
import { PersonActivityTimeline } from "@/components/activity/PersonActivityTimeline";
import {
  exportGridmasterPersonHistory,
  fetchGridmasterPersonHistory,
  type GridmasterPersonTarget,
} from "@/features/gridmaster/client";
import type { GridmasterPersonRecord } from "@/features/gridmaster/person-record";
import {
  AUDIT_CATEGORY_LABELS,
  PLATFORM_ACTIVITY_CATEGORIES,
  type AuditCategory,
} from "@/lib/audit/registry";
import { queryKeys } from "@/lib/query-keys";
import { PersonSection } from "./PersonField";

const ALL_CATEGORIES = PLATFORM_ACTIVITY_CATEGORIES;

/**
 * Everything done by or to the person, across organizations and the platform,
 * fetched only once it is opened.
 */
export function PersonHistoryCard({
  target,
  record,
}: {
  target: GridmasterPersonTarget;
  record: GridmasterPersonRecord;
}) {
  const [exportConfirm, setExportConfirm] = useState(false);
  const [exporting, setExporting] = useState(false);
  const stepUp = useStepUpAction();
  const id = target.kind === "user" ? target.userId : target.employeeId;
  const query = useQuery({
    queryKey: queryKeys.gridmaster.personHistory(target.kind, id),
    queryFn: () => fetchGridmasterPersonHistory(target),
    staleTime: 30_000,
  });

  const organizations = useMemo(
    () => [
      ...record.organizations.map(({ org }) => ({ value: org.id, label: org.name })),
      { value: "none", label: "Platform (no organization)" },
    ],
    [record.organizations],
  );

  async function handleExport() {
    setExporting(true);
    try {
      await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const result = await exportGridmasterPersonHistory(target, accessToken);
        const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `dubgrid-person-history-${id}-${result.exportedAt.slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${result.rowCount} history entries`);
      });
    } catch (err: unknown) {
      toast.error(formatClientErrorMessage(err, "We couldn't export this history right now."));
    } finally {
      setExporting(false);
      setExportConfirm(false);
    }
  }

  return (
    <PersonSection
      title="History"
      actions={
        <Button
          className="dg-btn dg-btn-secondary dg-btn-sm"
          onClick={() => setExportConfirm(true)}
          disabled={exporting}
        >
          <ButtonLoading loading={exporting} spinnerSize={16}>
            Export history
          </ButtonLoading>
        </Button>
      }
    >
      {query.data?.truncated ? (
        <SectionNotice
          tone="warning"
          messages={[
            "This history is partial: at least one source has more rows than it reads. The activity log holds the rest.",
          ]}
        />
      ) : null}
      {query.isError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-[var(--dg-color-danger-text)]">
            {query.error instanceof Error ? query.error.message : "We couldn't load this history."}
          </p>
          <Button
            className="dg-btn dg-btn-secondary dg-btn-sm"
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <PersonActivityTimeline
          entries={query.data?.entries ?? []}
          loading={query.isPending}
          error={null}
          categories={ALL_CATEGORIES}
          organizations={organizations}
          showFullRecord
          emptyDescription="Nothing has been recorded by or about this person yet."
        />
      )}
      {stepUp.dialog}
      {exportConfirm && !stepUp.dialog ? (
        <ConfirmDialog
          title="Export this person's history?"
          message="It downloads as a file, and the export is recorded in the audit log."
          confirmLabel="Export"
          variant="warning"
          isLoading={exporting}
          onConfirm={handleExport}
          onCancel={() => setExportConfirm(false)}
        />
      ) : null}
    </PersonSection>
  );
}
