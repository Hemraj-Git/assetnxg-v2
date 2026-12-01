import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { GroupBars, KpiTile, StageBar } from "@/components/charts/figures";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Panel } from "@/components/ui/panel";
import { requireRequisitionsDesk } from "@/lib/auth";
import { formatDate, formatTime, todayIso } from "@/lib/dates";
import { currencySymbol, formatAmount } from "@/lib/money";
import { monthFigures, monthStart, pipeline, waitingTiles } from "@/lib/procurement-dashboard";
import { byDepartment } from "@/lib/procurement-analytics";
import { loadProcurementAnalytics } from "@/lib/procurement-analytics-server";
import { loadProcurementDashboard } from "@/lib/procurement-dashboard-server";
import { formatCount } from "@/lib/table-params";
import { cn } from "cn";

export const metadata: Metadata = { title: "Procurement" };

// The procurement dashboard (owner, 27-11-2026), where everyone in the flow
// starts on the desk: what is waiting for them by role, the open requisitions
// by stage, this month's figures and the latest steps. What they see is
// what RLS lets them see.
export default async function ProcurementDashboardPage() {
  const { ctx, supabase, access } = await requireRequisitionsDesk();
  const today = todayIso(ctx.timeZone);
  const [{ input, events }, org] = await Promise.all([
    loadProcurementDashboard(supabase, ctx.brand.id, ctx.user.id, ctx.roles, today),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const currency = currencySymbol(org.data?.currency ?? "INR");
  // The financial year so far (from 1 April), by department (owner, 28-11-2026).
  const fyStart = Number(today.slice(5, 7)) >= 4 ? `${today.slice(0, 4)}-04-01` : `${Number(today.slice(0, 4)) - 1}-04-01`;
  const analytics = await loadProcurementAnalytics(supabase, ctx.brand.id, ctx.timeZone, fyStart, today);
  const departments = byDepartment(analytics.requisitions, analytics.lines).filter((d) => d.total > 0);
  const tiles = waitingTiles(input);
  const stages = pipeline(input.requisitions);
  const open = stages.reduce((s, p) => s + p.value, 0);
  const month = monthFigures(input, monthStart(today), today, ctx.timeZone);
  const waiting = tiles.reduce((s, t) => s + t.count, 0);

  return (
    <PageBody>
      <PageHeader title="Procurement" description={waiting ? `${formatCount(waiting)} waiting for you` : "Nothing is waiting for you"} />

      {tiles.length > 0 && (
        <section aria-label="Waiting for you" className="flex flex-col gap-3">
          <h2 className="text-card-title">Waiting for you</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {tiles.map((t) => (
              <li key={t.key}>
                <Link
                  href={t.href}
                  className={cn(
                    "group flex h-full flex-col gap-1.5 rounded-md border bg-surface p-4 no-underline hover:bg-sunken",
                    t.count ? "border-primary/40" : "border-border",
                  )}
                >
                  <span className="text-small text-text-2">{t.label}</span>
                  <span className="flex items-end justify-between gap-2">
                    <span className={cn("text-kpi font-semibold tabular-nums", t.count ? "text-text" : "text-text-3")}>{formatCount(t.count)}</span>
                    <ArrowRight aria-hidden className="mb-1.5 size-4 text-text-3 group-hover:text-text" />
                  </span>
                  {t.amount ? (
                    <span className="text-caption text-text-2 tabular-nums">
                      {currency} {formatAmount(t.amount)}
                    </span>
                  ) : null}
                  {t.hint ? <span className="text-caption text-text-3">{t.hint}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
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
        {departments.length === 0 ? (
          <p className="text-small text-text-3">Nothing sent to vendors yet this financial year.</p>
        ) : (
          <GroupBars
            label="Department"
            parts={["Assets", "Consumables", "Services"]}
            rows={departments.map((d) => ({ key: d.department, label: d.department, values: [d.asset, d.consumable, d.service] }))}
            format={(n) => `${currency} ${formatAmount(n)}`}
          />
        )}
      </Panel>

      <Panel title="Latest steps" action={<History aria-hidden className="size-4 text-text-3" />}>
        {events.length === 0 ? (
          <p className="text-small text-text-3">Nothing recorded yet.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-border">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-cell first:pt-0 last:pb-0">
                <Link href={`/admin/procurement/requisitions?view=all&open=${e.requisitionId}`} className="id">
                  {e.requisitionCode || "—"}
                </Link>
                <span className="min-w-0 flex-1 text-text">{e.summary}</span>
                <span className="text-xs text-text-3 tabular-nums">
                  {formatDate(e.at, ctx.timeZone)} {formatTime(e.at, ctx.timeZone)}
                  {e.actorName ? ` · ${e.actorName}` : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </PageBody>
  );
}
