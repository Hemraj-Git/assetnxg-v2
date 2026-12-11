import "server-only";

import { readSlaHours, type SlaHours } from "@/lib/service-requests";
import type { createClient } from "@/lib/supabase/server";
import { loadAssignees, type Assignee } from "../work-orders/data";
import { loadRequestRefs, loadRequests, type RequestRefs, type RequestRow } from "./data";

/** Everything the Service requests list needs; the browser filters, sorts
 *  and pages it. */
export type RequestList = { rows: RequestRow[]; refs: RequestRefs; people: Assignee[]; sla: SlaHours };

export async function loadRequestList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string): Promise<RequestList> {
  const [refs, people, org] = await Promise.all([
    loadRequestRefs(supabase, orgId),
    loadAssignees(supabase, orgId),
    supabase.from("organizations").select("sla_hours").eq("id", orgId).maybeSingle(),
  ]);
  const rows = await loadRequests(supabase, orgId, refs);
  return { rows, refs, people, sla: readSlaHours(org.data?.sla_hours) };
}
