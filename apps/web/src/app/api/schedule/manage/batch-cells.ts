/**
 * Cells one `upsertShifts` request saves at a time. Each cell makes several
 * calls to the database, and a client keeps three batches in flight, so saving
 * all 50 at once put about 150 cells against a 10-connection pool and the
 * connections were dropped.
 */
export const BATCH_CELLS_AT_ONCE = 8;

/** Tries after the first when a cell's connection is dropped mid-save. */
export const DROPPED_CONNECTION_RETRIES = 2;

const RETRY_DELAY_MS = 150;

/**
 * True when a call failed because the connection to the database API was
 * dropped, not because the database refused it. supabase-js reports this as an
 * error whose message is the fetch failure; a raw fetch throws a TypeError.
 */
export function isDroppedConnection(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const message = "message" in error && typeof error.message === "string" ? error.message : "";
  const details = "details" in error && typeof error.details === "string" ? error.details : "";
  return /fetch failed|other side closed|ECONNRESET|UND_ERR_SOCKET/.test(`${message} ${details}`);
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Saves each cell with at most `limit` in flight, retrying a cell whose
 * connection was dropped. A retried save is safe: a versioned cell that did
 * land the first time comes back as a conflict showing the saved row, and an
 * unversioned one writes the same state again.
 */
export async function saveCellsInTurn<Cell, Outcome>(
  cells: readonly Cell[],
  save: (cell: Cell) => Promise<Outcome>,
  fail: (error: unknown) => Outcome,
  options: { limit?: number; retries?: number; delayMs?: number } = {},
): Promise<Outcome[]> {
  const limit = options.limit ?? BATCH_CELLS_AT_ONCE;
  const retries = options.retries ?? DROPPED_CONNECTION_RETRIES;
  const delayMs = options.delayMs ?? RETRY_DELAY_MS;
  const outcomes = new Array<Outcome>(cells.length);
  let next = 0;

  const saveOne = async (cell: Cell): Promise<Outcome> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await save(cell);
      } catch (error) {
        if (attempt >= retries || !isDroppedConnection(error)) return fail(error);
        await wait(delayMs * (attempt + 1));
      }
    }
  };

  const worker = async () => {
    while (next < cells.length) {
      const index = next;
      next += 1;
      outcomes[index] = await saveOne(cells[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, cells.length) }, worker));
  return outcomes;
}
