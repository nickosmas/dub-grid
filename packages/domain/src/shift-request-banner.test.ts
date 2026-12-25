import { describe, expect, it } from "vitest";
import {
  describeShiftRequestBanner,
  describeShiftRequestMark,
  type ShiftRequestBannerInput,
} from "./shift-request-banner";
import { describeShiftRequest } from "./shift-request-copy";

const BARBARA = "00000000-0000-4000-8000-000000000001";
const TIMOTHY = "00000000-0000-4000-8000-000000000002";
const DANA = "00000000-0000-4000-8000-000000000003";

const swap: ShiftRequestBannerInput = {
  type: "swap",
  status: "open",
  requesterEmpId: BARBARA,
  requesterName: "Barbara Trent",
  targetEmpId: TIMOTHY,
  targetName: "Timothy Walsh",
  absenceTypeId: null,
  parentRequestId: null,
};
const calloff: ShiftRequestBannerInput = {
  type: "calloff",
  status: "pending_approval",
  requesterEmpId: BARBARA,
  requesterName: "Laura Marshall",
  targetEmpId: null,
  targetName: null,
  absenceTypeId: 4,
  parentRequestId: null,
};
const cover: ShiftRequestBannerInput = {
  ...swap,
  type: "pickup",
  requesterName: "Joy Park",
  targetName: "Marcus Bell",
  absenceTypeId: 2,
};
const offer: ShiftRequestBannerInput = {
  ...swap,
  type: "pickup",
  requesterName: "Aisha Khan",
  targetEmpId: null,
  targetName: null,
};

const staff = (employeeId: string | null) => ({ employeeId, canApprove: false });
const approver = (employeeId: string | null) => ({ employeeId, canApprove: true });

describe("describeShiftRequestBanner while a teammate must answer", () => {
  it("tells the person asked what accepting does, by their rights", () => {
    expect(describeShiftRequestBanner(swap, staff(TIMOTHY))).toEqual({
      tone: "teammate",
      glyph: "arrows",
      title: "Waiting for your answer",
      line: "If you accept, a manager decides next. Nothing changes until then.",
    });
    expect(describeShiftRequestBanner(swap, approver(TIMOTHY)).line).toBe(
      "Accepting approves it, since you can approve requests. Both shifts change at once.",
    );
  });

  it("never tells an approver who asked that a manager decides next", () => {
    expect(describeShiftRequestBanner(cover, staff(BARBARA))).toMatchObject({
      glyph: "arrow_out",
      title: "Waiting for Marcus to respond",
      line: "If Marcus accepts, a manager decides next.",
    });
    expect(describeShiftRequestBanner(cover, approver(BARBARA)).line).toBe(
      "If Marcus accepts, it's approved at once, since you can approve requests.",
    );
    expect(describeShiftRequestBanner(cover, approver(DANA)).line).toBe(
      "You can decide once Marcus accepts.",
    );
    expect(describeShiftRequestBanner(cover, staff(DANA)).line).toBe(
      "A manager decides once Marcus accepts.",
    );
  });

  it("approves nothing on the spot while a Gridmaster impersonates", () => {
    expect(
      describeShiftRequestBanner(swap, {
        employeeId: TIMOTHY,
        canApprove: true,
        impersonating: true,
      }).line,
    ).toBe("If you accept, a manager decides next. Nothing changes until then.");
  });

  it("says who can claim an offered shift", () => {
    expect(describeShiftRequestBanner(offer, staff(BARBARA))).toMatchObject({
      title: "Waiting for someone to pick it up",
      line: "Anyone qualified and free that day can claim it. A manager approves the claim.",
    });
    expect(describeShiftRequestBanner(offer, staff(DANA))).toMatchObject({
      title: "Open for pickup",
      line: "Claiming it sends it for approval.",
    });
    expect(describeShiftRequestBanner(offer, approver(DANA)).line).toBe(
      "Claiming it puts it on your schedule at once, since you can approve requests.",
    );
  });
});

describe("describeShiftRequestBanner while a manager must decide", () => {
  it("asks an approver to decide, saying what approving publishes", () => {
    expect(
      describeShiftRequestBanner({ ...swap, status: "pending_approval" }, approver(DANA)),
    ).toEqual({
      tone: "manager",
      glyph: "arrows",
      title: "Waiting for you to decide",
      line: "Timothy accepted. Approving publishes both shifts at once.",
    });
  });

  it("tells the person who asked where they stand", () => {
    expect(describeShiftRequestBanner(calloff, staff(BARBARA))).toEqual({
      tone: "manager",
      glyph: "arrow_down",
      title: "Waiting for a manager",
      line: "You're on this shift until a manager approves.",
    });
    const volunteer = { ...offer, status: "pending_approval" as const };
    expect(describeShiftRequestBanner(volunteer, staff(BARBARA)).line).toBe(
      "It's on your schedule once a manager approves.",
    );
  });
});

