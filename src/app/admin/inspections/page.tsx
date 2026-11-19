import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdminModule } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { complianceText } from "@/lib/inspections";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { loadAssignees } from "../work-orders/data";
import { NotScheduledBanner } from "../work-orders/not-scheduled-banner";
import { loadNotScheduled } from "../work-orders/schedule-data";
import { loadInspectionRefs, loadInspections } from "./data";
import {
  INSPECTIONS_TABLE,
  inInspectionView,
  inspectionSearchText,
  inspectionSortValue,
  inspectionViewCounts,
  parseInspectionView,
} from "./inspections-table";
import { InspectionsView } from "./inspections-view";

export const metadata: Metadata = { title: "Inspections" };

// Inspections (02 "Inspections"; Inspections module): assign an inspector
// with instructions, conduct from the desk, the report, compliance (passed ÷
// completed), "Not scheduled" as for Preventive.
export default async function InspectionsPage({ searchParams }: PageProps<"/admin/inspections">) {
  const { ctx, supabase } = await requireAdminModule("inspections");
  const today = todayIso(ctx.timeZone);
  const [refs, people, notScheduled] = await Promise.all([
    loadInspectionRefs(supabase, ctx.brand.id),
    loadAssignees(supabase, ctx.brand.id),
    loadNotScheduled(supabase, ctx.brand.id, today, { kind: "inspection" }),
  ]);
  const all = await loadInspections(supabase, ctx.brand.id, people);

  const query = await searchParams;
  const view = parseInspectionView(query);
  let params = parseTableParams(query, INSPECTIONS_TABLE);
  const filtered = all.filter((i) => inInspectionView(i, view, today));
  const fns = { searchText: inspectionSearchText, sortValue: inspectionSortValue };
  const wanted = typeof query.open === "string" ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (i) => i.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = inspectionViewCounts(all, today);
  const openId = wanted && result.rows.some((i) => i.id === wanted) ? wanted : null;
  const compliance = complianceText(all.filter((i) => i.status === "completed").map((i) => i.result));

  return (
    <PageBody>
      <PageHeader
        title="Inspections"
        description={
          counts.all === 0
            ? "Statutory and quality checks, Pass or Fail per checkpoint. A failed inspection makes a corrective job."
            : `${formatCount(counts.open)} open${counts.overdue ? `, ${formatCount(counts.overdue)} overdue` : ""} · compliance ${compliance}`
        }
      />
      {notScheduled.length > 0 && <NotScheduledBanner groups={notScheduled} today={today} />}
      <InspectionsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={counts}
        compliance={compliance}
        refs={refs}
        people={people}
        today={today}
        timeZone={ctx.timeZone}
        openId={openId}
        create={query.create === "1"}
      />
    </PageBody>
  );
}
