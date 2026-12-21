import { requestSearchWords } from "@dubgrid/domain";

/** Added to a `shift_requests` select so `whereRequestPersonMatches` can filter on it. */
export const REQUEST_PEOPLE_MATCH_SELECT = `requester_match:employees!shift_requests_requester_emp_id_fkey(id),
  target_match:employees!shift_requests_target_emp_id_fkey(id)`;

interface OrFilterable {
  or(filters: string, options?: { referencedTable?: string }): this;
}

/** A word inside a quoted ILIKE pattern: `*` is PostgREST's own wildcard. */
function escapeWord(word: string): string {
  return word.replace(/[*"\\]/g, "").replace(/[%_]/g, "\\\\$&");
}

/**
 * Requests with someone, on either side, whose name holds every word typed:
 * the database's version of `filterRequests`' search. The matching happens in
 * the join, so a search that fits hundreds of people sends no list of ids.
 */
export function whereRequestPersonMatches<Query extends OrFilterable>(
  query: Query,
  search: string | null | undefined,
): Query {
  const words = requestSearchWords(search).map(escapeWord).filter(Boolean);
  if (words.length === 0) return query;
  let next = query;
  for (const word of words) {
    const inName = `first_name.ilike."%${word}%",last_name.ilike."%${word}%"`;
    next = next
      .or(inName, { referencedTable: "requester_match" })
      .or(inName, { referencedTable: "target_match" });
  }
  return next.or("requester_match.not.is.null,target_match.not.is.null");
}
