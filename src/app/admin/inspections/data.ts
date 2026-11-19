import "server-only";

import { readAnswers, readCheckpoints, type Answers, type Checkpoint, type InspectionResult, type InspectionStatus } from "@/lib/inspections";
import { FORMER_MEMBER } from "@/lib/people-names";
import type { createClient } from "@/lib/supabase/server";
import type { RepeatInterval } from "@/lib/templates";
import type { Assignee } from "../work-orders/data";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type InspectionRow = {
  id: string;
  code: string;
  title: string;
  assetId: string | null;
  assetCode: string | null;
  assetName: string | null;
  place: string;
  templateTitle: string | null;
  templateVersion: number | null;
  repeats: RepeatInterval | null;
  scheduled: boolean;
  dueOn: string;
  assignedTo: string | null;
  assigneeName: string | null;
  instructions: string | null;
  remarks: string | null;
  status: InspectionStatus;
  result: InspectionResult | null;
  checklist: Checkpoint[];
  answers: Answers;
  hasStartPhoto: boolean;
  hasEndPhoto: boolean;
  photos: { start: string | null; end: string | null };
  startedAt: string | null;
  completedAt: string | null;
  cancelReason: string | null;
  correctiveJob: { id: string; code: string | null } | null;
};

export type InspectionRefs = {
  assets: { id: string; code: string; name: string; roomId: string }[];
  rooms: { id: string; code: string; name: string; buildingId: string }[];
  buildings: { id: string; name: string }[];
  templates: { id: string; title: string; repeats: RepeatInterval; hasPhotos: boolean }[];
};

export async function loadInspectionRefs(supabase: Supabase, orgId: string): Promise<InspectionRefs> {
  const [a, r, b, t] = await Promise.all([
    supabase.from("assets").select("id, code, name, room_id").eq("organization_id", orgId).neq("status", "retired"),
    supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name").eq("organization_id", orgId),
    // RLS shows inspection checklists only with the Inspections module on.
    supabase.from("checklist_templates").select("id, title, repeats, items").eq("organization_id", orgId).eq("kind", "inspection"),
  ]);
  const failed = a.error ?? r.error ?? b.error ?? t.error;
  if (failed) throw new Error(`Could not load the lists: ${failed.message}`);
  const byName = <T extends { name: string }>(x: T, y: T) => x.name.localeCompare(y.name, "en", { sensitivity: "base", numeric: true });
  return {
    assets: (a.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, roomId: x.room_id })).sort((x, y) => x.code.localeCompare(y.code, "en", { numeric: true })),
    rooms: (r.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, buildingId: x.building_id })).sort(byName),
    buildings: (b.data ?? []).map((x) => ({ id: x.id, name: x.name })).sort(byName),
    templates: (t.data ?? [])
      .map((x) => ({ id: x.id, title: x.title, repeats: x.repeats, hasPhotos: readCheckpoints(x.items).some((c) => c.photoRequired) }))
      .sort((x, y) => x.title.localeCompare(y.title)),
  };
}

/** This client's inspections (RLS: Admins see all; Inspections module). */
export async function loadInspections(supabase: Supabase, orgId: string, people: Assignee[]): Promise<InspectionRow[]> {
  const { data, error } = await supabase
    .from("inspections")
    .select(
      "id, code, title, asset_id, room_id, template_id, template_version, repeats, source, due_on, assigned_to, instructions, remarks, status, result, checklist, responses, start_photo, end_photo, started_at, completed_at, cancel_reason, corrective_job_id",
    )
    .eq("organization_id", orgId)
    .order("due_on", { ascending: true })
    .limit(5000);
  if (error || !data) throw new Error(`Could not load inspections: ${error?.message ?? "no data"}`);

  const assetIds = [...new Set(data.map((i) => i.asset_id).filter((x): x is string => Boolean(x)))];
  const roomIds = [...new Set(data.map((i) => i.room_id).filter((x): x is string => Boolean(x)))];
  const templateIds = [...new Set(data.map((i) => i.template_id).filter((x): x is string => Boolean(x)))];
  const jobIds = [...new Set(data.map((i) => i.corrective_job_id).filter((x): x is string => Boolean(x)))];
  const [a, r, t, w] = await Promise.all([
    assetIds.length ? supabase.from("assets").select("id, code, name").in("id", assetIds) : Promise.resolve({ data: [] }),
    roomIds.length ? supabase.from("rooms").select("id, name, building_id").in("id", roomIds) : Promise.resolve({ data: [] }),
    templateIds.length ? supabase.from("checklist_templates").select("id, title").in("id", templateIds) : Promise.resolve({ data: [] }),
    jobIds.length ? supabase.from("work_orders").select("id, code").in("id", jobIds) : Promise.resolve({ data: [] }),
  ]);
  const buildingIds = [...new Set((r.data ?? []).map((x) => x.building_id))];
  const b = buildingIds.length ? await supabase.from("buildings").select("id, name").in("id", buildingIds) : { data: [] };

  const asset = new Map((a.data ?? []).map((x) => [x.id, x]));
  const room = new Map((r.data ?? []).map((x) => [x.id, x]));
  const building = new Map((b.data ?? []).map((x) => [x.id, x.name]));
  const template = new Map((t.data ?? []).map((x) => [x.id, x.title]));
  const job = new Map((w.data ?? []).map((x) => [x.id, x]));
  const person = new Map(people.map((p) => [p.id, p.name]));

  return data.map((i) => {
    const ast = i.asset_id ? asset.get(i.asset_id) : undefined;
    const rm = i.room_id ? room.get(i.room_id) : undefined;
    const j = i.corrective_job_id ? job.get(i.corrective_job_id) : undefined;
    return {
      id: i.id,
      code: i.code,
      title: i.title,
      assetId: i.asset_id,
      assetCode: ast?.code ?? null,
      assetName: ast?.name ?? null,
      place: [rm?.name, rm ? building.get(rm.building_id) : undefined].filter(Boolean).join(" · "),
      templateTitle: i.template_id ? (template.get(i.template_id) ?? null) : null,
      templateVersion: i.template_version,
      repeats: i.repeats,
      scheduled: i.source === "scheduled",
      dueOn: i.due_on,
      assignedTo: i.assigned_to,
      assigneeName: i.assigned_to ? (person.get(i.assigned_to) ?? FORMER_MEMBER) : null,
      instructions: i.instructions,
      remarks: i.remarks,
      status: i.status,
      result: i.result,
      checklist: readCheckpoints(i.checklist),
      answers: readAnswers(i.responses),
      hasStartPhoto: Boolean(i.start_photo),
      hasEndPhoto: Boolean(i.end_photo),
      photos: { start: i.start_photo, end: i.end_photo },
      startedAt: i.started_at,
      completedAt: i.completed_at,
      cancelReason: i.cancel_reason,
      correctiveJob: i.corrective_job_id ? { id: i.corrective_job_id, code: j?.code ?? null } : null,
    };
  });
}
