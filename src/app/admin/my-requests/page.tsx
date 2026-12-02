import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { isAdmin, requireModule } from "@/lib/auth";
import { formatDate, formatTime } from "@/lib/dates";
import { evidenceSrc } from "@/lib/evidence";
import { requestSteps } from "@/lib/field-requests";
import { isId } from "@/lib/form-actions";
import { canUseDesk, deskAccess } from "@/lib/procurement";
import { slaBreached, slaText } from "@/lib/service-requests";
import { formatCount } from "@/lib/table-params";
import { MyRequestsView, type MyRequest, type MyRequestDetail } from "./my-requests-view";

export const metadata: Metadata = { title: "Service requests" };

// Service requests on the desktop for staff (owner, 02-12-2026): report a
// problem and follow the ones I raised, as on the phone. Admins have the full
// list. The database shows a person their own and those of their jobs; here
// only the ones they raised.
export default async function MyRequestsPage({ searchParams }: PageProps<"/admin/my-requests">) {
  const { ctx, supabase } = await requireModule(["maintenance", "housekeeping"]);
  if (isAdmin(ctx.roles)) redirect("/admin/service-requests");
  if (!canUseDesk(deskAccess(ctx.roles, ctx.modules))) notFound();
  const query = await searchParams;
  const kinds = (["maintenance", "housekeeping"] as const).filter((m) => ctx.modules.includes(m));
  const { data, error } = await supabase
    .from("service_requests")
    .select("id, code, title, description, kind, priority, status, due_at, created_at, resolved_at, closed_at, close_reason, room_id, asset_id, work_order_id, photo_paths")
    .eq("organization_id", ctx.brand.id)
    .eq("requested_by", ctx.user.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load your requests: ${error.message}`);
  const list = data ?? [];
  const roomIds = [...new Set(list.map((r) => r.room_id))];
  const { data: rooms } = roomIds.length ? await supabase.from("rooms").select("id, name, code").in("id", roomIds) : { data: [] };
  const roomName = new Map((rooms ?? []).map((r) => [r.id, `${r.name} (${r.code})`]));
  const now = new Date();
  const when = (ts: string) => `${formatDate(ts, ctx.timeZone)} ${formatTime(ts, ctx.timeZone)}`;

  const rows: MyRequest[] = list.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    place: roomName.get(r.room_id) ?? "—",
    status: r.status,
    priority: r.priority,
    raised: formatDate(r.created_at, ctx.timeZone),
    sla: slaText(r.due_at, r.status, now) || null,
    late: slaBreached(r.due_at, r.status, now),
  }));

  const wanted = typeof query.open === "string" && isId(query.open) ? list.find((r) => r.id === query.open) : undefined;
  let open: MyRequestDetail | null = null;
  if (wanted) {
    const [asset, job] = await Promise.all([
      wanted.asset_id ? supabase.rpc("field_place", { p_org: ctx.brand.id, p_kind: "asset", p_ref: wanted.asset_id }) : Promise.resolve({ data: null }),
      wanted.work_order_id ? supabase.from("work_orders").select("code").eq("id", wanted.work_order_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const thing = asset.data as { name: string; code: string } | null;
    open = {
      ...rows.find((r) => r.id === wanted.id)!,
      kind: wanted.kind,
      description: wanted.description,
      raisedAt: when(wanted.created_at),
      equipment: thing ? `${thing.name} (${thing.code})` : null,
      photos: wanted.photo_paths.map((p) => evidenceSrc(p)).filter((p): p is string => Boolean(p)),
      steps: requestSteps({ status: wanted.status, hasJob: Boolean(wanted.work_order_id), jobCode: job.data?.code ?? null, closeReason: wanted.close_reason }).map((s) => ({
        ...s,
        detail:
          s.title === "Raised"
            ? when(wanted.created_at)
            : s.title === "Resolved" && wanted.resolved_at
              ? when(wanted.resolved_at)
              : s.title === "Closed" && wanted.closed_at
                ? [s.detail, when(wanted.closed_at)].filter(Boolean).join(" · ")
                : s.detail,
      })),
    };
  }
  const active = list.filter((r) => r.status !== "resolved" && r.status !== "closed").length;

  return (
    <PageBody>
      <PageHeader title="Service requests" description={list.length ? `${formatCount(active)} open · ${formatCount(list.length)} raised by you` : "Report a problem in a room or with equipment, and follow it here."} />
      <MyRequestsView rows={rows} open={open} create={query.create === "1"} kinds={[...kinds]} />
    </PageBody>
  );
}
