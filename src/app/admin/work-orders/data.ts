import "server-only";

import { FORMER_MEMBER } from "@/lib/people-names";
import type { createClient } from "@/lib/supabase/server";
import type { RepeatInterval } from "@/lib/templates";
import type { DoneBy, PartUsed, WorkKind, WorkSource, WorkStatus } from "@/lib/work-orders";
import type { SlaPriority } from "@/lib/categories";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Someone who can be given work: staff of this client, never a support
 *  login. People who haven't signed in yet are shown but can't be picked
 *  (03 §6 "Assign-to lists"). */
export type Assignee = { id: string; name: string; roles: string[]; canSignIn: boolean };

export async function loadAssignees(supabase: Supabase, orgId: string): Promise<Assignee[]> {
  const { data, error } = await supabase
    .from("memberships")
    .select("user_id, roles, profile:profiles!memberships_user_id_fkey(full_name, email, is_support, first_signed_in_at)")
    .eq("organization_id", orgId)
    .eq("support_access", false);
  if (error || !data) throw new Error(`Could not load people: ${error?.message ?? "no data"}`);
  return data
    .filter((m) => m.profile && !m.profile.is_support && m.roles.some((r) => r !== "guest"))
    .map((m) => ({
      id: m.user_id,
      name: m.profile?.full_name || m.profile?.email || "Unnamed",
      roles: m.roles,
      canSignIn: Boolean(m.profile?.first_signed_in_at),
    }))
    .sort((a, b) => Number(b.canSignIn) - Number(a.canSignIn) || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

export type WorkOrderRow = {
  id: string;
  code: string | null;
  kind: WorkKind;
  title: string;
  assetId: string | null;
  assetCode: string | null;
  assetName: string | null;
  roomId: string | null;
  place: string;
  priority: SlaPriority;
  source: WorkSource;
  /** The request, inspection or schedule it came from. */
  sourceId: string | null;
  repeats: RepeatInterval | null;
  templateTitle: string | null;
  dueOn: string;
  assignedTo: string | null;
  assigneeName: string | null;
  status: WorkStatus;
  issueLogged: string | null;
  instructions: string | null;
  checklist: { key: string; text: string; mandatory: boolean; photoRequired: boolean }[];
  responses: Record<string, { value?: unknown; remarks?: string; photo?: string }>;
  diagnosis: string | null;
  solution: string | null;
  technicianRemarks: string | null;
  partsUsed: PartUsed[];
  doneBy: DoneBy;
  vendor: {
    name: string | null;
    ticketNo: string | null;
    techName: string | null;
    techPhone: string | null;
    serviceOn: string | null;
    remarks: string | null;
    cost: number | null;
  };
  hasStartPhoto: boolean;
  hasCompletionPhoto: boolean;
  /** Evidence paths (shown through /evidence). */
  photos: { start: string | null; completion: string | null; jobSheet: string | null };
  startedAt: string | null;
  completedAt: string | null;
  cancelReason: string | null;
  createdAt: string;
};

const COLUMNS =
  "id, code, kind, title, asset_id, room_id, priority, source, source_id, repeats, template_id, due_on, assigned_to, status, issue_logged, instructions, checklist, checklist_responses, diagnosis, solution, technician_remarks, parts_used, done_by, vendor_id, vendor_ticket_no, vendor_tech_name, vendor_tech_phone, vendor_service_on, vendor_remarks, vendor_cost, start_photo, completion_photo, vendor_job_sheet, started_at, completed_at, cancel_reason, created_at";

export type WorkRefs = {
  assets: { id: string; code: string; name: string; roomId: string; retired: boolean }[];
  rooms: { id: string; code: string; name: string; buildingId: string }[];
  buildings: { id: string; name: string }[];
  vendors: { id: string; code: string; name: string }[];
  templates: { id: string; title: string; repeats: RepeatInterval }[];
};

export async function loadWorkRefs(supabase: Supabase, orgId: string): Promise<WorkRefs> {
  const [a, r, b, v, t] = await Promise.all([
    supabase.from("assets").select("id, code, name, room_id, status").eq("organization_id", orgId),
    supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name").eq("organization_id", orgId),
    supabase.from("vendors").select("id, code, name").eq("organization_id", orgId),
    // RLS shows PM templates only with Maintenance on.
    supabase.from("checklist_templates").select("id, title, repeats").eq("organization_id", orgId).eq("kind", "pm"),
  ]);
  const failed = a.error ?? r.error ?? b.error ?? v.error ?? t.error;
  if (failed) throw new Error(`Could not load the lists: ${failed.message}`);
  const byCode = <T extends { code: string }>(x: T, y: T) => x.code.localeCompare(y.code, "en", { numeric: true });
  const byName = <T extends { name: string }>(x: T, y: T) => x.name.localeCompare(y.name, "en", { sensitivity: "base" });
  return {
    assets: (a.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, roomId: x.room_id, retired: x.status === "retired" })).sort(byCode),
    rooms: (r.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, buildingId: x.building_id })).sort(byName),
    buildings: (b.data ?? []).map((x) => ({ id: x.id, name: x.name })).sort(byName),
    vendors: (v.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name })).sort(byName),
    templates: (t.data ?? []).map((x) => ({ id: x.id, title: x.title, repeats: x.repeats })).sort((x, y) => x.title.localeCompare(y.title)),
  };
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

