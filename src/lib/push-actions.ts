"use server";

import { requireMember } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, ok, type ActionState } from "@/lib/form-actions";

// Pop-up alerts on this device (Web Push, 03 §12). The database checks the
// push service and the keys; each person removes only their own devices.

export async function registerPush(endpoint: string, p256dh: string, auth: string, userAgent: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string") return fail(TRY_AGAIN);
  const { error } = await supabase.rpc("register_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: typeof userAgent === "string" ? userAgent.slice(0, 300) : undefined,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return ok("Alerts are on for this device.");
}

export async function unregisterPush(endpoint: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  if (typeof endpoint !== "string") return fail(TRY_AGAIN);
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return ok("Alerts are off for this device.");
}
