import { describe, expect, it } from "vitest";
import { requestedName } from "./requestedName";

const currentValues = { firstName: "Dana", lastName: "Reed" };

describe("requestedName", () => {
  it("fills in the half of the name that isn't changing", () => {
    expect(requestedName({ requestedChanges: { lastName: "Cole" }, currentValues })).toBe(
      "Dana Cole",
    );
    expect(requestedName({ requestedChanges: { firstName: "Dan" }, currentValues })).toBe(
      "Dan Reed",
    );
  });

  it("is null when the request changes no name", () => {
    expect(requestedName({ requestedChanges: {}, currentValues })).toBeNull();
  });

  it("survives a request with no current values on record", () => {
    expect(requestedName({ requestedChanges: { lastName: "Cole" }, currentValues: {} })).toBe(
      "Cole",
    );
  });
});