type Raw = Record<string, unknown> & {
  id: string;
  code: string | null;
  kind: WorkKind;
  title: string;
  asset_id: string | null;
  room_id: string | null;
  priority: SlaPriority;
  source: WorkSource;
  source_id: string | null;
  repeats: RepeatInterval | null;
  template_id: string | null;
  due_on: string;
  assigned_to: string | null;
  status: WorkStatus;
};

function checklistOf(raw: unknown): WorkOrderRow["checklist"] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => typeof e === "object" && e !== null)
    .map((e) => ({
      key: String(e.key ?? ""),
      text: String(e.text ?? ""),
      mandatory: e.mandatory === true,
      photoRequired: e.photo_required === true,
    }));
}

/** This client's jobs (RLS: Admins see all; modules decide the kinds). */
export async function loadWorkOrders(
  supabase: Supabase,
  orgId: string,
  refs: WorkRefs,
  people: Assignee[],
  only: { kind?: WorkKind; assetId?: string } = {},
): Promise<WorkOrderRow[]> {
  let q = supabase.from("work_orders").select(COLUMNS).eq("organization_id", orgId);
  if (only.kind) q = q.eq("kind", only.kind);
  if (only.assetId) q = q.eq("asset_id", only.assetId);
  const { data, error } = await q.order("due_on", { ascending: true }).limit(5000);
  if (error || !data) throw new Error(`Could not load work orders: ${error?.message ?? "no data"}`);

  const asset = new Map(refs.assets.map((x) => [x.id, x]));
  const room = new Map(refs.rooms.map((x) => [x.id, x]));
  const building = new Map(refs.buildings.map((x) => [x.id, x]));
  const vendor = new Map(refs.vendors.map((x) => [x.id, x]));
  const template = new Map(refs.templates.map((x) => [x.id, x]));
  const person = new Map(people.map((p) => [p.id, p]));

  return (data as unknown as Raw[]).map((w) => {
    const a = w.asset_id ? asset.get(w.asset_id) : undefined;
    const r = w.room_id ? room.get(w.room_id) : undefined;
    const b = r ? building.get(r.buildingId) : undefined;
    const responses = (w.checklist_responses && typeof w.checklist_responses === "object" ? w.checklist_responses : {}) as WorkOrderRow["responses"];
    return {
      id: w.id,
      code: w.code,
      kind: w.kind,
      title: w.title,
      assetId: w.asset_id,
      assetCode: a?.code ?? null,
      assetName: a?.name ?? null,
      roomId: w.room_id,
      place: [r?.name, b?.name].filter(Boolean).join(" · "),
      priority: w.priority,
      source: w.source,
      sourceId: w.source_id,
      repeats: w.repeats,
      templateTitle: w.template_id ? (template.get(w.template_id)?.title ?? null) : null,
      dueOn: w.due_on,
      assignedTo: w.assigned_to,
      assigneeName: w.assigned_to ? (person.get(w.assigned_to)?.name ?? FORMER_MEMBER) : null,
      status: w.status,
      issueLogged: (w.issue_logged as string | null) ?? null,
      instructions: (w.instructions as string | null) ?? null,
      checklist: checklistOf(w.checklist),
      responses,
      diagnosis: (w.diagnosis as string | null) ?? null,
      solution: (w.solution as string | null) ?? null,
      technicianRemarks: (w.technician_remarks as string | null) ?? null,
      partsUsed: Array.isArray(w.parts_used) ? (w.parts_used as PartUsed[]) : [],
      doneBy: w.done_by as DoneBy,
      vendor: {
        name: w.vendor_id ? (vendor.get(w.vendor_id as string)?.name ?? null) : null,
        ticketNo: (w.vendor_ticket_no as string | null) ?? null,
        techName: (w.vendor_tech_name as string | null) ?? null,
        techPhone: (w.vendor_tech_phone as string | null) ?? null,
        serviceOn: (w.vendor_service_on as string | null) ?? null,
        remarks: (w.vendor_remarks as string | null) ?? null,
        cost: (w.vendor_cost as number | null) ?? null,
      },
      hasStartPhoto: Boolean(w.start_photo),
      hasCompletionPhoto: Boolean(w.completion_photo),
      photos: { start: str(w.start_photo), completion: str(w.completion_photo), jobSheet: str(w.vendor_job_sheet) },
      startedAt: (w.started_at as string | null) ?? null,
      completedAt: (w.completed_at as string | null) ?? null,
      cancelReason: (w.cancel_reason as string | null) ?? null,
      createdAt: w.created_at as string,
    };
  });
}

