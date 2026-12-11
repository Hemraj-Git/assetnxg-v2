import "server-only";

import { contractState, expiringSoon, reminderDays, needsAttention as contractNeedsAttention, type ContractKind } from "@/lib/contracts";
import { addDays, dayBoundsUtc } from "@/lib/dates";
import type { InspectionFact, JobFact, RepairFact, RequestFact } from "@/lib/dashboard";
import type { AssetStatus } from "@/lib/assets";
import type { AppModule } from "@/lib/modules";
import type { BuildingRow, RoomRow } from "@/lib/rooms-in-use";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

type Located = { campusId: string | null };
export type DashJob = JobFact & Located & { id: string; code: string | null; title: string; assetName: string | null };
export type DashRequest = RequestFact & Located & { id: string; code: string; title: string; priority: string };
export type DashInspection = InspectionFact & Located;

export type DashboardData = {
  campuses: { id: string; name: string }[];
  jobs: DashJob[];
  requests: DashRequest[];
  inspections: DashInspection[];
  repairs: RepairFact[];
  assets: ({ status: AssetStatus } & Located)[];
  /** Rooms with a booking today, with their campus. */
  bookedRooms: Located[];
  contractsEnding: number;
  /** Warranty & AMC module: what ends within the furthest reminder day. */
  expiring: { id: string; code: string; kind: ContractKind; vendorName: string | null; assetCount: number; daysLeft: number }[] | null;
  /** How far ahead "Expiring soon" looks (the furthest reminder day). */
  expiringWithin: number;
  /** The client's rooms and buildings, also for "Rooms in use now". */
  places: { rooms: RoomRow[]; buildings: BuildingRow[] };
};

/** Everything the dashboard counts: open work, and what was raised or
 *  finished in the period. RLS and the modules decide what is visible. */
export async function loadDashboard(
  supabase: Supabase,
  orgId: string,
  modules: readonly AppModule[],
  today: string,
  timeZone: string,
  period: number,
): Promise<DashboardData> {
  const has = (m: AppModule) => modules.includes(m);
  const from = dayBoundsUtc(addDays(today, -(period - 1)), timeZone).from;
  const none = Promise.resolve({ data: [] as never[], error: null });

  const [campuses, buildings, rooms, assets, jobs, requests, inspections, repairs, bookings, contracts, vendors, org] = await Promise.all([
    supabase.from("campuses").select("id, name").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name, campus_id").eq("organization_id", orgId),
    supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
    supabase.from("assets").select("id, name, status, room_id").eq("organization_id", orgId),
    has("maintenance") || has("housekeeping")
      ? supabase
          .from("work_orders")
          .select("id, code, kind, title, status, due_on, created_at, completed_at, assigned_to, room_id, asset_id")
          .eq("organization_id", orgId)
          .or(`status.in.(scheduled,in_progress),created_at.gte.${from},completed_at.gte.${from}`)
          .limit(10000)
      : none,
    has("maintenance") || has("housekeeping")
      ? supabase
          .from("service_requests")
          .select("id, code, title, priority, status, due_at, work_order_id, created_at, room_id")
          .eq("organization_id", orgId)
          .or(`status.in.(open,in_progress),created_at.gte.${from}`)
          .limit(10000)
      : none,
    has("inspections")
      ? supabase
          .from("inspections")
          .select("status, result, due_on, completed_at, room_id, asset_id")
          .eq("organization_id", orgId)
          .or(`status.in.(scheduled,in_progress),completed_at.gte.${from}`)
          .limit(10000)
      : none,
    has("outside_repairs") ? supabase.from("outside_repairs").select("status, expected_back_on").eq("organization_id", orgId).eq("status", "out") : none,
    has("reservations")
      ? supabase.from("reservations").select("room_id").eq("organization_id", orgId).eq("booked_on", today).neq("status", "cancelled")
      : none,
    supabase.from("contracts").select("id, code, kind, vendor_id, asset_ids, starts_on, ends_on, not_renewing, renewed_from_id").eq("organization_id", orgId),
    has("warranty_amc") ? supabase.from("vendors").select("id, name").eq("organization_id", orgId) : none,
    has("warranty_amc") ? supabase.from("organizations").select("settings").eq("id", orgId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const failed = [campuses, buildings, rooms, assets, jobs, requests, inspections, repairs, bookings, contracts, vendors, org].find((r) => r.error)?.error;
  if (failed) throw new Error(`Could not load the dashboard: ${failed.message}`);

  const campusOfBuilding = new Map((buildings.data ?? []).map((b) => [b.id, b.campus_id]));
  const campusOfRoom = new Map((rooms.data ?? []).map((r) => [r.id, campusOfBuilding.get(r.building_id) ?? null]));
  const assetById = new Map((assets.data ?? []).map((a) => [a.id, a]));
  const campusOf = (roomId: string | null, assetId?: string | null) =>
    (roomId ? campusOfRoom.get(roomId) : undefined) ?? (assetId ? campusOfRoom.get(assetById.get(assetId)?.room_id ?? "") : undefined) ?? null;

  const renewed = new Set((contracts.data ?? []).map((c) => c.renewed_from_id).filter(Boolean));
  const contractsEnding = (contracts.data ?? []).filter((c) =>
    contractNeedsAttention(contractState({ startsOn: c.starts_on, endsOn: c.ends_on, notRenewing: c.not_renewing, renewed: renewed.has(c.id) }, today).state),
  ).length;
  const expiringWithin = Math.max(...reminderDays(org.data?.settings));
  const vendorName = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const expiring = has("warranty_amc")
    ? expiringSoon(
        (contracts.data ?? []).map((c) => ({ ...c, endsOn: c.ends_on, notRenewing: c.not_renewing, renewed: renewed.has(c.id) })),
        today,
        expiringWithin,
      ).map((c) => ({ id: c.id, code: c.code, kind: c.kind, vendorName: c.vendor_id ? (vendorName.get(c.vendor_id) ?? null) : null, assetCount: c.asset_ids.length, daysLeft: c.daysLeft }))
    : null;

  return {
    campuses: (campuses.data ?? []).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })),
    jobs: (jobs.data ?? []).map((j) => ({
      id: j.id,
      code: j.code,
      title: j.title,
      assetName: j.asset_id ? (assetById.get(j.asset_id)?.name ?? null) : null,
      kind: j.kind,
      status: j.status,
      dueOn: j.due_on,
      createdAt: j.created_at,
      completedAt: j.completed_at,
      assigned: Boolean(j.assigned_to),
      campusId: campusOf(j.room_id, j.asset_id),
    })),
    requests: (requests.data ?? []).map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      priority: r.priority,
      status: r.status,
      dueAt: r.due_at,
      hasJob: Boolean(r.work_order_id),
      createdAt: r.created_at,
      campusId: campusOf(r.room_id),
    })),
    inspections: (inspections.data ?? []).map((i) => ({
      status: i.status,
      result: i.result,
      dueOn: i.due_on,
      completedAt: i.completed_at,
      campusId: campusOf(i.room_id, i.asset_id),
    })),
    repairs: (repairs.data ?? []).map((r) => ({ status: r.status, expectedBackOn: r.expected_back_on })),
    assets: (assets.data ?? []).map((a) => ({ status: a.status, campusId: campusOf(a.room_id) })),
    bookedRooms: [...new Set((bookings.data ?? []).map((b) => b.room_id))].map((id) => ({ campusId: campusOfRoom.get(id) ?? null })),
    contractsEnding,
    expiring,
    expiringWithin,
    places: { rooms: rooms.data ?? [], buildings: buildings.data ?? [] },
  };
}
