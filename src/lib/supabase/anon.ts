import "server-only";

import { createClient as createPlainClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabasePublishableKey, supabaseUrl } from "./env";

/**
 * A Supabase client with no session: it acts as `anon`, so it reaches only
 * what the database grants to everyone (e.g. org_lookup, which the sign-in
 * page needs). It reads no cookies, so it can run inside a `'use cache'`
 * function. Never use it for a member's data.
 */
export function createAnonClient() {
  return createPlainClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(25_000) }) },
  });
}
