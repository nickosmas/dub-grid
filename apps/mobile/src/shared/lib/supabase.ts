import { createClient, type Session } from "@supabase/supabase-js";
import { getMobileEnvConfig } from "./env";
import { clearSignInFromEarlierInstall } from "./install-marker";
import { secureStoreAdapter } from "./session";
import { getAuthStorageKey } from "./stored-session";

let supabaseClient: ReturnType<typeof createClient> | null = null;

export type { Session };

export function getSupabaseClient() {
  if (supabaseClient) {
    return supabaseClient;
  }

  const env = getMobileEnvConfig();
  supabaseClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: getAuthStorageKey(env.supabaseUrl),
      storage: {
        ...secureStoreAdapter,
        getItem: async (key) => {
          await clearSignInFromEarlierInstall();
          return secureStoreAdapter.getItem(key);
        },
      },
    },
  });

  return supabaseClient;
}

export function createEphemeralSupabaseClient() {
  const env = getMobileEnvConfig();
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

const SEEDED_SESSION_KEY = "dubgrid-seeded-session";

/**
 * A throwaway client already holding `session`, kept in memory only. Unlike
 * `setSession`, it asks the auth server nothing until it's used: the user
 * needs only its id, which the token names.
 */
export function createSeededSupabaseClient(session: {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  expires_in: number;
  token_type: string;
  user: { id: string };
}) {
  const env = getMobileEnvConfig();
  const store = new Map([[SEEDED_SESSION_KEY, JSON.stringify(session)]]);
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: SEEDED_SESSION_KEY,
      storage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => {
          store.set(key, value);
        },
        removeItem: (key) => {
          store.delete(key);
        },
      },
    },
  });
}
