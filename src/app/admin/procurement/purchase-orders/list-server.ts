import "server-only";

import { currencySymbol } from "@/lib/money";
import { loadPurchaseOrders, type PoRow } from "@/lib/purchase-orders-server";
import type { createClient } from "@/lib/supabase/server";

export type PoList = { rows: PoRow[]; currency: string };

export async function loadPoList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string): Promise<PoList> {
  const [rows, org] = await Promise.all([loadPurchaseOrders(supabase, orgId), supabase.from("organizations").select("currency, locale").eq("id", orgId).maybeSingle()]);
  return { rows, currency: currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN") };
}