/** Where a job came from, for the drawer: the request or the inspection,
 *  with a link, and the photos the requester sent (audit C2, 08-12-2026). */
export type JobSource = { code: string; href: string; photos: string[] };

/** The sources of the jobs on this page (RLS decides what is shown). */
export async function loadJobSources(supabase: Supabase, orgId: string, rows: Pick<WorkOrderRow, "id" | "source" | "sourceId">[]): Promise<Record<string, JobSource>> {
  const ids = (source: WorkSource) => [...new Set(rows.filter((r) => r.source === source && r.sourceId).map((r) => r.sourceId as string))];
  const requestIds = ids("service_request");
  const inspectionIds = ids("failed_inspection");
  // In chunks, so a long list of ids never makes a too-long address.
  const chunks = (list: string[]) => Array.from({ length: Math.ceil(list.length / 150) }, (_, i) => list.slice(i * 150, i * 150 + 150));
  const [requestParts, inspectionParts] = await Promise.all([
    Promise.all(chunks(requestIds).map((part) => supabase.from("service_requests").select("id, code, photo_paths").eq("organization_id", orgId).in("id", part))),
    Promise.all(chunks(inspectionIds).map((part) => supabase.from("inspections").select("id, code").eq("organization_id", orgId).in("id", part))),
  ]);
  const requests = { data: requestParts.flatMap((p) => p.data ?? []) };
  const inspections = { data: inspectionParts.flatMap((p) => p.data ?? []) };
  const found = new Map<string, JobSource>();
  for (const r of requests.data ?? []) found.set(r.id, { code: r.code ?? "Request", href: `/admin/service-requests?view=all&open=${r.id}`, photos: r.photo_paths ?? [] });
  for (const i of inspections.data ?? []) found.set(i.id, { code: i.code ?? "Inspection", href: `/admin/inspections?view=all&open=${i.id}`, photos: [] });
  const out: Record<string, JobSource> = {};
  for (const r of rows) {
    const src = r.sourceId ? found.get(r.sourceId) : undefined;
    if (src && (r.source === "service_request" || r.source === "failed_inspection")) out[r.id] = src;
  }
  return out;
}
