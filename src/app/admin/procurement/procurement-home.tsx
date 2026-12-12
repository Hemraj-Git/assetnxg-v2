"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { GroupBars, KpiTile, StageBar } from "@/components/charts/figures";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { PageSkeleton, Skel } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { Panel } from "@/components/ui/panel";
import { formatDate } from "@/lib/dates";
import { byDepartment } from "@/lib/procurement-analytics";
import { monthFigures, monthStart, pipeline, waitingTiles } from "@/lib/procurement-dashboard";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { formatCount } from "@/lib/table-params";
import type { ProcurementAnalyticsData, ProcurementHomeData } from "./home-server";
import { LatestSteps, StaffOverview } from "./staff-overview";
import { WaitingTiles } from "./waiting-tiles";

const homeQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "procurement-home"), queryFn: ({ signal }) => getJson<ProcurementHomeData>("/api/q/procurement-home", signal) });
const analyticsQuery = (orgId: string) =>
  queryOptions({
    queryKey: qk.list(orgId, "procurement-analytics"),
    queryFn: ({ signal }) => getJson<ProcurementAnalyticsData>("/api/q/procurement-analytics", signal),
    // The year's figures move slowly: kept for five minutes.
    staleTime: 5 * 60_000,
  });

/**
 * The procurement dashboard (owner, 27-11-2026), kept in the browser
 * (TanStack Query): what is waiting by role, the open requisitions by stage,
 * this month's figures and the latest steps. Other staff (owner, 02-12-2026)
 * see their own requests and what waits for them. The year's figures by
 * department are their own query, so nothing waits for them.
 */
export function ProcurementHome({
  orgId,
  timeZone,
  figures,
  reports,
  renderedAt,
}: {
  orgId: string;
  timeZone: string;
  /** The procurement roles and Admins see the organisation's figures. */
  figures: boolean;
  reports: boolean;
  renderedAt: number;
}) {
  const { amount } = useMoney();
  const { data, error, refetch } = useListData(homeQuery(orgId), renderedAt);
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { input, events, currency, today } = data;
  if (!figures) return <StaffOverview input={input} events={events} currency={currency} timeZone={timeZone} />;
  const tiles = waitingTiles(input);
  const stages = pipeline(input.requisitions);
  const open = stages.reduce((s, p) => s + p.value, 0);
  const month = monthFigures(input, monthStart(today), today, timeZone);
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
          {open ? <StageBar parts={stages} label="Requisitions in progress by stage" /> : <p className="text-small text-text-3">None in progress.</p>}
        </Panel>
        <Panel title="This month">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-4">
              <span className="text-small text-text-2">Sent to vendors</span>
              <span className="text-kpi font-semibold tabular-nums">
                {currency} {amount(month.ordered)}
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

      <DepartmentPanel orgId={orgId} currency={currency} reports={reports} />

      <LatestSteps events={events} timeZone={timeZone} />
    </PageBody>
  );
}

/** The year's orders by department: its own query, shown when it arrives. */
function DepartmentPanel({ orgId, currency, reports }: { orgId: string; currency: string; reports: boolean }) {
  const { amount } = useMoney();
  const { data } = useQuery(analyticsQuery(orgId));
  const departments = data ? byDepartment(data.requisitions, data.lines).filter((d) => d.total > 0) : [];
  return (
    <Panel
      title={data ? `Ordered since ${formatDate(data.from)}, by department` : "Ordered this financial year, by department"}
      action={
        reports ? (
          <Link href="/admin/reports/procurement-departments" className="text-small">
            Report
          </Link>
        ) : undefined
      }
    >
      {!data ? (
        <Skel className="h-32 w-full" />
      ) : departments.length === 0 ? (
        <p className="text-small text-text-3">Nothing sent to vendors yet this financial year.</p>
      ) : (
        <GroupBars
          label="Department"
          parts={["Assets", "Consumables", "Services"]}
          rows={departments.map((d) => ({ key: d.department, label: d.department, values: [d.asset, d.consumable, d.service] }))}
          format={(n) => `${currency} ${amount(n)}`}
        />
      )}
    </Panel>
  );
}
