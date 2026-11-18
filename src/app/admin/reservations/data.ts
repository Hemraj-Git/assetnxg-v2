import "server-only";

import { FORMER_MEMBER, loadPeopleNames } from "@/lib/people-names";
import type { ReservationStatus } from "@/lib/reservations";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type BookableRoom = { id: string; code: string; name: string; place: string; reservable: boolean; underMaintenance: boolean };
export type Department = { id: string; name: string };

export type ReservationRow = {
  id: string;
  code: string;
  roomId: string;
  roomName: string;
  roomCode: string;
  place: string;
  bookedOn: string;
  slotHour: number;
  purpose: string;
  bookedFor: string | null;
  departmentName: string | null;
  groupId: string;
  status: ReservationStatus;
  cancelReason: string | null;
  bookedByName: string | null;
  cancelledByName: string | null;
  createdAt: string;
};

/** Every room, reservable first, by building then name; the grid shows
 *  only reservable ones. */
export async function loadRooms(supabase: Supabase, orgId: string): Promise<BookableRoom[]> {
  const [r, b] = await Promise.all([
    supabase.from("rooms").select("id, code, name, building_id, is_reservable, status").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name").eq("organization_id", orgId),
  ]);
  const failed = r.error ?? b.error;
  if (failed) throw new Error(`Could not load rooms: ${failed.message}`);
  const building = new Map((b.data ?? []).map((x) => [x.id, x.name]));
  const by = (s: string) => s.toLocaleLowerCase("en");
  return (r.data ?? [])
    .map((x) => ({
      id: x.id,
      code: x.code,
      name: x.name,
      place: building.get(x.building_id) ?? "",
      reservable: x.is_reservable,
      underMaintenance: x.status === "under_maintenance",
    }))
    .sort((x, y) => by(x.place).localeCompare(by(y.place), "en", { numeric: true }) || x.name.localeCompare(y.name, "en", { sensitivity: "base", numeric: true }));
}

export async function loadDepartments(supabase: Supabase, orgId: string): Promise<Department[]> {
  const { data, error } = await supabase.from("departments").select("id, name").eq("organization_id", orgId);
  if (error) throw new Error(`Could not load departments: ${error.message}`);
  return (data ?? []).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** Bookings from `from` to `to` (ISO dates, inclusive), all statuses
 *  (RLS: staff of this client; Reservations module). */
export async function loadReservations(
  supabase: Supabase,
  orgId: string,
  rooms: readonly BookableRoom[],
  range: { from: string; to?: string },
): Promise<ReservationRow[]> {
  let query = supabase
    .from("reservations")
    .select("id, code, room_id, booked_on, slot_hour, purpose, booked_for, department_id, group_id, status, cancel_reason, booked_by, cancelled_by, created_at")
    .eq("organization_id", orgId)
    .gte("booked_on", range.from);
  if (range.to) query = query.lte("booked_on", range.to);
  const { data, error } = await query.order("booked_on").order("slot_hour").limit(5000);
  if (error || !data) throw new Error(`Could not load bookings: ${error?.message ?? "no data"}`);

  const deptIds = [...new Set(data.map((r) => r.department_id).filter((x): x is string => Boolean(x)))];
  const [d, names] = await Promise.all([
    deptIds.length ? supabase.from("departments").select("id, name").in("id", deptIds) : Promise.resolve({ data: [] }),
    loadPeopleNames(supabase, data.flatMap((r) => [r.booked_by, r.cancelled_by])),
  ]);
  const dept = new Map((d.data ?? []).map((x) => [x.id, x.name]));
  const room = new Map(rooms.map((x) => [x.id, x]));
  const who = (id: string | null) => (id ? (names.get(id) ?? FORMER_MEMBER) : null);

  return data.map((r) => {
    const rm = room.get(r.room_id);
    return {
      id: r.id,
      code: r.code,
      roomId: r.room_id,
      roomName: rm?.name ?? "—",
      roomCode: rm?.code ?? "",
      place: rm?.place ?? "",
      bookedOn: r.booked_on,
      slotHour: r.slot_hour,
      purpose: r.purpose,
      bookedFor: r.booked_for,
      departmentName: r.department_id ? (dept.get(r.department_id) ?? null) : null,
      groupId: r.group_id,
      status: r.status,
      cancelReason: r.cancel_reason,
      bookedByName: who(r.booked_by),
      cancelledByName: who(r.cancelled_by),
      createdAt: r.created_at,
    };
  });
}

/** The other slots of one booking (same request), for the drawer. */
export async function loadGroup(supabase: Supabase, orgId: string, groupId: string) {
  const { data } = await supabase
    .from("reservations")
    .select("id, code, booked_on, slot_hour, status")
    .eq("organization_id", orgId)
    .eq("group_id", groupId)
    .order("booked_on")
    .order("slot_hour");
  return data ?? [];
}
