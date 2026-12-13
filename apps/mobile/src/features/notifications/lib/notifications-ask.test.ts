import { describe, expect, it } from "vitest";
import {
  shouldOfferNotificationsStep,
  shouldReaskForNotifications,
  toAskAnswer,
} from "./notifications-ask";

describe("shouldOfferNotificationsStep", () => {
  it("shows once to someone this device hasn't asked, while the OS can ask", () => {
    expect(shouldOfferNotificationsStep("undetermined", undefined)).toBe(true);
  });

  it("skips a phone that already answered or can't ask", () => {
    expect(shouldOfferNotificationsStep("granted", undefined)).toBe(false);
    expect(shouldOfferNotificationsStep("denied", undefined)).toBe(false);
    expect(shouldOfferNotificationsStep("unsupported", undefined)).toBe(false);
  });

  it("never shows twice to the same person on the same device", () => {
    expect(shouldOfferNotificationsStep("undetermined", { answer: "later" })).toBe(false);
    expect(shouldOfferNotificationsStep("undetermined", { answer: "denied" })).toBe(false);
  });
});

describe("shouldReaskForNotifications", () => {
  it("re-asks someone who chose Not now, while notifications are off", () => {
    expect(shouldReaskForNotifications("undetermined", { answer: "later" })).toBe(true);
    expect(shouldReaskForNotifications("denied", { answer: "later" })).toBe(true);
  });

  it("re-asks once ever", () => {
    expect(shouldReaskForNotifications("undetermined", { answer: "later", reasked: true })).toBe(
      false,
    );
  });

  // Don't Allow is an answer, not a Not now: nobody is nagged after it.
  it("leaves alone anyone who answered the phone, or was never asked", () => {
    expect(shouldReaskForNotifications("denied", { answer: "denied" })).toBe(false);
    expect(shouldReaskForNotifications("granted", { answer: "allowed" })).toBe(false);
    expect(shouldReaskForNotifications("undetermined", undefined)).toBe(false);
  });

  it("stays quiet once notifications are on, or where the phone can't ask", () => {
    expect(shouldReaskForNotifications("granted", { answer: "later" })).toBe(false);
    expect(shouldReaskForNotifications("unsupported", { answer: "later" })).toBe(false);
  });
});

describe("toAskAnswer", () => {
  it("keeps the OS answer, and a prompt left unanswered as Not now", () => {
    expect(toAskAnswer("granted")).toBe("allowed");
    expect(toAskAnswer("denied")).toBe("denied");
    expect(toAskAnswer("undetermined")).toBe("later");
  });
});
