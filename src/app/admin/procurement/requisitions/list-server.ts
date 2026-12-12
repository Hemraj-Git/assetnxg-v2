import "server-only";

import type { getOrgContext } from "@/lib/auth";
import { currencySymbol } from "@/lib/money";
import { nextStep } from "@/lib/next-step";
import { loadRequisitions } from "@/lib/requisitions-server";
import type { createClient } from "@/lib/supabase/server";
import type { ListedRow } from "./requisitions-view";

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;

/** Every requisition this person may see (RLS), each with its next step for
 *  them, and the client's currency sign. */
export type RequisitionList = { rows: ListedRow[]; currency: string };

export async function loadRequisitionList(supabase: Awaited<ReturnType<typeof createClient>>, ctx: OkContext): Promise<RequisitionList> {
  const [loaded, org, settings] = await Promise.all([
    loadRequisitions(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle(),
    supabase.from("procurement_settings").select("min_quotes").eq("organization_id", ctx.brand.id).maybeSingle(),
  ]);
  const who = { me: ctx.user.id, roles: ctx.roles, minQuotes: settings.data?.min_quotes ?? 2 };
  return { rows: loaded.map((r) => ({ ...r, next: nextStep(r, who) })), currency: currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN") };
}
