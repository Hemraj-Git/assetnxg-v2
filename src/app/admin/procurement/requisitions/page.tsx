import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireRequisitionsDesk } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { loadRequisition, loadRequisitions } from "@/lib/requisitions-server";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { RequisitionsView } from "./requisitions-view";
import {
  REQUISITIONS_TABLE,
  inRequisitionView,
  parseRequisitionView,
  requisitionSearchText,
  requisitionSortValue,
  requisitionViewCounts,
} from "./requisitions-table";

export const metadata: Metadata = { title: "Requisitions" };

// Requisitions (owner's workflow, 24-11-2026): what departments need, and
// the approvals and selections waiting for me. For the procurement roles on the desk (owner,
// 19-11-2026) and Admins (21-11-2026); RLS shows each person only what they may see.
export default async function RequisitionsPage({ searchParams }: PageProps<"/admin/procurement/requisitions">) {
  const { ctx, supabase, access } = await requireRequisitionsDesk();
  const query = await searchParams;
  const handlesQuotations = ctx.roles.includes("procurement_executive") || ctx.roles.includes("procurement_manager");
  const isPm = ctx.roles.includes("procurement_manager");
  const [all, org, vendors, rooms] = await Promise.all([
    loadRequisitions(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
    handlesQuotations ? supabase.from("vendors").select("id, name").eq("organization_id", ctx.brand.id).order("name") : Promise.resolve({ data: [] }),
    // Where a service is done (the requisition form).
    supabase.from("rooms").select("id, name, code").eq("organization_id", ctx.brand.id).order("name").limit(3000),
  ]);
  const me = ctx.user.id;
  const view = parseRequisitionView(query.view);
  const filtered = all.filter((r) => inRequisitionView(r, view, me));
  const fns = { searchText: requisitionSearchText, sortValue: requisitionSortValue };
  let params = parseTableParams(query, REQUISITIONS_TABLE);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  // An alert can open one that isn't in this view: it still opens.
  const open = wanted ? await loadRequisition(supabase, ctx.brand.id, wanted) : null;
  const counts = requisitionViewCounts(all, me);

  return (
    <PageBody>
      <PageHeader
        title="Requisitions"
        description={
          counts.waiting
            ? `${formatCount(counts.waiting)} waiting for your decision · ${formatCount(counts.open)} in progress`
            : `${formatCount(counts.open)} in progress · ${formatCount(all.length)} in all`
        }
      />
      <RequisitionsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={counts}
        open={open}
        me={me}
        currency={currencySymbol(org.data?.currency ?? "INR")}
        timeZone={ctx.timeZone}
        vendors={vendors.data ?? []}
        handlesQuotations={handlesQuotations}
        isPm={isPm}
        poDesk={access.procurement}
        now={new Date().toISOString()}
        rooms={(rooms.data ?? []).map((r) => ({ id: r.id, label: `${r.name} (${r.code})` }))}
      />
    </PageBody>
  );
}
