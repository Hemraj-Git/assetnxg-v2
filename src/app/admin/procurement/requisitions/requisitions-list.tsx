import "server-only";

import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import type { requireProcurementStaff } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { nextStep } from "@/lib/next-step";
import { currencySymbol } from "@/lib/money";
import { loadRequisition, loadRequisitions } from "@/lib/requisitions-server";
import { applyTableParams, pageContaining, parseTableParams } from "@/lib/table-params";
import { RequisitionsView, type ListedRow } from "./requisitions-view";
import {
  REQUISITIONS_TABLE,
  WAITING_TABLE,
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
  describe: (counts: Record<RequisitionView, number>, all: readonly ListedRow[], shown: number) => string;
  /** One list, without tabs: which rows, and what to say when there are none. */
  only?: {
    keep: (r: ListedRow) => boolean;
    empty: string;
    /** "What to do" instead of "Now with". */
    waiting?: boolean;
  };
  above?: ReactNode;
}) {
  const { ctx, supabase, access } = member;
  const handlesQuotations = ctx.roles.includes("procurement_executive") || ctx.roles.includes("procurement_manager");
  const [loaded, org, vendors, settings] = await Promise.all([
    loadRequisitions(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
    handlesQuotations ? supabase.from("vendors").select("id, name").eq("organization_id", ctx.brand.id).order("name") : Promise.resolve({ data: [] }),
    supabase.from("procurement_settings").select("min_quotes").eq("organization_id", ctx.brand.id).maybeSingle(),
  ]);
  const me = ctx.user.id;
  const who = { me, roles: ctx.roles, minQuotes: settings.data?.min_quotes ?? 2 };
  const all: ListedRow[] = loaded.map((r) => ({ ...r, next: nextStep(r, who) }));
  // Other staff start on their own; the procurement roles on what waits for them.
  const defaultView: RequisitionView = access.procurement || access.admin ? "waiting" : "mine";
  const view = parseRequisitionView(query.view, defaultView);
  const filtered = only ? all.filter(only.keep) : all.filter((r) => inRequisitionView(r, view, me));
  const fns = { searchText: requisitionSearchText, sortValue: requisitionSortValue };
  const waiting = only ? Boolean(only.waiting) : view === "waiting";
  let params = parseTableParams(query, waiting ? WAITING_TABLE : REQUISITIONS_TABLE);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  // Each purchase has its own page now (owner, 10-12-2026): older links with ?open= go there.
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  if (query.create === "1") redirect("/admin/procurement/new");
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
        waiting={waiting}
        open={open}
        openNext={open ? nextStep(open, who) : null}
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
