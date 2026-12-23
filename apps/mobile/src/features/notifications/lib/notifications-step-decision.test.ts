import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permission: vi.fn(),
  records: vi.fn(),
}));

vi.mock("./push-permission", () => ({
  getPromptPermissionState: () => mocks.permission(),
}));
vi.mock("../../../shared/lib/session", () => ({
  loadNotificationsAsk: () => mocks.records(),
}));

import {
  decideNotificationsStep,
  forgetNotificationsStepDecisions,
  settleNotificationsStep,
} from "./notifications-step-decision";

describe("decideNotificationsStep", () => {
  beforeEach(() => {
    mocks.permission.mockReset().mockResolvedValue("undetermined");
    mocks.records.mockReset().mockResolvedValue({});
    forgetNotificationsStepDecisions();
  });

  it("offers the step while the phone can still ask and nobody answered", async () => {
    await expect(decideNotificationsStep("user-1")).resolves.toBe(true);
  });

  it("reads the device once, however many places ask", async () => {
    await Promise.all([decideNotificationsStep("user-1"), decideNotificationsStep("user-1")]);
    await decideNotificationsStep("user-1");

    expect(mocks.permission).toHaveBeenCalledTimes(1);
  });

  it("skips the step rather than hold the app when the device can't be read", async () => {
    mocks.records.mockRejectedValue(new Error("storage"));

    await expect(decideNotificationsStep("user-1")).resolves.toBe(false);
  });

  it("doesn't offer it again once answered", async () => {
    await decideNotificationsStep("user-1");
    settleNotificationsStep("user-1");

    await expect(decideNotificationsStep("user-1")).resolves.toBe(false);
  });

  it("reads the device afresh after a sign-out", async () => {
    await decideNotificationsStep("user-1");
    forgetNotificationsStepDecisions();
    mocks.records.mockResolvedValue({ "user-1": { answer: "later" } });

    await expect(decideNotificationsStep("user-1")).resolves.toBe(false);
  });
});
