import { describe, expect, it, vi } from "vitest";
import { whereRequestPersonMatches } from "./request-people-search";

function recorder() {
  const query = { or: vi.fn(() => query) };
  return query;
}

describe("whereRequestPersonMatches", () => {
  it("asks for every word in one person's name, on either side", () => {
    const query = recorder();
    whereRequestPersonMatches(query, " Diane  PATT ");
    const inName = (word: string) => `first_name.ilike."%${word}%",last_name.ilike."%${word}%"`;
    expect(query.or.mock.calls).toEqual([
      [inName("diane"), { referencedTable: "requester_match" }],
      [inName("diane"), { referencedTable: "target_match" }],
      [inName("patt"), { referencedTable: "requester_match" }],
      [inName("patt"), { referencedTable: "target_match" }],
      ["requester_match.not.is.null,target_match.not.is.null"],
    ]);
  });

  it("leaves the query alone with nothing to search for", () => {
    for (const search of [undefined, null, "", "   ", '*"\\']) {
      const query = recorder();
      expect(whereRequestPersonMatches(query, search)).toBe(query);
      expect(query.or).not.toHaveBeenCalled();
    }
  });

  it("reads wildcards and quotes as plain text, never as part of the filter", () => {
    const query = recorder();
    whereRequestPersonMatches(query, '100%_"),org_id.neq.(x*');
    const [filter] = query.or.mock.calls[0] as unknown as [string];
    expect(filter).toBe(
      String.raw`first_name.ilike."%100\\%\\_),org\\_id.neq.(x%",last_name.ilike."%100\\%\\_),org\\_id.neq.(x%"`,
    );
  });
});
