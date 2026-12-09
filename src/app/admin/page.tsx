import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Ban, CircleAlert, CircleCheck, TriangleAlert, Wrench } from "lucide-react";
import { KpiTile, Meter, SegmentedBar } from "@/components/charts/figures";
import type { Series } from "@/components/charts/charts";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Panel } from "@/components/ui/panel";
import { ASSET_STATUS_LABEL } from "@/lib/assets";
import { redirect } from "next/navigation";
import { isAdmin, requireAdmin, requireMember } from "@/lib/auth";
import { KIND_LABEL, coverDaysText } from "@/lib/contracts";
import { PROCUREMENT_HOME } from "@/lib/procurement";
import {
  PERIOD_LABEL,
  assetMix,
  headline,
  jobsRaised,
  needsAttention,
  parsePeriod,
  passRate,
  percentText,
  pmOnTime,
} from "@/lib/dashboard";
import { addDays, daysBetween, formatDate, todayIso } from "@/lib/dates";
import { isActive, slaBreached, slaText } from "@/lib/service-requests";
import { formatCount } from "@/lib/table-params";
import { PENDING_ASSIGNMENT } from "@/lib/work-orders";
import { startWorkspace } from "@/lib/workspace-server";
import { cn } from "cn";
import { loadDashboard } from "./dashboard-data";
import { RoomsInUse, type RoomInUse } from "./rooms-in-use";
import { DashboardFilters, JobsRaisedChart, NewRequestsBanner } from "./dashboard-parts";

export const metadata: Metadata = { title: "Dashboard" };

