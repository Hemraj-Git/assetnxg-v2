import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { reminderDays } from "@/lib/contracts";
import { moduleEnabled } from "@/lib/modules";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { ContractsView, type ContractReminders } from "./contracts-view";
import {
  CONTRACTS_TABLE,
  applyContractFilters,
  contractSearchText,
  contractSortValue,
  parseContractFilters,
} from "./contracts-table";
import { loadContractRefs, loadContracts } from "./data";
import { loadContractOptions, loadDocuments } from "../documents/data";

export const metadata: Metadata = { title: "Warranty & AMC" };

// Warranty and AMC contracts covering assets (owner, 18-11-2026; 06 §A).
// Recording is core; reminders come with the Warranty & AMC module: the
// days they go out, and when each contract was last reminded.
export default async function ContractsPage({ searchParams }: PageProps<"/admin/contracts">) {
  const { ctx, supabase } = await requireAdmin();
  const refs = await loadContractRefs(supabase, ctx.brand.id);
  const [all, contractOptions] = await Promise.all([
    loadContracts(supabase, ctx.brand.id, ctx.timeZone, refs),
    loadContractOptions(supabase, ctx.brand.id, refs.vendors),
  ]);
  const [documents, reminders] = await Promise.all([
    loadDocuments(supabase, ctx.brand.id, { assets: refs.assets, contracts: contractOptions }),
    moduleEnabled("warranty_amc", ctx.modules) ? loadReminders(supabase, ctx.brand.id) : Promise.resolve(null),
  ]);

  const query = await searchParams;
  const filters = parseContractFilters(query);
  let params = parseTableParams(query, CONTRACTS_TABLE);
  const filtered = applyContractFilters(all, filters);
  const fns = { searchText: contractSearchText, sortValue: contractSortValue };
  // From an alert (?open=): the page holding that contract, drawer open.
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const openId = wanted && result.rows.some((r) => r.id === wanted) ? wanted : null;
  const attention = all.filter((c) => c.state === "ends_soon" || c.state === "ended").length;

  return (
    <PageBody>
      <PageHeader
        title="Warranty & AMC"
        description={
          all.length === 0
            ? "Warranties and maintenance contracts, each covering one asset or many."
            : `${formatCount(all.length)} ${all.length === 1 ? "contract" : "contracts"}${
                attention ? `, ${attention} ending or ended without a renewal` : ""
              }`
        }
      />
      <ContractsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={all.length}
        attention={attention}
        filters={filters}
        refs={refs}
        documents={documents}
        timeZone={ctx.timeZone}
        openId={openId}
        reminders={reminders}
      />
    </PageBody>
  );
}

/** The reminder days and the last reminder sent for each contract. */
async function loadReminders(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"], orgId: string): Promise<ContractReminders> {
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
