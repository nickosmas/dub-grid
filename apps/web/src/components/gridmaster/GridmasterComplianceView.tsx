"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { exportGridmasterAuditLog, fetchGridmasterCompliance } from "@/features/gridmaster/client";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { Button } from "@/components/Button";
import { RETENTION_RISK_DAYS, RETENTION_RISK_HINT } from "@/features/gridmaster/gridmaster-hints";
import ConfirmDialog from "@/components/ConfirmDialog";
import { queryKeys } from "@/lib/query-keys";
import { describeAuditEvent } from "@/lib/activity-log-utils";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { formatMoment } from "./person/person-format";
import { plural } from "./portal/labels";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalLoadingRows,
  PortalRow,
} from "./portal/PortalCard";
import { Banner } from "@/components/ui/Banner";

export default function GridmasterComplianceView({
  onSelectOrg,
}: {
  /** Absent for a role that can't open organizations. */
  onSelectOrg?: (orgId: string) => void;
}) {
  const stepUp = useStepUpAction();
  const [exporting, setExporting] = useState(false);
  const [exportConfirm, setExportConfirm] = useState(false);
  const complianceQuery = useQuery({
    queryKey: queryKeys.gridmaster.compliance(),
    queryFn: fetchGridmasterCompliance,
    staleTime: 30_000,
  });
  const compliance = complianceQuery.data;

  async function handleExportHighRisk() {
    setExporting(true);
    try {
      await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const result = await exportGridmasterAuditLog(
          { highRiskOnly: true, limit: 1000 },
          accessToken,
        );
        const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `dubgrid-high-risk-audit-${result.exportedAt.slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${result.rowCount} audit entries`);
      });
    } catch (err: unknown) {
      toast.error(formatClientErrorMessage(err, "We couldn't export audit entries right now."));
    } finally {
      setExporting(false);
      setExportConfirm(false);
    }
  }

  const events = [
    ...(compliance?.gdprEvents ?? []),
    ...(compliance?.accountDeletionEvents ?? []),
  ].sort((first, second) => second.createdAt.localeCompare(first.createdAt));

  return (
    <div className="flex flex-col gap-[18px]">
      {complianceQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(
            complianceQuery.error,
            "We couldn't load compliance. Refresh and try again.",
          )}
        </Banner>
      ) : null}
      <PortalCard
        title="Records"
        actions={
          <Button
            className="dg-btn dg-btn-secondary dg-btn-sm"
            onClick={() => setExportConfirm(true)}
            disabled={exporting}
          >
            <ButtonLoading loading={exporting}>Export high-risk activity</ButtonLoading>
          </Button>
        }
      >
        {compliance ? (
          <>
            <FactRow label="Terms">
              Accepted {plural(compliance.termsAcceptanceCount, "time")}
            </FactRow>
            <FactRow label="Cookies">
              {plural(compliance.cookieConsentCount, "choice")} recorded
            </FactRow>
            <FactRow label="Profile changes">
              {plural(compliance.pendingProfileChangeRequestCount, "request")} waiting
            </FactRow>
          </>
        ) : (
          <PortalLoadingRows rows={3} />
        )}
      </PortalCard>
      <PortalCard title="How long each organization keeps data">
        {!compliance ? (
          <PortalLoadingRows />
        ) : compliance.orgRetention.length === 0 ? (
          <PortalEmptyRow>No organizations yet.</PortalEmptyRow>
        ) : (
          compliance.orgRetention.map((org) => {
            const atRisk = org.dataRetentionDays > RETENTION_RISK_DAYS;
            return (
              <PortalRow
                key={org.orgId}
                title={org.orgName}
                subtitle={atRisk ? RETENTION_RISK_HINT : undefined}
                tone={atRisk ? "warning" : "neutral"}
                meta={plural(org.dataRetentionDays, "day")}
                onOpen={onSelectOrg ? () => onSelectOrg(org.orgId) : undefined}
              />
            );
          })
        )}
      </PortalCard>
      <PortalCard title="Data requests and deleted accounts">
        {!compliance ? (
          <PortalLoadingRows rows={2} />
        ) : events.length === 0 ? (
          <PortalEmptyRow>None in the last 30 days.</PortalEmptyRow>
        ) : (
          events.map((event) => (
            <PortalRow
              key={`${event.action}-${event.id}`}
              title={describeAuditEvent(event.action, event.details)}
              subtitle={event.actorEmail ?? "Not recorded"}
              meta={formatMoment(event.createdAt)}
            />
          ))
        )}
      </PortalCard>
      {stepUp.dialog}
      {exportConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Export up to 1,000 high-risk activity records?"
          confirmLabel="Export"
          variant="warning"
          isLoading={exporting}
          onConfirm={handleExportHighRisk}
          onCancel={() => setExportConfirm(false)}
        />
      )}
    </div>
  );
}
