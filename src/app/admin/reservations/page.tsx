import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdminModule } from "@/lib/auth";
import { addDays, formatDate, hourInZone, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { shownStatus } from "@/lib/reservations";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { loadDepartments, loadReservations, loadRooms } from "./data";
import {
  RESERVATIONS_TABLE,
  inListView,
  listViewCounts,
  parseDay,
  parseListView,
  reservationSearchText,
  reservationSortValue,
} from "./reservations-table";
import { ReservationsView } from "./reservations-view";

export const metadata: Metadata = { title: "Reservations" };

// Reservations (02 "Reservations"; Reservations module): the day grid
// (rooms × hours) with previous / next day and Today, the list, Book (one or
// many dates and hours, all or none), cancel and delete.
export default async function ReservationsPage({ searchParams }: PageProps<"/admin/reservations">) {
  const { ctx, supabase } = await requireAdminModule("reservations");
  const today = todayIso(ctx.timeZone);
  const hourNow = hourInZone(ctx.timeZone);
  const query = await searchParams;
  const mode = query.mode === "list" ? "list" : "day";

  const [rooms, departments] = await Promise.all([loadRooms(supabase, ctx.brand.id), loadDepartments(supabase, ctx.brand.id)]);

  // ?open=<id> (a link from elsewhere): show that booking's day.
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  let day = parseDay(query.date, today);
  if (wanted && mode === "day") {
    const { data } = await supabase.from("reservations").select("booked_on").eq("id", wanted).eq("organization_id", ctx.brand.id).maybeSingle();
    if (data) day = data.booked_on;
  }

  if (mode === "day") {
    const bookings = await loadReservations(supabase, ctx.brand.id, rooms, { from: day, to: day });
    const live = bookings.filter((r) => r.status !== "cancelled");
    return (
      <PageBody>
        <PageHeader
          title="Reservations"
          description={`${formatDate(day)}${day === today ? " (today)" : ""} · ${formatCount(live.length)} ${live.length === 1 ? "slot" : "slots"} booked in ${formatCount(new Set(live.map((r) => r.roomId)).size)} ${new Set(live.map((r) => r.roomId)).size === 1 ? "room" : "rooms"}`}
        />
        <ReservationsView
          mode="day"
          day={day}
          dayBookings={bookings}
          rooms={rooms}
          departments={departments}
          today={today}
          hourNow={hourNow}
          create={query.create === "1"}
          openId={wanted && bookings.some((r) => r.id === wanted) ? wanted : null}
        />
      </PageBody>
    );
  }

  const all = await loadReservations(supabase, ctx.brand.id, rooms, { from: addDays(today, -90) });
  const view = parseListView(query.view);
  let params = parseTableParams(query, RESERVATIONS_TABLE);
  const filtered = all.filter((r) => inListView(r, view, today, hourNow));
  const fns = { searchText: reservationSearchText, sortValue: reservationSortValue };
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const counts = listViewCounts(all, today, hourNow);
  const todayCount = all.filter((r) => r.bookedOn === today && shownStatus(r, today, hourNow) !== "cancelled").length;

  return (
    <PageBody>
      <PageHeader
        title="Reservations"
        description={`${formatCount(counts.upcoming)} coming up · ${formatCount(todayCount)} today`}
      />
      <ReservationsView
        mode="list"
        day={day}
        rooms={rooms}
        departments={departments}
        today={today}
        hourNow={hourNow}
        list={{ rows: result.rows, total: result.total, params: { ...params, page: result.page }, view, counts }}
        create={query.create === "1"}
        openId={wanted && result.rows.some((r) => r.id === wanted) ? wanted : null}
      />
    </PageBody>
  );
}
