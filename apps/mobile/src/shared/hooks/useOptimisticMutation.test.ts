import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOptimisticMutationLifecycle,
  optimisticPatch,
  type OptimisticMutationOptions,
} from "./useOptimisticMutation";
import { mobileQueryKeys } from "../lib/mobile-query-keys";
import type { MockFn } from "../../test/mock-fn";

type Counter = { value: number };
type Variables = { by: number };

const COUNTER_KEY = ["test", "counter"] as const;

function tokenFor(version: string) {
  const payload = btoa(JSON.stringify({ sub: "user-1", org_id: "org-1" }));
  return `header.${payload}.${version}`;
}

describe("createOptimisticMutationLifecycle", () => {
  let queryClient: QueryClient;
  let pushToast: MockFn;
  let notify: MockFn;
  let announce: MockFn;

  beforeEach(() => {
    pushToast = vi.fn();
    notify = vi.fn();
    announce = vi.fn();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(COUNTER_KEY, { value: 1 });
  });

  function build(overrides?: Partial<OptimisticMutationOptions<string, Variables>>) {
    const options: OptimisticMutationOptions<string, Variables> = {
      mutationFn: async () => "ok",
      patches: [
        optimisticPatch<Counter, Variables>(COUNTER_KEY, (previous, variables) =>
          previous ? { value: previous.value + variables.by } : previous,
        ),
      ],
      successToast: { tone: "success", message: "Saved" },
      errorToast: { title: "Couldn't save", fallbackMessage: "Try again." },
      announceOnSuccess: "Counter saved",
      ...overrides,
    };

    return createOptimisticMutationLifecycle(options, {
      queryClient,
      pushToast,
      notify,
      announce,
    });
  }

  it("writes the optimistic value and returns a snapshot of what it replaced", async () => {
    const lifecycle = build();

    const context = await lifecycle.onMutate({ by: 5 });

    expect(queryClient.getQueryData(COUNTER_KEY)).toEqual({ value: 6 });
    expect(context.snapshots).toEqual([{ queryKey: COUNTER_KEY, previous: { value: 1 } }]);
  });

  it("cancels in-flight queries before writing, so a landing refetch cannot clobber the patch", async () => {
    const cancelQueries = vi.spyOn(queryClient, "cancelQueries");
    const setQueryData = vi.spyOn(queryClient, "setQueryData");
    const lifecycle = build();

    await lifecycle.onMutate({ by: 1 });

    expect(cancelQueries).toHaveBeenCalledWith({ queryKey: COUNTER_KEY });
    expect(cancelQueries.mock.invocationCallOrder[0]).toBeLessThan(
      setQueryData.mock.invocationCallOrder[0],
    );
  });

  it("restores the exact previous value on failure", async () => {
    const lifecycle = build();
    const context = await lifecycle.onMutate({ by: 5 });
    expect(queryClient.getQueryData(COUNTER_KEY)).toEqual({ value: 6 });

    lifecycle.onError(new Error("boom"), { by: 5 }, context);

    expect(queryClient.getQueryData(COUNTER_KEY)).toEqual({ value: 1 });
    // The error toast carries the haptic; the lifecycle adds no second one.
    expect(notify).not.toHaveBeenCalled();
    expect(pushToast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", title: "Couldn't save" }),
    );
  });

  it("rolls an optimistic write back through a same-identity token rotation", async () => {
    const firstKey = mobileQueryKeys.notificationPreferences(tokenFor("v1"));
    const rotatedKey = mobileQueryKeys.notificationPreferences(tokenFor("v2"));
    queryClient.setQueryData(firstKey, { value: 10 });
    const lifecycle = build({
      patches: [
        optimisticPatch<Counter, Variables>(firstKey, (previous, variables) =>
          previous ? { value: previous.value + variables.by } : previous,
        ),
      ],
    });

    const context = await lifecycle.onMutate({ by: 5 });
    expect(queryClient.getQueryData(rotatedKey)).toEqual({ value: 15 });

    lifecycle.onError(new Error("boom"), { by: 5 }, context);
    expect(queryClient.getQueryData(rotatedKey)).toEqual({ value: 10 });
  });

  it("reconciles a successful write through the rotated token's stable key", async () => {
    const firstKey = mobileQueryKeys.people(tokenFor("v1"));
    const rotatedKey = mobileQueryKeys.people(tokenFor("v2"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const lifecycle = build({
      patches: [optimisticPatch<Counter, Variables>(firstKey, () => ({ value: 2 }))],
    });

    const context = await lifecycle.onMutate({ by: 1 });
    await lifecycle.onSuccess("ok", { by: 1 });
    lifecycle.onSettled("ok", null, { by: 1 });

    expect(context.snapshots[0]?.queryKey).toEqual(rotatedKey);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: rotatedKey });
  });

  it("rolls back to undefined when there was no cached value to begin with", async () => {
    queryClient.removeQueries({ queryKey: COUNTER_KEY });
    const lifecycle = build({
      patches: [optimisticPatch<Counter, Variables>(COUNTER_KEY, () => ({ value: 99 }))],
    });

    const context = await lifecycle.onMutate({ by: 1 });
    expect(queryClient.getQueryData(COUNTER_KEY)).toEqual({ value: 99 });

    lifecycle.onError(new Error("boom"), { by: 1 }, context);

    expect(queryClient.getQueryData(COUNTER_KEY)).toBeUndefined();
  });

  it("toasts and announces, leaving the haptic to the toast", async () => {
    const lifecycle = build();

    await lifecycle.onSuccess("ok", { by: 1 });

    expect(notify).not.toHaveBeenCalled();
    expect(pushToast).toHaveBeenCalledWith({ tone: "success", message: "Saved" });
    expect(announce).toHaveBeenCalledWith("Counter saved");
  });

  it("fires its own haptics when no toast shows", async () => {
    const lifecycle = build({ successToast: undefined, errorToast: undefined });

    await lifecycle.onSuccess("ok", { by: 1 });
    expect(notify).toHaveBeenCalledWith("success");

    const context = await lifecycle.onMutate({ by: 1 });
    lifecycle.onError(new Error("boom"), { by: 1 }, context);
    expect(notify).toHaveBeenCalledWith("error");
  });

  it("lets server truth win by invalidating patched keys once settled", () => {
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const lifecycle = build({ invalidateKeys: [["test", "related"]] });

    lifecycle.onSettled("ok", null, { by: 1 });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: COUNTER_KEY });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["test", "related"] });
  });

  it("reconciles even when the mutation failed", () => {
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const lifecycle = build();

    lifecycle.onSettled(undefined, new Error("boom"), { by: 1 });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: COUNTER_KEY });
  });

  it("supports patches derived from the variables", async () => {
    const lifecycle = build({
      patches: (variables) => [
        optimisticPatch<Counter, Variables>(["test", "counter", variables.by], () => ({
          value: variables.by,
        })),
      ],
    });

    await lifecycle.onMutate({ by: 7 });

    expect(queryClient.getQueryData(["test", "counter", 7])).toEqual({ value: 7 });
    // The statically-keyed entry is untouched.
    expect(queryClient.getQueryData(COUNTER_KEY)).toEqual({ value: 1 });
  });

  it("skips haptics when asked", async () => {
    const lifecycle = build({ haptics: false });

    await lifecycle.onSuccess("ok", { by: 1 });

    expect(notify).not.toHaveBeenCalled();
  });

  it("touches nothing when no patches are supplied", async () => {
    const lifecycle = build({ patches: undefined });

    const context = await lifecycle.onMutate({ by: 3 });

    expect(context.snapshots).toEqual([]);
    expect(queryClient.getQueryData(COUNTER_KEY)).toEqual({ value: 1 });
  });
});
