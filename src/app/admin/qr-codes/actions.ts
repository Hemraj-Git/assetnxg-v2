"use server";

import { requireAdmin } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { MAX_PRINT, type QrKind } from "@/lib/qr";

/** Record that these labels were printed (the "last printed" date). */
export async function markPrinted(kind: QrKind, ids: string[]): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if ((kind !== "room" && kind !== "asset") || !Array.isArray(ids) || ids.length === 0 || ids.length > MAX_PRINT || !ids.every(isId)) {
    return fail(TRY_AGAIN);
  }
  const { data, error } = await supabase.rpc("mark_qr_printed", { p_org: ctx.brand.id, p_kind: kind, p_ids: ids });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  return ok(`${data} ${data === 1 ? "label" : "labels"} marked as printed today.`);
}
