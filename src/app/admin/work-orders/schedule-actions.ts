"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";

// PM schedules (Admins, Maintenance). The database refuses a first date
// before today or more than 2 years ahead, skips retired assets and
// checklists already running, and makes the first job.

export type StartResult = ActionState & { lines: { code: string; result: string }[] };

/** Start one checklist on many assets, all from the same first date. */
export async function startSchedules(templateId: string, assetIds: string[], firstDue: string): Promise<StartResult> {
  const { ctx, supabase } = await requireAdmin();
  const none = { lines: [] };
  // The database checks the checklist's own module (PM: Maintenance; inspection: Inspections).
  if (!ctx.modules.includes("maintenance") && !ctx.modules.includes("inspections")) return { ...fail(TRY_AGAIN), ...none };
  if (!isId(templateId)) return { ...fail("Choose a checklist."), ...none };
  if (!Array.isArray(assetIds) || assetIds.length === 0) return { ...fail("Tick at least one asset."), ...none };
  if (assetIds.length > 500 || !assetIds.every(isId)) return { ...fail("Start up to 500 assets at a time."), ...none };
  const due = parseDisplayDate(typeof firstDue === "string" ? firstDue : "");
  if (!due) return { ...fail("Enter the first date as DD-MM-YYYY."), ...none };

  const { data, error } = await supabase.rpc("start_schedules", {
    p_org: ctx.brand.id,
    p_template: templateId,
    p_asset_ids: assetIds,
    p_first_due: due,
  });
  if (error) return { ...fail(plainDbError(error, TRY_AGAIN)), ...none };
  const lines = (data ?? []).map((l) => ({ code: l.asset_code, result: l.result }));
  const started = lines.filter((l) => l.result === "Scheduled").length;
  const skipped = lines.length - started;
  refresh();
  return {
    ...ok(`${started} scheduled${skipped ? `, ${skipped} skipped` : ""}. ${started ? "The first ones are waiting to be assigned." : ""}`.trim()),
    lines,
  };
}

/** Stop a schedule: it ends, and its job not yet started is cancelled. */
export async function stopSchedule(scheduleId: string, reason: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(scheduleId)) return fail(TRY_AGAIN);
  const why = typeof reason === "string" ? reason.trim() : "";
  if (!why) return fail("Say why the schedule is stopped.");
  if (why.length > 200) return fail("Keep the reason under 200 characters.");
  const { data, error } = await supabase.rpc("stop_schedule", { p_org: ctx.brand.id, p_schedule: scheduleId, p_reason: why });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data) return fail("This schedule was already stopped. Refresh the page.");
  refresh();
  return ok("Schedule stopped. Its next job was cancelled; work already under way finishes.");
}
