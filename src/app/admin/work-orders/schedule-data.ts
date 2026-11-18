import "server-only";

import { suggestFirstDue } from "@/lib/schedules";
import type { createClient } from "@/lib/supabase/server";
import type { ChecklistKind, RepeatInterval } from "@/lib/templates";
import type { WorkStatus } from "@/lib/work-orders";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ScheduleRow = {
  id: string;
  kind: ChecklistKind;
  assetId: string;
  templateId: string | null;
  templateTitle: string;
  repeats: RepeatInterval | null;
  firstDueOn: string;
  endedAt: string | null;
  endReason: string | null;
  /** The job or inspection open now (the next one), if any. */
  nextJob: { id: string; code: string | null; dueOn: string; status: WorkStatus } | null;
};

/** Schedules, running first (one asset, or all of this client's). RLS:
 *  staff of this client, Maintenance on. */
export async function loadSchedules(supabase: Supabase, orgId: string, only: { assetId?: string } = {}): Promise<ScheduleRow[]> {
  let q = supabase.from("schedules").select("id, kind, asset_id, template_id, first_due_on, ended_at, end_reason").eq("organization_id", orgId);
  if (only.assetId) q = q.eq("asset_id", only.assetId);
  const { data, error } = await q.order("created_at", { ascending: false });
  if (error || !data) throw new Error(`Could not load schedules: ${error?.message ?? "no data"}`);
  if (data.length === 0) return [];

  const ids = data.map((s) => s.id);
  const [t, w, i] = await Promise.all([
    supabase.from("checklist_templates").select("id, title, repeats").eq("organization_id", orgId),
    supabase
      .from("work_orders")
      .select("id, code, due_on, status, source_id")
      .eq("organization_id", orgId)
      .eq("source", "scheduled")
      .in("source_id", ids)
      .in("status", ["scheduled", "in_progress"]),
    // RLS shows inspections only with the Inspections module on.
    supabase
      .from("inspections")
      .select("id, code, due_on, status, source_id")
      .eq("organization_id", orgId)
      .eq("source", "scheduled")
      .in("source_id", ids)
      .in("status", ["scheduled", "in_progress"]),
  ]);
  const template = new Map((t.data ?? []).map((x) => [x.id, x]));
  const open = new Map<string, { id: string; code: string | null; due_on: string; status: WorkStatus }>();
  for (const x of w.data ?? []) open.set(x.source_id as string, x);
  for (const x of i.data ?? []) open.set(x.source_id as string, { id: x.id, code: x.code, due_on: x.due_on, status: x.status as WorkStatus });

  return data
    .map((s) => {
      const tpl = s.template_id ? template.get(s.template_id) : undefined;
      const job = open.get(s.id);
      return {
        id: s.id,
        kind: s.kind,
        assetId: s.asset_id,
        templateId: s.template_id,
        templateTitle: tpl?.title ?? "Deleted checklist",
        repeats: tpl?.repeats ?? null,
        firstDueOn: s.first_due_on,
        endedAt: s.ended_at,
        endReason: s.end_reason,
        nextJob: job ? { id: job.id, code: job.code, dueOn: job.due_on, status: job.status } : null,
      };
    })
    .sort((a, b) => Number(Boolean(a.endedAt)) - Number(Boolean(b.endedAt)));
}

export type UnscheduledAsset = { id: string; code: string; name: string; place: string; suggested: string };
export type NotScheduled = { templateId: string; kind: ChecklistKind; title: string; repeats: RepeatInterval; assets: UnscheduledAsset[] };

/** "Not scheduled" (03 §2): assets whose sub-category has a PM checklist
 *  they aren't running, grouped by checklist. */
export async function loadNotScheduled(
  supabase: Supabase,
  orgId: string,
  today: string,
  only: { assetId?: string; kind?: ChecklistKind } = {},
): Promise<NotScheduled[]> {
  const kind = only.kind ?? "pm";
  let aq = supabase
    .from("assets")
    .select("id, code, name, room_id, sub_category_id, status, installation_date, last_serviced_on")
    .eq("organization_id", orgId)
    .neq("status", "retired");
  if (only.assetId) aq = aq.eq("id", only.assetId);
  const [a, sc, t, s, r, b] = await Promise.all([
    aq,
    supabase.from("sub_categories").select("id, template_ids").eq("organization_id", orgId),
    // RLS shows each kind of checklist only with its module on.
    supabase.from("checklist_templates").select("id, title, repeats").eq("organization_id", orgId).eq("kind", kind),
    supabase.from("schedules").select("asset_id, template_id").eq("organization_id", orgId).is("ended_at", null),
    supabase.from("rooms").select("id, name, building_id").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name").eq("organization_id", orgId),
  ]);
  const failed = a.error ?? sc.error ?? t.error ?? s.error ?? r.error ?? b.error;
  if (failed) throw new Error(`Could not work out what isn't scheduled: ${failed.message}`);

  const templates = new Map((t.data ?? []).map((x) => [x.id, x]));
  if (templates.size === 0) return [];
  const subTemplates = new Map((sc.data ?? []).map((x) => [x.id, x.template_ids.filter((id) => templates.has(id))]));
  const running = new Set((s.data ?? []).map((x) => `${x.asset_id}:${x.template_id}`));
  const room = new Map((r.data ?? []).map((x) => [x.id, x]));
  const building = new Map((b.data ?? []).map((x) => [x.id, x]));

  const groups = new Map<string, NotScheduled>();
  for (const asset of a.data ?? []) {
    for (const templateId of subTemplates.get(asset.sub_category_id) ?? []) {
      if (running.has(`${asset.id}:${templateId}`)) continue;
      const tpl = templates.get(templateId)!;
      const group = groups.get(templateId) ?? { templateId, kind, title: tpl.title, repeats: tpl.repeats, assets: [] };
      const rm = room.get(asset.room_id);
      group.assets.push({
        id: asset.id,
        code: asset.code,
        name: asset.name,
        place: [rm?.name, rm ? building.get(rm.building_id)?.name : undefined].filter(Boolean).join(" · "),
        suggested: suggestFirstDue({ installationDate: asset.installation_date, lastServicedOn: asset.last_serviced_on }, tpl.repeats, today),
      });
      groups.set(templateId, group);
    }
  }
  for (const g of groups.values()) g.assets.sort((x, y) => x.code.localeCompare(y.code, "en", { numeric: true }));
  return [...groups.values()].sort((x, y) => y.assets.length - x.assets.length || x.title.localeCompare(y.title));
}
