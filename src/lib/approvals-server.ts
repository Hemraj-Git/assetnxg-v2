import "server-only";

import { cache } from "react";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type PendingApproval = Database["public"]["Functions"]["my_pending_approvals"]["Returns"][number];

/**
 * The approval steps the signed-in person can decide now in this client
 * (requisitions, purchase orders, payments). The menu badge and the
 * procurement lists all need it, so it is asked once per request (React
 * cache) instead of once by each of them.
 */
export const myPendingApprovals = cache(async (orgId: string): Promise<PendingApproval[]> => {
  const supabase = await createClient({ orgId });
  const { data, error } = await supabase.rpc("my_pending_approvals", { p_org: orgId });
  if (error) throw new Error(`Could not load your approvals: ${error.message}`);
  return data ?? [];
});

/** Approval id by record id, for one kind of record. */
export async function myApprovalsFor(orgId: string, entityTable: string): Promise<Map<string, string>> {
  const all = await myPendingApprovals(orgId);
  return new Map(all.filter((a) => a.entity_table === entityTable).map((a) => [a.entity_id, a.approval_id]));
}
