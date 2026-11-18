import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, Download, MapPin, Printer, Users, Wrench } from "lucide-react";
import { QrSvg } from "@/components/qr/labels";
import { PageBody } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Facts, Kpi, Panel } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { ASSET_STATUS_LABEL } from "@/lib/assets";
import { requireAdmin } from "@/lib/auth";
import { addDays, dayBoundsUtc, formatDate, formatTime, hourInZone, todayIso } from "@/lib/dates";
import { formatArea } from "@/lib/locations";
import { moduleEnabled } from "@/lib/modules";
import { qrUrl } from "@/lib/qr";
import { shownStatus, slotLabel } from "@/lib/reservations";
import { requestOrigin } from "@/lib/request-origin";
import { ROLE_LABELS } from "@/lib/roles";
import { cn } from "cn";
import { parseDay } from "../../../reservations/reservations-table";

export const metadata: Metadata = { title: "Room" };

const LOG_LIMIT = 500;

// Room page (02 "Room page"): details, who is in now, assets in the room,
// today's bookings, QR placard, and the access log by date with View all
// (05 gap 8).
export default async function RoomPage({ params, searchParams }: PageProps<"/admin/locations/rooms/[ref]">) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  const { ctx, supabase } = await requireAdmin();
  const org = ctx.brand.id;
  const today = todayIso(ctx.timeZone);

  const { data: room } = await supabase
    .from("rooms")
    .select("id, code, name, building_id, room_type_id, floor, area_sqft, is_reservable, status, qr_key, last_printed_at")
    .eq("organization_id", org)
    .eq("code", decodeURIComponent(ref).toUpperCase())
    .maybeSingle();
  if (!room) notFound();

  const all = query.log === "all";
  const logDay = parseDay(query.log, today);
  const bounds = dayBoundsUtc(logDay, ctx.timeZone);
  let logQuery = supabase
    .from("room_access_logs")
    .select("id, code, user_name, user_role, purpose, checked_in_at, checked_out_at, forced, note")
    .eq("organization_id", org)
    .eq("room_id", room.id);
  if (!all) logQuery = logQuery.gte("checked_in_at", bounds.from).lt("checked_in_at", bounds.to);
  const reservations = moduleEnabled("reservations", ctx.modules);

  const [b, t, assets, log, inside, bookings, origin] = await Promise.all([
    supabase.from("buildings").select("name, campus_id").eq("id", room.building_id).maybeSingle(),
    room.room_type_id ? supabase.from("room_types").select("name").eq("id", room.room_type_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("assets").select("code, name, status").eq("organization_id", org).eq("room_id", room.id).order("code").limit(200),
    logQuery.order("checked_in_at", { ascending: false }).limit(LOG_LIMIT),
    supabase
      .from("room_access_logs")
      .select("code, user_name, purpose, checked_in_at")
      .eq("organization_id", org)
      .eq("room_id", room.id)
      .is("checked_out_at", null)
      .order("checked_in_at"),
    reservations
      ? supabase
          .from("reservations")
          .select("id, code, slot_hour, purpose, booked_for, status, booked_on")
          .eq("organization_id", org)
          .eq("room_id", room.id)
          .eq("booked_on", today)
          .neq("status", "cancelled")
          .order("slot_hour")
      : Promise.resolve({ data: [] }),
    requestOrigin(),
  ]);
  const campus = b.data ? await supabase.from("campuses").select("name").eq("id", b.data.campus_id).maybeSingle() : { data: null };
  const hourNow = hourInZone(ctx.timeZone);
  const occupants = inside.data ?? [];
  const entries = log.data ?? [];
  const labelQs = new URLSearchParams({ kind: "room", codes: room.code }).toString();
  const logHref = (v: string | null) => `/admin/locations/rooms/${room.code}${v ? `?log=${v}` : ""}`;

  return (
    <PageBody>
      <div className="flex flex-col gap-1.5">
        <Link href="/admin/locations/rooms" className="flex w-fit items-center gap-1 text-small text-text-2 hover:text-text">
          <ChevronLeft aria-hidden className="size-3.5" /> Rooms
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="id text-[13px] text-text-2">{room.code}</span>
          {room.status === "under_maintenance" ? (
            <StatusChip tone="warning" icon={Wrench}>
              Under maintenance
            </StatusChip>
          ) : occupants.length > 0 ? (
            <StatusChip tone="info" icon={Users}>
              Occupied
            </StatusChip>
          ) : (
            <StatusChip tone="success" icon={CircleCheck}>
              Available
            </StatusChip>
          )}
        </div>
        <h1 className="text-page">{room.name}</h1>
        <p className="flex items-center gap-1 text-small text-text-2">
          <MapPin aria-hidden className="size-3.5 flex-none" />
          {[campus.data?.name, b.data?.name].filter(Boolean).join(" › ")}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="In the room now" value={String(occupants.length)} note={occupants[0] ? occupants.map((o) => o.user_name).join(", ") : "nobody checked in"} />
        <Kpi label="Assets" value={String(assets.data?.length ?? 0)} note="in this room" />
        {reservations && <Kpi label="Booked today" value={String(bookings.data?.length ?? 0)} note={room.is_reservable ? "hour slots" : "this room can't be booked"} />}
        <Kpi label="Check-ins" value={String(entries.length)} note={all ? (entries.length >= LOG_LIMIT ? `latest ${LOG_LIMIT}` : "all time") : `on ${formatDate(logDay)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel
            title={all ? "Access log · all" : `Access log · ${formatDate(logDay)}${logDay === today ? " (today)" : ""}`}
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                {!all && (
                  <>
                    <Link aria-label="Previous day" href={logHref(addDays(logDay, -1))} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      <ChevronLeft aria-hidden />
                    </Link>
                    <Link href={logHref(null)} className={buttonVariants({ variant: logDay === today ? "default" : "secondary", size: "sm" })}>
                      Today
                    </Link>
                    <Link aria-label="Next day" href={logHref(addDays(logDay, 1))} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      <ChevronRight aria-hidden />
                    </Link>
                  </>
                )}
                <Link href={logHref(all ? null : "all")} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  {all ? "By day" : "View all"}
                </Link>
              </div>
            }
          >
            {entries.length === 0 ? (
              <p className="text-small text-text-3">{all ? "Nobody has checked in here yet." : "No check-ins on this day."}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-cell">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-text-3">
                      <th scope="col" className="py-2 pr-3 font-medium">Activity</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Person</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Purpose</th>
                      <th scope="col" className="py-2 pr-3 font-medium">In</th>
                      <th scope="col" className="py-2 font-medium">Out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((e) => (
                      <tr key={e.id} className="border-b border-border align-top last:border-b-0">
                        <td className="py-2 pr-3">
                          <span className="id">{e.code}</span>
                        </td>
                        <td className="py-2 pr-3">
                          <span className="flex flex-col">
                            <span>{e.user_name}</span>
                            {e.user_role && <span className="text-small text-text-3">{ROLE_LABELS[e.user_role]}</span>}
                          </span>
                        </td>
                        <td className="max-w-56 py-2 pr-3 break-words">{e.purpose}</td>
                        <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                          {all && <span className="block text-small text-text-3">{formatDate(e.checked_in_at, ctx.timeZone)}</span>}
                          {formatTime(e.checked_in_at, ctx.timeZone)}
                        </td>
                        <td className="py-2 whitespace-nowrap tabular-nums">
                          {e.checked_out_at ? (
                            <span className="flex flex-col">
                              <span className={cn(e.forced && "text-warning-ink")}>{formatTime(e.checked_out_at, ctx.timeZone)}</span>
                              {e.forced && <span className="text-small text-text-3">automatic</span>}
                            </span>
                          ) : (
                            <span className="font-medium text-primary">Still in</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title={`Assets in this room${assets.data?.length ? ` (${assets.data.length})` : ""}`}>
            {(assets.data ?? []).length === 0 ? (
              <p className="text-small text-text-3">No assets here.</p>
            ) : (
              <ul className="flex flex-col">
                {(assets.data ?? []).map((a) => (
                  <li key={a.code} className="flex items-center justify-between gap-3 border-b border-border py-2 text-cell last:border-b-0">
                    <Link href={`/admin/assets/${a.code}`} className="min-w-0 truncate">
                      <span className="id">{a.code}</span> {a.name}
                    </Link>
                    <span className="flex-none text-small text-text-3">{ASSET_STATUS_LABEL[a.status]}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Room">
            <Facts
              items={[
                { k: "Type", v: t.data?.name ?? "—" },
                { k: "Floor", v: room.floor ?? "—" },
                { k: "Area", v: formatArea(room.area_sqft) || "—" },
                ...(reservations ? [{ k: "Can be booked", v: room.is_reservable ? "Yes" : "No" }] : []),
              ]}
            />
          </Panel>
          {reservations && (
            <Panel
              title="Today's bookings"
              action={
                room.is_reservable ? (
                  <Link href="/admin/reservations" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    Day grid
                  </Link>
                ) : undefined
              }
            >
              {(bookings.data ?? []).length === 0 ? (
                <p className="text-small text-text-3">Nothing booked today.</p>
              ) : (
                <ul className="flex flex-col">
                  {(bookings.data ?? []).map((r) => (
                    <li key={r.id} className="flex items-center gap-3 border-b border-border py-2 text-cell last:border-b-0">
                      <span className="w-[92px] flex-none text-text-2 tabular-nums">{slotLabel(r.slot_hour)}</span>
                      <Link href={`/admin/reservations?open=${r.id}`} className={cn("min-w-0 truncate", shownStatus({ status: r.status, bookedOn: r.booked_on, slotHour: r.slot_hour }, today, hourNow) === "completed" && "text-text-3")}>
                        {r.purpose}
                        {r.booked_for ? ` · ${r.booked_for}` : ""}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          <Panel title="QR placard">
            <div className="flex items-start gap-4">
              <div className="flex-none rounded-sm border border-border bg-white p-1">
                <QrSvg text={qrUrl(origin, room.qr_key)} sizeMm={26} title={`QR code for ${room.code}`} />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <p className="text-small text-text-2">
                  {room.last_printed_at ? `Placard last printed ${formatDate(room.last_printed_at, ctx.timeZone)}.` : "Placard never printed."} Scanning it checks people in and out.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/print/qr?${labelQs}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                    <Printer aria-hidden /> Print placard
                  </Link>
                  <a href={`/print/qr/pdf?${labelQs}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    <Download aria-hidden /> PDF
                  </a>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </PageBody>
  );
}
