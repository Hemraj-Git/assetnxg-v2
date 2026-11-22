import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

// The ONLY use of the secret key in the app: account operations Supabase
// Auth allows only with it (owner, 22-11-2026): creating a person's account
// with a temporary password, and giving a person who hasn't set their own
// password yet a new temporary one. It deliberately exposes no database
// client, so it can never be used to read or write client data (that always
// goes through the signed-in user's session and RLS).
//
// Callers must check the person is allowed to add people (requireAdmin or
// requirePlatformAdmin) BEFORE calling.

function authAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set (server env only).");
  return createClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth.admin;
}

export type AccountResult = { ok: true; userId: string } | { ok: false; reason: "exists" | "failed"; message: string };

/** A new account that can sign in at once with `password` (a temporary one).
 *  `profile` fills the name and phone (private.handle_new_user reads them;
 *  roles are never taken from it). */
export async function createWithPassword(
  email: string,
  password: string,
  profile?: { full_name?: string; phone?: string },
): Promise<AccountResult> {
  const { data, error } = await authAdmin().createUser({ email, password, email_confirm: true, user_metadata: profile });
  if (!error && data.user) return { ok: true, userId: data.user.id };
  if (error && (error.code === "email_exists" || /already.*registered/i.test(error.message))) {
    return { ok: false, reason: "exists", message: error.message };
  }
  return { ok: false, reason: "failed", message: error?.message ?? "No user returned" };
}

/** Give a person who hasn't set their own password a new temporary one. */
export async function setTemporaryPassword(userId: string, password: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await authAdmin().updateUserById(userId, { password, email_confirm: true });
  return error ? { ok: false, message: error.message } : { ok: true };
}
