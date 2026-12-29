/** Ids per `.in()` filter, so a long list stays well inside a URL. */
const IDS_PER_QUERY = 150;

export function chunkIds<T>(ids: T[]): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_QUERY) chunks.push(ids.slice(i, i + IDS_PER_QUERY));
  return chunks;
}
