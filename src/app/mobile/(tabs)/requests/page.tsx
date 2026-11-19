import type { Metadata } from "next";
import { Inbox, Plus } from "lucide-react";
import { ButtonLink, EmptyState, RequestRow, RequestStatusPill } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { slaBreached, slaText } from "@/lib/service-requests";
import { requireField } from "../../field-context";

export const metadata: Metadata = { title: "Requests" };

// My requests (v1 field app): what I raised, and for a guest also earlier
// visits with the same email; their progress and deadline.
export default async function RequestsPage() {
  const { ctx, supabase, role } = await requireField({ tab: "Requests", next: "/mobile/requests" });
  let q = supabase
    .from("service_requests")
    .select("id, code, title, status, due_at, created_at, room_id")
    .eq("organization_id", ctx.brand.id)
    .order("created_at", { ascending: false })
    .limit(100);
  // Staff: the ones they raised (not those of the jobs they work on).
  if (role !== "Guest") q = q.eq("requested_by", ctx.user.id);
  const { data } = await q;
  const list = data ?? [];
  const roomIds = [...new Set(list.map((r) => r.room_id))];
  const places = await Promise.all(roomIds.map(async (id) => [id, (await supabase.rpc("field_place", { p_org: ctx.brand.id, p_kind: "room", p_ref: id })).data] as const));
  const room = new Map(places.map(([id, p]) => [id, p && typeof p === "object" ? `${(p as { name: string }).name} · ${(p as { building: string }).building}` : ""]));
  const now = new Date();
  const kinds = (["maintenance", "housekeeping"] as const).filter((m) => ctx.modules.includes(m));

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[26px] leading-tight font-bold">Requests</h1>
          <p className="m-0 text-base text-text-2">{role === "Guest" ? "What you've reported" : "What you've raised"}</p>
        </div>
      </div>
      {kinds.length > 0 ? (
        <ButtonLink href="/mobile/requests/new" icon={Plus}>
          New request
        </ButtonLink>
      ) : null}
      {list.length === 0 ? (
        <EmptyState icon={Inbox} title="No requests yet">
          Report a problem from here, or scan the QR code on a room door or an asset.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="My requests">
          {list.map((r) => (
            <li key={r.id}>
              <RequestRow
                id={r.code}
                status={<RequestStatusPill value={r.status} />}
                title={r.title}
                location={room.get(r.room_id) || undefined}
                sla={
                  slaText(r.due_at, r.status, now)
                    ? { text: slaText(r.due_at, r.status, now), overdue: slaBreached(r.due_at, r.status, now) }
                    : { text: `Raised ${formatDate(r.created_at, ctx.timeZone)}` }
                }
                href={`/mobile/requests/${r.id}`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
