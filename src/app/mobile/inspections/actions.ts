"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";

/** Save or submit an inspection from the phone (field_save_inspection: the
 *  inspector assigned only; the database checks every rule and works out
 *  the result; a Fail makes the corrective job). */
export async function saveInspection(id: string, patch: Record<string, unknown>, complete: boolean): Promise<ActionState & { result?: string | null }> {
  const { ctx, supabase } = await requireMember();
  if (!isId(id) || typeof patch !== "object" || patch === null) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("field_save_inspection", { p_org: ctx.brand.id, p_inspection: id, p_patch: patch as never, p_complete: complete });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  let result: string | null = null;
  if (complete) {
    const r = await supabase.from("inspections").select("result").eq("id", id).maybeSingle();
    result = r.data?.result ?? null;
  }
  refresh();
  return {
    ...ok(
      !complete
        ? `${data ?? "Inspection"} saved. Submit it when every checkpoint is done.`
        : result === "fail"
          ? `${data ?? "Inspection"} submitted: FAIL. A corrective job was made for what failed.`
          : `${data ?? "Inspection"} submitted: ${result === "pass" ? "PASS" : "Not applicable"}.`,
    ),
    result,
  };
}
