import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | null = null;

/**
 * Service-role client. The ONLY way this app touches the database.
 * Tables have RLS forced on with no policies, so the browser can never read them directly.
 */
export function db(): SupabaseClient {
  if (client) return client;
  const e = env();
  client = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  return client;
}

/** Postgres bytea literal for PostgREST filters and inserts. */
export const bytea = (buf: Buffer) => `\\x${buf.toString("hex")}`;

type DbError = { message: string; code?: string };

/**
 * Throw on a Supabase error so route handlers map it to a 500 in one place.
 * Typed against the success branch, so `.single()` gives Row and `.maybeSingle()` gives Row | null.
 */
export function must<T>(res: { data: T; error: null } | { data: null; error: DbError }): T {
  if (res.error) {
    const err = new Error(`db: ${res.error.message}`) as Error & { code?: string };
    err.code = res.error.code;
    throw err;
  }
  return res.data as T;
}
