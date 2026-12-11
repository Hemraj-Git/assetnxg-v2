import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Open work per tab, for the badges on the bottom bar and the side menu. */
export async function openWorkCounts(supabase: Supabase, orgId: string, userId: string) {
  const [jobs, insp] = await Promise.all([
    supabase.from("work_orders").select("kind").eq("organization_id", orgId).eq("assigned_to", userId).in("status", ["scheduled", "in_progress"]),
    supabase.from("inspections").select("id").eq("organization_id", orgId).eq("assigned_to", userId).in("status", ["scheduled", "in_progress"]),
  ]);
  const list = jobs.data ?? [];
  return {
    Tasks: list.filter((j) => j.kind !== "housekeeping").length,
    Cleaning: list.filter((j) => j.kind === "housekeeping").length,
    Inspections: (insp.data ?? []).length,
  };
}

/** openWorkCounts once per request: the bottom bar and the desktop side menu
 *  both show it. */
export const myOpenWorkCounts = cache(async (orgId: string, userId: string) => {
  return openWorkCounts(await createClient({ orgId }), orgId, userId);
});
