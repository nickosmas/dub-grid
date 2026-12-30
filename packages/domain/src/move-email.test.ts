import { describe, expect, it } from "vitest";
import {
  canOfferMoveToNewEmail,
  describeLockedEmail,
  describeMoveEmailMistake,
  describeMoveEmailSteps,
  describeMoveBack,
} from "./move-email";

const joined = { userId: "user-2", status: "active" };

describe("canOfferMoveToNewEmail", () => {
  it("offers it for a joined User, or someone with no membership, to any manager", () => {
    for (const orgRole of ["user", null] as const) {
      expect(
        canOfferMoveToNewEmail({
          employee: joined,
          orgRole,
          currentUserId: "user-1",
          canGrantElevatedRoles: false,
        }),
      ).toBe(true);
    }
  });

  it("offers an Admin or Super Admin only to someone who can grant that access", () => {
    for (const orgRole of ["admin", "super_admin"] as const) {
      const base = { employee: joined, orgRole, currentUserId: "user-1" };
      expect(canOfferMoveToNewEmail({ ...base, canGrantElevatedRoles: false })).toBe(false);
      expect(canOfferMoveToNewEmail({ ...base, canGrantElevatedRoles: true })).toBe(true);
    }
  });

  it("never offers it for someone who hasn't joined, is offboarded, or is the viewer", () => {
    const base = { orgRole: "user" as const, canGrantElevatedRoles: true };
    expect(
      canOfferMoveToNewEmail({
        ...base,
        employee: { userId: null, status: "active" },
        currentUserId: "user-1",
      }),
    ).toBe(false);
    expect(
      canOfferMoveToNewEmail({
        ...base,
        employee: { userId: "user-2", status: "removed" },
        currentUserId: "user-1",
      }),
    ).toBe(false);
    expect(canOfferMoveToNewEmail({ ...base, employee: joined, currentUserId: "user-2" })).toBe(
      false,
    );
  });
});

describe("the locked email's words", () => {
  it("offers help only to someone who can move them", () => {
    expect(describeLockedEmail("Margaret", true)).toBe(
      "If Margaret has lost access to this email, you can help move them to a new one.",
    );
    expect(describeLockedEmail("Margaret", false)).toBe(
      "Ask Margaret to change it on their profile.",
    );
  });

  it("names the person and the organization the old email stops opening", () => {
    expect(describeMoveEmailSteps("Margaret", "Calm Haven")[0]?.detail).toBe(
      "Margaret can't open Calm Haven with it.",
    );
    expect(describeMoveEmailSteps(" ", null)[0]?.detail).toBe(
      "They can't open this organization with it.",
    );
  });
});

describe("describeMoveEmailMistake", () => {
  const known = {
    firstName: "Margaret",
    currentEmail: "old@dubgrid.test",
    viewerEmail: "Me@dubgrid.test",
  };

  it("catches the viewer's own email and the one they already have, however typed", () => {
    expect(describeMoveEmailMistake(" ME@dubgrid.test ", known)).toBe(
      "That's your email. Margaret can't move in with you.",
    );
    expect(describeMoveEmailMistake("Old@DubGrid.test", known)).toBe(
      "That's already Margaret's email. Shortest move ever.",
    );
  });

  it("reads right without a first name", () => {
    const unnamed = { ...known, firstName: " " };
    expect(describeMoveEmailMistake("me@dubgrid.test", unnamed)).toBe(
      "That's your email. They can't move in with you.",
    );
    expect(describeMoveEmailMistake("old@dubgrid.test", unnamed)).toBe(
      "That's already their email. Shortest move ever.",
    );
  });

  it("lets any other address through, and nothing typed", () => {
    expect(describeMoveEmailMistake("new@dubgrid.test", known)).toBeNull();
    expect(
      describeMoveEmailMistake(" ", { firstName: "Margaret", currentEmail: null, viewerEmail: "" }),
    ).toBeNull();
  });
});

describe("describeMoveBack", () => {
  it("mentions the invite only while one is open", () => {
    expect(describeMoveBack("old@dubgrid.test", true).points).toHaveLength(2);
    expect(describeMoveBack("old@dubgrid.test", false)).toMatchObject({
      title: "Move back to old@dubgrid.test?",
      points: ["They can sign in with it again, at the same access role."],
    });
  });
});
