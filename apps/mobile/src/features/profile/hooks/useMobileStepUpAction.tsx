import { useEffect, useRef, useState } from "react";
import { describeIdentityCheckFailure } from "@dubgrid/client-errors";
import { getUserIdFromAccessToken } from "../../../shared/lib/access-token";
import {
  clearSavedStepUpPassword,
  isRefusedSavedPassword,
  readSavedStepUpPassword,
  saveStepUpPassword,
} from "../../../shared/lib/biometric-step-up";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { MobileStepUpSheet } from "../components/MobileStepUpSheet";
import {
  confirmMobileStepUp,
  getMobileStepUpContextKey,
  getMobileStepUpMethod,
  readMobileStepUpContext,
  type MobileStepUpMethod,
} from "../lib/step-up";

type Action = (accessToken: string) => Promise<unknown>;

type BiometricOutcome =
  | { kind: "completed" }
  | { kind: "abandoned" }
  | { kind: "fallback"; method: MobileStepUpMethod; error: string | null };

const SAVED_PASSWORD_REFUSED =
  "Your saved password no longer works. Enter your password to continue.";

interface PendingAction {
  context: string;
  action: Action;
  resolve: (completed: boolean) => void;
  reject: (error: unknown) => void;
}

/** Retry only an explicit server denial, never an ambiguous failed mutation. */
export function useMobileStepUpAction() {
  const { accessToken: renderedAccessToken } = useSessionState();
  const pending = useRef<PendingAction | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  const [method, setMethod] = useState<MobileStepUpMethod | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.resolve(false);
      pending.current = null;
    };
  }, []);

  useEffect(() => {
    const request = pending.current;
    if (!request || !renderedAccessToken) return;
    try {
      if (getMobileStepUpContextKey(renderedAccessToken) !== request.context) {
        request.resolve(false);
      }
    } catch {
      request.resolve(false);
    }
  }, [renderedAccessToken]);

  async function run(action: Action): Promise<boolean> {
    if (running.current || !mounted.current) return false;
    running.current = true;
    try {
      const context = await readMobileStepUpContext();
      if (!mounted.current) return false;
      try {
        await action(context.accessToken);
        return true;
      } catch (failure) {
        let required = getMobileStepUpMethod(failure);
        if (!required) throw failure;
        if (!mounted.current) return false;
        let sheetError: string | null = null;
        if (required === "password") {
          const outcome = await confirmWithSavedPassword(context, action);
          if (outcome.kind === "completed") return true;
          if (outcome.kind === "abandoned" || !mounted.current) return false;
          required = outcome.method;
          sheetError = outcome.error;
        }
        setError(sheetError);
        setMethod(required);
        return await new Promise<boolean>((resolve, reject) => {
          pending.current = {
            context: context.key,
            action,
            resolve,
            reject,
          };
        });
      }
    } finally {
      pending.current = null;
      running.current = false;
      if (mounted.current) setMethod(null);
    }
  }

  /** Face ID or a fingerprint releases the saved password; the server still checks it. */
  async function confirmWithSavedPassword(
    context: { key: string; accessToken: string },
    action: Action,
  ): Promise<BiometricOutcome> {
    const password = await readSavedStepUpPassword(
      "password",
      getUserIdFromAccessToken(context.accessToken),
    );
    if (!password) return { kind: "fallback", method: "password", error: null };
    if (!mounted.current) return { kind: "abandoned" };

    let accessToken: string;
    try {
      const fresh = await readMobileStepUpContext();
      if (fresh.key !== context.key) return { kind: "abandoned" };
      accessToken = await confirmMobileStepUp("password", password, fresh.accessToken);
    } catch (failure) {
      const refused = isRefusedSavedPassword(failure);
      if (refused) await clearSavedStepUpPassword();
      return {
        kind: "fallback",
        method: getMobileStepUpMethod(failure) ?? "password",
        error: refused ? SAVED_PASSWORD_REFUSED : null,
      };
    }
    if (getMobileStepUpContextKey(accessToken) !== context.key) return { kind: "abandoned" };

    try {
      await action(accessToken);
      return { kind: "completed" };
    } catch (failure) {
      const required = getMobileStepUpMethod(failure);
      if (!required) throw failure;
      return {
        kind: "fallback",
        method: required,
        error: "Your identity confirmation expired or changed. Confirm again to continue.",
      };
    }
  }

  async function confirm(credential: string) {
    const request = pending.current;
    if (!request || !method) return;
    setError(null);
    let accessToken: string;
    try {
      const context = await readMobileStepUpContext();
      if (context.key !== request.context) {
        request.resolve(false);
        return;
      }
      if (pending.current !== request) return;
      accessToken = await confirmMobileStepUp(method, credential, context.accessToken);
      if (pending.current !== request) return;
      if (getMobileStepUpContextKey(accessToken) !== request.context) {
        request.resolve(false);
        return;
      }
    } catch (failure) {
      if (pending.current !== request) return;
      const required = getMobileStepUpMethod(failure);
      if (required) setMethod(required);
      setError(describeIdentityCheckFailure(failure));
      return;
    }

    // The server just accepted this password, so it can open the next check.
    const keepPassword = () => {
      if (method === "password") {
        void saveStepUpPassword(getUserIdFromAccessToken(accessToken), credential);
      }
    };
    try {
      await request.action(accessToken);
      request.resolve(true);
      keepPassword();
    } catch (failure) {
      if (pending.current !== request) return;
      const required = getMobileStepUpMethod(failure);
      if (required) {
        setMethod(required);
        setError("Your identity confirmation expired or changed. Confirm again to continue.");
      } else {
        request.reject(failure);
        keepPassword();
      }
    }
  }

  return {
    run,
    active: method !== null,
    sheet: method ? (
      <MobileStepUpSheet
        key={method}
        error={error}
        method={method}
        onCancel={() => pending.current?.resolve(false)}
        onConfirm={confirm}
      />
    ) : null,
  };
}
