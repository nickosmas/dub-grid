import "@testing-library/jest-dom";
import { afterAll, beforeEach, vi } from "vitest";

// Supabase keys are read through `lib/supabase-keys`, whose `require*` helpers
// throw on a missing key rather than passing `undefined` down into the client
// behind a `!`. Tests that build a request-scoped client need *a* value, not a
// real one. `||=` so a test can still pin its own.
process.env.NEXT_PUBLIC_SUPABASE_URL ||= "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||= "test-publishable-key";
process.env.SUPABASE_SECRET_KEY ||= "test-secret-key";

// `after()` throws outside a Next request scope, which a route test never has.
// Run the task in place, as the route would once its response is sent. A test
// that needs to hold the task back mocks next/server itself.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: Promise<unknown> | (() => unknown)) => {
    if (typeof task === "function") void task();
  },
}));

// jsdom does not implement window.matchMedia — stub it for useMediaQuery.
// Guarded so a server-side test file can opt into the node environment
// (`// @vitest-environment node`) and still share this setup.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

// Node 26 defines its own `globalThis.localStorage`, which is undefined unless
// the runtime is started with --localstorage-file, and it shadows the one jsdom
// installs. Tests that clear storage in beforeEach then fail on undefined. Give
// them a real in-memory Storage rather than making every call site defensive.
if (typeof window !== "undefined") {
  const createStorage = (): Storage => {
    let entries = new Map<string, string>();
    return {
      get length() {
        return entries.size;
      },
      clear: () => {
        entries = new Map();
      },
      getItem: (key: string) => entries.get(key) ?? null,
      key: (index: number) => Array.from(entries.keys())[index] ?? null,
      removeItem: (key: string) => {
        entries.delete(key);
      },
      setItem: (key: string, value: string) => {
        entries.set(key, String(value));
      },
    } as Storage;
  };

  for (const name of ["localStorage", "sessionStorage"] as const) {
    let storage: Storage | undefined;
    try {
      storage = window[name];
    } catch {
      storage = undefined;
    }
    if (storage == null) {
      const value = createStorage();
      Object.defineProperty(window, name, { writable: true, configurable: true, value });
      Object.defineProperty(globalThis, name, { writable: true, configurable: true, value });
    }
  }
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null }),
      maybeSingle: vi.fn().mockResolvedValue({ data: null }),
    }),
  },
}));

/** The first import in a file can take longer than a hook's 10 seconds on a busy computer. */
const LOADING_MS = 60_000;

// The internal-account list is remembered per process for half a minute, which
// would carry one test's accounts into the next. Files that mock the package
// without the seam skip it.
beforeEach(async () => {
  const dataAccess: { resetInternalUserIdsMemo?: () => void } =
    await import("@dubgrid/data-access");
  if ("resetInternalUserIdsMemo" in dataAccess) dataAccess.resetInternalUserIdsMemo?.();
}, LOADING_MS);

// TanStack Query announces a settled fetch on a zero-delay timer. A file whose
// last test doesn't wait for its fetch could have that timer fire once jsdom is
// gone, and React then fails the whole run with "window is not defined". Setup
// hooks run last, so the announcement lands while the page is still there. The
// timer is taken here because a test may leave fake ones in place.
const realSetTimeout = globalThis.setTimeout;
afterAll(async () => {
  for (let turn = 0; turn < 2; turn += 1) {
    await new Promise<void>((resolve) => realSetTimeout(resolve, 0));
  }
});

// Every platform switch is on unless a test says otherwise; the real hook needs
// the auth and query providers around whatever is being tested.
vi.mock("@/hooks/useClientFeatureFlags", () => {
  const flags = {
    stripe: true,
    email: true,
    csvImport: true,
    csvExport: true,
    reports: true,
    printing: true,
  };
  return { useClientFeatureFlags: vi.fn(() => flags) };
});