describe("describeShiftRequestBanner once approved", () => {
  it("names what changed and who approved it", () => {
    expect(
      describeShiftRequestBanner(
        { ...swap, status: "approved", adminName: "Dana Ortiz" },
        staff(DANA),
      ),
    ).toEqual({
      tone: "changed",
      glyph: "arrows",
      title: "Barbara and Timothy swapped shifts",
      line: "Approved by Dana Ortiz.",
    });
    expect(
      describeShiftRequestBanner(
        { ...calloff, status: "approved", adminName: "Dana Ortiz" },
        staff(DANA),
      ),
    ).toMatchObject({ tone: "lost", title: "Laura's shift was called off" });
  });

  it("says a manager approved it when the name is hidden", () => {
    expect(
      describeShiftRequestBanner({ ...calloff, status: "approved" }, staff(BARBARA)),
    ).toMatchObject({ title: "Your shift was called off", line: "A manager approved it." });
  });

  it("says why it needed no manager", () => {
    const auto = {
      ...offer,
      status: "approved" as const,
      adminNote: "Auto-approved: Aisha Khan can approve shift requests",
      adminName: "Aisha Khan",
    };
    expect(describeShiftRequestBanner(auto, approver(BARBARA))).toEqual({
      tone: "gained",
      glyph: "arrow_in",
      title: "You picked up the open shift",
      line: "Approved automatically because you can approve requests.",
    });
  });

  it("tells each person on a handed-over shift their side of it", () => {
    const claimed = {
      ...offer,
      status: "approved" as const,
      targetEmpId: TIMOTHY,
      targetName: "Richard Lee",
      adminName: "Dana Ortiz",
    };
    expect(describeShiftRequestBanner(claimed, staff(BARBARA))).toMatchObject({
      tone: "handed_on",
      glyph: "arrow_out",
      title: "Given to Richard Lee",
    });
    expect(describeShiftRequestBanner(claimed, staff(TIMOTHY)).title).toBe(
      "You picked up Aisha's shift",
    );
    expect(describeShiftRequestBanner({ ...cover, status: "approved" }, staff(DANA)).title).toBe(
      "Marcus Bell covers Joy's shift",
    );
    expect(
      describeShiftRequestBanner(
        { ...cover, status: "approved", parentRequestId: "p" },
        staff(DANA),
      ).title,
    ).toBe("Marcus Bell picked up the open shift");
  });
});

describe("describeShiftRequestBanner when nothing changed", () => {
  it("says who rejected it and who kept the shift", () => {
    expect(
      describeShiftRequestBanner(
        { ...calloff, status: "rejected", adminName: "Dana Ortiz" },
        staff(DANA),
      ),
    ).toEqual({
      tone: "none",
      glyph: "arrow_down",
      title: "Nothing changed",
      line: "Declined by Dana Ortiz. Laura kept the shift.",
    });
  });

  it("names no one for a cancel, whose actor isn't recorded", () => {
    expect(describeShiftRequestBanner({ ...cover, status: "cancelled" }, staff(DANA)).line).toBe(
      "Canceled before it was decided. Joy kept the shift.",
    );
    expect(
      describeShiftRequestBanner(
        {
          ...offer,
          status: "cancelled",
          adminNote: "Auto-cancelled: open shift was taken by another approved volunteer",
        },
        staff(DANA),
      ).line,
    ).toBe("Canceled automatically: someone else was approved for this open shift.");
  });

  it("says why an expired request ended", () => {
    expect(describeShiftRequestBanner({ ...swap, status: "expired" }, staff(DANA)).line).toBe(
      "It expired before it was decided. Both kept their shifts.",
    );
    expect(describeShiftRequestBanner({ ...offer, status: "expired" }, staff(BARBARA)).line).toBe(
      "Nobody picked it up before it expired. You kept the shift.",
    );
  });
});

describe("describeShiftRequest shift labels", () => {
  it("labels a picked-up open shift as an open shift, not anyone's", () => {
    expect(
      describeShiftRequest({ ...offer, status: "approved" }, BARBARA).requesterShiftLabel,
    ).toBe("Open shift");
  });
});

