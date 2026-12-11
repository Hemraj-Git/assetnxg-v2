import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skel } from "@/components/shell/page-skeleton";
import { GroupBars, KpiTile, StageBar } from "@/components/charts/figures";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Panel } from "@/components/ui/panel";
import { requireProcurementStaff } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { currencySymbol, formatAmount } from "@/lib/money";
import { monthFigures, monthStart, pipeline, waitingTiles } from "@/lib/procurement-dashboard";
import { byDepartment } from "@/lib/procurement-analytics";
import { loadProcurementAnalytics } from "@/lib/procurement-analytics-server";
import { loadProcurementDashboard } from "@/lib/procurement-dashboard-server";
import { formatCount } from "@/lib/table-params";
import { LatestSteps, StaffOverview } from "./staff-overview";
import { WaitingTiles } from "./waiting-tiles";

export const metadata: Metadata = { title: "Procurement home" };

// The procurement dashboard (owner, 27-11-2026), where everyone in the flow
// starts on the desk: what is waiting for them by role, the open requisitions
// by stage, this month's figures and the latest steps. Other staff (owner,
// 02-12-2026) see their own requests and what waits for them, without the
// organisation's figures. What anyone sees is what RLS lets them see.
export default async function ProcurementDashboardPage() {
  const { ctx, supabase, access } = await requireProcurementStaff();
  const today = todayIso(ctx.timeZone);
  const [{ input, events }, org] = await Promise.all([
    loadProcurementDashboard(supabase, ctx.brand.id, ctx.user.id, ctx.roles, today),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const currency = currencySymbol(org.data?.currency ?? "INR");
  if (!access.procurement && !access.admin) return <StaffOverview input={input} events={events} currency={currency} timeZone={ctx.timeZone} />;
  // The financial year so far (from 1 April), by department (owner, 28-11-2026).
  const fyStart = Number(today.slice(5, 7)) >= 4 ? `${today.slice(0, 4)}-04-01` : `${Number(today.slice(0, 4)) - 1}-04-01`;
  // Started now, shown in its own Suspense below: the rest of the page
  // doesn't wait for the year's figures.
  const analytics = loadProcurementAnalytics(supabase, ctx.brand.id, ctx.timeZone, fyStart, today);
  const tiles = waitingTiles(input);
  const stages = pipeline(input.requisitions);
  const open = stages.reduce((s, p) => s + p.value, 0);
  const month = monthFigures(input, monthStart(today), today, ctx.timeZone);
  const waiting = tiles.reduce((s, t) => s + t.count, 0);

  return (
    <PageBody>
      <PageHeader
        title="Home"
        description={waiting ? `${formatCount(waiting)} waiting for you` : "Nothing is waiting for you"}
        actions={
          <>
            <Link href="/admin/procurement/waiting" className="text-small">
              Waiting for me, as a list
            </Link>
            <Link href="/admin/procurement/new" className="inline-flex h-9 items-center rounded-sm bg-primary px-3.5 text-[13.5px] font-medium text-on-primary hover:bg-primary-hover">
              + New purchase request
            </Link>
          </>
        }
      />

      {tiles.length > 0 && (
        <section aria-label="Waiting for you" className="flex flex-col gap-3">
          <h2 className="text-card-title">Waiting for you</h2>
          <WaitingTiles tiles={tiles} currency={currency} />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={`Requisitions in progress (${formatCount(open)})`}>
          {open ? (
            <StageBar parts={stages} label="Requisitions in progress by stage" />
          ) : (
            <p className="text-small text-text-3">None in progress.</p>
          )}
        </Panel>
        <Panel title="This month">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-4">
              <span className="text-small text-text-2">Sent to vendors</span>
              <span className="text-kpi font-semibold tabular-nums">
                {currency} {formatAmount(month.ordered)}
              </span>
            </div>
            <KpiTile label="Requests completed" value={month.completed} />
            <div className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-4">
              <span className="text-small text-text-2">Average days, request to completed</span>
              <span className="text-kpi font-semibold tabular-nums">{month.avgDays === null ? "—" : month.avgDays}</span>
              <span className="text-caption text-text-3">Last 90 days</span>
            </div>
            <KpiTile label="Urgent requests open" value={month.urgentOpen} />
          </div>
        </Panel>
      </div>

      <Panel
        title={`Ordered since ${formatDate(fyStart)}, by department`}
        action={
          access.reports ? (
            <Link href="/admin/reports/procurement-departments" className="text-small">
              Report
            </Link>
          ) : undefined
        }
      >
        <Suspense fallback={<Skel className="h-32 w-full" />}>
          <DepartmentBars analytics={analytics} currency={currency} />
        </Suspense>
      </Panel>

      <LatestSteps events={events} timeZone={ctx.timeZone} />
    </PageBody>
  );
}

/** The year's orders by department, once the figures arrive. */
async function DepartmentBars({ analytics, currency }: { analytics: ReturnType<typeof loadProcurementAnalytics>; currency: string }) {
  const { requisitions, lines } = await analytics;
  const departments = byDepartment(requisitions, lines).filter((d) => d.total > 0);
  if (departments.length === 0) return <p className="text-small text-text-3">Nothing sent to vendors yet this financial year.</p>;
  return (
    <GroupBars
      label="Department"
      parts={["Assets", "Consumables", "Services"]}
      rows={departments.map((d) => ({ key: d.department, label: d.department, values: [d.asset, d.consumable, d.service] }))}
      format={(n) => `${currency} ${formatAmount(n)}`}
    />
  );
}
