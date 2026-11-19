"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { checkInPurpose } from "@/lib/field-scan";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";

// Check in and out of a room from the phone (03 §9: only through the
// database functions, with a purpose; one room at a time).

export async function checkIn(roomId: string, choice: string, details: string): Promise<ActionState> {
  const { ctx, supabase } = await requireMember();
  if (!isId(roomId)) return fail(TRY_AGAIN);
  const { purpose, problem } = checkInPurpose(choice, details);
  if (!purpose) return fail(problem ?? "Choose why you are here.");
  const { data, error } = await supabase.rpc("room_check_in", { p_org: ctx.brand.id, p_room: roomId, p_purpose: purpose });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`Checked in (${data}).`);
}

export async function checkOutOf(roomId: string | null): Promise<ActionState> {
  const { ctx, supabase } = await requireMember();
  if (roomId !== null && !isId(roomId)) return fail(TRY_AGAIN);
  const { error } = await supabase.rpc("room_check_out", { p_org: ctx.brand.id, p_room: roomId ?? undefined });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok("Checked out.");
}
