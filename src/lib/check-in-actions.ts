"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, ok, type ActionState } from "@/lib/form-actions";

// Check out from the header bar (05 gap 3). Check-in itself is the QR scan
// in the field app; both go through the database functions only (03 §9).

export async function checkOutMe(): Promise<ActionState> {
  const { ctx, supabase } = await requireMember();
  const { error } = await supabase.rpc("room_check_out", { p_org: ctx.brand.id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok("Checked out.");
}
