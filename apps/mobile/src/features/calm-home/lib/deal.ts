import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "dubgrid.calm-home.deal";

let next: number | null = null;

/** Read once at start-up, so the deals carry on from the last time the app ran. */
export const dealRestored = AsyncStorage.getItem(KEY)
  .then((stored) => {
    const value = Number(stored);
    if (next == null && stored != null && Number.isSafeInteger(value) && value >= 0) next = value;
  })
  .catch(() => undefined);

/**
 * The next picture to deal, once each time Home opens. Before the stored
 * count is read, the minute stands in, so a first open still differs.
 */
export function takeDeal(now = Date.now()): number {
  const deal = next ?? Math.floor(now / 60_000) % 100_000;
  next = deal + 1;
  AsyncStorage.setItem(KEY, String(next)).catch(() => undefined);
  return deal;
}
