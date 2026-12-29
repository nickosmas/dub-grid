import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

function getWebStorage(): Storage | null {
  if (Platform.OS !== "web" || typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// SecureStore's guidance is 2,048 bytes a value, and the signed-in session is
// larger (F-128). A longer value is stored in pieces under
// `<key>.chunk.<generation>.<n>`, with the key itself naming the generation and
// how many. Each write uses the other generation and switches the key last, so
// a write cut short leaves the previous value whole. A value stored whole
// before this still reads as it is.
const CHUNK_BYTES = 1800;
const CHUNK_MARKER = "dubgrid-chunks:";

interface ChunkLayout {
  generation: "a" | "b";
  count: number;
}

const NO_CHUNKS: ChunkLayout = { generation: "b", count: 0 };

function chunkKey(key: string, layout: ChunkLayout, index: number): string {
  return `${key}.chunk.${layout.generation}.${index}`;
}

function utf8Length(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** Splits `value` into pieces of at most `limit` UTF-8 bytes, never inside a character. */
export function splitIntoChunks(value: string, limit: number = CHUNK_BYTES): string[] {
  const chunks: string[] = [];
  let current = "";
  let bytes = 0;
  for (const character of value) {
    const size = utf8Length(character.codePointAt(0) ?? 0);
    if (bytes + size > limit && current) {
      chunks.push(current);
      current = "";
      bytes = 0;
    }
    current += character;
    bytes += size;
  }
  if (current || chunks.length === 0) chunks.push(current);
  return chunks;
}

function chunkLayout(head: string | null): ChunkLayout {
  if (!head?.startsWith(CHUNK_MARKER)) return NO_CHUNKS;
  const [generation, count] = head.slice(CHUNK_MARKER.length).split(":");
  const pieces = Number(count);
  if ((generation !== "a" && generation !== "b") || !Number.isInteger(pieces) || pieces < 1) {
    return NO_CHUNKS;
  }
  return { generation, count: pieces };
}

// Each key's layout as last read or written, so a write knows which pieces to
// clear without reading the key again.
const knownLayouts = new Map<string, ChunkLayout>();

async function storedLayout(key: string): Promise<ChunkLayout> {
  return knownLayouts.get(key) ?? chunkLayout(await SecureStore.getItemAsync(key));
}

async function deletePieces(key: string, layout: ChunkLayout): Promise<void> {
  await Promise.all(
    Array.from({ length: layout.count }, (_, index) =>
      SecureStore.deleteItemAsync(chunkKey(key, layout, index)),
    ),
  );
}

async function readFromSecureStore(key: string): Promise<string | null> {
  const head = await SecureStore.getItemAsync(key);
  const layout = chunkLayout(head);
  knownLayouts.set(key, layout);
  if (layout.count === 0) return head;
  const pieces = await Promise.all(
    Array.from({ length: layout.count }, (_, index) =>
      SecureStore.getItemAsync(chunkKey(key, layout, index)),
    ),
  );
  // A missing piece means the value can't be trusted; read it as absent.
  return pieces.every((piece) => piece !== null) ? pieces.join("") : null;
}

interface StoredValueOptions {
  /** Keeps the value out of backups and device transfers (iOS). */
  deviceOnly?: boolean;
}

async function writeToSecureStore(
  key: string,
  value: string,
  { deviceOnly = false }: StoredValueOptions,
): Promise<void> {
  const previous = await storedLayout(key);
  knownLayouts.delete(key);
  const options: SecureStore.SecureStoreOptions | undefined = deviceOnly
    ? { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
    : undefined;
  // iOS keeps an existing item's accessibility when only its value is updated.
  if (deviceOnly) await SecureStore.deleteItemAsync(key);
  const chunks = splitIntoChunks(value);
  if (chunks.length === 1) {
    await SecureStore.setItemAsync(key, value, options);
    await deletePieces(key, previous);
    knownLayouts.set(key, NO_CHUNKS);
    return;
  }
  const next: ChunkLayout = {
    generation: previous.generation === "a" ? "b" : "a",
    count: chunks.length,
  };
  await Promise.all(
    chunks.map((chunk, index) =>
      SecureStore.setItemAsync(chunkKey(key, next, index), chunk, options),
    ),
  );
  await SecureStore.setItemAsync(key, `${CHUNK_MARKER}${next.generation}:${next.count}`, options);
  await deletePieces(key, previous);
  knownLayouts.set(key, next);
}

async function deleteFromSecureStore(key: string): Promise<void> {
  const previous = await storedLayout(key);
  knownLayouts.delete(key);
  await SecureStore.deleteItemAsync(key);
  await deletePieces(key, previous);
  knownLayouts.set(key, NO_CHUNKS);
}

// auth-js re-reads its session on every getSession(), realtime heartbeats
// included, and each SecureStore read crosses into the keychain or keystore.
// Every write to these keys comes through here, so a value read or written once
// is kept in memory. A write bumps the key's version, so a read that started
// before it can't put the old value back.
const cachedValues = new Map<string, string | null>();
const pendingReads = new Map<string, Promise<string | null>>();
const versions = new Map<string, number>();

function bumpVersion(key: string): number {
  const next = (versions.get(key) ?? 0) + 1;
  versions.set(key, next);
  cachedValues.delete(key);
  pendingReads.delete(key);
  return next;
}

function readSecureValue(key: string): Promise<string | null> {
  if (cachedValues.has(key)) return Promise.resolve(cachedValues.get(key) ?? null);
  const pending = pendingReads.get(key);
  if (pending) return pending;

  const version = versions.get(key) ?? 0;
  const read = readFromSecureStore(key)
    .then((value) => {
      if ((versions.get(key) ?? 0) === version) cachedValues.set(key, value);
      return value;
    })
    .finally(() => {
      if (pendingReads.get(key) === read) pendingReads.delete(key);
    });
  pendingReads.set(key, read);
  return read;
}

export async function getStoredValue(key: string): Promise<string | null> {
  const webStorage = getWebStorage();
  if (webStorage) {
    return webStorage.getItem(key);
  }

  return readSecureValue(key);
}

export async function setStoredValue(
  key: string,
  value: string,
  options: StoredValueOptions = {},
): Promise<void> {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.setItem(key, value);
    return;
  }

  const version = bumpVersion(key);
  await writeToSecureStore(key, value, options);
  if (versions.get(key) === version) cachedValues.set(key, value);
}

export async function removeStoredValue(key: string): Promise<void> {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.removeItem(key);
    return;
  }

  const version = bumpVersion(key);
  await deleteFromSecureStore(key);
  if (versions.get(key) === version) cachedValues.set(key, null);
}
