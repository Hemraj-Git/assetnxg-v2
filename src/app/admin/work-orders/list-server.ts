import "server-only";

import { todayIso } from "@/lib/dates";
import { moduleEnabled, type AppModule } from "@/lib/modules";
import type { createClient } from "@/lib/supabase/server";
import type { WorkKind } from "@/lib/work-orders";
import { loadRepairs, loadVendors, type RepairRow, type Vendor } from "../outside-repairs/data";
import { loadAssignees, loadJobSources, loadWorkOrders, loadWorkRefs, type Assignee, type JobSource, type WorkRefs } from "./data";
import { loadNotScheduled, type NotScheduled } from "./schedule-data";
import type { WorkOrderRow } from "./data";

/** Everything a work orders list needs (one kind, or all for the hub);
 *  the browser filters, sorts and pages it. */
export type WorkList = {
  rows: WorkOrderRow[];
  refs: WorkRefs;
  people: Assignee[];
  today: string;
  /** "Not scheduled" (03 §2), on the Preventive list only. */
  notScheduled: NotScheduled[];
  /** The request or inspection each job came from. */
  sources: Record<string, JobSource>;
  /** Outside repairs module: what each job sent out. */
  repairs: { byJob: Record<string, RepairRow[]>; vendors: Vendor[] } | null;
};

export async function loadWorkList(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  modules: readonly AppModule[],
  timeZone: string,
  kind: WorkKind | null,
): Promise<WorkList> {
  const today = todayIso(timeZone);
  const withRepairs = kind !== "housekeeping" && moduleEnabled("outside_repairs", modules);
  // Side by side: none of these needs the jobs list.
  const [refs, people, notScheduled, repairLists] = await Promise.all([
    loadWorkRefs(supabase, orgId),
    loadAssignees(supabase, orgId),
    kind === "preventive" ? loadNotScheduled(supabase, orgId, today) : Promise.resolve([]),
    withRepairs ? Promise.all([loadRepairs(supabase, orgId), loadVendors(supabase, orgId)]) : Promise.resolve(null),
  ]);
  const rows = await loadWorkOrders(supabase, orgId, refs, people, kind ? { kind } : {});
  const sources = await loadJobSources(supabase, orgId, rows);
  let repairs: WorkList["repairs"] = null;
  if (repairLists) {
    const [list, vendors] = repairLists;
    const ids = new Set(rows.map((w) => w.id));
    const byJob: Record<string, RepairRow[]> = {};
    for (const r of list) if (ids.has(r.jobId)) (byJob[r.jobId] ??= []).push(r);
    repairs = { byJob, vendors };
  }
  return { rows, refs, people, today, notScheduled, sources, repairs };
}