describe("describeShiftRequestMark", () => {
  const base = { targetEmpId: null, parentRequestId: null } as const;

  it("colors an approved request by what it did to the asker's shift", () => {
    expect(
      describeShiftRequestMark({ ...base, type: "swap", status: "approved", targetEmpId: "e2" }),
    ).toEqual({ glyph: "arrows", tone: "changed" });
    expect(describeShiftRequestMark({ ...base, type: "calloff", status: "approved" })).toEqual({
      glyph: "arrow_down",
      tone: "lost",
    });
    expect(describeShiftRequestMark({ ...base, type: "pickup", status: "approved" })).toEqual({
      glyph: "arrow_in",
      tone: "gained",
    });
    expect(
      describeShiftRequestMark({ ...base, type: "pickup", status: "approved", targetEmpId: "e2" }),
    ).toEqual({ glyph: "arrow_out", tone: "handed_on" });
  });

  it("points a cover request or an offer out, and grays whatever changed nothing", () => {
    expect(
      describeShiftRequestMark({ ...base, type: "pickup", status: "expired", targetEmpId: "e2" }),
    ).toEqual({ glyph: "arrow_out", tone: "none" });
    expect(describeShiftRequestMark({ ...base, type: "pickup", status: "expired" })).toEqual({
      glyph: "arrow_out",
      tone: "none",
    });
    expect(describeShiftRequestMark({ ...base, type: "pickup", status: "rejected" })).toEqual({
      glyph: "arrow_in",
      tone: "none",
    });
    expect(
      describeShiftRequestMark({ ...base, type: "swap", status: "cancelled", targetEmpId: "e2" }),
    ).toEqual({ glyph: "arrows", tone: "none" });
    expect(describeShiftRequestMark({ ...base, type: "calloff", status: "rejected" })).toEqual({
      glyph: "arrow_down",
      tone: "none",
    });
  });

  it("brings the open shift a call-off leaves in", () => {
    expect(
      describeShiftRequestMark({
        ...base,
        type: "pickup",
        status: "approved",
        targetEmpId: "e2",
        parentRequestId: "r1",
      }),
    ).toEqual({ glyph: "arrow_in", tone: "gained" });
  });
});

describe("describeShiftRequestBanner on an open shift an approved call-off left", () => {
  const left: ShiftRequestBannerInput = { ...offer, parentRequestId: "calloff-1" };
  const approver = (employeeId: string | null) => ({ employeeId, canApprove: true });

  it("never says a claim is approved at once, since a manager always decides it", () => {
    expect(describeShiftRequestBanner(left, approver(DANA)).line).toBe(
      "Claiming it sends it for approval.",
    );
    expect(describeShiftRequestBanner(left, approver(BARBARA))).toMatchObject({
      glyph: "arrow_in",
      title: "Open for pickup",
      line: "Anyone qualified and free that day can claim it. A manager approves the claim.",
    });
  });

  it("asks the approver who called off to decide a claim", () => {
    const claimed = {
      ...left,
      status: "pending_approval" as const,
      targetEmpId: TIMOTHY,
      targetName: "Timothy Walsh",
    };
    expect(describeShiftRequestBanner(claimed, approver(BARBARA)).title).toBe(
      "Waiting for you to decide",
    );
  });
});

describe("describeShiftRequestBanner for someone who can't claim", () => {
  it("doesn't tell a manager without shifts that claiming puts it on their schedule", () => {
    expect(
      describeShiftRequestBanner(offer, { employeeId: null, canApprove: true }).line,
    ).not.toContain("your schedule");
  });
});

describe("describeShiftRequestBanner for an approver who accepted", () => {
  it("says it waits on them, beside Approve and Reject", () => {
    expect(
      describeShiftRequestBanner(
        { ...swap, status: "pending_approval" },
        { employeeId: TIMOTHY, canApprove: true },
      ),
    ).toMatchObject({
      title: "Waiting for you to decide",
      line: "You accepted. Approving publishes both shifts at once.",
    });
  });
});

describe("describeShiftRequestBanner where approval isn't required", () => {
  const free = (employeeId: string | null) => ({ ...staff(employeeId), approvalRequired: false });

  it("never says a manager decides on what goes ahead by itself", () => {
    for (const [request, viewer] of [
      [swap, free(TIMOTHY)],
      [swap, free(BARBARA)],
      [swap, { ...approver(DANA), approvalRequired: false }],
      [offer, free(BARBARA)],
      [offer, free(DANA)],
    ] as const) {
      const { line } = describeShiftRequestBanner(request, viewer);
      expect(line).toContain("right away, unless a manager needs to approve it.");
      expect(line).not.toMatch(/manager (decides|approves)/);
    }
  });
});
