"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";

/** Runs a team change with fresh proof, then refreshes the list. */
export function useTeamAction() {
  const queryClient = useQueryClient();
  const stepUp = useStepUpAction();
  const [busy, setBusy] = useState(false);

  async function run<Result>(
    action: (accessToken: string) => Promise<Result>,
    /** Null says nothing, for a result the caller tells in its own words. */
    success: string | ((result: Result) => string | null),
    failure: string,
  ): Promise<boolean> {
    setBusy(true);
    let result: Result;
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        result = await action(accessToken);
      });
      if (!completed) return false;
      const message = typeof success === "string" ? success : success(result!);
      if (message) toast.success(message);
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.team() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.auditAll() });
      return true;
    } catch (error) {
      toast.error(formatClientErrorMessage(error, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { run, busy, stepUpDialog: stepUp.dialog };
}
