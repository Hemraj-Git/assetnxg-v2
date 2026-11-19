import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { FORM_KINDS, readSlaHours, requestModule } from "@/lib/service-requests";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { loadAssignees } from "../work-orders/data";
import { loadRequestRefs, loadRequests } from "./data";
import { REQUESTS_TABLE, inRequestView, parseRequestView, requestSearchText, requestSortValue, requestViewCounts } from "./requests-table";
import { RequestsView } from "./requests-view";

export const metadata: Metadata = { title: "Service requests" };

// Service requests (02 "Service requests (desk)"): views, SLA wording, raise
// from the desk, turn into a job, close without a job, SLA hours. No
// Escalated status (owner, 18-11-2026).
export default async function ServiceRequestsPage({ searchParams }: PageProps<"/admin/service-requests">) {
  const { ctx, supabase } = await requireAdmin();
  const kinds = FORM_KINDS.filter((k) => ctx.modules.includes(requestModule(k)));
  if (kinds.length === 0) notFound();

  const [refs, people, org] = await Promise.all([
    loadRequestRefs(supabase, ctx.brand.id),
    loadAssignees(supabase, ctx.brand.id),
    supabase.from("organizations").select("sla_hours").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const all = await loadRequests(supabase, ctx.brand.id, refs);
  // A server "now" for the SLA wording; the page refreshes it each minute.
  const now = new Date();

  const query = await searchParams;
  const view = parseRequestView(query);
  let params = parseTableParams(query, REQUESTS_TABLE);
  const filtered = all.filter((r) => inRequestView(r, view, now));
  const fns = { searchText: requestSearchText, sortValue: requestSortValue };
  // ?open=<id> (a notification) lands on the page that holds it.
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = requestViewCounts(all, now);
  const openId = wanted && result.rows.some((r) => r.id === wanted) ? wanted : null;

  return (
    <PageBody>
      <PageHeader
        title="Service requests"
        description={
          counts.all === 0
            ? "Problems people report, from a QR scan, the field app or the desk."
            : `${formatCount(counts.active)} open${counts.no_job ? `, ${formatCount(counts.no_job)} waiting for a job` : ""}${
                counts.overdue ? `, ${formatCount(counts.overdue)} past SLA` : ""
              }`
        }
      />
      <RequestsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={counts}
        kinds={[...kinds]}
        refs={refs}
        people={people}
        sla={readSlaHours(org.data?.sla_hours)}
        openId={openId}
        create={query.create === "1"}
        timeZone={ctx.timeZone}
        nowIso={now.toISOString()}
      />
    </PageBody>
  );
}
