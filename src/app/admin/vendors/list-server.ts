import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { loadVendors } from "./data";

/** Every vendor and the categories to filter by; the browser filters, sorts and pages. */
export type VendorList = Awaited<ReturnType<typeof loadVendors>>;

export function loadVendorList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, timeZone: string): Promise<VendorList> {
  return loadVendors(supabase, orgId, timeZone);
}
