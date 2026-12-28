/*
 * Author: madhusudhan
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
/**
 * Supabase client for Struct.
 *
 * Configured via Vite env vars (see .env.example at the repo root):
 *   VITE_SUPABASE_URL      — e.g. https://abcdefgh.supabase.co
 *   VITE_SUPABASE_ANON_KEY — the anon/public key from the same project
 *
 * When either var is missing the app runs fully local (every call in
 * auth.ts / cloudSync.ts / byok.ts degrades to local-only behaviour) so a
 * dev build without a Supabase project keeps working.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { invoke, isNativeRuntime } from "../native";

/** Project URL, e.g. https://abcdefgh.supabase.co (empty when unconfigured). */
export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
/** The public anon key belonging to `supabaseUrl` (empty when unconfigured). */
export const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

export const isSupabaseConfigured = supabaseUrl.length > 0 && supabaseAnonKey.length > 0;

/**
 * Fetch impl for supabase-js.
 *
 * Electron's Chromium network stack handles TLS itself, so plain
 * `window.fetch` is correct everywhere. The wrapper stays so the client keeps
 * a single place to add retries without touching call sites.
 */
async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return window.fetch(input, init);
}

/**
 * Fixed storage key (independent of the project ref / build env), and the
 * legacy supabase-js default key (`sb-<ref>-auth-token`) used to migrate
 * sessions saved by older builds out of localStorage.
 */
const AUTH_STORAGE_KEY = "struct-auth-session";
const LEGACY_STORAGE_KEY = (() => {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  } catch {
    return "sb-auth-token";
  }
})();

/**
 * Auth storage adapter backed by ONE file in the Electron main process
 * (`<userData>/auth-session.json`, shared by every window and build).
 *
 * Why not plain localStorage: localStorage is per-origin. Every Vite dev
 * port (5173/5174/5175…), the preview server, and the packaged `file://`
 * build are DIFFERENT origins with separate storage — so the same user got
 * "logged out" on every new dev server and again in .deb/mac/win builds.
 * The main-process file is origin-independent, so a login anywhere (any
 * port, dev or packaged) is the same login everywhere. In a plain browser
 * (no Electron bridge) it degrades to localStorage.
 */
const memStore = new Map<string, string | null>();
let storeLoaded = false;
let storeLoadPromise: Promise<void> | null = null;

function persistToMain(key: string, value: string | null): void {
  // Persist EVERY auth key (session + PKCE code verifier + …): OAuth may
  // start in one build/origin and complete in another, and without the
  // verifier in the shared store the exchange fails with
  // "code verifier missing" and the user stays signed out.
  if (!isNativeRuntime()) return;
  void invoke("auth_session_set", { key, value }).catch(() => undefined);
}

async function ensureStoreLoaded(): Promise<void> {
  if (storeLoaded) return;
  storeLoadPromise ??= (async () => {
    try {
      if (isNativeRuntime()) {
        const shared = await invoke<Record<string, string> | string | null>("auth_session_get");
        if (typeof shared === "string" && shared) {
          memStore.set(AUTH_STORAGE_KEY, shared);
        } else if (shared && typeof shared === "object") {
          for (const [k, v] of Object.entries(shared)) {
            if (typeof v === "string") memStore.set(k, v);
          }
        }
      }
    } catch {
      /* browser preview / IPC unavailable — localStorage fallback below */
    }
    // Legacy migration: adopt a session saved under the old sb-<ref> key.
    if (!memStore.has(AUTH_STORAGE_KEY)) {
      try {
        const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacy) {
          memStore.set(AUTH_STORAGE_KEY, legacy);
          persistToMain(AUTH_STORAGE_KEY, legacy);
        }
      } catch {
        /* storage unavailable */
      }
    }
    storeLoaded = true;
  })();
  await storeLoadPromise;
}

const authStorage = {
  async getItem(key: string): Promise<string | null> {
    await ensureStoreLoaded();
    if (memStore.has(key)) return memStore.get(key) ?? null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    memStore.set(key, value);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* quota/private mode — the main-process copy is authoritative */
    }
    persistToMain(key, value);
  },
  async removeItem(key: string): Promise<void> {
    memStore.set(key, null);
    try {
      window.localStorage.removeItem(key);
      if (key === AUTH_STORAGE_KEY) window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    persistToMain(key, null);
  },
};

/** Secondary windows (the ?window=desktop viewer) must not auto-refresh:
 *  two clients racing the same refresh token invalidates it server-side and
 *  supabase-js then deletes the session everywhere ("logged out on restart"). */
const isSecondaryWindow = (() => {
  try {
    return new URLSearchParams(window.location.search).get("window") === "desktop";
  } catch {
    return false;
  }
})();

let client: SupabaseClient | null = null;
if (isSupabaseConfigured) {
  client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: !isSecondaryWindow,
      detectSessionInUrl: false, // deep-link/token handling is done manually
      storage: authStorage,
      storageKey: AUTH_STORAGE_KEY,
    },
    global: {
      // Single fetch path for Auth/PostgREST/Functions calls (resilientFetch),
      // so future retry/timeout behaviour applies everywhere at once.
      fetch: resilientFetch as typeof fetch,
    },
  });
}

/** The shared Supabase client, or `null` when env vars are not configured. */
export function supabase(): SupabaseClient | null {
  return client;
}