import { describe, expect, it } from "vitest";
import { readCode } from "./CodeBoxes";

describe("readCode", () => {
  it("keeps up to six digits and drops everything else", () => {
    expect(readCode("482915")).toBe("482915");
    expect(readCode("482 915")).toBe("482915");
    expect(readCode("Your DubGrid code is 482-915.")).toBe("482915");
    expect(readCode("4829150")).toBe("482915");
    expect(readCode("48a")).toBe("48");
    expect(readCode("")).toBe("");
  });
});
