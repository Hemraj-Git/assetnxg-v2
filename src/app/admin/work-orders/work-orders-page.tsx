import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { moduleEnabled } from "@/lib/modules";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { WORK_KIND_LABEL, kindsFor, type WorkKind } from "@/lib/work-orders";
import { loadRepairs, loadVendors, type RepairRow } from "../outside-repairs/data";
import { loadAssignees, loadJobSources, loadWorkOrders, loadWorkRefs } from "./data";
import { NotScheduledBanner } from "./not-scheduled-banner";
import { loadNotScheduled } from "./schedule-data";
import { WORK_ORDERS_TABLE, applyWorkFilters, parseWorkFilters, viewCounts, workSearchText, workSortValue } from "./work-orders-table";
import { WorkOrdersView } from "./work-orders-view";

type Search = Promise<Record<string, string | string[] | undefined>>;

// Work orders hub (kind = null) and the Preventive / Corrective /
// Housekeeping views of the same table (02 "Work orders"). Only kinds whose
// module is on are shown; the database hides the rest anyway.
export async function WorkOrdersPage({ kind, searchParams }: { kind: WorkKind | null; searchParams: Search }) {
  const { ctx, supabase } = await requireAdmin();
  const kinds = kindsFor(ctx.modules);
  if (kinds.length === 0 || (kind && !kinds.includes(kind))) notFound();

  const today = todayIso(ctx.timeZone);
  // Started now, side by side: none of these needs the jobs list. "Not
  // scheduled" (03 §2) belongs on the Preventive page; outside repairs show
  // what each job on the page has sent out.
  const withRepairs = kind !== "housekeeping" && moduleEnabled("outside_repairs", ctx.modules);
  const notScheduledP = kind === "preventive" ? loadNotScheduled(supabase, ctx.brand.id, today) : Promise.resolve([]);
  const repairsP = withRepairs ? Promise.all([loadRepairs(supabase, ctx.brand.id), loadVendors(supabase, ctx.brand.id)]) : Promise.resolve(null);
  // Mark them handled now; they are awaited below (a failure still fails the page).
  notScheduledP.catch(() => {});
  repairsP.catch(() => {});

  const [refs, people] = await Promise.all([loadWorkRefs(supabase, ctx.brand.id), loadAssignees(supabase, ctx.brand.id)]);
  const all = await loadWorkOrders(supabase, ctx.brand.id, refs, people, kind ? { kind } : {});

  const query = await searchParams;
  const filters = parseWorkFilters(query, new Set(people.map((p) => p.id)));
  let params = parseTableParams(query, WORK_ORDERS_TABLE);
  const filtered = applyWorkFilters(all, filters, today);
  const fns = { searchText: workSearchText, sortValue: workSortValue };
  // ?open=<id> (a notification or a request) lands on the page that holds it.
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (w) => w.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = viewCounts(all, today);
  const openId = wanted && result.rows.some((w) => w.id === wanted) ? wanted : null;
  const [notScheduled, sources, repairLists] = await Promise.all([notScheduledP, loadJobSources(supabase, ctx.brand.id, result.rows), repairsP]);
  let repairs: { byJob: Record<string, RepairRow[]>; vendors: { id: string; code: string; name: string }[] } | null = null;
  if (repairLists) {
    const [list, vendors] = repairLists;
    const onPage = new Set(result.rows.map((w) => w.id));
    const byJob: Record<string, RepairRow[]> = {};
    for (const r of list) if (onPage.has(r.jobId)) (byJob[r.jobId] ??= []).push(r);
    repairs = { byJob, vendors };
  }

  const title = kind ? `${WORK_KIND_LABEL[kind]} work` : "Work orders";
  return (
    <PageBody>
      <PageHeader
        title={title}
        description={
          counts.all === 0
            ? kind === "housekeeping"
              ? "Cleaning jobs for rooms, with the fixed room checklist."
              : "Jobs for your technicians: breakdowns, planned maintenance and cleaning."
            : `${formatCount(counts.open)} open${counts.overdue ? `, ${formatCount(counts.overdue)} overdue` : ""}${counts.unassigned ? `, ${formatCount(counts.unassigned)} pending assignment` : ""}`
        }
      />
      {notScheduled.length > 0 && <NotScheduledBanner groups={notScheduled} today={today} />}
      <WorkOrdersView
        kind={kind}
        kinds={kinds}
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        filters={filters}
        counts={counts}
        refs={refs}
        people={people}
        today={today}
        timeZone={ctx.timeZone}
        openId={openId}
        create={query.create === "1"}
        repairs={repairs}
        sources={sources}
      />
    </PageBody>
  );
}
