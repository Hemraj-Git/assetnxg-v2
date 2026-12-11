import "server-only";

import { todayIso } from "@/lib/dates";
import type { createClient } from "@/lib/supabase/server";
import { loadAssignees, type Assignee } from "../work-orders/data";
import { loadNotScheduled, type NotScheduled } from "../work-orders/schedule-data";
import { loadInspectionRefs, loadInspections, type InspectionRefs, type InspectionRow } from "./data";

/** Everything the Inspections list needs; the browser filters, sorts and
 *  pages it. */
export type InspectionList = { rows: InspectionRow[]; refs: InspectionRefs; people: Assignee[]; today: string; notScheduled: NotScheduled[] };

export async function loadInspectionList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, timeZone: string): Promise<InspectionList> {
  const today = todayIso(timeZone);
  const [refs, people, notScheduled] = await Promise.all([
    loadInspectionRefs(supabase, orgId),
    loadAssignees(supabase, orgId),
    loadNotScheduled(supabase, orgId, today, { kind: "inspection" }),
  ]);
  const rows = await loadInspections(supabase, orgId, people);
  return { rows, refs, people, today, notScheduled };
}
