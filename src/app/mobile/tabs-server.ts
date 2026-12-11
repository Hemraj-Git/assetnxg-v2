import "server-only";

import { todayIso } from "@/lib/dates";
import { mapLimit } from "@/lib/map-limit";
import type { FieldRole } from "@/lib/field";
import type { createClient } from "@/lib/supabase/server";
import type { FieldInspectionRow } from "./(tabs)/inspections/inspections-view";
import { loadMyJobs, placeText, type FieldJobRow } from "./jobs/data";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Me = { orgId: string; userId: string; timeZone: string; role: FieldRole };

export type JobsTab = { jobs: FieldJobRow[]; today: string };
export type InspectionsTab = { rows: FieldInspectionRow[]; today: string };
export type RequestsTab = {
  rows: { id: string; code: string; title: string; status: string; dueAt: string; createdAt: string; place: string }[];
};

/** Tasks or Cleaning: my open jobs and those I finished lately. */
export async function loadJobsTab(supabase: Supabase, me: Me, tab: "tasks" | "cleaning"): Promise<JobsTab> {
  return { jobs: await loadMyJobs(supabase, me.orgId, me.userId, tab, me.timeZone), today: todayIso(me.timeZone) };
}

/** Inspections assigned to me: to do, and finished in the last 60 days. */
export async function loadInspectionsTab(supabase: Supabase, me: Me): Promise<InspectionsTab> {
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data } = await supabase
    .from("inspections")
    .select("id, code, title, status, result, due_on, completed_at, repeats, asset_id, room_id")
    .eq("organization_id", me.orgId)
    .eq("assigned_to", me.userId)
    .or(`status.in.(scheduled,in_progress),completed_at.gte.${since}`)
    .limit(500);
  const list = data ?? [];
  const assetIds = [...new Set(list.map((i) => i.asset_id).filter((x): x is string => Boolean(x)))];
  const a = assetIds.length ? await supabase.from("assets").select("id, name, code, room_id").in("id", assetIds) : { data: [] };
  const asset = new Map((a.data ?? []).map((x) => [x.id, x]));
  const roomIds = [...new Set(list.map((i) => i.room_id ?? (i.asset_id ? asset.get(i.asset_id)?.room_id : null)).filter((x): x is string => Boolean(x)))];
  const r = roomIds.length ? await supabase.from("rooms").select("id, name, code, building_id").in("id", roomIds) : { data: [] };
  const bIds = [...new Set((r.data ?? []).map((x) => x.building_id))];
  const b = bIds.length ? await supabase.from("buildings").select("id, name").in("id", bIds) : { data: [] };
  const building = new Map((b.data ?? []).map((x) => [x.id, x.name]));
  const room = new Map((r.data ?? []).map((x) => [x.id, { name: x.name, code: x.code, building: building.get(x.building_id) ?? "" }]));
  const rows: FieldInspectionRow[] = list.map((i) => {
    const ast = i.asset_id ? asset.get(i.asset_id) : undefined;
    return {
      id: i.id,
      code: i.code,
      title: i.title,
      status: i.status,
      result: i.result,
      dueOn: i.due_on,
      completedAt: i.completed_at,
      completedOn: i.completed_at ? todayIso(me.timeZone, new Date(i.completed_at)) : null,
      repeats: i.repeats,
      assetName: ast?.name ?? null,
      assetCode: ast?.code ?? null,
      place: placeText(room.get(i.room_id ?? ast?.room_id ?? "")),
    };
  });
  return { rows, today: todayIso(me.timeZone) };
}

/** My requests: what I raised (a guest: also earlier visits with the same email). */
export async function loadRequestsTab(supabase: Supabase, me: Me): Promise<RequestsTab> {
  let q = supabase
    .from("service_requests")
    .select("id, code, title, status, due_at, created_at, room_id")
    .eq("organization_id", me.orgId)
    .order("created_at", { ascending: false })
    .limit(100);
  // Staff: the ones they raised (not those of the jobs they work on).
  if (me.role !== "Guest") q = q.eq("requested_by", me.userId);
  const { data } = await q;
  const list = data ?? [];
  // Each room's name through field_place (guests can't read rooms): a few at a time.
  const roomIds = [...new Set(list.map((r) => r.room_id))];
  const places = await mapLimit(roomIds, 6, async (id) => [id, (await supabase.rpc("field_place", { p_org: me.orgId, p_kind: "room", p_ref: id })).data] as const);
  const room = new Map(places.map(([id, p]) => [id, p && typeof p === "object" ? `${(p as { name: string }).name} · ${(p as { building: string }).building}` : ""]));
  return {
    rows: list.map((r) => ({ id: r.id, code: r.code, title: r.title, status: r.status, dueAt: r.due_at, createdAt: r.created_at, place: room.get(r.room_id) ?? "" })),
  };
}
