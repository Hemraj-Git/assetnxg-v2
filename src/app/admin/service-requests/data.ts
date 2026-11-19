import "server-only";

import type { SlaPriority } from "@/lib/categories";
import { FORMER_MEMBER, loadPeopleNames } from "@/lib/people-names";
import type { RequestKind, RequestStatus } from "@/lib/service-requests";
import type { createClient } from "@/lib/supabase/server";
import type { WorkStatus } from "@/lib/work-orders";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RequestRow = {
  id: string;
  code: string;
  kind: RequestKind;
  title: string;
  description: string;
  /** Photos the requester added (evidence paths). */
  photos: string[];
  roomId: string;
  place: string;
  assetId: string | null;
  assetCode: string | null;
  assetName: string | null;
  priority: SlaPriority;
  priorityLocked: boolean;
  slaHours: number;
  dueAt: string;
  status: RequestStatus;
  requesterName: string;
  requesterEmail: string | null;
  requesterPhone: string | null;
  requesterRole: string | null;
  job: { id: string; code: string | null; status: WorkStatus; assignee: string | null } | null;
  resolvedAt: string | null;
  closedAt: string | null;
  closedBy: string | null;
  closeReason: string | null;
  createdAt: string;
};

/** What the create form chooses from: rooms by building, and each room's
 *  equipment with the priority it locks. */
export type RequestRefs = {
  buildings: { id: string; name: string }[];
  rooms: { id: string; code: string; name: string; buildingId: string }[];
  assets: { id: string; code: string; name: string; roomId: string; lockedPriority: SlaPriority | null }[];
};

export async function loadRequestRefs(supabase: Supabase, orgId: string): Promise<RequestRefs> {
  const [b, r, a, s] = await Promise.all([
    supabase.from("buildings").select("id, name").eq("organization_id", orgId),
    supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
    supabase.from("assets").select("id, code, name, room_id, sla_priority, sub_category_id, status").eq("organization_id", orgId).neq("status", "retired"),
    supabase.from("sub_categories").select("id, sla_priority").eq("organization_id", orgId),
  ]);
  const failed = b.error ?? r.error ?? a.error ?? s.error;
  if (failed) throw new Error(`Could not load the lists: ${failed.message}`);
  const sub = new Map((s.data ?? []).map((x) => [x.id, x.sla_priority]));
  const byName = <T extends { name: string }>(x: T, y: T) => x.name.localeCompare(y.name, "en", { sensitivity: "base", numeric: true });
  return {
    buildings: (b.data ?? []).map((x) => ({ id: x.id, name: x.name })).sort(byName),
    rooms: (r.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, buildingId: x.building_id })).sort(byName),
    assets: (a.data ?? [])
      .map((x) => ({ id: x.id, code: x.code, name: x.name, roomId: x.room_id, lockedPriority: x.sla_priority ?? sub.get(x.sub_category_id) ?? null }))
      .sort((x, y) => x.code.localeCompare(y.code, "en", { numeric: true })),
  };
}

/** This client's requests (RLS: Admins see all; modules decide the kinds). */
export async function loadRequests(supabase: Supabase, orgId: string, refs: RequestRefs): Promise<RequestRow[]> {
  const { data, error } = await supabase
    .from("service_requests")
    .select(
      "id, code, kind, title, description, room_id, asset_id, priority, priority_locked, sla_hours, due_at, status, requester_name, requester_email, requester_phone, requester_role, work_order_id, resolved_at, closed_at, closed_by, close_reason, photo_paths, created_at",
    )
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error || !data) throw new Error(`Could not load requests: ${error?.message ?? "no data"}`);

  const jobIds = data.map((r) => r.work_order_id).filter((id): id is string => Boolean(id));
  const jobs = jobIds.length
    ? ((await supabase.from("work_orders").select("id, code, status, assigned_to").in("id", jobIds)).data ?? [])
    : [];
  const people = await loadPeopleNames(supabase, [...jobs.map((j) => j.assigned_to), ...data.map((r) => r.closed_by)]);
  const job = new Map(jobs.map((j) => [j.id, j]));
  const room = new Map(refs.rooms.map((x) => [x.id, x]));
  const building = new Map(refs.buildings.map((x) => [x.id, x]));
  const asset = new Map(refs.assets.map((x) => [x.id, x]));

  return data.map((r) => {
    const rm = room.get(r.room_id);
    const a = r.asset_id ? asset.get(r.asset_id) : undefined;
    const j = r.work_order_id ? job.get(r.work_order_id) : undefined;
    return {
      id: r.id,
      code: r.code,
      kind: r.kind,
      title: r.title,
      description: r.description,
      photos: r.photo_paths ?? [],
      roomId: r.room_id,
      place: [rm?.name, rm ? building.get(rm.buildingId)?.name : undefined].filter(Boolean).join(" · "),
      assetId: r.asset_id,
      assetCode: a?.code ?? null,
      assetName: a?.name ?? null,
      priority: r.priority,
      priorityLocked: r.priority_locked,
      slaHours: r.sla_hours,
      dueAt: r.due_at,
      status: r.status,
      requesterName: r.requester_name,
      requesterEmail: r.requester_email,
      requesterPhone: r.requester_phone,
      requesterRole: r.requester_role,
      job: j
        ? { id: j.id, code: j.code, status: j.status, assignee: j.assigned_to ? (people.get(j.assigned_to) ?? FORMER_MEMBER) : null }
        : null,
      resolvedAt: r.resolved_at,
      closedAt: r.closed_at,
      closedBy: r.closed_by ? (people.get(r.closed_by) ?? FORMER_MEMBER) : null,
      closeReason: r.close_reason,
      createdAt: r.created_at,
    };
  });
}
