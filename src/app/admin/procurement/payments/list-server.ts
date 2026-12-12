import "server-only";

import { todayIso } from "@/lib/dates";
import { currencySymbol } from "@/lib/money";
import { loadPartsToRequest, loadPayments, type PartToRequest, type PaymentRow } from "@/lib/payments-server";
import type { createClient } from "@/lib/supabase/server";

export type PaymentList = { rows: PaymentRow[]; due: PartToRequest[]; currency: string; today: string };

export async function loadPaymentList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, timeZone: string): Promise<PaymentList> {
  const today = todayIso(timeZone);
  const [rows, due, org] = await Promise.all([
    loadPayments(supabase, orgId),
    loadPartsToRequest(supabase, orgId, today),
    supabase.from("organizations").select("currency, locale").eq("id", orgId).maybeSingle(),
  ]);
  return { rows, due, currency: currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN"), today };
}