// Dashboard (02 "Dashboard"; 05 approved: "Needs attention", charts with
// period and campus filters, pass rate, "PM done on time"). Each figure
// shows only when its module is on.
export default async function DashboardPage({ searchParams }: PageProps<"/admin">) {
  // The dashboard is for Admins. Other staff start on their procurement
  // overview, or in Mobile on a phone or tablet (owner, 02-12-2026).
  const member = await requireMember();
  if (!isAdmin(member.ctx.roles)) redirect((await startWorkspace(member.ctx)) === "mobile" ? "/mobile" : PROCUREMENT_HOME);
  const { ctx, supabase } = await requireAdmin();
  const query = await searchParams;
  const today = todayIso(ctx.timeZone);
  const now = new Date();
  const period = parsePeriod(query.period);
  const has = (m: (typeof ctx.modules)[number]) => ctx.modules.includes(m);
  const work = has("maintenance") || has("housekeeping");

  const [data, occupancy] = await Promise.all([
    loadDashboard(supabase, ctx.brand.id, ctx.modules, today, ctx.timeZone, period),
    // Who is checked in where now (owner, 09-12-2026), kept live by RoomsInUse.
    Promise.all([
      supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", ctx.brand.id),
      supabase.from("buildings").select("id, name").eq("organization_id", ctx.brand.id),
      supabase
        .from("room_access_logs")
        .select("room_id, user_name, user_role, checked_in_at")
        .eq("organization_id", ctx.brand.id)
        .is("checked_out_at", null)
        .order("checked_in_at"),
    ]),
  ]);
  const [roomRows, buildingRows, inside] = occupancy;
  const buildingName = new Map((buildingRows.data ?? []).map((b) => [b.id, b.name]));
  const roomsInUse: RoomInUse[] = (roomRows.data ?? [])
    .map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      place: buildingName.get(r.building_id) ?? "",
      people: (inside.data ?? []).filter((l) => l.room_id === r.id).map((l) => ({ name: l.user_name, role: l.user_role, since: l.checked_in_at })),
    }))
    .filter((r) => r.people.length > 0)
    .sort((a, b) => b.people.length - a.people.length || a.name.localeCompare(b.name, "en", { numeric: true }));
  const campus = typeof query.campus === "string" && data.campuses.some((c) => c.id === query.campus) ? query.campus : "";
  const here = <T extends { campusId: string | null }>(rows: T[]) => (campus ? rows.filter((r) => r.campusId === campus) : rows);
  const jobs = here(data.jobs);
  const requests = here(data.requests);
  const inspections = here(data.inspections);
  const assets = here(data.assets);

  const top = headline({ jobs, requests, inspections, repairs: data.repairs, roomsBookedToday: here(data.bookedRooms).length }, today);
  const attention = needsAttention({ jobs, requests, inspections, repairs: data.repairs, contractsEnding: data.contractsEnding }, today, now);
  const waiting = requests.filter((r) => r.status === "open" && !r.hasJob);
  const newest = waiting.reduce((m, r) => (r.createdAt > m ? r.createdAt : m), "");
  const pass = passRate(inspections, period, today, ctx.timeZone);
  const onTime = pmOnTime(jobs, period, today, ctx.timeZone);
  const mix = assetMix(assets);
  const series: Series[] = [
    ...(has("maintenance") ? [{ key: "preventive", label: "Preventive", color: 0 as const }, { key: "corrective", label: "Corrective", color: 1 as const }] : []),
    ...(has("housekeeping") ? [{ key: "housekeeping", label: "Housekeeping", color: 2 as const }] : []),
  ];
  const raised = jobsRaised(jobs, period, today, ctx.timeZone);
  const upcoming = jobs
    .filter((j) => j.kind === "preventive" && (j.status === "scheduled" || j.status === "in_progress") && daysBetween(today, j.dueOn) >= 0 && daysBetween(today, j.dueOn) <= 7)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
    .slice(0, 8);
  const openRequests = requests
    .filter((r) => isActive(r.status))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .slice(0, 8);

  const kpis = [
    work && { label: "Open service requests", value: top.openRequests, href: "/admin/service-requests" },
    has("maintenance") && { label: "PM due by today", value: top.pmDue, href: "/admin/work-orders/preventive" },
    has("inspections") && { label: "Inspections pending", value: top.inspectionsPending, href: "/admin/inspections" },
    has("reservations") && { label: "Rooms booked today", value: top.roomsBookedToday, href: "/admin/reservations" },
    has("outside_repairs") && { label: "Out for repair", value: top.outForRepair, href: "/admin/outside-repairs" },
  ].filter((k): k is { label: string; value: number; href: string } => Boolean(k));

  return (
    <PageBody>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title="Dashboard" description={`Today is ${formatDate(today)} · ${ctx.brand.name}`} />
        <DashboardFilters period={period} campus={campus} campuses={data.campuses} />
      </div>

      {work && waiting.length > 0 && <NewRequestsBanner count={waiting.length} newest={newest} />}

      {kpis.length > 0 && (
        <div className={cn("grid gap-3 sm:grid-cols-2", kpis.length >= 5 ? "xl:grid-cols-5" : kpis.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
          {kpis.map((k) => (
            <Link key={k.label} href={k.href} className="rounded-md no-underline outline-offset-2 hover:[&>div]:border-border-strong">
              <KpiTile label={k.label} value={k.value} />
            </Link>
          ))}
        </div>
      )}

      <section aria-label="Needs attention" className="flex flex-col gap-2">
        <h2 className="text-card-title">Needs attention</h2>
        {attention.length === 0 ? (
          <p className="flex items-center gap-2 text-small text-text-2">
            <CircleCheck aria-hidden className="size-4 text-success" /> Nothing overdue or waiting.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {attention.map((a) => (
              <li key={a.key}>
                <Link
                  href={a.href}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-md border px-3 py-2 text-[13px] no-underline hover:border-border-strong",
                    a.tone === "danger" ? "border-danger/30 bg-danger-tint text-danger-ink" : "border-warning/30 bg-warning-tint text-warning-ink",
                  )}
                >
                  {a.tone === "danger" ? <CircleAlert aria-hidden className="size-4" /> : <TriangleAlert aria-hidden className="size-4" />}
                  <span className="font-semibold tabular-nums">{formatCount(a.count)}</span> {a.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {series.length > 0 && (
            <JobsRaisedChart data={raised} series={series} subtitle={`${PERIOD_LABEL[period]}, by ${period === 365 ? "month" : "week (Mondays)"}`} />
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {work && (
              <Panel title="Open service requests">
                {openRequests.length === 0 ? (
                  <p className="text-small text-text-3">None open.</p>
                ) : (
                  <ul className="flex flex-col">
                    {openRequests.map((r) => (
                      <li key={r.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
                        <Link href={`/admin/service-requests?open=${r.id}`} className="truncate text-cell font-medium">
                          {r.title}
                        </Link>
                        <span className={cn("text-small", slaBreached(r.dueAt, r.status, now) ? "font-medium text-danger-ink" : "text-text-3")}>
                          <span className="id">{r.code}</span> · {slaText(r.dueAt, r.status, now)}
                          {r.hasJob ? "" : " · no job yet"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}
            {has("maintenance") && (
              <Panel title="Preventive maintenance, next 7 days">
                {upcoming.length === 0 ? (
                  <p className="text-small text-text-3">Nothing due in the next 7 days.</p>
                ) : (
                  <ul className="flex flex-col">
                    {upcoming.map((j) => (
                      <li key={j.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
                        <Link href={`/admin/work-orders/preventive?open=${j.id}`} className="truncate text-cell font-medium">
                          {j.assetName ?? j.title}
                        </Link>
                        <span className="text-small text-text-3">
                          <span className="id">{j.code ?? PENDING_ASSIGNMENT}</span> · {j.dueOn === today ? "today" : formatDate(j.dueOn)}
                          {j.assigned ? "" : " · no one assigned"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {(roomRows.data ?? []).length > 0 && (
            <RoomsInUse orgId={ctx.brand.id} rooms={roomsInUse} totalRooms={(roomRows.data ?? []).length} timeZone={ctx.timeZone} />
          )}
          {data.expiring && (
            <Panel title="Expiring soon" action={<Link href="/admin/contracts" className="text-small">All contracts</Link>}>
              {data.expiring.length === 0 ? (
                <p className="text-small text-text-3">No warranty or AMC ends in the next {formatCount(data.expiringWithin)} days.</p>
              ) : (
                <ul className="flex flex-col">
                  {data.expiring.slice(0, 6).map((c) => (
                    <li key={c.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
                      <Link href={`/admin/contracts?open=${c.id}`} className="truncate text-cell font-medium">
                        {KIND_LABEL[c.kind]} · {c.vendorName ?? "the maker"}
                      </Link>
                      <span className={cn("text-small", c.daysLeft <= 7 ? "font-medium text-warning-ink" : "text-text-3")}>
                        <span className="id">{c.code}</span> · {coverDaysText(c.daysLeft < 0 ? "ended" : "ends_soon", c.daysLeft)} · {formatCount(c.assetCount)}{" "}
                        {c.assetCount === 1 ? "asset" : "assets"}
                      </span>
                    </li>
                  ))}
                  {data.expiring.length > 6 && (
                    <li className="pt-2 text-small text-text-3">and {formatCount(data.expiring.length - 6)} more</li>
                  )}
                </ul>
              )}
            </Panel>
          )}
          <Panel title="Assets by status">
            {assets.length === 0 ? (
              <p className="text-small text-text-3">No assets yet.</p>
            ) : (
              <SegmentedBar
                label="Assets by status"
                parts={[
                  { label: ASSET_STATUS_LABEL.operational, value: mix.operational, tone: "success", icon: CircleCheck },
                  { label: ASSET_STATUS_LABEL.under_maintenance, value: mix.under_maintenance, tone: "warning", icon: Wrench },
                  { label: ASSET_STATUS_LABEL.in_storage, value: mix.in_storage, tone: "info", icon: Archive },
                  { label: ASSET_STATUS_LABEL.retired, value: mix.retired, tone: "neutral", icon: Ban },
                ]}
              />
            )}
          </Panel>
          {(has("inspections") || has("maintenance")) && (
            <Panel title={`How it went · ${PERIOD_LABEL[period].toLowerCase()}`}>
              <div className="flex flex-col gap-5">
                {has("inspections") && (
                  <Meter
                    label="Compliance (inspections passed)"
                    done={pass.passed}
                    of={pass.completed}
                    caption={pass.completed ? `${formatCount(pass.passed)} passed of ${formatCount(pass.completed)} completed` : "No inspections completed"}
                  />
                )}
                {has("maintenance") && (
                  <Meter
                    label="Preventive jobs done on time"
                    done={onTime.onTime}
                    of={onTime.completed}
                    caption={
                      onTime.completed
                        ? `${formatCount(onTime.onTime)} of ${formatCount(onTime.completed)} done by their due date (${percentText(onTime.onTime, onTime.completed)})`
                        : "No preventive jobs completed"
                    }
                  />
                )}
              </div>
            </Panel>
          )}
          <p className="text-caption text-text-3">
            Counts are for {campus ? data.campuses.find((c) => c.id === campus)?.name : "all campuses"}; open work is counted whatever its date. Since {formatDate(addDays(today, -(period - 1)))}.
          </p>
        </div>
      </div>
    </PageBody>
  );
}
