import "server-only";

import type { getOrgContext } from "@/lib/auth";
import { reminderDays } from "@/lib/contracts";
import { moduleEnabled } from "@/lib/modules";
import type { createClient } from "@/lib/supabase/server";
import { loadContractOptions, loadDocuments, type DocumentRow } from "../documents/data";
import type { ContractRefs } from "./contract-dialog";
import type { ContractRow } from "./contracts-table";
import type { ContractReminders } from "./contracts-view";
import { loadContractRefs, loadContracts } from "./data";

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;
type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Everything the Warranty & AMC list needs; the browser filters, sorts and pages. */
export type ContractList = { rows: ContractRow[]; refs: ContractRefs; documents: DocumentRow[]; reminders: ContractReminders | null };

export async function loadContractList(supabase: Supabase, ctx: OkContext): Promise<ContractList> {
  const orgId = ctx.brand.id;
  const refs = await loadContractRefs(supabase, orgId);
  const [rows, contractOptions] = await Promise.all([loadContracts(supabase, orgId, ctx.timeZone, refs), loadContractOptions(supabase, orgId, refs.vendors)]);
  const [documents, reminders] = await Promise.all([
    loadDocuments(supabase, orgId, { assets: refs.assets, contracts: contractOptions }),
    moduleEnabled("warranty_amc", ctx.modules) ? loadReminders(supabase, orgId) : Promise.resolve(null),
  ]);
  return { rows, refs, documents, reminders };
}

/** The reminder days and the last reminder sent for each contract. */
async function loadReminders(supabase: Supabase, orgId: string): Promise<ContractReminders> {
  const [org, log] = await Promise.all([
    supabase.from("organizations").select("settings").eq("id", orgId).maybeSingle(),
    supabase.from("contract_reminders").select("contract_id, days_before, sent_at").eq("organization_id", orgId).order("sent_at", { ascending: false }),
  ]);
  const failed = org.error ?? log.error;
  if (failed) throw new Error(`Could not load the reminders: ${failed.message}`);
  const last: ContractReminders["last"] = {};
  for (const r of log.data ?? []) last[r.contract_id] ??= { daysBefore: r.days_before, sentAt: r.sent_at };
  return { days: reminderDays(org.data?.settings), last };
}
