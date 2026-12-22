import { describe, expect, it } from "vitest";
import { showsRequesterFaces } from "./RequesterFace";

describe("showsRequesterFaces", () => {
  const by = (requesterEmpId: string) => ({ requesterEmpId });

  it("shows faces once anyone else asked, so mixed rows keep one text edge", () => {
    expect(showsRequesterFaces([by("me"), by("ann")], "me")).toBe(true);
    expect(showsRequesterFaces([by("ann")], null)).toBe(true);
  });

  it("shows none on a list of only your own requests, or an empty one", () => {
    expect(showsRequesterFaces([by("me"), by("me")], "me")).toBe(false);
    expect(showsRequesterFaces([], "me")).toBe(false);
  });
});
