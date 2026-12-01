import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireReports } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { moduleEnabled } from "@/lib/modules";
import { ITEM_TYPE_LABEL } from "@/lib/procurement";
import { canOpenReport, filterQuery, findReport, parseFilters } from "@/lib/reports";
import { loadAssignees } from "../../work-orders/data";
import { loadReport } from "../load";
import { ReportFilters, ReportTable, type PlaceOption } from "../report-parts";

export async function generateMetadata({ params }: PageProps<"/admin/reports/[report]">): Promise<Metadata> {
  const { report } = await params;
  return { title: findReport(report)?.title ?? "Report" };
}

// One report: filters in the address, a sortable table with totals and a
// note, Refresh, Print / PDF (the page prints without the app around it) and
// Export CSV with the same filters.
export default async function ReportPage({ params, searchParams }: PageProps<"/admin/reports/[report]">) {
  const [{ report }, query] = await Promise.all([params, searchParams]);
  const { ctx, supabase, access } = await requireReports();
  const def = findReport(report);
  if (!def || !moduleEnabled(def.module, ctx.modules) || !canOpenReport(def, access)) notFound();

  const today = todayIso(ctx.timeZone);
  const filters = parseFilters(query, today);
  const org = ctx.brand.id;

  const [result, placeRows, people, departmentRows] = await Promise.all([
    loadReport(def.key, { supabase, orgId: org, timeZone: ctx.timeZone, filters }),
    def.filters.includes("place")
      ? Promise.all([
          supabase.from("campuses").select("id, name").eq("organization_id", org),
          supabase.from("buildings").select("id, name, campus_id").eq("organization_id", org),
          supabase.from("rooms").select("id, name, building_id").eq("organization_id", org),
        ])
      : null,
    def.filters.includes("person") ? loadAssignees(supabase, org) : Promise.resolve([]),
    def.filters.includes("department") ? supabase.from("departments").select("id, name").eq("organization_id", org).order("name") : Promise.resolve({ data: [] }),
  ]);

  const places: PlaceOption[] = [];
  if (placeRows) {
    const [c, b, r] = placeRows;
    const byName = <T extends { name: string }>(x: T, y: T) => x.name.localeCompare(y.name, "en", { sensitivity: "base", numeric: true });
    for (const campus of [...(c.data ?? [])].sort(byName)) {
      places.push({ value: `campus:${campus.id}`, label: campus.name, depth: 0 });
      for (const building of (b.data ?? []).filter((x) => x.campus_id === campus.id).sort(byName)) {
        places.push({ value: `building:${building.id}`, label: building.name, depth: 1 });
        for (const room of (r.data ?? []).filter((x) => x.building_id === building.id).sort(byName)) {
          places.push({ value: `room:${room.id}`, label: room.name, depth: 2 });
        }
      }
    }
  }

  const departments = departmentRows.data ?? [];
  const qs = filterQuery(filters, def);
  const scope = [
    def.filters.includes("dates") ? `${def.dateLabel ?? "Dates"} ${formatDate(filters.from)} to ${formatDate(filters.to)}` : null,
    filters.place ? places.find((p) => p.value === filters.place)?.label : null,
    filters.asset ? `asset “${filters.asset}”` : null,
    filters.person ? people.find((p) => p.id === filters.person)?.name : null,
    def.filters.includes("department") && filters.department ? departments.find((d) => d.id === filters.department)?.name : null,
    def.filters.includes("type") && filters.type ? `${ITEM_TYPE_LABEL[filters.type].toLowerCase()}s only` : null,
  ].filter(Boolean);

  return (
    <PageBody>
      <Link href="/admin/reports" className="flex w-fit items-center gap-1 text-small text-text-2 hover:text-text print:hidden">
        <ChevronLeft aria-hidden className="size-3.5" /> Reports
      </Link>
      <PageHeader
        title={def.title}
        description={`${ctx.brand.name} · ${scope.length ? scope.join(" · ") : "all records"} · made ${formatDate(today)}`}
      />
      <ReportFilters
        filters={def.filters}
        values={filters}
        dateLabel={def.dateLabel}
        places={places}
        people={people.map((p) => ({ id: p.id, name: p.name }))}
        departments={departments}
      />
      <ReportTable result={result} timeZone={ctx.timeZone} csvHref={`/admin/reports/${def.key}/csv${qs ? `?${qs}` : ""}`} />
    </PageBody>
  );
}
