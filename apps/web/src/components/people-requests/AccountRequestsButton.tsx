import { Button } from "@/components/Button";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { useAccountRequestPresence } from "./useAccountRequests";

/** Opens the account requests. Absent until someone has made one. */
export function AccountRequestsButton({ orgId, onClick }: { orgId: string; onClick: () => void }) {
  const { hasAny, waitingCount } = useAccountRequestPresence(orgId);
  if (!hasAny) return null;
  return (
    <Button
      type="button"
      className="dg-btn dg-btn-secondary shrink-0 gap-2"
      data-tour="people-requests"
      aria-haspopup="dialog"
      aria-label={
        waitingCount === undefined
          ? "Account requests"
          : `Account requests, ${waitingCount} waiting`
      }
      onClick={onClick}
    >
      Account requests
      {waitingCount === undefined ? null : (
        <NumericBadge
          count={waitingCount}
          size="sm"
          tone={waitingCount > 0 ? "danger" : "neutral"}
          showZero
        />
      )}
    </Button>
  );
}
