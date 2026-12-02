import "server-only";

import type { ReactNode } from "react";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import type { requireProcurementStaff } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { loadRequisition, loadRequisitions, type RequisitionRow } from "@/lib/requisitions-server";
import { applyTableParams, pageContaining, parseTableParams } from "@/lib/table-params";
import { RequisitionsView } from "./requisitions-view";
import {
  REQUISITIONS_TABLE,
  inRequisitionView,
  parseRequisitionView,
  requisitionSearchText,
  requisitionSortValue,
  requisitionViewCounts,
  type RequisitionView,
} from "./requisitions-table";

type Member = Awaited<ReturnType<typeof requireProcurementStaff>>;
type Query = Record<string, string | string[] | undefined>;

/** The list of requisitions and the one opened from it, for three pages:
 *  Requisitions (with its tabs), Waiting for me, and My department (one list
 *  each). RLS decides which requisitions there are at all. */
export async function RequisitionsList({
  member,
  query,
  title,
  describe,
  only,
  above,
}: {
  member: Member;
  query: Query;
  title: string;
  describe: (counts: Record<RequisitionView, number>, all: readonly RequisitionRow[], shown: number) => string;
  /** One list, without tabs: which rows, and what to say when there are none. */
  only?: { keep: (r: RequisitionRow) => boolean; empty: string };
  above?: ReactNode;
}) {
  const { ctx, supabase, access } = member;
  const handlesQuotations = ctx.roles.includes("procurement_executive") || ctx.roles.includes("procurement_manager");
  const [all, org, vendors] = await Promise.all([
    loadRequisitions(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
    handlesQuotations ? supabase.from("vendors").select("id, name").eq("organization_id", ctx.brand.id).order("name") : Promise.resolve({ data: [] }),
  ]);
  const me = ctx.user.id;
  // Other staff start on their own; the procurement roles on what waits for them.
  const defaultView: RequisitionView = access.procurement || access.admin ? "waiting" : "mine";
  const view = parseRequisitionView(query.view, defaultView);
  const filtered = only ? all.filter(only.keep) : all.filter((r) => inRequisitionView(r, view, me));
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
      <PageHeader title={title} description={describe(counts, all, filtered.length)} />
      {above}
      <RequisitionsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        fixed={only ? { empty: only.empty } : undefined}
        defaultView={defaultView}
        counts={counts}
        open={open}
        create={query.create === "1"}
        me={me}
        currency={currencySymbol(org.data?.currency ?? "INR")}
        timeZone={ctx.timeZone}
        vendors={vendors.data ?? []}
        handlesQuotations={handlesQuotations}
        isPm={ctx.roles.includes("procurement_manager")}
        poDesk={access.procurement}
        now={new Date().toISOString()}
      />
    </PageBody>
  );
}
